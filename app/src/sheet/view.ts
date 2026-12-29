/** A saved view placed on a sheet, as paint operations in paper mm. Views are live: worked out again after every change. */
import type { App } from '../app-types';
import type { Box, Derived, DeriveApi, ElementRecord, HatchRecord, Id, LayerComboRecord, LayerRecord, MaterialRecord, DrawStyle, Mm, Orbit, PlacedView, Pt, SheetRecord, SolidInput, Store, StoryRecord, ViewRecord, ViewState } from '../contracts';
import { prepare, type Cmd, type Look, type Sheet } from '../draw/paths';
import { fillColour, penColour, penOrder, fillOrder, fillPass } from '../draw/style';
import { pictureOf } from '../core/section';
import { styles } from '../library/start';
import { EYE, FOV } from '../view3d/orbit';
import { drawingArea, rectCmds, textWidth, titleBlock, titleFields, type Op, type Rect } from './paper';

/** Plan drawing to paper: the plan point `centre` lands on the paper point `mid`. */
export function planOps(entries: readonly Sheet[], style: DrawStyle, scale: number, centre: Pt, mid: Pt, frame?: Rect): Op[] {
  const X = (x: number) => mid[0] + (x - centre[0]) / scale, Y = (y: number) => mid[1] + (y - centre[1]) / scale;
  const move = (cmds: readonly Cmd[], out: Cmd[] = []) => {
    for (const c of cmds) out.push(c[0] === 'Z' ? c : c[0] === 'A' ? ['A', X(c[1]), Y(c[2]), c[3] / scale, c[4], c[5]] : [c[0], X(c[1]), Y(c[2])]);
    return out;
  };
  const list = frame ? entries.filter(e => X(e.box[0]) <= frame[0] + frame[2] && X(e.box[2]) >= frame[0] && Y(e.box[1]) <= frame[1] + frame[3] && Y(e.box[3]) >= frame[1]) : entries;
  const ops: Op[] = [], core: Cmd[] = [];
  for (const kind of fillOrder)
    for (const e of list) for (const f of e.fills) if (fillPass(f) === kind && !f.over) {
      const cmds = move(f.cmds);
      ops.push({ t: 'fill', cmds, colour: fillColour(f, 'light') });
      if (kind === 'cut') for (const c of cmds) core.push(c);
    }
  const hatch = style.pens.hatch;
  for (const e of list) for (const h of e.hatches) ops.push({ t: 'stroke', cmds: move(h.cmds), colour: hatch.colour, width: hatch.width, cap: 1, gap: h.gap / scale });
  for (const role of penOrder) {
    const pen = style.pens[role], colour = penColour(style, role, 'light'), cmds: Cmd[] = [];
    for (const e of list) for (const l of e.lines) if (l.pen === role && !l.over) move(l.cmds, cmds);
    if (cmds.length) ops.push({ t: 'stroke', cmds, colour, width: pen.width, dash: pen.dash, cap: 2 });
    if (role !== 'cut') continue;
    const inside: Cmd[] = [];
    for (const e of list) move(e.inside, inside);
    if (inside.length) ops.push({ t: 'clip', cmds: core, ops: [{ t: 'stroke', cmds: inside, colour, width: pen.width * 2, dash: pen.dash, cap: 2 }] });
  }
  for (const kind of ['white', 'cut'] as const)
    for (const e of list) for (const f of e.fills) if (f.over && f.fill === kind) ops.push({ t: 'fill', cmds: move(f.cmds), colour: fillColour(f, 'light') });
  for (const role of penOrder) {
    const pen = style.pens[role], cmds: Cmd[] = [];
    for (const e of list) for (const l of e.lines) if (l.over && l.pen === role) move(l.cmds, cmds);
    if (cmds.length) ops.push({ t: 'stroke', cmds, colour: penColour(style, role, 'light'), width: pen.width, dash: pen.dash, cap: 2 });
  }
  for (const e of list) for (const x of e.texts)
    ops.push({ t: 'text', at: [X(x.at[0]), Y(x.at[1])], text: x.text, size: x.size, angle: x.angle, align: x.align, bold: x.bold, colour: style.pens.cut.colour });
  return ops;
}

