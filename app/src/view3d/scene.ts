// One hidden scene. Edits only list ids; show() rebuilds what is listed and paints one frame. No loop.
import {
  Box3, BufferGeometry, Color, ColorManagement, Float32BufferAttribute, LinearSRGBColorSpace, LineBasicMaterial, LineSegments, Mesh,
  MeshLambertMaterial, PCFShadowMap, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { Id, Pt, SceneApi, SceneLook, Solid, SolidInput, ViewState } from '../contracts';
import { cameraFor } from './cameras';
import type { Size } from './orbit';
import { sky, surroundings, theme, type Theme } from './surroundings';

/** An upright face for the edge lines: the open air is right of a to b. za and zb are [bottom, top] at each end. */
export interface Upright {
  readonly a: Pt; readonly b: Pt; readonly za: readonly [number, number]; readonly zb: readonly [number, number];
  /** The surface runs on smoothly there: no upright line. */
  readonly smoothA?: boolean; readonly smoothB?: boolean;
}
/** What a file in solids/ makes: triangles for the faces, and upright faces from which the edge lines are worked out. */
export interface Body { mat: Id; pos: number[]; nor: number[]; uprights: Upright[] }
export interface SolidKind<T> { readonly solid: string; build(s: T): Body }

const kinds = new Map(Object.values(import.meta.glob<SolidKind<Solid>>('./solids/*.ts', { eager: true, import: 'default' })).map((k) => [k.solid, k]));

const GLASS = 'm-kaca';
const DARK_FROM = 2400; // mm: a top this high is cut under the roof and drawn solid dark
const GROUP = 50; // elements per draw buffer
const TILE = 2048;
const NO_GL = "3D needs WebGL, which this browser or graphics card doesn't offer.";

// ───────────── edge lines

/** A face flattened on its upright plane: along (s0 to s1) and height, both ends of bottom and top. */
interface Flat { s0: number; s1: number; b0: number; b1: number; t0: number; t1: number; sense: 1 | -1; id: Id; mat: Id; smooth: number[] }
interface Plane { u: Pt; offset: number; faces: Map<Id, Flat[]>; lines: { at: number[]; id: Id }[] | null }

function flatten(f: Upright, id: Id, mat: Id) {
  const dx = f.b[0] - f.a[0], dy = f.b[1] - f.a[1], len = Math.hypot(dx, dy);
  let x = dx / len, y = dy / len;
  const back = x < -1e-6 || (Math.abs(x) <= 1e-6 && y < 0);
  if (back) { x = -x; y = -y; }
  const sa = x * f.a[0] + y * f.a[1], sb = x * f.b[0] + y * f.b[1], offset = x * f.a[1] - y * f.a[0];
  const [s0, s1, lo, hi] = back ? [sb, sa, f.zb, f.za] : [sa, sb, f.za, f.zb];
  const smooth = [...(f.smoothA ? [sa] : []), ...(f.smoothB ? [sb] : [])];
  const flat: Flat = { s0, s1, b0: lo[0], t0: lo[1], b1: hi[0], t1: hi[1], sense: back ? -1 : 1, id, mat, smooth };
  return { key: `${Math.round(Math.atan2(y, x) * 2000)} ${Math.round(offset)}`, u: [x, y] as Pt, offset, flat };
}

const along = (f: Flat, z0: number, z1: number, s: number) => z0 + (z1 - z0) * (s - f.s0) / (f.s1 - f.s0);
interface Run { lo: (s: number) => number; hi: (s: number) => number; state: number; id: Id; mat: Id }

/**
 * The lines of one upright plane: the border of what can be seen of it. Faces that face the same way merge, faces
 * back to back cancel, so parts of one wall and flush joined walls get no line between them. Returns [s, z, s, z].
 */
function outline(faces: readonly Flat[]): { at: number[]; id: Id }[] {
  const cuts = faces.flatMap((f) => [f.s0, f.s1]);
  // Sloped edges that cross each other need a cut there too.
  const bounds = faces.flatMap((f) => [{ f, z0: f.b0, z1: f.b1 }, { f, z0: f.t0, z1: f.t1 }]);
  const sloped = bounds.filter((e) => Math.abs(e.z0 - e.z1) > 0.01);
  for (const p of sloped) for (const q of bounds) {
    const a = Math.max(p.f.s0, q.f.s0), b = Math.min(p.f.s1, q.f.s1);
    if (b - a < 0.1) continue;
    const da = along(p.f, p.z0, p.z1, a) - along(q.f, q.z0, q.z1, a), db = along(p.f, p.z0, p.z1, b) - along(q.f, q.z0, q.z1, b);
    if (da * db < 0) cuts.push(a + (b - a) * da / (da - db));
  }
  cuts.sort((a, b) => a - b);
  const xs = cuts.filter((x, i) => !i || x - cuts[i - 1]! > 0.1);
  const out: { at: number[]; id: Id }[] = [];
  let left: Run[] = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!, next = xs[i + 1], runs: Run[] = [];
    if (next !== undefined) {
      const mid = (x + next) / 2, active = faces.filter((f) => f.s0 < mid && f.s1 > mid);
      const levels = active.flatMap((f) => [(s: number) => along(f, f.b0, f.b1, s), (s: number) => along(f, f.t0, f.t1, s)]).sort((a, b) => a(mid) - b(mid));
      for (let k = 0; k + 1 < levels.length; k++) {
        const lo = levels[k]!, hi = levels[k + 1]!, z = (lo(mid) + hi(mid)) / 2;
        if (hi(mid) - lo(mid) < 0.1) continue;
        const over = active.filter((f) => along(f, f.b0, f.b1, mid) < z && along(f, f.t0, f.t1, mid) > z);
        const front = over.find((f) => f.sense > 0), rear = over.find((f) => f.sense < 0);
        if (!front === !rear) continue;
        const f = (front ?? rear)!, last = runs.at(-1);
        // Stacked pieces keep their line only when both the element and the material differ, such as a wall on a slab.
        if (last && last.state === f.sense && Math.abs(last.hi(mid) - lo(mid)) < 0.1 && (last.id === f.id || last.mat === f.mat)) last.hi = hi;
        else runs.push({ lo, hi, state: f.sense, id: f.id, mat: f.mat });
      }
      runs.forEach((r, k) => {
        const line = (z: (s: number) => number) => out.push({ at: [x, z(x), next, z(next)], id: r.id });
        const under = runs[k - 1];
        if (!under || Math.abs(under.hi(mid) - r.lo(mid)) >= 0.1) line(r.lo);
        line(r.hi);
      });
    }
    if (!faces.some((f) => f.smooth.some((s) => Math.abs(s - x) < 0.1))) {
      const zs = [...left, ...runs].flatMap((r) => [r.lo(x), r.hi(x)]).sort((a, b) => a - b);
      for (let k = 0; k + 1 < zs.length; k++) {
        const z0 = zs[k]!, z1 = zs[k + 1]!, z = (z0 + z1) / 2;
        if (z1 - z0 < 0.1) continue;
        const l = left.find((r) => r.lo(x) < z && r.hi(x) > z), r = runs.find((q) => q.lo(x) < z && q.hi(x) > z);
        if (l?.state !== r?.state) out.push({ at: [x, z0, x, z1], id: (r ?? l)!.id });
      }
    }
    left = runs;
  }
  return out;
}

