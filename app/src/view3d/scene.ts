// One hidden scene. Edits only list ids; show() rebuilds what is listed and paints one frame. No loop.
import {
  Box3, BufferAttribute, BufferGeometry, Color, ColorManagement, DynamicDrawUsage, Float32BufferAttribute, Fog, LinearSRGBColorSpace, LineBasicMaterial, LineSegments, Mesh,
  MeshLambertMaterial, PCFShadowMap, Plane as Side, Scene, Sphere, Vector2, Vector3, WebGLRenderer,
} from 'three';
import type { Fade, Id, Mm, Pt, SceneApi, SceneCut, SceneLook, Solid, SolidInput, ViewState } from '../contracts';
import { surfaceAt } from '../core/paint';
import { behind } from '../core/slice';
import { cameraFor } from './cameras';
import { capsIn } from './caps';
import type { Size } from './orbit';
import { meetPlane, meetUpright, nearest, occluded, project, rayAt, snapSolidEdge, type Hit3, type Lens, type P3, type Snap3 } from './pointer';
import { groundMode, sky, surroundings, THEME, type Theme } from './surroundings';
import { worn } from '../themes/now';
import { NONE, tilesOn } from './tiles';

/** An upright face for the edge lines: the open air is right of a to b. za and zb are [bottom, top] at each end. */
export interface Upright {
  readonly a: Pt; readonly b: Pt; readonly za: readonly [number, number]; readonly zb: readonly [number, number];
  /** The surface runs on smoothly there: no upright line. */
  readonly smoothA?: boolean; readonly smoothB?: boolean;
}
/** What a file in solids/ makes: triangles for the faces, and upright faces from which the edge lines are worked out. */
export interface Body { mat: Id; pos: number[]; nor: number[]; uprights: Upright[]; /** Lines along its edges, from and to, for what has no upright sides. */ edges?: number[]; /** The solid it was made from, when its faces have surfaces of their own. */ of?: Solid }
export interface SolidKind<T> { readonly solid: string; build(s: T): Body }

const kinds = new Map(Object.values(import.meta.glob<SolidKind<Solid>>('./solids/*.ts', { eager: true, import: 'default' })).map((k) => [k.solid, k]));