/** The model as one view sees it: with its own layers, which also change the joints. */
interface Seen { readonly rev: number; readonly store: Store; readonly derive: DeriveApi; readonly plans: Map<number, readonly Sheet[]> }
const cache = new WeakMap<App, Map<Id, Seen>>();

function seen(app: App, v: ViewRecord): Seen {
  let all = cache.get(app);
  if (!all) cache.set(app, all = new Map());
  const old = all.get(v.id);
  if (old && old.rev === app.store.rev) return old;
  const combo = app.store.get(v.combo) as LayerComboRecord | undefined;
  const layers = [...app.store.project.records.values()].filter((r): r is LayerRecord => r.k === 'layer');
  let store = app.store, derive = app.derive;
  const other = combo ? layers.filter(l => !!l.hidden !== combo.hidden.includes(l.id)) : [];
  if (other.length) {
    store = app.store.draft();
    const tx = store.begin('Layers of a view', 'user');
    for (const l of other) { const { hidden, ...rest } = l; tx.put(hidden ? rest : { ...rest, hidden: true }); }
    store.commit(tx);
    derive = app.derive.onDraft(store);
  }
  const s: Seen = { rev: app.store.rev, store, derive, plans: new Map() };
  all.set(v.id, s);
  return s;
}

const hidden = (app: App, store: Store, e: ElementRecord) => !!(store.get(e.layer ?? app.host.modules.get(e.k)?.defaultLayer ?? '') as LayerRecord | undefined)?.hidden;
const shapes = (store: Store) => [...store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r);
const in3dView = (s: Seen, v: ViewRecord, e: ElementRecord) => {
  if (s.store.element(e.story)) return false;
  if (v.stories3d !== 'up-to') return true;
  const lvl = (id: Id) => (s.store.get(id) as StoryRecord | undefined)?.level ?? 0;
  return lvl(e.story) <= lvl(v.story);
};
function visible(app: App, s: Seen, id: Id): Derived | null {
  const e = s.store.element(id);
  return e && !hidden(app, s.store, e) ? s.derive.of(id) : null;
}
const styleOf = (app: App, v: ViewRecord) => styles.find(x => x.id === v.style) ?? app.style.value;