/** The edge lines of the given bodies as [x, y, z, x, y, z] segments. */
export function edgesOf(bodies: readonly { id: Id; body: Body }[]): number[][] {
  const planes = new Map<string, Plane>();
  for (const { id, body } of bodies) addFaces(planes, id, body);
  return segments(planes).map((s) => s.at);
}
function addFaces(planes: Map<string, Plane>, id: Id, body: Body): string[] {
  return body.uprights.map((f) => {
    const { key, u, offset, flat } = flatten(f, id, body.mat);
    let p = planes.get(key);
    if (!p) planes.set(key, p = { u, offset, faces: new Map(), lines: null });
    let list = p.faces.get(id);
    if (!list) p.faces.set(id, list = []);
    list.push(flat);
    p.lines = null;
    return key;
  });
}
/** Only planes that changed are worked out again. */
function segments(planes: Map<string, Plane>) {
  const all: { at: number[]; id: Id }[] = [], seen = new Set<string>(); // a corner belongs to two planes; draw it once
  for (const p of planes.values()) {
    p.lines ??= outline([...p.faces.values()].flat()).map(({ at: [s0, z0, s1, z1], id }) => {
      const x = (s: number) => p.u[0] * s - p.u[1] * p.offset, y = (s: number) => p.u[1] * s + p.u[0] * p.offset;
      return { at: [x(s0!), y(s0!), z0!, x(s1!), y(s1!), z1!], id };
    });
    for (const l of p.lines) {
      const key = l.at.map(Math.round).join();
      if (!seen.has(key)) { seen.add(key); all.push(l); }
    }
  }
  return all;
}