const GLASS = 'm-kaca';
const DARK_FROM = 2400; // mm: a top this high is cut under the roof and drawn solid dark
const GROUP = 50; // elements per draw buffer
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
  // Faces often lie on a whole or half millimetre. Rounding just beside it keeps flush faces in one plane.
  return { key: `${Math.round(Math.atan2(y, x) * 2000)} ${Math.round(offset - 0.03)}`, u: [x, y] as Pt, offset, flat };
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
  // A sloped top that meets the bottom leaves no face there, only an edge.
  for (const f of faces) if (f.t0 - f.b0 < 0.1 && f.t1 - f.b1 < 0.1) out.push({ at: [f.s0, f.b0, f.s1, f.b1], id: f.id });
  let left: Run[] = [], here: Flat[] = [], n = 0;
  // From left to right: only faces that have begun and haven't ended are looked at, so a long row of walls stays quick.
  const queue = [...faces].sort((a, b) => a.s0 - b.s0), smooth = faces.flatMap((f) => f.smooth).sort((a, b) => a - b);
  let k0 = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!, next = xs[i + 1], runs: Run[] = [];
    if (next !== undefined) {
      const mid = (x + next) / 2;
      while (n < queue.length && queue[n]!.s0 < mid) here.push(queue[n++]!);
      const active = here = here.filter((f) => f.s1 > mid);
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
    while (k0 < smooth.length && smooth[k0]! <= x - 0.1) k0++;
    if (!(smooth[k0]! < x + 0.1)) {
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

/** The edge lines of the given bodies as [x, y, z, x, y, z] segments. A corner belongs to two planes and comes twice. */
export function edgesOf(bodies: readonly { id: Id; body: Body }[]): number[][] {
  const planes = new Map<string, Plane>();
  for (const { id, body } of bodies) addFaces(planes, id, body);
  return [...planes.values()].flatMap(linesOf).map((l) => l.at);
}
let snapRev = 0, snapCacheRev = -1;
let snapSegs: { readonly at: readonly [number, number, number, number, number, number]; readonly id: Id; readonly upright: boolean }[] = [];
let snapIds = new Map<object, Id>();
function addFaces(planes: Map<string, Plane>, id: Id, body: Body): string[] {
  snapRev++;
  const own = body.edges, name = own && `${id}/${own.slice(0, 9).join()}`;
  if (own) planes.set(name!, { u: [0, 0], offset: 0, faces: new Map([[id, []]]), lines: Array.from({ length: own.length / 6 }, (_, i) => ({ id, at: own.slice(i * 6, i * 6 + 6) })) });
  return [...(name ? [name] : []), ...body.uprights.map((f) => {
    const { key, u, offset, flat } = flatten(f, id, body.mat);
    let p = planes.get(key);
    if (!p) planes.set(key, p = { u, offset, faces: new Map(), lines: null });
    let list = p.faces.get(id);
    if (!list) p.faces.set(id, list = []);
    list.push(flat);
    p.lines = null;
    return key;
  })];
}
/** Worked out again only when the plane changed. */
const linesOf = (p: Plane) => p.lines ??= outline([...p.faces.values()].flat()).map(({ at: [s0, z0, s1, z1], id }) => {
  const x = (s: number) => p.u[0] * s - p.u[1] * p.offset, y = (s: number) => p.u[1] * s + p.u[0] * p.offset;
  return { at: [x(s0!), y(s0!), z0!, x(s1!), y(s1!), z1!], id };
});

// ───────────── the scene

interface Shape { solids: readonly Solid[]; bodies: Body[]; planes: string[]; box: Box3 }
interface Item extends Shape { group: Group }
/** A stretch of a buffer, in corners, and what it belongs to. */
interface Span { key: string; from: number; to: number }
interface Group { ids: Set<Id>; meshes: [Mesh, Mesh]; spans: [Span[], Span[]] }

ColorManagement.enabled = false; // colours show as written, as in the mock
const world = new Scene();
// Half a pixel of slope: enough for the edge lines; more lets hidden faces between joined parts shine through.
const solid = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 1 });
const tiles = tilesOn(solid, () => { for (const g of groups) dirty.add(g); if (visible && view && !drafts.size) { update(null); frame(); } });
const glass = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.38, depthWrite: false });
/** What is being placed and isn't there yet. */
const ghost = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55 });
const pen = new LineBasicMaterial({ vertexColors: true });
const environment = surroundings(world);
/** One for every plane that was ever cut with. */
const caps: ReturnType<typeof capsIn>[] = [];

// Materials stand in a list, because three then draws only the stretches that mask() names.
function newGroup(): Group {
  const meshes: [Mesh, Mesh] = [new Mesh(new BufferGeometry(), [solid]), new Mesh(new BufferGeometry(), [glass])];
  meshes[0].castShadow = meshes[0].receiveShadow = true;
  world.add(...meshes);
  return { ids: new Set(), meshes, spans: [[], []] };
}
function newLines() {
  const o = new LineSegments(new BufferGeometry(), [pen]);
  o.frustumCulled = false;
  world.add(o);
  return { o, spans: [] as Span[] };
}
const edges = newLines(), draftEdges = newLines(), draftGroup = newGroup();
draftEdges.o.renderOrder = 1;

const items = new Map<Id, Item>(), planes = new Map<string, Plane>(), groups: Group[] = [], listed = new Set<Id>(), dirty = new Set<Group>();
/** Elements as they are being edited. They stand in `planes` instead of their item, whose stretches are masked. */
const drafts = new Map<Id, Shape>();
let renderer: WebGLRenderer | null = null, canvas: HTMLCanvasElement | null = null, failed = false;
let selected: ReadonlySet<Id> = new Set(), look: SceneLook | null = null, colours: Theme = THEME, view: ViewState | null = null, visible = false, lines = true, moved = true, masked = false;
/** capped: the cut faces are as the model is now. */
let cuts: readonly SceneCut[] = [], fade: Fade = 'off', capped = true;
const mist = new Fog('#ffffff');