/** Drawn in lines: a plan, a section or an elevation. Everything else is a picture. */
export const isFlat = (v: Pick<ViewRecord, 'view'>) => v.view === 'plan' || v.view === 'section';
/** Of a section the first one is its picture; what was drawn in it lies on top. */
function plan(app: App, v: ViewRecord, scale: number): readonly Sheet[] {
  const s = seen(app, v);
  let entries = s.plans.get(scale);
  if (entries) return entries;
  const look: Look = {
    scale, style: styleOf(app, v),
    hatchOf(mat) {
      const id = (s.store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
      return { id, record: id.startsWith('h-') ? s.store.get(id) as HatchRecord | undefined : undefined };
    },
  };
  entries = shapes(s.store).flatMap(e => {
    if (hidden(app, s.store, e)) return [];
    if (e.story === (v.view === 'section' ? v.section : v.story)) {
      const d = s.derive.of(e.id);
      return d ? [prepare(d.plans.flatMap(p => p.items), look)] : [];
    }
    if (v.view === 'plan' && s.derive.planOn) {
      const raw = s.derive.planOn(e.id, v.story), items = v.showAbove === false ? raw.filter(i => i.t !== 'line' || i.pen !== 'above') : raw;
      return items.length ? [prepare(items, look)] : [];
    }
    return [];
  });
  if (v.view === 'section') { const p = pictureOf(s.store, s.derive, app.host, v.section ?? ''); entries = p ? [prepare(p.items, look), ...entries] : []; }
  s.plans.set(scale, entries);
  return entries;
}

const orbit = (v: ViewRecord) => v.orbit ?? (v.view === 'iso' ? { around: 225, up: 35.264 } : { around: 238, up: 32 });
const TAN_HALF = Math.tan(FOV * Math.PI / 360);
export const PERSPECTIVE_MARGIN: Mm = 5;

function boxes3d(app: App, v: ViewRecord): (readonly [Box, number, number])[] {
  const s = seen(app, v);
  return shapes(s.store).flatMap(e => {
    const p = in3dView(s, v, e) ? visible(app, s, e.id)?.placed : null;
    return p ? [[p.box, p.z[0], p.z[1]] as const] : [];
  });
}

function camBasis(o: Orbit) {
  const a = o.around * Math.PI / 180, u = o.up * Math.PI / 180;
  return { r: [-Math.sin(a), Math.cos(a)] as const, f: [-Math.cos(a), -Math.sin(a)] as const, sin: Math.sin(u), cos: Math.cos(u) };
}

/** Projects one 3D point with the exact same perspective camera as view3d/cameras.ts (FOV=40, EYE=1200). */
export function perspectiveProject(pt: readonly [number, number, number], centre: Pt, far: number, o: Orbit): {
  readonly u: number;
  readonly v: number;
  readonly depth: number;
} {
  const { r, f, sin, cos } = camBasis(o);
  const dx = pt[0] - centre[0], dy = pt[1] - centre[1], dz = pt[2] - EYE;
  const cx = r[0] * dx + r[1] * dy;
  const fy = f[0] * dx + f[1] * dy;
  const cy = fy * sin + dz * cos;
  const cb = -fy * cos + dz * sin;
  const depth = far - cb;
  return { u: cx / depth, v: cy / depth, depth };
}

export interface PerspectiveFit {
  readonly centre: Pt;
  readonly far: number;
  readonly scale: number;
  readonly w: Mm;
  readonly h: Mm;
  readonly aspect: number;
}

/**
 * Fits 3D boxes into a paper frame of `size` mm with `margin` mm free all round,
 * using the exact perspective camera (same distance and FOV as view3d/cameras.ts).
 */
export function perspectiveFit(
  boxes: readonly (readonly [Box, number, number])[],
  o: Orbit,
  size: readonly [Mm, Mm],
  margin: Mm = PERSPECTIVE_MARGIN,
): PerspectiveFit | null {
  const pts: [number, number, number][] = [];
  for (const [b, z0, z1] of boxes) {
    if (!b.every(Number.isFinite) || b[0] > b[2] || b[1] > b[3]) continue;
    for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [z0, z1]) pts.push([x, y, z]);
  }
  if (!pts.length) return null;

  const { r, f, sin, cos } = camBasis(o);
  const safeSin = Math.max(0.07, sin);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y, z] of pts) {
    const sx = r[0] * x + r[1] * y, sy = (f[0] * x + f[1] * y) * sin + (z - EYE) * cos;
    if (sx < x0) x0 = sx;
    if (sx > x1) x1 = sx;
    if (sy < y0) y0 = sy;
    if (sy > y1) y1 = sy;
  }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 / safeSin;
  let cx0 = r[0] * mx + f[0] * my, cy0 = r[1] * mx + f[1] * my;

  const [fw, fh] = size;
  const m = Math.min(margin, fw * 0.25, fh * 0.25);
  const targetU = 2 * TAN_HALF * Math.max(10, fw - 2 * m) / fh;
  const targetV = 2 * TAN_HALF * Math.max(10, fh - 2 * m) / fh;
  const span0 = Math.max(1000, x1 - x0, y1 - y0);

  const measure = (c0: number, c1: number, dist: number) => {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    let du0 = 1, du1 = 1, dv0 = 1, dv1 = 1;
    for (const [x, y, z] of pts) {
      const dx = x - c0, dy = y - c1, dz = z - EYE;
      const cx = r[0] * dx + r[1] * dy, fy = f[0] * dx + f[1] * dy;
      const cy = fy * sin + dz * cos, cb = -fy * cos + dz * sin;
      const depth = dist - cb;
      if (depth <= Math.max(10, dist / 38)) return null;
      const u = cx / depth, v = cy / depth;
      if (u < u0) { u0 = u; du0 = depth; }
      if (u > u1) { u1 = u; du1 = depth; }
      if (v < v0) { v0 = v; dv0 = depth; }
      if (v > v1) { v1 = v; dv1 = depth; }
    }
    return { u0, u1, v0, v1, du0, du1, dv0, dv1, uSpan: u1 - u0, vSpan: v1 - v0, uMid: (u0 + u1) / 2, vMid: (v0 + v1) / 2 };
  };

  const solveFar = (c0: number, c1: number) => {
    let maxCb = -Infinity;
    for (const [x, y, z] of pts) {
      const cb = -(f[0] * (x - c0) + f[1] * (y - c1)) * cos + (z - EYE) * sin;
      if (cb > maxCb) maxCb = cb;
    }
    let lo = Math.max(100, maxCb * 1.03 + 100);
    let hi = Math.max(lo * 2, maxCb + span0 / TAN_HALF);
    for (let i = 0; i < 20; i++) {
      const q = measure(c0, c1, hi);
      if (q && q.uSpan <= targetU && q.vSpan <= targetV) break;
      hi *= 2;
    }
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      const q = measure(c0, c1, mid);
      if (q && q.uSpan <= targetU && q.vSpan <= targetV) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  let far = solveFar(cx0, cy0);
  for (let i = 0; i < 16; i++) {
    const q = measure(cx0, cy0, far);
    if (!q) { far = solveFar(cx0, cy0); continue; }
    if (Math.abs(q.uMid) < 1e-4 && Math.abs(q.vMid) < 1e-4) break;
    // Exact zero-crossing for extreme corners; keeping far + df * cos leaves every corner's depth invariant.
    const dr = (q.u0 + q.u1) / (1 / q.du0 + 1 / q.du1);
    const df = (q.v0 + q.v1) / (safeSin * (1 / q.dv0 + 1 / q.dv1));
    cx0 += r[0] * dr + f[0] * df;
    cy0 += r[1] * dr + f[1] * df;
    far = solveFar(cx0, cy0);
  }

  const final = measure(cx0, cy0, far)!;
  const rawScale = (2 * TAN_HALF * far) / fh;
  const scale = Math.max(1, Math.ceil(rawScale * 10) / 10);
  const actualFar = (fh * scale) / (2 * TAN_HALF);
  const actual = measure(cx0, cy0, actualFar) ?? final;
  return {
    centre: [Math.round(cx0 * 10) / 10, Math.round(cy0 * 10) / 10],
    far: actualFar,
    scale,
    w: actual.uSpan * actualFar,
    h: actual.vSpan * actualFar,
    aspect: actual.uSpan / Math.max(1e-6, actual.vSpan),
  };
}