// ───────────── the scene

interface Item { bodies: Body[]; planes: string[]; box: Box3; group: Group }
interface Group { ids: Set<Id>; meshes: [Mesh, Mesh]; owners: [[number, Id][], [number, Id][]] }

ColorManagement.enabled = false; // colours show as written, as in the mock
const world = new Scene();
const solid = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
const glass = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.38, depthWrite: false });
const edges = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true }));
edges.frustumCulled = false;
world.add(edges);
const environment = surroundings(world);

const items = new Map<Id, Item>(), planes = new Map<string, Plane>(), groups: Group[] = [], listed = new Set<Id>(), dirty = new Set<Group>();
let renderer: WebGLRenderer | null = null, canvas: HTMLCanvasElement | null = null, failed = false;
const off = new Set<Id>(); // left out of a snapshot
let selected: ReadonlySet<Id> = new Set(), look: SceneLook | null = null, colours: Theme = theme(null), view: ViewState | null = null, visible = false, lines = true, moved = true;

function drop(id: Id) {
  const it = items.get(id);
  if (!it) return;
  for (const key of it.planes) {
    const p = planes.get(key);
    if (!p) continue;
    p.faces.delete(id);
    p.lines = null;
    if (!p.faces.size) planes.delete(key);
  }
  it.group.ids.delete(id);
  dirty.add(it.group);
  items.delete(id);
  lines = moved = true;
}
function add(input: SolidInput) {
  let group = groups.find((g) => g.ids.size < GROUP);
  if (!group) {
    const meshes: [Mesh, Mesh] = [new Mesh(new BufferGeometry(), solid), new Mesh(new BufferGeometry(), glass)];
    meshes[0].castShadow = meshes[0].receiveShadow = true;
    world.add(...meshes);
    groups.push(group = { ids: new Set(), meshes, owners: [[], []] });
  }
  const bodies = input.solids.flatMap((s) => kinds.get(s.solid)?.build(s) ?? []), box = new Box3(), v = new Vector3();
  for (const b of bodies) for (let i = 0; i < b.pos.length; i += 3) box.expandByPoint(v.fromArray(b.pos, i));
  items.set(input.id, { bodies, planes: bodies.flatMap((b) => addFaces(planes, input.id, b)), box, group });
  group.ids.add(input.id);
  dirty.add(group);
  lines = moved = true;
}