function make(id: Id, solids: readonly Solid[]): Shape {
  const bodies = solids.flatMap((s) => { const b = kinds.get(s.solid)?.build(s); return b ? [s.paint ? { ...b, of: s } : b] : []; }), box = new Box3(), v = new Vector3();
  for (const b of bodies) for (let i = 0; i < b.pos.length; i += 3) box.expandByPoint(v.fromArray(b.pos, i));
  return { solids, bodies, planes: bodies.flatMap((b) => addFaces(planes, id, b)), box };
}
/** Takes the faces of an element out of the planes for the edge lines. */
function lift(id: Id, shape: Shape | undefined) {
  snapRev++;
  for (const key of shape?.planes ?? []) {
    const p = planes.get(key);
    if (!p) continue;
    p.faces.delete(id);
    p.lines = null;
    if (!p.faces.size) planes.delete(key);
  }
}
function drop(id: Id) {
  const it = items.get(id);
  if (!it) return;
  lift(id, it);
  it.group.ids.delete(id);
  dirty.add(it.group);
  items.delete(id);
  lines = moved = true;
}
function add({ id, solids }: SolidInput) {
  let group = groups.find((g) => g.ids.size < GROUP);
  if (!group) groups.push(group = newGroup());
  items.set(id, { ...make(id, solids), group });
  group.ids.add(id);
  dirty.add(group);
  lines = moved = true;
}
function undraft() {
  for (const [id, d] of drafts) {
    lift(id, d);
    for (const b of items.get(id)?.bodies ?? []) addFaces(planes, id, b);
  }
  if (!drafts.size) return;
  masked = false;
  drafts.clear();
  if (renderer) renderer.shadowMap.needsUpdate = true;
}

