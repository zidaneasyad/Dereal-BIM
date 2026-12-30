/** A saved view placed on a sheet, as paint operations in paper mm. Views are live: worked out again after every change. */
import type { App } from '../app-types';
import type { Box, Derived, DeriveApi, ElementRecord, Fade, HatchRecord, Id, LayerComboRecord, LayerRecord, MaterialRecord, DrawStyle, Mm, Orbit, PlacedView, Pt, Region, SheetRecord, Solid, Store, StoryRecord, ViewRecord } from '../contracts';
import { planShadows } from '../core/shadow';
import { inkAt, onWhite, widthAt } from '../draw/fade';
import { prepare, type Cmd, type Look, type Sheet } from '../draw/paths';
import { fillColour, penColour, penOrder, fillOrder, fillPass } from '../draw/style';
import { pictureOf } from '../core/section';
import { styles } from '../library/start';
import { axes, EYE, FOV } from '../view3d/orbit';
import { masterOps, resolveMaster } from './master';
import { drawingArea, rectCmds, textWidth, type Op, type Rect } from './paper';

/** Plan drawing to paper: the plan point `centre` lands on the paper point `mid`. place: another way there, for straight lines only. */
export function planOps(entries: readonly Sheet[], style: DrawStyle, scale: number, centre: Pt, mid: Pt, frame?: Rect, place?: (x: number, y: number) => Pt, viewFade?: Fade): Op[] {
  const X = (x: number) => mid[0] + (x - centre[0]) / scale, Y = (y: number) => mid[1] + (y - centre[1]) / scale;
  const move = (cmds: readonly Cmd[], out: Cmd[] = []) => {
    for (const c of cmds) out.push(
      c[0] === 'Z' ? c
      : c[0] === 'C' ? (place ? ['C', ...place(c[1], c[2]), ...place(c[3], c[4]), ...place(c[5], c[6])] : ['C', X(c[1]), Y(c[2]), X(c[3]), Y(c[4]), X(c[5]), Y(c[6])])
      : place && c[0] !== 'A' ? [c[0], ...place(c[1], c[2])]
      : c[0] === 'A' ? ['A', X(c[1]), Y(c[2]), c[3] / scale, c[4], c[5]]
      : [c[0], X(c[1]), Y(c[2])],
    );
    return out;
  };
  const list = frame ? entries.filter(e => X(e.box[0]) <= frame[0] + frame[2] && X(e.box[2]) >= frame[0] && Y(e.box[1]) <= frame[1] + frame[3] && Y(e.box[3]) >= frame[1]) : entries;
  const ops: Op[] = [], core: Cmd[] = [];
  for (const kind of fillOrder)
    for (const e of list) for (const f of e.fills) if (fillPass(f) === kind && !f.over) {
      const cmds = move(f.cmds);
      const colour = fillColour(f, 'light');
      ops.push({ t: 'fill', cmds, colour });
      // Two solid or single-colour cut layers that touch leave a hair of light between them.
      if (kind === 'cut' && (f.solid || style.poche === 'colour')) ops.push({ t: 'stroke', cmds, colour, width: 0.05, cap: 1 });
      if (kind === 'cut') for (const c of cmds) core.push(c);
    }
  const hatch = style.pens.hatch, fade = viewFade ?? style.fade ?? 'off';
  for (const e of list) for (const h of e.hatches) ops.push({ t: 'stroke', cmds: move(h.cmds), colour: penColour(style, 'hatch', 'light'), width: hatch.width, cap: 1, gap: h.gap / scale });
  for (const role of penOrder) {
    const pen = style.pens[role], colour = penColour(style, role, 'light');
    if (fade === 'off') {
      const cmds: Cmd[] = [];
      for (const e of list) for (const l of e.lines) if (l.pen === role && !l.over) move(l.cmds, cmds);
      if (cmds.length) ops.push({ t: 'stroke', cmds, colour, width: pen.width, dash: pen.dash, cap: 2 });
    } else {
      const byDepth = new Map<number, Cmd[]>();
      for (const e of list) for (const l of e.lines) if (l.pen === role && !l.over) {
        const d = l.depth ?? 0;
        let cmds = byDepth.get(d);
        if (!cmds) byDepth.set(d, cmds = []);
        move(l.cmds, cmds);
      }
      for (const d of [...byDepth.keys()].sort((a, b) => b - a)) {
        ops.push({ t: 'stroke', cmds: byDepth.get(d)!, colour: onWhite(colour, inkAt(fade, d)), width: widthAt(fade, pen.width, d), dash: pen.dash, cap: 2 });
      }
    }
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
  for (const e of list) for (const x of e.texts) {
    if (x.clear) { const w = textWidth(x.text, x.size, x.bold) + x.size * 0.4; ops.push({ t: 'fill', cmds: rectCmds([X(x.at[0]) - w / 2, Y(x.at[1]) - x.size * 0.3, w, x.size * 1.2]), colour: style.colour?.paper ?? '#ffffff' }); }
    ops.push({ t: 'text', at: [X(x.at[0]), Y(x.at[1])], text: x.text, size: x.size, angle: x.angle, align: x.align, bold: x.bold, colour: penColour(style, 'cut', 'light') });
  }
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

/** Collects solids, ground height, and room regions for casting plan shadows in a flat view. */
export function planShadowData(app: App, v: ViewRecord): { readonly solids: readonly Solid[]; readonly groundZ: Mm; readonly rooms: readonly Region[] } {
  const s = seen(app, v);
  const storyRec = s.store.get(v.story) as StoryRecord | undefined;
  const storyZ = storyRec?.level ?? 0;
  const scene = [...s.store.project.records.values()].find(r => r.k === 'scene') as { set?: Record<string, unknown> } | undefined;
  const groundCfg = Number(scene?.set?.['scene.groundLevel'] ?? -300);
  const levels = [...s.store.project.records.values()].filter((r): r is StoryRecord => r.k === 'story').map(r => r.level);
  const isLowest = !levels.length || storyZ <= Math.min(...levels) + 1;
  const groundZ = isLowest ? Math.min(storyZ, groundCfg) : storyZ;
  const solids: Solid[] = [], rooms: Region[] = [];
  for (const e of shapes(s.store)) {
    if (hidden(app, s.store, e) || s.store.element(e.story)) continue;
    if (e.story !== v.story) continue;
    const d = s.derive.of(e.id);
    if (!d) continue;
    if (d.built.offers.volume?.length) solids.push(...d.built.offers.volume);
    if (d.built.offers.room?.region?.length) rooms.push(d.built.offers.room.region);
  }
  return { solids, groundZ, rooms };
}

function shadowSheet(app: App, v: ViewRecord, scale: number, regions: readonly Region[]): Sheet | null {
  const style = styleOf(app, v);
  if (!style.shadow?.on || style.shadow.strength <= 0 || !regions.length) return null;
  const look: Look = { scale, style, hatchOf: () => ({ id: 'none' }) };
  return prepare(regions.map(region => ({ t: 'fill' as const, fill: 'surface' as const, mat: '', shadow: true as const, region })), look);
}

/** Drawn in lines: a plan, a section or an elevation. Everything else is a picture. */
export const isFlat = (v: Pick<ViewRecord, 'view'>) => v.view === 'plan' || v.view === 'section';
/** Of a section the first one is its picture; what was drawn in it lies on top. */
function plan(app: App, v: ViewRecord, scale: number): readonly Sheet[] {
  const s = seen(app, v);
  let entries = s.plans.get(scale);
  if (entries) return entries;
  const st = styleOf(app, v);
  const look: Look = {
    scale, style: st, fade: v.fade ?? st.fade ?? 'off',
    hatchOf(mat) {
      if (mat.startsWith('h-')) return { id: mat as `h-${string}`, record: s.store.get(mat) as HatchRecord | undefined };
      const id = (s.store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
      return { id, record: id.startsWith('h-') ? s.store.get(id) as HatchRecord | undefined : undefined };
    },
    surfaceOf(mat) {
      const m = s.store.get(mat) as MaterialRecord | undefined;
      if (!m?.surface || m.surface === 'none') return null;
      return { id: m.surface, record: m.surface.startsWith('h-') ? s.store.get(m.surface) as HatchRecord | undefined : undefined, size: m.surfaceSize, dir: m.surfaceDir };
    },
    matColourOf: mat => (s.store.get(mat) as MaterialRecord | undefined)?.colour ?? '#d89b56',
  };
  entries = shapes(s.store).flatMap(e => {
    if (hidden(app, s.store, e)) return [];
    if (v.view === 'plan' && v.roomLabels === false && app.host.modules.get(e.k)?.offers.includes('room')) return [];
    const elLook: Look = { ...look, elId: e.id, elKind: e.k };
    if (e.story === (v.view === 'section' ? v.section : v.story)) {
      const d = s.derive.of(e.id);
      return d ? [prepare(d.plans.flatMap(p => p.items), elLook)] : [];
    }
    if (v.view === 'plan' && s.derive.planOn) {
      const raw = s.derive.planOn(e.id, v.story), items = v.showAbove === false ? raw.filter(i => i.t !== 'line' || i.pen !== 'above') : raw;
      return items.length ? [prepare(items, elLook)] : [];
    }
    return [];
  });
  if (v.view === 'section') { const p = pictureOf(s.store, s.derive, app.host, v.section ?? '', { roomLabels: v.roomLabels, labelAt: v.labelAt, scale, shadow: st.shadow }); entries = p ? [prepare(p.items, look), ...entries] : []; }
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

/** Projects one 3D point with the exact same perspective camera as view3d/cameras.ts (FOV=40). */
export function perspectiveProject(pt: readonly [number, number, number], centre: Pt, far: number, o: Orbit, centreZ: Mm = EYE): {
  readonly u: number;
  readonly v: number;
  readonly depth: number;
} {
  const { r, up, back } = axes(o);
  const dx = pt[0] - centre[0], dy = pt[1] - centre[1], dz = pt[2] - centreZ;
  const cx = r[0] * dx + r[1] * dy + r[2] * dz;
  const cy = up[0] * dx + up[1] * dy + up[2] * dz;
  const cb = back[0] * dx + back[1] * dy + back[2] * dz;
  const depth = far - cb;
  return { u: cx / depth, v: cy / depth, depth };
}

export interface PerspectiveFit {
  readonly centre: Pt;
  readonly centreZ: Mm;
  readonly far: number;
  readonly scale: number;
  readonly w: Mm;
  readonly h: Mm;
  readonly aspect: number;
}

/**
 * Fits 3D boxes into a paper frame of `size` mm with `margin` mm free all round,
 * using the exact perspective camera (same distance and FOV as view3d/cameras.ts), at any angle -88°..88°.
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

  const { r, up, back } = axes(o);
  let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, y, z] of pts) {
    const sr = r[0] * x + r[1] * y + r[2] * z, su = up[0] * x + up[1] * y + up[2] * z, sb = back[0] * x + back[1] * y + back[2] * z;
    if (sr < r0) r0 = sr; if (sr > r1) r1 = sr;
    if (su < u0) u0 = su; if (su > u1) u1 = su;
    if (sb < b0) b0 = sb; if (sb > b1) b1 = sb;
  }
  const mr = (r0 + r1) / 2, mu = (u0 + u1) / 2, mb = (b0 + b1) / 2;
  let cx0 = r[0] * mr + up[0] * mu + back[0] * mb;
  let cy0 = r[1] * mr + up[1] * mu + back[1] * mb;
  let cz0 = r[2] * mr + up[2] * mu + back[2] * mb;

  const [fw, fh] = size;
  const m = Math.min(margin, fw * 0.25, fh * 0.25);
  const targetU = 2 * TAN_HALF * Math.max(10, fw - 2 * m) / fh;
  const targetV = 2 * TAN_HALF * Math.max(10, fh - 2 * m) / fh;
  const span0 = Math.max(1000, r1 - r0, u1 - u0);

  const measure = (c0: number, c1: number, c2: number, dist: number) => {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    let du0 = 1, du1 = 1, dv0 = 1, dv1 = 1;
    for (const [x, y, z] of pts) {
      const dx = x - c0, dy = y - c1, dz = z - c2;
      const cx = r[0] * dx + r[1] * dy + r[2] * dz;
      const cy = up[0] * dx + up[1] * dy + up[2] * dz;
      const cb = back[0] * dx + back[1] * dy + back[2] * dz;
      const depth = dist - cb;
      if (depth <= Math.max(10, dist / 38)) return null;
      const u = cx / depth, v = cy / depth;
      if (u < minU) { minU = u; du0 = depth; }
      if (u > maxU) { maxU = u; du1 = depth; }
      if (v < minV) { minV = v; dv0 = depth; }
      if (v > maxV) { maxV = v; dv1 = depth; }
    }
    return { u0: minU, u1: maxU, v0: minV, v1: maxV, du0, du1, dv0, dv1, uSpan: maxU - minU, vSpan: maxV - minV, uMid: (minU + maxU) / 2, vMid: (minV + maxV) / 2 };
  };

  const solveFar = (c0: number, c1: number, c2: number) => {
    let maxCb = -Infinity;
    for (const [x, y, z] of pts) {
      const cb = back[0] * (x - c0) + back[1] * (y - c1) + back[2] * (z - c2);
      if (cb > maxCb) maxCb = cb;
    }
    let lo = Math.max(100, maxCb * 1.03 + 100);
    let hi = Math.max(lo * 2, maxCb + span0 / TAN_HALF);
    for (let i = 0; i < 20; i++) {
      const q = measure(c0, c1, c2, hi);
      if (q && q.uSpan <= targetU && q.vSpan <= targetV) break;
      hi *= 2;
    }
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      const q = measure(c0, c1, c2, mid);
      if (q && q.uSpan <= targetU && q.vSpan <= targetV) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  let far = solveFar(cx0, cy0, cz0);
  for (let i = 0; i < 16; i++) {
    const q = measure(cx0, cy0, cz0, far);
    if (!q) { far = solveFar(cx0, cy0, cz0); continue; }
    if (Math.abs(q.uMid) < 1e-4 && Math.abs(q.vMid) < 1e-4) break;
    // Moving along right and up is orthogonal to back, so every corner's depth stays invariant at every angle including 0°.
    const dr = (q.u0 + q.u1) / (1 / q.du0 + 1 / q.du1);
    const du = (q.v0 + q.v1) / (1 / q.dv0 + 1 / q.dv1);
    cx0 += r[0] * dr + up[0] * du;
    cy0 += r[1] * dr + up[1] * du;
    cz0 += r[2] * dr + up[2] * du;
    far = solveFar(cx0, cy0, cz0);
  }

  // Above the horizon, sliding the target along the sight ray to z = EYE keeps the exact same camera position and image,
  // so legacy views or callers without centreZ match identically. At horizon and below ground, keep the 3D centreZ.
  if (o.up > 3) {
    const s = far + (cz0 - EYE) / back[2];
    if (s > 100 && s < far * 3) {
      const t = far - s;
      cx0 += t * back[0];
      cy0 += t * back[1];
      cz0 = EYE;
      far = s;
    }
  }

  const final = measure(cx0, cy0, cz0, far)!;
  const rawScale = (2 * TAN_HALF * far) / fh;
  const scale = Math.max(1, Math.ceil(rawScale * 10) / 10);
  const actualFar = (fh * scale) / (2 * TAN_HALF);
  const actual = measure(cx0, cy0, cz0, actualFar) ?? final;
  return {
    centre: [Math.round(cx0 * 10) / 10, Math.round(cy0 * 10) / 10],
    centreZ: Math.round(cz0 * 10) / 10,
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
  readonly centreZ?: Mm;
} {
  const capW = Math.max(24, Math.floor(maxW)), capH = Math.max(24, Math.floor(maxH));
  const boxes = boxes3d(app, v);
  const o = orbit(v);
  if (!boxes.length) {
    let w = capW, h = Math.round(w * 3 / 4);
    if (h > capH) { h = capH; w = Math.round(h * 4 / 3); }
    return { w: Math.max(24, Math.min(capW, w)), h: Math.max(24, Math.min(capH, h)), scale: v.scale, centre: v.centre, ...(v.centreZ !== undefined && { centreZ: v.centreZ }) };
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
  return { w, h, scale: fit.scale, centre: fit.centre, centreZ: fit.centreZ };
}

/** What there is to see, in model mm: its middle and how wide and high it looks. */
export function extent(app: App, v: ViewRecord, scale = v.scale): { readonly centre: Pt; readonly centreZ?: Mm; readonly w: Mm; readonly h: Mm } {
  if (v.view === '3d') {
    const fit = perspectiveFit(boxes3d(app, v), orbit(v), [140, 105], PERSPECTIVE_MARGIN);
    return fit ? { centre: fit.centre, centreZ: fit.centreZ, w: fit.w, h: fit.h } : { centre: v.centre, ...(v.centreZ !== undefined && { centreZ: v.centreZ }), w: 0, h: 0 };
  }
  let boxes: (readonly [Box, number, number])[];
  if (isFlat(v)) boxes = v.crop ? [[v.crop, 0, 0]] : plan(app, v, scale).map(e => [e.box, 0, 0]);
  else boxes = boxes3d(app, v);
  const flat = isFlat(v), { r, up, back } = axes(flat ? { around: 270, up: 90 } : orbit(v));
  let r0 = Infinity, u0 = Infinity, b0 = Infinity, r1 = -Infinity, u1 = -Infinity, b1 = -Infinity;
  for (const [b, z0, z1] of boxes) if (b.every(Number.isFinite) && b[0] <= b[2]) for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of flat ? [0] : [z0, z1]) {
    const sr = r[0] * x + r[1] * y + r[2] * z, su = up[0] * x + up[1] * y + up[2] * z, sb = back[0] * x + back[1] * y + back[2] * z;
    if (sr < r0) r0 = sr; if (sr > r1) r1 = sr;
    if (su < u0) u0 = su; if (su > u1) u1 = su;
    if (sb < b0) b0 = sb; if (sb > b1) b1 = sb;
  }
  if (r0 > r1) return { centre: v.centre, ...(!flat && v.centreZ !== undefined && { centreZ: v.centreZ }), w: 0, h: 0 };
  const mr = (r0 + r1) / 2, mu = (u0 + u1) / 2, mb = (b0 + b1) / 2;
  const cx = r[0] * mr + up[0] * mu + back[0] * mb, cy = r[1] * mr + up[1] * mu + back[1] * mb, cz = r[2] * mr + up[2] * mu + back[2] * mb;
  return { centre: [cx, cy], ...(!flat && { centreZ: cz }), w: r1 - r0, h: u1 - u0 };
}

export const scaleOf = (app: App, p: PlacedView) => p.scale ?? (app.store.get(p.view) as ViewRecord | undefined)?.scale ?? 100;

/** The plan point in the middle of a frame. */
export function centreOf(app: App, p: PlacedView, v: ViewRecord): Pt {
  if (p.centre) return p.centre;
  if (v.view === '3d') return fit3dFrame(app, v, p.size)?.centre ?? v.centre;
  return extent(app, v, scaleOf(app, p)).centre;
}

/** The height of the 3D/isometric turning point in a frame (undefined for flat views). */
export function centreZOf(app: App, p: PlacedView, v: ViewRecord): Mm | undefined {
  if (isFlat(v)) return undefined;
  if (p.centreZ !== undefined) return p.centreZ;
  if (p.centre) return v.centreZ ?? EYE;
  if (v.view === '3d') return fit3dFrame(app, v, p.size)?.centreZ ?? v.centreZ ?? EYE;
  return extent(app, v, scaleOf(app, p)).centreZ ?? v.centreZ ?? EYE;
}

/** The centre (and centreZ for 3D/iso) after the drawing was slid by dx, dy paper mm inside its frame. */
export function panned(app: App, p: PlacedView, v: ViewRecord, dx: Mm, dy: Mm): { readonly centre: Pt; readonly centreZ?: Mm } {
  const scale = scaleOf(app, p), [cx, cy] = centreOf(app, p, v), flat = isFlat(v);
  if (flat) return { centre: [cx - dx * scale, cy - dy * scale] };
  const cz = centreZOf(app, p, v) ?? EYE, { r, up } = axes(orbit(v)), x = -dx * scale, y = -dy * scale;
  return {
    centre: [cx + r[0] * x + up[0] * y, cy + r[1] * x + up[1] * y],
    centreZ: cz + r[2] * x + up[2] * y,
  };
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
export function defaultFrame(app: App, sheet: SheetRecord, v: ViewRecord): { readonly scale: number; readonly size: readonly [Mm, Mm]; readonly centre: Pt; readonly centreZ?: Mm } {
  const [, , aw, ah] = drawingArea(sheet, app.store.project), share = isFlat(v) ? 1 : 0.5;
  if (v.view === '3d') {
    const box = fit3d(app, v, Math.round(aw * share), Math.round(ah * share));
    return { scale: box.scale, size: [box.w, box.h], centre: box.centre, ...(box.centreZ !== undefined && { centreZ: box.centreZ }) };
  }
  let scale = v.scale, e = extent(app, v, scale);
  for (const s of [20, 50, 100, 200, 500, 1000]) {
    if (e.w / scale <= aw * share && e.h / scale <= ah * share) break;
    if (s > scale) e = extent(app, v, scale = s);
  }
  const fit = (mm: number, most: number, empty: number) => Math.round(Math.min(most, mm ? Math.max(30, mm / scale + 10) : empty));
  return { scale, size: [fit(e.w, aw, 120), fit(e.h, ah, 90)], centre: e.centre, ...(e.centreZ !== undefined && { centreZ: e.centreZ }) };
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

/** Everything on a sheet, on white paper. picture: vector ops (or logo) for a non-flat view frame. */
export function sheetOps(
  app: App,
  sheet: SheetRecord,
  picture: (p: PlacedView, v: ViewRecord) => Op | readonly Op[] | null,
  logoImage?: (logo: import('../contracts').MasterLogo) => ImageBitmap | HTMLImageElement | undefined,
  planShadowRegions?: (p: PlacedView, v: ViewRecord) => readonly Region[] | null,
): Op[] {
  const scales = new Set<number>(), body: Op[] = [];
  for (const p of sheet.placed) {
    const v = app.store.get(p.view) as ViewRecord | undefined;
    if (!v) continue;
    const scale = scaleOf(app, p), [w, h] = p.size, frame: Rect = [p.at[0], p.at[1], w, h];
    if (v.view !== '3d') scales.add(scale);
    let ops: Op[];
    const mid: Pt = [p.at[0] + w / 2, p.at[1] + h / 2];
    if (isFlat(v)) {
      const centre = centreOf(app, p, v), st = styleOf(app, v);
      let all = plan(app, v, scale);
      if (v.view === 'plan' && st.shadow?.on && st.shadow.strength > 0) {
        const provided = planShadowRegions?.(p, v);
        const regs = provided !== undefined && provided !== null ? provided : (() => {
          const data = planShadowData(app, v);
          return planShadows(data.solids, data.groundZ, st.shadow!, data.rooms);
        })();
        const shSheet = shadowSheet(app, v, scale, regs);
        if (shSheet) all = [shSheet, ...all];
      }
      const put = (list: readonly Sheet[]) => planOps(list, st, scale, centre, mid, frame, undefined, v.fade ?? st.fade ?? 'off');
      ops = v.view === 'section' ? [...put(all.slice(0, 1)), ...put(all.slice(1))] : put(all);
      if (v.crop) {
        const [x0, y0, x1, y1] = v.crop;
        ops = [{ t: 'clip', cmds: rectCmds([mid[0] + (x0 - centre[0]) / scale, mid[1] + (y0 - centre[1]) / scale, (x1 - x0) / scale, (y1 - y0) / scale]), ops }];
      }
    } else {
      const raw = picture(p, v);
      ops = raw ? (Array.isArray(raw) ? [...raw] : [raw as Op]) : [];
      // Render any 2D annotations (dimensions, texts, lines) stored on this saved 3D/iso view.
      // They count from the centre of the saved view; the frame may look at another place.
      const { r, up } = axes(orbit(v)), c = centreOf(app, p, v), by = [c[0] - v.centre[0], c[1] - v.centre[1], (centreZOf(app, p, v) ?? EYE) - (v.centreZ ?? EYE)] as const;
      const from: Pt = v.view === 'iso' ? [by[0] * r[0] + by[1] * r[1] + by[2] * r[2], by[0] * up[0] + by[1] * up[1] + by[2] * up[2]] : [0, 0];
      const s = seen(app, v), notes = shapes(s.store).filter(e => e.story === v.id && !hidden(app, s.store, e));
      if (notes.length) {
        const look: Look = {
          scale, style: styleOf(app, v),
          hatchOf(mat) {
            if (mat.startsWith('h-')) return { id: mat as `h-${string}`, record: s.store.get(mat) as HatchRecord | undefined };
            const id = (s.store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
            return { id, record: id.startsWith('h-') ? s.store.get(id) as HatchRecord | undefined : undefined };
          },
          surfaceOf(mat) {
            const m = s.store.get(mat) as MaterialRecord | undefined;
            if (!m?.surface || m.surface === 'none') return null;
            return { id: m.surface, record: m.surface.startsWith('h-') ? s.store.get(m.surface) as HatchRecord | undefined : undefined, size: m.surfaceSize, dir: m.surfaceDir };
          },
        };
        const sheets = notes.flatMap(e => { const d = s.derive.of(e.id); return d ? [prepare(d.plans.flatMap(pl => pl.items), look)] : []; });
        ops.push(...planOps(sheets, styleOf(app, v), scale, from, mid, frame));
      }
    }
    const vStyle = styleOf(app, v);
    if (vStyle.colour?.paper) ops = [{ t: 'fill', cmds: rectCmds(frame), colour: vStyle.colour.paper }, ...ops];
    body.push({ t: 'clip', cmds: rectCmds(frame), ops });
    // Scale bar on plan, section and isometric; north arrow on plan only; nothing on perspective.
    if (v.view !== '3d') body.push(...marks(scale, frame, v.view === 'plan' && sheet.title?.north !== false, sheet.title?.scaleBar !== false));
    const name = p.caption ?? v.name;
    if (!name) continue;
    body.push({ t: 'text', at: [p.at[0], p.at[1] - 4.5], text: name, size: 3.2, bold: true, colour: '#161617' });
    if (v.view !== '3d') body.push({ t: 'text', at: [p.at[0] + textWidth(name, 3.2, true) + 3, p.at[1] - 4.5], text: `1:${scale}`, size: 2.5, colour: '#55555b' });
  }
  const scale = scales.size > 1 ? 'As shown' : scales.size ? `1:${[...scales][0]}` : '';
  return [...masterOps(app.store.project, resolveMaster(app.store.project, sheet), sheet, scale, { style: app.style.value, modules: app.host.modules, ...(logoImage && { logoImage }) }), ...body];
}