/** Joins the elements of one group into its two buffers. */
function fill(g: Group) {
  for (const glassy of [0, 1] as const) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], owners: [number, Id][] = [];
    for (const id of g.ids) {
      if (off.has(id)) continue;
      const on = selected.has(id);
      for (const b of items.get(id)!.bodies) {
        if ((b.mat === GLASS ? 1 : 0) !== glassy) continue;
        owners.push([pos.length / 9, id]);
        const face = new Color(on ? colours.sel : look!.colourOf(b.mat)), top = new Color(on ? colours['sel-top'] : colours.top);
        for (let i = 0; i < b.pos.length; i += 3) {
          const c = !glassy && b.nor[i + 2]! > 0.5 && b.pos[i + 2]! >= DARK_FROM ? top : face;
          pos.push(b.pos[i]!, b.pos[i + 1]!, b.pos[i + 2]!);
          nor.push(b.nor[i]!, b.nor[i + 1]!, b.nor[i + 2]!);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    const mesh = g.meshes[glassy];
    mesh.geometry.dispose();
    mesh.geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(pos, 3))
      .setAttribute('normal', new Float32BufferAttribute(nor, 3))
      .setAttribute('color', new Float32BufferAttribute(col, 3));
    mesh.visible = pos.length > 0;
    g.owners[glassy] = owners;
  }
}
function drawLines() {
  const pos: number[] = [], col: number[] = [], plain = new Color(colours.edge), on = new Color(colours['sel-edge']);
  for (const s of segments(planes)) {
    if (off.has(s.id)) continue;
    const c = selected.has(s.id) ? on : plain;
    pos.push(...s.at);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  edges.geometry.dispose();
  edges.geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('color', new Float32BufferAttribute(col, 3));
}

function select(ids: readonly Id[]) {
  if (ids.length === selected.size && ids.every((i) => selected.has(i))) return;
  for (const id of [...selected, ...ids]) { const it = items.get(id); if (it) dirty.add(it.group); }
  selected = new Set(ids);
  lines = true;
}
/** Works through the list, then refills only the buffers that changed. */
function update(source: ((id: Id) => SolidInput | null) | null) {
  if (source) {
    for (const id of listed) {
      drop(id);
      const input = source(id);
      if (input?.solids.length) add(input);
    }
    listed.clear();
  }
  if (!look) return;
  for (const g of dirty) fill(g);
  dirty.clear();
  if (lines) drawLines();
  lines = false;
}
function setLook(next: SceneLook) {
  const t = theme(canvas), changed = !look || JSON.stringify([look, colours]) !== JSON.stringify([next, t]);
  look = next;
  colours = t;
  // A changed material arrives through stale(), so only new settings or a new theme repaint everything.
  if (!changed) return;
  for (const g of groups) dirty.add(g);
  lines = moved = true;
}
/** Ground, light and shadow follow the model; only after it or the settings changed. */
function surround() {
  if (!moved) return;
  moved = false;
  const box = new Box3();
  for (const it of items.values()) box.union(it.box);
  environment(look!, colours, box);
  if (renderer) renderer.shadowMap.needsUpdate = true;
}

const screen = (): Size => [canvas!.clientWidth || innerWidth, canvas!.clientHeight || innerHeight];
function frame() {
  if (!renderer || !view || !visible) return;
  const [w, h] = screen(), ratio = devicePixelRatio || 1, now = renderer.getSize(new Vector2());
  if (now.x !== w || now.y !== h || renderer.getPixelRatio() !== ratio) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
  }
  renderer.render(world, cameraFor(view, [w, h]));
}

function open(el: HTMLCanvasElement) {
  renderer?.dispose();
  renderer = null;
  canvas = el;
  try {
    renderer = new WebGLRenderer({ canvas: el, antialias: true, alpha: true });
  } catch {
    failed = true;
    return;
  }
  failed = false;
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  // three rebuilds its own state after a lost context; only the picture has to be painted again.
  el.addEventListener('webglcontextrestored', () => { if (renderer) renderer.shadowMap.needsUpdate = true; requestAnimationFrame(frame); });
}
function sayNoGl() {
  const [w, h] = screen(), g = canvas!.getContext('2d');
  if (!g) return;
  canvas!.width = w;
  canvas!.height = h;
  g.font = '14px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#777';
  g.fillText(NO_GL, w / 2, h / 2);
}
const idle = () => new Promise<void>((done) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => done(), { timeout: 500 }); else setTimeout(done, 0); });