/** The arrays of a geometry with room for n corners. The same ones are used again until they are too small. */
function room(o: Mesh | LineSegments, n: number, names: readonly string[]) {
  if (!((o.geometry.getAttribute('position')?.count ?? -1) >= n)) {
    o.geometry.dispose();
    o.geometry = new BufferGeometry();
    for (const name of names) o.geometry.setAttribute(name, new BufferAttribute(new Float32Array(Math.ceil(n * 1.25) * 3), 3).setUsage(DynamicDrawUsage));
  }
  return names.map((name) => {
    const a = o.geometry.getAttribute(name) as BufferAttribute;
    a.clearUpdateRanges();
    a.addUpdateRange(0, n * 3);
    a.needsUpdate = true;
    return a.array as Float32Array;
  }) as [Float32Array, Float32Array, Float32Array, Float32Array];
}
/** Joins the elements of one group into its two buffers. */
function fill(g: Group, from: ReadonlyMap<Id, Shape>) {
  const face = new Color(), top = new Color(), own = new Color(), box = new Box3();
  for (const id of g.ids) box.union(from.get(id)!.box);
  for (const glassy of [0, 1] as const) {
    const list = [...g.ids].map((id) => ({ id, bodies: from.get(id)!.bodies.filter((b) => (b.mat === GLASS ? 1 : 0) === glassy) })), mesh = g.meshes[glassy];
    const [pos, nor, col, tile] = room(mesh, list.reduce((n, { bodies }) => bodies.reduce((m, b) => m + b.pos.length / 3, n), 0), ['position', 'normal', 'color', 'tile']);
    let at = 0;
    g.spans[glassy] = list.map(({ id, bodies }) => {
      const start = at / 3, on = selected.has(id);
      for (const b of bodies) {
        let low = Infinity, foot = Infinity; // only level tops of something tall are dark: a slope is a roof, and something flat a floor
        for (let i = 2; i < b.pos.length; i += 3) { foot = Math.min(foot, b.pos[i]!); if (b.nor[i]! > 0.5) low = Math.min(low, b.pos[i]!); }
        const dark = !glassy && low >= DARK_FROM && low - foot >= 1000;
        face.set(on ? colours.sel : look!.colourOf(b.mat));
        top.set(on ? colours['sel-top'] : colours.top);
        pos.set(b.pos, at);
        nor.set(b.nor, at);
        for (let i = 0; i < b.pos.length; i += 3) (dark && b.nor[i + 2]! > 0.999 ? top : face).toArray(col, at + i);
        const shows = on || glassy ? NONE : tiles.of(look!.pictureOf?.(b.mat));
        for (let i = 0; i < b.pos.length; i += 3) tile.set(dark && b.nor[i + 2]! > 0.999 ? NONE : shows, at + i);
        // Three corners are one flat piece, and take the surface of its side.
        if (b.of && !on) for (let i = 0; i < b.pos.length; i += 9) {
          const [x, y, z, x1, y1, z1, x2, y2, z2] = b.pos.slice(i, i + 9) as [number, number, number, number, number, number, number, number, number], ax = x1 - x, ay = y1 - y, az = z1 - z, bx = x2 - x, by = y2 - y, bz = z2 - z;
          const mat = surfaceAt(b.of, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, [{ p: [x, y, z] }, { p: [x1, y1, z1] }, { p: [x2, y2, z2] }]);
          if (mat !== b.mat) { const t = tiles.of(look!.pictureOf?.(mat)); for (const k of [0, 3, 6]) { own.set(look!.colourOf(mat)).toArray(col, at + i + k); tile.set(t, at + i + k); } }
        }
        at += b.pos.length;
      }
      return { key: id, from: start, to: at / 3 };
    });
    mesh.geometry.boundingSphere = box.getBoundingSphere(new Sphere());
  }
  masked = false;
}
function drawLines(to: typeof edges, keys: Iterable<string>) {
  const list = [...keys].map((key) => { const p = planes.get(key); return { key, lines: p ? linesOf(p) : [] }; });
  const [pos, col] = room(to.o, list.reduce((n, p) => n + 2 * p.lines.length, 0), ['position', 'color']), plain = new Color(colours.edge), on = new Color(colours['sel-edge']);
  let at = 0;
  to.spans = list.map(({ key, lines }) => {
    const from = at / 3;
    for (const l of lines) {
      const c = selected.has(l.id) ? on : plain;
      pos.set(l.at, at);
      c.toArray(col, at);
      c.toArray(col, at + 3);
      at += 6;
    }
    return { key, from, to: at / 3 };
  });
  masked = false;
}
/** Draws only the stretches that are shown. Nothing is sent to the graphics card, so hiding is free. */
function mask(o: Mesh | LineSegments, spans: readonly Span[], hidden?: (key: string) => boolean) {
  const g = o.geometry;
  let from = 0, to = 0;
  const close = () => { if (to > from) g.addGroup(from, to - from, 0); };
  g.clearGroups();
  for (const s of spans) {
    if (hidden?.(s.key)) continue;
    if (s.from !== to) { close(); from = s.from; }
    to = s.to;
  }
  close();
  o.visible = g.groups.length > 0;
}
/** What is being edited is drawn from its own small buffers; what it was, and the lines of every plane it touches, are masked. */
function sift() {
  if (masked) return;
  capped = false;
  const bent = new Set<string>();
  for (const [id, d] of drafts) for (const key of [...(items.get(id)?.planes ?? []), ...d.planes]) bent.add(key);
  draftGroup.ids = new Set(drafts.keys());
  fill(draftGroup, drafts);
  draftGroup.meshes[0].material = [[...drafts.keys()].some((id) => !items.has(id)) ? ghost : solid];
  drawLines(draftEdges, bent);
  for (const g of groups) for (const k of [0, 1] as const) mask(g.meshes[k], g.spans[k], (id) => drafts.has(id));
  mask(edges.o, edges.spans, (key) => bent.has(key));
  for (const k of [0, 1] as const) mask(draftGroup.meshes[k], draftGroup.spans[k]);
  mask(draftEdges.o, draftEdges.spans);
  masked = true;
}