/** Fits a 3D perspective view into a specific paper frame size with ~5 mm free all round. */
export function fit3dFrame(app: App, v: ViewRecord, size: readonly [Mm, Mm], margin: Mm = PERSPECTIVE_MARGIN): PerspectiveFit | null {
  return perspectiveFit(boxes3d(app, v), orbit(v), size, margin);
}

/** Picks a tidy paper size inside [maxW, maxH] matching the perspective aspect ratio and fits the camera with ~5 mm margin all round. */
export function fit3d(app: App, v: ViewRecord, maxW: Mm, maxH: Mm, margin: Mm = PERSPECTIVE_MARGIN): {
  readonly w: Mm;
  readonly h: Mm;
  readonly scale: number;
  readonly centre: Pt;
} {
  const capW = Math.max(24, Math.floor(maxW)), capH = Math.max(24, Math.floor(maxH));
  const boxes = boxes3d(app, v);
  const o = orbit(v);
  if (!boxes.length) {
    let w = capW, h = Math.round(w * 3 / 4);
    if (h > capH) { h = capH; w = Math.round(h * 4 / 3); }
    return { w: Math.max(24, Math.min(capW, w)), h: Math.max(24, Math.min(capH, h)), scale: v.scale, centre: v.centre };
  }
  const pickSize = (ar: number): [Mm, Mm] => {
    const clamped = Math.max(0.45, Math.min(3.0, ar));
    const m = Math.min(margin, capW * 0.25, capH * 0.25);
    const inW = Math.max(10, capW - 2 * m), inH = Math.max(10, capH - 2 * m);
    let iw = inW, ih = iw / clamped;
    if (ih > inH) { ih = inH; iw = ih * clamped; }
    return [Math.max(24, Math.min(capW, Math.round(iw + 2 * m))), Math.max(24, Math.min(capH, Math.round(ih + 2 * m)))];
  };
  const p1 = perspectiveFit(boxes, o, [capW, capH], margin)!;
  let [w, h] = pickSize(p1.aspect);
  let fit = perspectiveFit(boxes, o, [w, h], margin)!;
  const [w2, h2] = pickSize(fit.aspect);
  if (w2 !== w || h2 !== h) { w = w2; h = h2; fit = perspectiveFit(boxes, o, [w, h], margin)!; }
  return { w, h, scale: fit.scale, centre: fit.centre };
}