export const scene: SceneApi = {
  async prepare(el) {
    if (el === canvas && renderer) return;
    await idle();
    open(el);
    if (!renderer) return;
    await idle();
    // One throwaway triangle, so the shaders are ready before the first switch.
    const g = new BufferGeometry();
    for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    const warm = new Mesh(g, solid);
    warm.castShadow = warm.receiveShadow = true;
    world.add(warm);
    environment({ sky: 'plain', skyColour: '#ffffff', ground: true, groundColour: '#ffffff', groundLevel: 0, shadows: true, colourOf: () => '#ffffff' }, theme(el), new Box3());
    renderer.compile(world, cameraFor({ name: '3d', centre: [0, 0], mmPerPixel: 10, story: '', scale: 100, turn3d: { around: 238, up: 32 }, turnIso: { around: 225, up: 35 } }, [800, 600]));
    world.remove(warm);
    g.dispose();
  },
  stale(ids) {
    for (const id of ids ?? items.keys()) listed.add(id);
  },
  show(v, selection, source, next) {
    view = v;
    visible = true;
    if (failed) return sayNoGl();
    select(selection);
    setLook(next);
    update(source);
    surround();
    const [top, low] = sky(next, colours);
    if (canvas) canvas.style.background = top === low ? top : `linear-gradient(${top}, ${low} 62%)`;
    frame();
  },
  hide() {
    visible = false;
  },
  repaint(v, selection) {
    view = v;
    visible = true;
    if (failed) return sayNoGl();
    select(selection);
    update(null);
    frame();
  },
  pick(x, y) {
    if (!renderer || !view || !canvas) return null;
    const r = canvas.getBoundingClientRect(), ray = new Raycaster();
    ray.setFromCamera(new Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), cameraFor(view, [r.width, r.height]));
    const hit = ray.intersectObjects(groups.flatMap((g) => g.meshes.filter((m) => m.visible)), false)[0];
    if (!hit) return null;
    for (const g of groups) {
      const k = g.meshes.indexOf(hit.object as Mesh);
      if (k >= 0) return g.owners[k as 0 | 1].findLast(([from]) => from <= hit.faceIndex!)?.[1] ?? null;
    }
    return null;
  },
  get ready() { return !!renderer; },
};

/** The plan point in the middle of these elements, to turn around. Undefined when 3D holds none of them. */
export function centreOf(ids: readonly Id[]): Pt | undefined {
  const box = new Box3();
  for (const id of ids) { const it = items.get(id); if (it) box.union(it.box); }
  if (box.isEmpty()) return undefined;
  const c = box.getCenter(new Vector3());
  return [c.x, c.y];
}

/**
 * A JPEG of a view, width x height pixels, painted beside the screen. view.mmPerPixel is per pixel of this picture.
 * It shows the ids already given to stale(), except those for which source returns null.
 */
export async function snapshot(v: ViewState, width: number, height: number, source: (id: Id) => SolidInput | null, next: SceneLook): Promise<Blob> {
  if (!renderer) open(document.createElement('canvas'));
  if (!renderer) throw new Error(NO_GL);
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
  const out = new OffscreenCanvas(w, h), g = out.getContext('2d', { willReadFrequently: true })!;
  const before = { look, selected: [...selected] };
  select([]);
  setLook(next);
  update(source);
  // What the source doesn't give is left out, such as layers that this saved view hides.
  const leaveOut = (ids: readonly Id[]) => {
    for (const id of [...off, ...ids]) { const it = items.get(id); if (it) dirty.add(it.group); }
    off.clear();
    for (const id of ids) off.add(id);
    lines = true;
    if (renderer) renderer.shadowMap.needsUpdate = true;
    update(null);
  };
  leaveOut([...items.keys()].filter((id) => !source(id)));
  surround();
  const [top, low] = sky(next, colours), grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, top);
  grad.addColorStop(0.62, low);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const camera = cameraFor(v, [w, h]), target = new WebGLRenderTarget(Math.min(w, TILE), Math.min(h, TILE), { samples: 4 });
  const pixels = new Uint8Array(target.width * target.height * 4);
  renderer.setRenderTarget(target);
  // In tiles, so any size works within little memory.
  for (let y = 0; y < h; y += target.height) for (let x = 0; x < w; x += target.width) {
    camera.setViewOffset(w, h, x, y, target.width, target.height);
    renderer.render(world, camera);
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
    const tw = Math.min(target.width, w - x), th = Math.min(target.height, h - y), img = g.getImageData(x, y, tw, th);
    for (let row = 0; row < th; row++) for (let col = 0; col < tw; col++) {
      const to = (row * tw + col) * 4, from = ((target.height - 1 - row) * target.width + col) * 4, rest = 1 - pixels[from + 3]! / 255;
      for (let c = 0; c < 3; c++) img.data[to + c] = pixels[from + c]! + img.data[to + c]! * rest;
    }
    g.putImageData(img, x, y);
  }
  camera.clearViewOffset();
  renderer.setRenderTarget(null);
  target.dispose();
  // Back to what the screen shows; the screen itself was never painted over.
  select(before.selected);
  if (before.look) setLook(before.look);
  leaveOut([]);
  surround();
  return out.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
}