function select(ids: readonly Id[]) {
  if (ids.length === selected.size && ids.every((i) => selected.has(i))) return;
  for (const id of [...selected, ...ids]) { const it = items.get(id); if (it) dirty.add(it.group); }
  selected = new Set(ids);
  lines = true;
}
/** Works through the list, then refills only the buffers that changed. */
function update(source: ((id: Id) => SolidInput | null) | null) {
  // The buffers hold what is committed, so a draft makes way before any of them is filled. The next preview() draws it again.
  if ((source && listed.size) || dirty.size || lines) undraft();
  if (source) {
    for (const id of listed) {
      const input = source(id), it = items.get(id);
      if (it && it.solids === input?.solids) { dirty.add(it.group); continue; } // only a colour
      drop(id);
      if (input?.solids.length) add(input);
    }
    listed.clear();
  }
  if (!look) return;
  for (const g of dirty) fill(g, items);
  dirty.clear();
  if (lines) drawLines(edges, planes.keys());
  lines = false;
}
function setLook(next: SceneLook) {
  const own = worn.peek().skin?.selected, t = own ? { ...THEME, sel: own[0], 'sel-top': own[1], 'sel-edge': own[2] } : THEME, changed = !look || JSON.stringify([look, colours]) !== JSON.stringify([next, t]);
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
  environment.update(look!, colours, box);
  if (renderer) renderer.shadowMap.needsUpdate = true;
}

const screen = (): Size => [canvas!.clientWidth || innerWidth, canvas!.clientHeight || innerHeight];
function frame() {
  if (!renderer || !view || !visible) return;
  const [w, h] = screen(), ratio = devicePixelRatio || 1, now = renderer.getSize(new Vector2());
  if (now.x !== w || now.y !== h || renderer.getPixelRatio() !== ratio) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    // At a density such as 1.25 the picture must fill the canvas exactly, or it lies up to a pixel beside toScreen().
    renderer.setViewport(0, 0, canvas!.width / ratio, canvas!.height / ratio);
  }
  sift();
  if (!capped) {
    const parts = [...items].filter(([id]) => !drafts.has(id)).concat([...drafts] as [Id, Item][]).map(([id, { solids }]) => ({ id, solids }));
    while (caps.length < cuts.length) caps.push(capsIn(world, THEME.top, THEME['sel-top']));
    caps.forEach((c, i) => c.set(parts, cuts[i] ?? null, cuts.filter((_, k) => k !== i), selected, view!.mmPerPixel));
    capped = true;
  }
  for (const c of caps) c.forScale(view.mmPerPixel);
  const camera = cameraFor(view, [w, h]);
  environment.forCamera(camera.position.z);
  setMist(camera);
  renderer.render(world, camera);
}

/** From the nearest thing that is shown to the farthest. */
function setMist(camera: ReturnType<typeof cameraFor>) {
  world.fog = null;
  const box = new Box3();
  if (fade === 'off') return;
  for (const it of items.values()) box.union(it.box);
  if (box.isEmpty()) return;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i): P3 => [i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z]), out: P3[] = [];
  corners.forEach((a, i) => {
    if (isKept(a)) out.push(a);
    for (const k of [1, 2, 4]) if (!(i & k)) for (const c of cuts) {
      const b = corners[i | k]!, d = behind(c, a), e = behind(c, b), t = d / (d - e);
      if (d * e < 0) { const q: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; if (isKept(q)) out.push(q); }
    }
  });
  const far = out.map((p) => -new Vector3(...p).applyMatrix4(camera.matrixWorldInverse).z), n = Math.min(...far), m = Math.max(...far);
  if (!(m > n)) return;
  // Half gone at the far end, or four fifths.
  mist.near = n;
  mist.far = n + (m - n) / (fade === 'soft' ? 0.5 : 0.71);
  mist.color.set(sky(look!, colours)[1]);
  world.fog = mist;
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
  renderer.localClippingEnabled = true;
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
    for (const name of ['position', 'normal', 'color', 'tile']) g.setAttribute(name, new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    const warm = new Mesh(g, solid);
    warm.castShadow = warm.receiveShadow = true;
    world.add(warm);
    environment.update({ sky: 'plain', skyColour: '#ffffff', ground: 'solid', groundColour: '#ffffff', groundLevel: 0, shadows: true, colourOf: () => '#ffffff' }, THEME, new Box3());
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
    if (!drafts.size || listed.size) select(selection);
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
    if (!drafts.size) select(selection);
    update(null);
    frame();
  },
  pick: (x, y) => pickAt(x, y)?.id ?? null,
  open(next, how) {
    fade = how;
    if (!next.length && !cuts.length && solid.clippingPlanes) return;
    const where = (l: readonly SceneCut[]) => l.map((c) => [c.at, c.normal].join()).join(' ');
    if (where(next) !== where(cuts) || !solid.clippingPlanes) {
      const planes = next.map((c) => new Side().setFromNormalAndCoplanarPoint(new Vector3(...c.normal), new Vector3(...c.at)));
      // The graphics card stops for a second when their number changes, so there are always three; the spare ones cut nothing.
      while (planes.length < 3) planes.push(new Side(new Vector3(0, 0, 1), 1e8));
      for (const m of [solid, ghost, glass, pen, environment.material]) { m.clippingPlanes = planes; m.clipShadows = true; }
      if (renderer) renderer.shadowMap.needsUpdate = true;
    }
    cuts = next;
    snapRev++;
    capped = false;
  },
  get ready() { return !!renderer; },
};