/** What there is to see, in model mm: its middle on the plan and how wide and high it looks. */
export function extent(app: App, v: ViewRecord, scale = v.scale): { readonly centre: Pt; readonly w: Mm; readonly h: Mm } {
  if (v.view === '3d') {
    const fit = perspectiveFit(boxes3d(app, v), orbit(v), [140, 105], PERSPECTIVE_MARGIN);
    return fit ? { centre: fit.centre, w: fit.w, h: fit.h } : { centre: v.centre, w: 0, h: 0 };
  }
  let boxes: (readonly [Box, number, number])[];
  if (isFlat(v)) boxes = v.crop ? [[v.crop, 0, 0]] : plan(app, v, scale).map(e => [e.box, 0, 0]);
  else boxes = boxes3d(app, v);
  const flat = isFlat(v), o = flat ? { around: 270, up: 90 } : orbit(v), a = o.around * Math.PI / 180, u = o.up * Math.PI / 180;
  const r = [-Math.sin(a), Math.cos(a)] as const, f = [-Math.cos(a), -Math.sin(a)] as const, sin = Math.sin(u), cos = flat ? 0 : Math.cos(u);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [b, z0, z1] of boxes) if (b.every(Number.isFinite) && b[0] <= b[2]) for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [z0, z1]) {
    const sx = r[0] * x + r[1] * y, sy = (f[0] * x + f[1] * y) * sin + (z - EYE) * cos;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  if (x0 > x1) return { centre: v.centre, w: 0, h: 0 };
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 / sin;
  return { centre: [r[0] * mx + f[0] * my, r[1] * mx + f[1] * my], w: x1 - x0, h: y1 - y0 };
}

/** A 3D or isometric view as a JPEG of px pixels that fills a frame of `size` paper mm. White paper, light colours. */
export async function shot(app: App, v: ViewRecord, centre: Pt, scale: number, size: readonly [Mm, Mm], px: readonly [number, number]): Promise<Blob> {
  const three = await import('../view3d/index');
  const s = seen(app, v), ids = shapes(app.store).map(e => e.id), g = app.session.settings.get.bind(app.session.settings);
  const state: ViewState = { name: v.view, centre, mmPerPixel: size[0] * scale / px[0], story: v.story, scale, turn3d: orbit(v), turnIso: orbit(v) };
  const source = (id: Id): SolidInput | null => { const e = s.store.element(id), d = e && in3dView(s, v, e) ? visible(app, s, id) : null; return d ? { id, solids: d.built.offers.volume ?? [] } : null; };
  const stale = () => { three.scene.stale(null); three.scene.stale(ids); };
  stale();
  const picture = three.snapshot(state, px[0], px[1], source, {
    sky: 'colour', skyColour: '#ffffff', ground: g('scene.ground'), groundColour: '#ffffff', groundLevel: g('scene.groundLevel'), shadows: g('scene.shadows'),
    colourOf: mat => (app.store.get(mat) as MaterialRecord | undefined)?.colour ?? '#dddddd',
  });
  // The screen's 3D builds these again with its own layers.
  stale();
  return picture;
}

export const scaleOf = (app: App, p: PlacedView) => p.scale ?? (app.store.get(p.view) as ViewRecord | undefined)?.scale ?? 100;

/** The plan point in the middle of a frame. */
export function centreOf(app: App, p: PlacedView, v: ViewRecord): Pt {
  if (p.centre) return p.centre;
  if (v.view === '3d') return fit3dFrame(app, v, p.size)?.centre ?? v.centre;
  return extent(app, v, scaleOf(app, p)).centre;
}

/** The centre after the drawing was slid by dx, dy paper mm inside its frame. */
export function panned(app: App, p: PlacedView, v: ViewRecord, dx: Mm, dy: Mm): Pt {
  const scale = scaleOf(app, p), [cx, cy] = centreOf(app, p, v);
  const o = isFlat(v) ? { around: 270, up: 90 } : orbit(v), a = o.around * Math.PI / 180, x = dx * scale, y = dy * scale / Math.sin(o.up * Math.PI / 180);
  return [cx + Math.sin(a) * x + Math.cos(a) * y, cy - Math.cos(a) * x + Math.sin(a) * y];
}

/** A small north arrow and a scale bar under a plan, at the right end of its frame. North is up the plan. */
export function marks(scale: number, [x, y, w]: Rect, north: boolean, bar: boolean): Op[] {
  const INK = '#35353a', ops: Op[] = [], base = y - 4.5;
  let right = x + w;
  if (bar) {
    // The longest round length that stays within 30 mm.
    const metres = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find(m => m * 1000 / scale <= Math.min(30, w / 3)) ?? 0.1;
    const long = metres * 1000 / scale, label = `${metres} m`, x1 = right - textWidth(label, 2) - 1, x0 = x1 - long;
    ops.push({ t: 'stroke', cmds: rectCmds([x0, base, long, 1.2]), colour: INK, width: 0.13 });
    for (const i of [0, 2]) ops.push({ t: 'fill', cmds: rectCmds([x0 + long * i / 4, base, long / 4, 1.2]), colour: INK });
    ops.push({ t: 'text', at: [x0 - 1, base], text: '0', size: 2, align: 'right', colour: INK }, { t: 'text', at: [x1 + 1, base], text: label, size: 2, colour: INK });
    right = x0 - 6;
  }
  if (north) {
    const cx = right - 4.5, cy = base + 1, r = 2.4;
    ops.push(
      { t: 'stroke', cmds: [['M', cx + r, cy], ['A', cx, cy, r, 0, 2 * Math.PI]], colour: INK, width: 0.13 },
      { t: 'fill', cmds: [['M', cx, cy + r], ['L', cx - 1.1, cy - 1.4], ['L', cx, cy - 0.7], ['Z']], colour: INK },
      { t: 'stroke', cmds: [['M', cx, cy + r], ['L', cx + 1.1, cy - 1.4], ['L', cx, cy - 0.7]], colour: INK, width: 0.13 },
      { t: 'text', at: [cx + r + 0.8, base], text: 'N', size: 2, colour: INK });
  }
  return ops;
}