export interface DatumSeg3 { readonly a: P3; readonly b: P3 }
let datumLines: LineSegments | null = null;
const datumMat = new LineBasicMaterial({ color: 0x8b8b91, transparent: true, opacity: 0.72, depthTest: true });
/** Updates depth-tested datum lines in the 3D scene (hidden behind building geometry). */
export function setDatums(segs: readonly DatumSeg3[]): void {
  if (datumLines) {
    datumLines.geometry.dispose();
    world.remove(datumLines);
    datumLines = null;
  }
  if (!segs.length) return;
  const arr = new Float32Array(segs.length * 6);
  segs.forEach((s, i) => {
    arr[i * 6] = s.a[0]; arr[i * 6 + 1] = s.a[1]; arr[i * 6 + 2] = s.a[2];
    arr[i * 6 + 3] = s.b[0]; arr[i * 6 + 4] = s.b[1]; arr[i * 6 + 5] = s.b[2];
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(arr, 3));
  datumLines = new LineSegments(g, datumMat);
  world.add(datumLines);
}

/** The camera and the picture as they are now. */
function lens(): Lens | null {
  const at = view && canvas?.getBoundingClientRect();
  return at && at.width && at.height ? { camera: cameraFor(view!, screen()), at } : null;
}
/** True if any visible solid body lies between the camera and world point `p` at client pixel `(clientX, clientY)`. */
export function isOccluded3d(p: P3, clientX: number, clientY: number): boolean {
  const l = lens();
  if (!l || (!items.size && !drafts.size)) return false;
  const aim = rayAt(l, clientX, clientY), { origin: o, direction: d } = aim.ray;
  const maxT = (p[0] - o.x) * d.x + (p[1] - o.y) * d.y + (p[2] - o.z) * d.z;
  const floor = groundMode(look?.ground) === 'solid' && l.camera.position.z > look!.groundLevel ? look!.groundLevel - 0.1 : -Infinity;
  const seen = cuts.length ? (x: Mm, y: Mm, z: Mm) => cuts.every((c) => behind(c, [x, y, z]) >= 0) : undefined;
  const shown: [Id, Shape][] = [];
  for (const [id, it] of items) shown.push([id, drafts.get(id) ?? it]);
  for (const [id, dr] of drafts) if (!items.has(id)) shown.push([id, dr]);
  return occluded(aim, shown, maxT, floor, seen);
}
/** The element, the exact place and the face under the pointer. among: only these, also through others. Otherwise what is seen there. */
export function pickAt(clientX: number, clientY: number, among?: readonly Id[]): Hit3 | null {
  const l = lens();
  if (!l) return null;
  const shown = [...(among ?? new Set([...items.keys(), ...drafts.keys()]))].flatMap((id) => { const s = drafts.get(id) ?? items.get(id); return s ? [[id, s] as const] : []; });
  const aim = rayAt(l, clientX, clientY), met = cuts.flatMap((_, i) => caps[i]?.meet(aim.ray) ?? []), open = met.find((m) => m.hit) ?? met.sort((a, b) => b.t - a.t)[0];
  if (open?.hit && (!among || among.includes(open.hit.id))) return open.hit;
  // Solid ground covers what lies under it when viewed from above; see-through, off, or below-ground views pick through it. A cut lets me look in under it.
  return nearest(aim, shown, !among && groundMode(look?.ground) === 'solid' && l.camera.position.z > look!.groundLevel && !(open && open.enters < look!.groundLevel) ? look!.groundLevel - 0.1 : undefined, cuts.length ? (x, y, z) => cuts.every((c) => behind(c, [x, y, z]) >= 0) : undefined);
}
/** The part of a line in the half that stays. */
function kept(s: readonly number[]): readonly number[] | null {
  for (const c of cuts) {
    const a: P3 = [s[0]!, s[1]!, s[2]!], b: P3 = [s[3]!, s[4]!, s[5]!], d = behind(c, a), e = behind(c, b);
    if (d >= 0 && e >= 0) continue;
    if (d < 0 && e < 0) return null;
    const t = d / (d - e), m = [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t);
    s = d < 0 ? [...m, ...b] : [...a, ...m];
  }
  return s;
}
/** False for a place that the cut has taken away. */
export const isKept = (p: P3) => cuts.every((c) => behind(c, p) > -1);
/** The outline of the cut, in the heavy line it has on paper. It lies in front of everything, as nothing stays before it. */
export function paintCut(ctx: CanvasRenderingContext2D, ink: string, soft: string) {
  const l = cuts.length ? lens() : null;
  if (!l) return;
  const eye = l.camera.position, back = new Vector3(0, 0, 1).applyQuaternion(l.camera.quaternion);
  cuts.forEach((cut, i) => {
    const n = cut.normal, from = caps[i];
    if (!from?.plane || (view!.name === 'iso' ? back.x * n[0] + back.y * n[1] + back.z * n[2] > -0.01 : behind(cut, [eye.x, eye.y, eye.z]) > -1)) return;
    const { heavy, fine } = from.lines();
    for (const [list, width, colour] of [[fine, 0.75, soft], [heavy, Math.max(1.25, Math.min(3, 0.35 * cut.scale / view!.mmPerPixel)), ink]] as const) {
      ctx.beginPath();
      for (const path of list) { let on = false; for (const p of path) { const s = project(l, p); if (s) { if (on) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); } on = !!s; } }
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  });
}
/** Where the pointer meets a plane, from either side. */
export function onFace(clientX: number, clientY: number, at: P3, normal: P3): P3 | null {
  const l = lens();
  if (!l) return null;
  const { ray: { origin: o, direction: d }, reach } = rayAt(l, clientX, clientY), k = d.x * normal[0] + d.y * normal[1] + d.z * normal[2], t = -behind({ at, normal }, [o.x, o.y, o.z]) / k;
  return Math.abs(k) > 1e-6 && t > 0 && t < reach ? [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t] : null;
}
const cornersOf = new WeakMap<Shape, Set<string>>(), spot = (x: number, y: number, z: number) => `${Math.round(x)},${Math.round(y)},${Math.round(z)}`;
/** An edge of an edited body that is still where it was, such as the eaves while a ridge moves. */
function stays(id: Id, at: readonly number[]): boolean {
  // In both: an edge that only the preview has is no place to hold on to.
  return [drafts.get(id), items.get(id)].every((d) => {
    if (!d) return false;
    let set = cornersOf.get(d);
    if (!set) {
      cornersOf.set(d, set = new Set());
      for (const { pos } of d.bodies) for (let i = 0; i < pos.length; i += 3) set.add(spot(pos[i]!, pos[i + 1]!, pos[i + 2]!));
    }
    return set.has(spot(at[0]!, at[1]!, at[2]!)) && set.has(spot(at[3]!, at[4]!, at[5]!));
  });
}
/** The nearest visible corner, middle, centre, crossing or edge of a body that stands still. skip: not these. level: no upright edges, for a height. */
export function snapSolid(clientX: number, clientY: number, { hit, skip, level, centres }: { readonly hit?: Hit3 | null; readonly skip?: Id | ReadonlySet<Id>; readonly level?: boolean; readonly centres?: readonly { readonly p: P3; readonly id: Id }[] } = {}): Snap3 | null {
  const l = lens();
  if (!l) return null;
  if (snapCacheRev !== snapRev) {
    snapSegs = [];
    snapIds = new Map();
    for (const p of planes.values()) for (const { id, at } of linesOf(p)) {
      const s = kept(at);
      if (!s) continue;
      const tup = s as unknown as readonly [number, number, number, number, number, number];
      snapSegs.push({ at: tup, id, upright: Math.abs(at[5]! - at[2]!) > Math.hypot(at[3]! - at[0]!, at[4]! - at[1]!) });
      snapIds.set(tup, id);
    }
    snapCacheRev = snapRev;
  }
  const skipOne = typeof skip === 'string' ? skip : undefined;
  const skipSet = skip && typeof skip !== 'string' ? skip : undefined;
  const hasSkip = (id: Id) => id === skipOne || !!skipSet?.has(id) || drafts.has(id);
  const filtered: (readonly [number, number, number, number, number, number])[] = [];
  for (let i = 0; i < snapSegs.length; i++) {
    const e = snapSegs[i]!;
    if ((level && e.upright) || (hasSkip(e.id) && !stays(e.id, e.at))) continue;
    filtered.push(e.at);
  }
  const still = () => pickAt(clientX, clientY, [...items.keys()].filter((id) => !hasSkip(id)));
  return snapSolidEdge(rayAt(l, clientX, clientY), l, filtered, clientX, clientY, hit !== undefined ? hit : skip || drafts.size ? still() : pickAt(clientX, clientY), (s) => snapIds.get(s), centres);
}
/** Client pixels of a point in the model. Null behind the camera. */
export function toScreen(p: P3): readonly [x: number, y: number] | null {
  const l = lens();
  return l && project(l, p);
}
/** The plan point under the pointer on the level plane at z. Null when it isn't there, or further away than the camera sees. */
export function onPlane(clientX: number, clientY: number, z: Mm): Pt | null {
  const l = lens();
  return l && meetPlane(rayAt(l, clientX, clientY), z);
}
/** The height where the pointer passes closest to the upright line through a plan point. Null when looking straight down. */
export function onUpright(clientX: number, clientY: number, through: Pt): Mm | null {
  const l = lens();
  return l && meetUpright(rayAt(l, clientX, clientY), through);
}

/**
 * Shows an edit while it is going on: `changed` are all elements that differ from the committed model at this moment,
 * neighbours included; for a new element source gives its draft, for a removed one null. One frame, painted at once.
 * null ends it: call that after the commit, with the committed source, and nothing of the old state is painted in between.
 */
export function preview(changed: readonly Id[] | null, source: (id: Id) => SolidInput | null, selection: readonly Id[]): void {
  if (!changed) {
    if (!drafts.size) return;
    for (const id of drafts.keys()) if (source(id)?.solids !== items.get(id)?.solids) listed.add(id);
    undraft();
  }
  if (!renderer || !look || !visible) return;
  select(selection);
  update(changed ? null : source);
  if (changed) {
    const next = new Map(changed.map((id) => [id, source(id)?.solids ?? []]));
    if ([...drafts.keys()].some((id) => !next.has(id))) undraft();
    for (const [id, solids] of next) {
      const now = drafts.get(id);
      if (now?.solids === solids) continue;
      lift(id, now ?? items.get(id));
      drafts.set(id, make(id, solids));
      masked = false;
    }
  } else surround();
  renderer.shadowMap.needsUpdate = true;
  frame();
}

/** The 3D midpoint of these elements, to turn around. Undefined when 3D holds none of them. */
export function centreOf(ids: readonly Id[]): P3 | undefined {
  const box = new Box3();
  for (const id of ids) { const it = items.get(id); if (it) box.union(it.box); }
  if (box.isEmpty()) return undefined;
  const c = box.getCenter(new Vector3());
  return [c.x, c.y, c.z];
}