/** The scale, frame size and centre a view gets when placed: its own scale, or the first smaller one that fits. */
export function defaultFrame(app: App, sheet: SheetRecord, v: ViewRecord): { readonly scale: number; readonly size: readonly [Mm, Mm]; readonly centre: Pt } {
  const [, , aw, ah] = drawingArea(sheet), share = isFlat(v) ? 1 : 0.5;
  if (v.view === '3d') {
    const box = fit3d(app, v, Math.round(aw * share), Math.round(ah * share));
    return { scale: box.scale, size: [box.w, box.h], centre: box.centre };
  }
  let scale = v.scale, e = extent(app, v, scale);
  for (const s of [20, 50, 100, 200, 500, 1000]) {
    if (e.w / scale <= aw * share && e.h / scale <= ah * share) break;
    if (s > scale) e = extent(app, v, scale = s);
  }
  const fit = (mm: number, most: number, empty: number) => Math.round(Math.min(most, mm ? Math.max(30, mm / scale + 10) : empty));
  return { scale, size: [fit(e.w, aw, 120), fit(e.h, ah, 90)], centre: e.centre };
}

/** Elements with a warning or an error that show in a view on these sheets. */
export function problemsOn(app: App, sheets: readonly SheetRecord[]): ElementRecord[] {
  const out = new Map<Id, ElementRecord>();
  for (const p of sheets.flatMap(s => s.placed)) {
    const v = app.store.get(p.view) as ViewRecord | undefined;
    if (!v) continue;
    const s = seen(app, v), scale = scaleOf(app, p), [cx, cy] = centreOf(app, p, v), w = p.size[0] * scale / 2, h = p.size[1] * scale / 2;
    for (const i of s.derive.issues()) {
      const e = i.level === 'note' ? undefined : s.store.element(i.els[0] ?? ''), b = e && visible(app, s, e.id)?.placed.box;
      if (e && b && (v.view !== 'plan' || (e.story === v.story && b[0] < cx + w && b[2] > cx - w && b[1] < cy + h && b[3] > cy - h))) out.set(e.id, e);
    }
  }
  return [...out.values()];
}

/** Everything on a sheet, on white paper. picture: what stands in the frame of a 3D view. */
export function sheetOps(app: App, sheet: SheetRecord, picture: (p: PlacedView, v: ViewRecord) => Op | null): Op[] {
  const scales = new Set<number>(), body: Op[] = [];
  for (const p of sheet.placed) {
    const v = app.store.get(p.view) as ViewRecord | undefined;
    if (!v) continue;
    const scale = scaleOf(app, p), [w, h] = p.size, frame: Rect = [p.at[0], p.at[1], w, h];
    if (v.view !== '3d') scales.add(scale);
    let ops: Op[];
    if (isFlat(v)) {
      const mid: Pt = [p.at[0] + w / 2, p.at[1] + h / 2], centre = centreOf(app, p, v);
      const all = plan(app, v, scale), put = (list: readonly Sheet[]) => planOps(list, styleOf(app, v), scale, centre, mid, frame);
      ops = v.view === 'section' ? [...put(all.slice(0, 1)), ...put(all.slice(1))] : put(all);
      if (v.crop) {
        const [x0, y0, x1, y1] = v.crop;
        ops = [{ t: 'clip', cmds: rectCmds([mid[0] + (x0 - centre[0]) / scale, mid[1] + (y0 - centre[1]) / scale, (x1 - x0) / scale, (y1 - y0) / scale]), ops }];
      }
    } else {
      const image = picture(p, v);
      ops = image ? [image] : [];
    }
    body.push({ t: 'clip', cmds: rectCmds(frame), ops });
    // Both are on until the sheet says otherwise.
    if (isFlat(v)) body.push(...marks(scale, frame, v.view === 'plan' && sheet.title?.north !== false, sheet.title?.scaleBar !== false));
    const name = p.caption ?? v.name;
    if (!name) continue;
    body.push({ t: 'text', at: [p.at[0], p.at[1] - 4.5], text: name, size: 3.2, bold: true, colour: '#161617' });
    if (v.view !== '3d') body.push({ t: 'text', at: [p.at[0] + textWidth(name, 3.2, true) + 3, p.at[1] - 4.5], text: `1:${scale}`, size: 2.5, colour: '#55555b' });
  }
  const scale = scales.size > 1 ? 'As shown' : scales.size ? `1:${[...scales][0]}` : '';
  return [...titleBlock(sheet, titleFields(app.store.project, sheet, scale)), ...body];
}
