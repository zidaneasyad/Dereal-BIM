/** Working in 3D and isometric: what is under the pointer, heights, the live picture and what is drawn over it. Comes with the 3D part, after the plan is on screen. */
import { effect, untracked } from '@preact/signals';
import type { Attached, Box, CommandCall, DeriveApi, Derived, ElementRecord, Grip, HatchRecord, Id, LayerRecord, MaterialRecord, Mm, Piece, Pt, SceneLook, StoryRecord, ToolSpec } from '../contracts';
import { heightsOf } from '../core/edit/height';
import { attachedFor, followersOf, spotOf } from '../core/edit/stretch';
import { gap, valueOf } from '../core/edit/transform';
import { band } from '../core/geo/band';
import { whole as wholeGroup } from '../core/group';
import { GROUND, planesOf } from '../core/slice';
import { footOn, sidesOf } from '../core/tool/grip';
import { marksAround, pullMany, snapHeight, type HeightMark, type Pull } from '../core/tool/heights';
import { distTo } from '../core/tool/hit';
import { snap } from '../core/tool/snap';
import { marker, node, plusBadge, setSectionHeightGuide } from '../draw/canvas';
import { merged } from '../draw/paths';
import { palettes } from '../draw/style';
import { isKept, isOccluded3d, onPlane, onUpright, paintCut, pickAt, preview, scene, setDatums, snapSolid, toScreen, type Hit3, type P3, type Snap3 } from '../view3d/index';
import { angles, axes } from '../view3d/orbit';
export { groundAt, nextCorner, orbit, pan, turnTo, zoomAt } from '../view3d/orbit';
import { endCut, inHand, lightCut, paintFrames, resting, type CutGrip } from './cuts';
export * from './cuts';
import { extras, type Action } from './palette';
import { measureUi } from './later';
import { hoverAgain, model, mouse } from './stage';
import { app, call, cutChosen, cutting, inPlan, labelOf, live, onSheet, palette, rev, say, session, setting, show, size, toolId } from './state';
import { itemOf, syringePreview } from './tools';

export const visibleBoxes = (ids?: readonly Id[]): (readonly [Box, number, number])[] => {
  const boxes: (readonly [Box, number, number])[] = [];
  for (const e of elements()) {
    if (ids?.length && !ids.includes(e.id)) continue;
    const p = (ids?.length ? app.derive.of(e.id) : visible(e.id))?.placed;
    if (p && p.box.every(Number.isFinite)) boxes.push([p.box, p.z[0], p.z[1]]);
  }
  return boxes;
};
const middle3 = (boxes: readonly (readonly [Box, number, number])[]): P3 | null => {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const [b, lo, hi] of boxes) {
    if (b[0] < x0) x0 = b[0]; if (b[1] < y0) y0 = b[1]; if (lo < z0) z0 = lo;
    if (b[2] > x1) x1 = b[2]; if (b[3] > y1) y1 = b[3]; if (hi > z1) z1 = hi;
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
};
/** Turning point in 3D/Iso: selection middle, else pointer hit, else visible model middle, else current target. */
export function pivot3d(hit?: P3 | null): P3 {
  const chosen = session.selection.value, v = session.view.value;
  return (chosen.length ? middle3(visibleBoxes(chosen)) : null) ?? hit ?? middle3(visibleBoxes()) ?? [v.centre[0], v.centre[1], v.centreZ ?? 1200];
}
export function fitView(room: readonly [number, number, number, number], min: number): { readonly mmPerPixel: number; readonly centre: Pt; readonly centreZ: Mm } {
  const v = session.view.value, [w, h] = size.value, chosen = session.selection.value;
  const boxes = visibleBoxes(chosen.length ? chosen : undefined);
  if (!boxes.length) boxes.push([[0, 0, 12000, 9000], 0, 0]);
  const { r, up, back } = axes(angles(v));
  let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [b, z0, z1] of boxes) for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [z0, z1]) {
    const sr = r[0] * x + r[1] * y + r[2] * z, su = up[0] * x + up[1] * y + up[2] * z, sb = back[0] * x + back[1] * y + back[2] * z;
    if (sr < r0) r0 = sr; if (sr > r1) r1 = sr;
    if (su < u0) u0 = su; if (su > u1) u1 = su;
    if (sb < b0) b0 = sb; if (sb > b1) b1 = sb;
  }
  const m = Math.max(min, Math.min(1500, Math.max((r1 - r0) / (room[2] - room[0]), (u1 - u0) / (room[3] - room[1])) * (v.name === '3d' ? 1.2 : 1.06)));
  const mr = (r0 + r1) / 2 - ((room[0] + room[2]) / 2 - w / 2) * m;
  const mu = (u0 + u1) / 2 - (h / 2 - (room[1] + room[3]) / 2) * m;
  const mb = (b0 + b1) / 2;
  return {
    mmPerPixel: m,
    centre: [r[0] * mr + up[0] * mu + back[0] * mb, r[1] * mr + up[1] * mu + back[1] * mb],
    centreZ: r[2] * mr + up[2] * mu + back[2] * mb,
  };
}

const NEAR = 8, HEIGHT = 'edit.height';
const at3 = (p: Pt, z: Mm): P3 => [p[0], p[1], z];
/** Pixels between two places. */
const px = (a: P3, b: P3) => { const p = toScreen(a), q = toScreen(b); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : Infinity; };
const storyLevel = (id?: Id) => (app.store.get(id ?? session.view.value.story) as StoryRecord | undefined)?.level ?? 0;
const story = () => storyLevel();
const inRange3d = (e: ElementRecord): boolean => {
  const v = session.view.value;
  if (v.stories3d !== 'up-to' || app.store.element(e.story)) return false;
  return storyLevel(e.story) <= storyLevel(v.story);
};
export const visible = (id: Id): Derived | null => {
  const e = app.store.element(id), l = e && app.store.get(e.layer ?? app.host.modules.get(e.k)?.defaultLayer ?? '') as LayerRecord | undefined;
  const okStory = e && (session.view.value.stories3d === 'up-to' ? inRange3d(e) : !app.store.element(e.story));
  return e && okStory && !l?.hidden ? app.derive.of(id) : null;
};
export const elements = () => [...app.store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r);
const risers = (el: Pick<ElementRecord, 'k'>) => app.host.modules.get(el.k)?.settings.filter((d) => d.rises) ?? [];

// ───────────── nodes, sides and faces

interface Node3 { /** Only for the middle of a side. */ readonly line?: Piece; readonly part: string; readonly at: Pt; readonly z: readonly Mm[] }
const known = new WeakMap<Derived, readonly Node3[]>();
/** Every node with the heights it stands at: its own, or the bottom and the top. */
function nodesOf(id: Id): readonly Node3[] {
  const el = app.store.element(id), d = el && visible(id), old = d && known.get(d);
  if (old) return old;
  if (!el || !d?.built.offers.volume || (el.shape.base === 'point' && !app.host.modules.get(el.k)?.pull) || el.shape.base === 'hole') return [];
  const own = heightsOf(model(), el), path = el.shape.base === 'path' ? el.shape : null, low = d.placed.offers.axis?.z, top = el.edges?.top;
  const nodes = d.built.handles.filter((h) => h.kind === 'end' || h.kind === 'corner' || (h.kind === 'edge' && h.z !== undefined)).map((h): Node3 => {
    if (h.z !== undefined) { const line = h.kind === 'edge' && d.built.parts.find((x) => x.name === h.name)?.at; return { part: h.name, at: h.at, z: [h.z], ...(line && 'turn' in line && { line }) }; }
    const spot = spotOf(el, h.name), i = spot?.at === 'end' ? spot.i && path!.pts.length - 1 : spot?.at === 'corner' ? spot.i : 0;
    return { part: h.name, at: h.at, z: own ? [own[i]!] : [path && low?.[i] !== undefined ? low[i]! : d.placed.z[0], path?.pts.length === 2 && top && 'slope' in top ? story() + top.slope[i as 0 | 1] : d.placed.z[1]] };
  });
  known.set(d, nodes);
  return nodes;
}
/** The heights at which a node is shown. In something thin the top one is enough. */
const shownAt = (n: Node3) => (n.z.length > 1 && px(at3(n.at, n.z[0]!), at3(n.at, n.z[1]!)) < 18 ? [n.z[1]!] : n.z).filter((z) => isKept(at3(n.at, z)));
/** Bottom and top of an upright face at this place. */
function reach(el: ElementRecord, d: Derived, p: Pt): readonly [Mm, Mm] {
  const [a, b] = nodesOf(el.id);
  if (el.shape.base !== 'path' || el.shape.pts.length > 2 || a?.z.length !== 2 || b?.z.length !== 2) return d.placed.z;
  const f = Math.max(0, Math.min(1, gap(a.at, p) / (gap(a.at, b.at) || 1)));
  return [a.z[0]! + (b.z[0]! - a.z[0]!) * f, a.z[1]! + (b.z[1]! - a.z[1]!) * f];
}
function gripOn({ id, at: [ax, ay, az], normal, side, cut }: Hit3): Grip {
  const el = app.store.element(id)!, d = app.derive.of(id)!, p: Pt = [ax, ay], here = at3(p, az), can = risers(el).length > 0, own = { id, at: p, by: p, z: az };
  // The face of a cut is no side of the element.
  if (cut) return { ...own, what: 'body' };
  if (can && side !== 'upright') return { ...own, what: side === 'top' ? 'top' : 'base' };
  if (can) {
    const [low, high] = reach(el, d, p), up = px(here, at3(p, high)), down = px(here, at3(p, low)), zone = Math.min(NEAR, (up + down) * 0.3);
    if (up <= zone) return { ...own, what: 'top', z: high };
    if (down <= zone) return { ...own, what: 'base', z: low };
  }
  const { base } = el.shape, [s, other] = sidesOf(model(), el, d).map((x) => ({ ...x, d: distTo(x.line, p) })).sort((a, b) => a.d - b.d);
  if (base === 'hole') {
    const foot = s && footOn(s.line, p);
    if (s && other && px(here, at3(foot!, az)) <= Math.min(NEAR, 0.3 * px(at3(foot!, az), at3(footOn(other.line, p), az)))) return { ...own, what: 'side', part: s.part, at: foot!, line: s.line };
    return { ...own, what: 'body', part: 'middle', at: d.built.handles.find((h) => h.name === 'middle')?.at ?? p };
  }
  if (!s || side !== 'upright') return { ...own, what: 'body' };
  const foot = footOn(s.line, p), way = band.directionAt(s.line, band.st(s.line, foot)[0]);
  // The short face at the end of a wall or beam means that end.
  if (base === 'path' && Math.abs(way[0] * normal[0] + way[1] * normal[1]) > 0.7) {
    const end = d.built.handles.filter((h) => h.kind === 'end').reduce((a, b) => (gap(b.at, p) < gap(a.at, p) ? b : a));
    return { ...own, what: 'node', part: end.name, at: end.at };
  }
  return { ...own, what: 'side', part: s.part, at: foot, line: s.line };
}
/** What a click here does, as in the plan. A node shows through everything, so it can be taken through everything. */
export function over(x: number, y: number, shift: boolean): { readonly grip?: Grip; readonly other?: Id } {
  const now = session.selection.value, free = shift || !now.length;
  let best: Grip | null = null, far = NEAR + 1;
  if (!free && now.length <= 50) for (const id of now) for (const n of nodesOf(id)) for (const z of shownAt(n)) {
    const s = toScreen(at3(n.at, z)), d = s ? Math.hypot(s[0] - x, s[1] - y) : Infinity;
    if (d < far) { far = d; best = { id, what: n.line ? 'side' : 'node', ...(n.line && { line: n.line }), part: n.part, at: n.at, by: onPlane(x, y, z) ?? n.at, z }; }
  }
  if (best) return { grip: best };
  const h = pickAt(x, y);
  if (!h) return {};
  if (!free && now.includes(h.id)) return { grip: gripOn(h) };
  return free || session.suspended.value ? { other: h.id } : {};
}
/** Exact 3D surface point under the pointer, for orbiting around what I point at. */
export const hitPoint = (x: number, y: number): P3 | null => pickAt(x, y)?.at ?? null;

// ───────────── where the pointer is, for a running tool

/** The upright face under the pointer that can hold an opening. Worked out from the faces, so an opening that is being placed isn't in its own way. */
function onHost(x: number, y: number): Pt | null {
  let best: Pt | null = null, high = -Infinity;
  for (const el of elements()) {
    const d = el.story === session.view.value.story ? visible(el.id) : null, faces = d?.placed.offers.hosting && d.built.offers.faces;
    for (const f of faces || []) {
      const a = onPlane(x, y, f.z[0]), b = onPlane(x, y, f.z[1]);
      if (!a || !b || gap(a, b) < 1) continue;
      for (const p of band.meet({ a, b, turn: 0 }, f.line, false)) {
        const z = f.z[0] + (f.z[1] - f.z[0]) * gap(a, p) / gap(a, b);
        if (z > high) { best = p; high = z; }
      }
    }
  }
  return best;
}
/** The level a new element will have, so it is drawn where it will be. */
function drawnAt(kind: string): Mm {
  const def = app.host.modules.get(kind)?.base === 'hole' ? undefined : risers({ k: kind }).find((d) => d.group === 'position');
  return story() + (def ? valueOf(app.store, { k: kind, set: session.picked.value?.set ?? {} } as ElementRecord, def) as number : 0);
}
/** The level plane of the running tool, and where the pointer meets it. fixed: the first click has settled it. */
let plane = 0, fixed = false, last: Pt | null = null;
export const settle = () => { fixed = true; };
let lastZ3 = 0, snap3d: Snap3 | null = null;
function snapCorner3d(x: number, y: number): { readonly p: Pt; readonly z: Mm } | null {
  let best: { p: Pt; z: Mm; d: number } | null = null;
  if (session.snapOn.value) for (const el of elements()) for (const n of nodesOf(el.id)) for (const z of shownAt(n)) {
    const s = toScreen(at3(n.at, z));
    if (!s) continue;
    const d = Math.hypot(s[0] - x, s[1] - y);
    if (d <= 12 && (!best || d < best.d)) best = { p: n.at, z, d };
  }
  return best ? { p: best.p, z: best.z } : null;
}
const centresOf = (skip?: Id | ReadonlySet<Id>) => {
  const out: { p: P3; id: Id }[] = [];
  const skipOne = typeof skip === 'string' ? skip : undefined;
  const skipSet = skip && typeof skip !== 'string' ? skip : undefined;
  for (const el of elements()) {
    if (el.shape.base !== 'point' || el.id === skipOne || skipSet?.has(el.id)) continue;
    const d = visible(el.id);
    if (!d?.built.offers.volume) continue;
    const [x0, y0, x1, y1] = d.placed.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    out.push({ p: [cx, cy, d.placed.z[0]], id: el.id }, { p: [cx, cy, d.placed.z[1]], id: el.id });
  }
  return out;
};
const skipFor = (state: ReturnType<() => typeof app.tools.state.value>, g: Grip | null): Id | ReadonlySet<Id> | undefined => {
  if (state.copying) return undefined;
  if (g) return g.id;
  const spec = app.toolSpecs.find((s) => s.id === state.tool);
  if (!spec || !['edit.move', 'edit.rotate', 'edit.mirror'].includes(spec.command)) return undefined;
  if (spec.steps.slice(state.step + 1).some((s) => s.ask === 'point')) return undefined;
  const sel = session.selection.value;
  return sel.length ? new Set(sel) : undefined;
};
/** The pointer for the running tool. Null on the sky. */
export function aim(x: number, y: number): { readonly p: Pt; readonly value?: number; readonly caught?: Snap3['kind']; readonly z?: Mm } | null {
  const state = app.tools.state.value, item = itemOf(state.tool), step = item?.specs.find((s) => s.id === state.tool)?.steps[state.step], g = palette.value?.grip;
  if (state.tool === 'measure') {
    const h = pickAt(x, y);
    const s3 = session.snapOn.value ? snapSolid(x, y, { hit: h, centres: centresOf() }) : null;
    const fallback = !s3 && !h ? snapCorner3d(x, y) : null;
    snap3d = s3;
    const baseZ = measureUi.value?.lastMarkZ() ?? story();
    plane = s3 ? s3.p[2] : h ? h.at[2] : fallback ? fallback.z : baseZ;
    lastZ3 = plane;
    last = s3 ? [s3.p[0], s3.p[1]] : h ? [h.at[0], h.at[1]] : fallback ? fallback.p : onPlane(x, y, plane);
    measureUi.value?.setHoverZ(plane);
    return last && { p: last };
  }
  if (state.tool === HEIGHT) return rising && { p: snap3d ? [snap3d.p[0], snap3d.p[1]] : rising.through, value: climb(x, y, rising), ...(snap3d && { caught: snap3d.kind, z: snap3d.p[2] }) };
  const hole = g && app.store.element(g.id)?.shape.base === 'hole';
  if (step?.ask === 'point' && (step.only || hole)) { plane = story(); last = onHost(x, y) ?? onPlane(x, y, plane); }
  else if (step?.ask === 'element' || step?.ask === 'part' || (!g && !item?.draws && !fixed)) {
    const h = pickAt(x, y);
    plane = h && step?.ask === 'point' ? h.at[2] : story();
    last = h ? [h.at[0], h.at[1]] : onPlane(x, y, plane);
  } else {
    if (g) plane = g.z ?? 0;
    else if (item?.draws) plane = drawnAt(item.id);
    last = onPlane(x, y, plane);
  }
  // Any corner, middle, centre, crossing or edge I point at counts, however high it stands.
  const skip = skipFor(state, g ?? null);
  snap3d = step?.ask === 'point' && !step.only && !hole && session.snapOn.value ? snapSolid(x, y, { skip, centres: centresOf(skip) }) : null;
  if (!snap3d) return last && { p: last };
  if (!g && !item?.draws && !fixed) plane = snap3d.p[2];
  last = [snap3d.p[0], snap3d.p[1]];
  return { p: last, caught: snap3d.kind, z: snap3d.p[2] };
}

// ───────────── up and down

/** z0, v0: height and value at the start. off: from the pointer to the place, so nothing jumps. */
interface Rising { readonly id: Id; readonly ids: readonly Id[]; readonly skip: ReadonlySet<Id>; readonly through: Pt; readonly z0: Mm; readonly v0: number; readonly way: number; readonly off: Mm; readonly marks: readonly HeightMark[] }
let rising: Rising | null = null, caught: string | null = null, caughtFrom: P3 | null = null, nearStories: readonly HeightMark[] = [], height = 0, value = 0;

/** The value for where the pointer is: the height of the corner or edge it points at, remembered height, nearby mark, or storey. */
function climb(x: number, y: number, r: Rising): number {
  const on = session.snapOn.value;
  snap3d = on ? snapSolid(x, y, { skip: r.skip, level: true, centres: centresOf(r.skip) }) : null;
  if (snap3d) {
    const el = snap3d.id ? app.store.element(snap3d.id) : undefined, d = el && visible(el.id);
    caught = el && d ? `${Math.abs(d.placed.z[1] - snap3d.p[2]) < 1 ? 'Top of ' : Math.abs(d.placed.z[0] - snap3d.p[2]) < 1 ? 'Bottom of ' : ''}${labelOf(el)}` : null;
    caughtFrom = snap3d.p;
    nearStories = [];
    return value = r.v0 + (snap3d.p[2] - r.z0) * r.way;
  }
  const raw = onUpright(x, y, r.through), scale = px(at3(r.through, r.z0), at3(r.through, r.z0 + 100)) / 100;
  if (raw === null || !(scale > 0.002) || scale === Infinity) return value;
  const mem = (app.tools.state.value.hoverMarks ?? []).filter((m) => m.what === 'point' && m.z !== undefined).map((m): HeightMark => ({ z: m.what === 'point' ? m.z! : 0, at: m.what === 'point' ? m.at : [0, 0], name: 'Marked height', mark: true }));
  const zRaw = raw + r.off;
  const sh = snapHeight(zRaw, r.z0, scale, NEAR, on, [...mem, ...r.marks], r.through);
  caught = sh.caught;
  caughtFrom = sh.from ? [sh.from[0], sh.from[1], sh.z] : null;
  nearStories = on ? r.marks.filter((m) => m.story && Math.abs(m.z - sh.z) * scale <= 45) : [];
  const v = r.v0 + (sh.z - r.z0) * r.way, step = sh.z !== zRaw ? 0 : scale < 0.03 ? 100 : scale < 0.3 ? 10 : 1;
  return value = step ? Math.round(v / step) * step : v;
}

/** Pulls a height in a section or elevation using the exact same `marksAround` and `snapHeight`. */
export function aimSectionHeight(p: Pt, radius: Mm, look: ReturnType<typeof model>): { readonly value: number; readonly caught: string | null } | null {
  if (!rising) { setSectionHeightGuide(null); return null; }
  const on = session.snapOn.value, scale = 1 / (session.view.value.mmPerPixel || 1);
  const s = on ? snap.find(p, radius, null, look, { on: true, lockDirection: null, skip: rising.ids, lastDirection: null, marks: app.tools.state.value.hoverMarks }) : null;
  const rawZ = s && (s.kind === 'corner' || s.kind === 'middle' || s.kind === 'end' || s.kind === 'edge') ? s.at[1] : p[1] + rising.off;
  const mem = (app.tools.state.value.hoverMarks ?? []).filter((m) => m.what === 'point' && m.z !== undefined).map((m): HeightMark => ({ z: m.what === 'point' ? m.z! : 0, at: m.what === 'point' ? m.at : [0, 0], name: 'Marked height', mark: true }));
  const sh = snapHeight(rawZ, rising.z0, scale, NEAR, on, [...mem, ...rising.marks], p);
  const stories = on ? rising.marks.filter((m) => m.story && Math.abs(m.z - sh.z) * scale <= 45) : [];
  caught = s && s.of?.el ? (app.store.element(s.of.el) ? labelOf(app.store.element(s.of.el)!) : sh.caught) : sh.caught;
  height = sh.z;
  value = rising.v0 + (sh.z - rising.z0) * rising.way;
  setSectionHeightGuide({ at: [p[0], sh.z], height: sh.z, caught, stories: stories.map((st) => ({ z: st.z, name: st.name })) });
  return { value, caught };
}

/** One node alone: its own height, or the slope of the top or bottom it belongs to. */
function pullNode(el: ElementRecord, g: Grip): Pull | null {
  const own = heightsOf(model(), el), spot = spotOf(el, g.part);
  const lift = app.host.modules.get(el.k)?.pull && app.derive.of(el.id)?.built.handles.find((h) => h.name === g.part)?.z;
  if (lift !== undefined) return { field: 'level', v0: lift - storyLevel(el.story), z0: lift, way: 1, calls: (z) => [call('edit.pointHeight', { part: `${el.id}:${g.part}`, z })] };
  if (spot?.at !== 'end' && spot?.at !== 'corner') return null;
  if (own) return { field: 'level', v0: own[spot.at === 'end' && spot.i ? own.length - 1 : spot.i]!, z0: g.z!, way: 1, calls: (z) => [call('edit.pointHeight', { part: `${el.id}:${g.part}`, z })] };
  if (el.shape.base !== 'path' || el.shape.pts.length > 2 || spot.at !== 'end') return null;
  const z = nodesOf(el.id).map((n) => n.z), up = Math.abs(g.z! - z[spot.i]![1]!) < Math.abs(g.z! - z[spot.i]![0]!) ? 1 : 0, side = up ? 'top' : 'bottom', now = el.edges?.[side];
  // Steps along the edge have their own tool.
  if (now && !('slope' in now)) return null;
  const level = storyLevel(el.story), ends = z.map((e) => e[up]! - level);
  return { field: 'level', v0: ends[spot.i]!, z0: z[spot.i]![up]!, way: 1, calls: (v) => {
    const slope = ends.map((h, k) => (k === spot.i ? v : h));
    // Level again at its own height: no slope is left behind.
    return [call('edit.heightChange', { part: `${el.id}:${side}`, change: !now && slope[0] === slope[1] ? null : { slope } })];
  } };
}

/** What brings the node that is held up and down. */
let free: { readonly g: Grip; readonly pull: Pull | null } | null = null;
const freeOf = (g: Grip) => (free?.g === g ? free : (free = { g, pull: pullNode(app.store.element(g.id)!, g) }));
/** Flat, or up and down, never both: each begins at the place itself, so what the pointer did on its way to the other one is gone. */
function flat(g: Grip) {
  return { spec: app.toolSpecs.find((s) => s.id === 'edit.stretch')!, grip: { ...g, by: (mouse.over && onPlane(mouse.x, mouse.y, g.z!)) || g.at } };
}
function raise(g: Grip, which?: 'top' | 'base') {
  const el = app.store.element(g.id)!;
  const multi = which ? pullMany(app, el, session.selection.value, which) : null;
  const pull = which ? multi : freeOf(g).pull;
  if (!pull) return null;
  const ids = multi?.ids ?? [g.id];
  // On a slope the place itself counts, not the highest one.
  const base = which === g.what ? g.z! : pull.z0, v = pull.v0, through = g.at, z0 = base, now = mouse.over ? onUpright(mouse.x, mouse.y, through) : null;
  rising = { id: g.id, ids, skip: new Set(ids), through, z0, v0: v, way: pull.way, off: now === null ? 0 : z0 - now, marks: marksAround(model(), ids, labelOf, app.tools.state.value.hoverMarks) };
  caught = null; caughtFrom = null; nearStories = [];
  value = v;
  height = z0;
  const spec: ToolSpec = {
    id: HEIGHT, command: 'edit.settings', then: 'finish', steps: [{ key: 'to', ask: 'number', fields: [pull.field], prompt: 'How high?' }],
    calls(k) {
      const to = k.numbers.to;
      if (to === undefined) return null;
      height = base + (to - pull.v0) * pull.way;
      return pull.calls(to);
    },
  };
  return { spec, grip: { ...g, at: through, by: through, value: v } };
}
/** The palette in 3D: what the plan offers, and heights. */
extras.of = (g, list) => {
  const up = (name: string, which?: 'top' | 'base'): Action => ({ name, icon: 'updown', tool: HEIGHT, from: (x) => raise(x, which) });
  const acts = g.what === 'node' && app.derive.of(g.id)?.built.handles.find((h) => h.name === g.part)?.acts, lifts = acts ? acts.some((a) => a.rises) : !!freeOf(g).pull;
  if (g.what === 'node' || (g.what === 'side' && lifts)) {
    const mapped = list.map((a) => (a.tool === 'edit.stretch' ? { ...a, from: (x: Grip) => flat(a.from?.(x)?.grip ?? x) } : a));
    const after = acts ? 1 : mapped[1]?.tool === 'edit.stretch' ? 2 : 1;
    return [...mapped.slice(0, after), ...(lifts && freeOf(g).pull ? [up('Up and down')] : []), ...mapped.slice(after)];
  }
  if (!risers(app.store.element(g.id)!).length) return list;
  return g.what === 'top' ? [up('Height', 'top'), ...list] : g.what === 'base' ? [up('Base', 'base'), ...list] : [list[0]!, up('Height', 'top'), ...list.slice(1)];
};
extras.at = (g) => toScreen(at3(g.at, g.z!));

// ───────────── the cut that opens the view

let opened = '', again = false;
/** Hands the cuts to the scene when they, or how they are drawn, have changed. */
function openCut(always: boolean) {
  const v = session.view.value, style = app.style.value, moving = inHand(), key = JSON.stringify([v.cut3d, v.fade, v.scale, style.id, moving]);
  if (key === opened && !always) return;
  opened = key;
  const mat = (id: Id) => app.store.get(id) as MaterialRecord | undefined, solid = merged(v.scale, style) || style.poche === 'solid';
  scene.open(planesOf(app.store, app.host, v.cut3d).map(({ at, normal }) => ({ at, normal, moving, scale: v.scale, priority: (id: Id) => mat(id)?.priority ?? 0,
    hatchOf: (id: Id) => { const h = mat(id)?.hatch ?? 'diagonal'; return solid && (mat(id)?.priority ?? 0) >= GROUND ? null : { id: style.poche === 'white' ? 'none' : h, record: h.startsWith('h-') ? app.store.get(h) as HatchRecord | undefined : undefined }; } })), v.fade ?? 'off');
}

// ───────────── the picture

const LOOK = ['scene.sky', 'scene.skyColour', 'scene.ground', 'scene.groundColour', 'scene.groundLevel', 'scene.shadows', 'theme'] as const;
let seen = new Map<Id, Derived | null>(), dirty = true, shown = false, asked = 0, plate: HTMLCanvasElement | null = null, held: Grip | null = null, hovered: Id | null = null;
/** What the picture shows now. */
let from: { view: unknown; ids: unknown; draft: DeriveApi | null } = { view: null, ids: null, draft: null };
/** over: only what lies over the picture has changed. */
let whole = false;
const ask = (over = false) => { whole ||= !over; if (!asked) asked = requestAnimationFrame(() => { asked = 0; if (whole || dirty || !shown) paint(); else paintOver(); }); };
/** Puts only the elements whose result changed on the scene's list. Neighbours at a joint are found this way too. */
function refresh() {
  const next = new Map<Id, Derived | null>(), stale: Id[] = [];
  for (const r of elements()) next.set(r.id, visible(r.id));
  for (const [id, d] of next) if (seen.get(id) !== d) stale.push(id);
  for (const id of seen.keys()) if (!next.has(id)) stale.push(id);
  seen = next;
  if (stale.length) scene.stale(stale);
}
const touched = new WeakMap<DeriveApi, readonly Id[]>();
function paint() {
  whole = false;
  const view = session.view.value, ids = session.selection.value, draft = app.tools.state.value.preview ?? syringePreview.value;
  if (inPlan.value || onSheet.value) return;
  const solids = (id: Id, d: Derived | null | undefined) => (d ? { id, solids: d.built.offers.volume ?? [] } : null), now = (id: Id) => solids(id, seen.get(id));
  const stood = !shown || dirty;
  if (stood || from.view !== view || !opened) openCut(stood);
  const datumOn = view.showGrid === true;
  if (datumOn) {
    const zLvl = ((app.store.get(view.story) as StoryRecord | undefined)?.level ?? 0) + 5;
    const segs: { a: P3; b: P3 }[] = [];
    for (const r of app.store.project.records.values()) {
      if (!('shape' in r)) continue;
      const layer = r.layer ?? app.host.modules.get(r.k)?.defaultLayer;
      if (layer && (app.store.get(layer) as LayerRecord | undefined)?.hidden) continue;
      const d = app.derive.of(r.id)?.placed.offers.datum;
      if (d) segs.push({ a: [d.piece.a[0], d.piece.a[1], zLvl], b: [d.piece.b[0], d.piece.b[1], zLvl] });
    }
    setDatums(segs);
  } else setDatums([]);
  if (stood) {
    refresh();
    const g = session.settings.get.bind(session.settings);
    const how: SceneLook = {
      sky: g('scene.sky'), skyColour: g('scene.skyColour'), ground: g('scene.ground'), groundColour: g('scene.groundColour'), groundLevel: g('scene.groundLevel'), shadows: g('scene.shadows'),
      colourOf: (mat) => (app.store.get(mat) as MaterialRecord | undefined)?.colour ?? '#dddddd',
    };
    scene.show(view, ids, now, how);
    shown = true;
    dirty = false;
  } else if (from.view !== view || (!draft && from.ids !== ids) || again) scene.repaint(view, ids);
  again = false;
  if (from.draft && !draft) preview(null, now, ids);
  // The faces are where they belong again, so the resting mouse looks once more.
  if (stood || (from.draft && !draft)) hoverAgain();
  if (draft && (draft !== from.draft || from.view !== view)) {
    if (!touched.has(draft)) touched.set(draft, draft.takeChanged().map((c) => c.id));
    // Everything that differs from what is saved, so also what an earlier step of this action has moved.
    const changed = touched.get(draft)!.filter((id) => draft.of(id)?.built.offers.volume !== seen.get(id)?.built.offers.volume);
    preview(changed, (id) => solids(id, draft.of(id)), [...ids, ...changed.filter((id) => !seen.has(id))]);
  }
  from = { view, ids, draft };
  paintOver();
}

/** Handles, the highlighted place, snaps and heights, in a fixed size over the picture. */
function paintOver() {
  const c = plate!, ctx = c.getContext('2d')!, dpr = c.width / (c.clientWidth || 1), p = palettes.light, state = app.tools.state.value;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  paintCut(ctx, p.solid, p.fine);
  paintFrames(ctx, p);
  // Camera-facing datum bubbles in 3D/iso (constant screen size, redrawn only with camera).
  if (session.view.value.showGrid === true) {
    const zLvl = (app.store.get(session.view.value.story) as StoryRecord | undefined)?.level ?? 0;
    ctx.font = '11px "Segoe UI Variable Text", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of app.store.project.records.values()) {
      if (!('shape' in r)) continue;
      const layer = r.layer ?? app.host.modules.get(r.k)?.defaultLayer;
      if (layer && (app.store.get(layer) as LayerRecord | undefined)?.hidden) continue;
      const d = app.derive.of(r.id)?.placed.offers.datum;
      if (!d) continue;
      for (const [which, pt] of [['start', d.piece.a], ['end', d.piece.b]] as const) {
        if (d.bubbles !== 'both' && d.bubbles !== which) continue;
        const p3: P3 = [pt[0], pt[1], zLvl + 5];
        const s = toScreen(p3);
        if (!s || isOccluded3d(p3, s[0], s[1])) continue;
        ctx.beginPath(); ctx.arc(s[0], s[1], 10, 0, Math.PI * 2);
        ctx.fillStyle = p.floor; ctx.fill();
        ctx.strokeStyle = p.fine; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = p.solid; ctx.fillText(d.label, s[0], s[1] + 0.5);
      }
    }
  }
  const line = (width: number, colour: string, dash: number[], ...pts: readonly P3[]) => {
    ctx.beginPath();
    let on = false;
    for (const q of pts) { const s = toScreen(q); if (s) { if (on) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); } on = !!s; }
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const bent = (l: Piece, z: (p: Pt) => Mm): P3[] => { const n = Math.max(1, Math.ceil(Math.abs(l.turn) / 6)), L = band.length(l); return Array.from({ length: n + 1 }, (_, i) => { const q = band.at(l, L * i / n, 0); return at3(q, z(q)); }); };
  const sloped = ({ a, b }: Piece, zs: readonly Mm[]): P3[] => zs.map((z, i) => { const k = i / (zs.length - 1); return at3([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], z); });
  const outline = (id: Id, width: number, edges: readonly (0 | 1)[]) => {
    const el = app.store.element(id), d = el && visible(id);
    if (!d) return;
    const own = d.built.parts.filter((x) => x.ends);
    if (own.length) { for (const { at, ends, steps } of own) if ('turn' in at) line(width, p.accent, [], ...sloped(at, steps ?? ends!)); return; }
    for (const l of d.built.offers.faces?.map((f) => f.line) ?? d.built.parts.flatMap((x) => ('turn' in x.at ? [x.at] : []))) for (const k of edges) line(width, p.accent, [], ...bent(l, (q) => reach(el, d, q)[k]));
  };

  if (!state.tool) {
    const groups = !session.suspended.value;
    if (hovered) {
      const overIds = groups ? wholeGroup(app.store, [hovered]) : [hovered];
      for (const id of overIds) { ctx.globalAlpha = id === hovered ? 1 : 0.45; outline(id, 1.5, [0, 1]); }
      ctx.globalAlpha = 1;
    }
    const el = held && app.store.element(held.id), d = held && visible(held.id);
    if (held && el && d) {
      const mates = followersOf(model(), held, attachedFor(app.store, held.id, !groups));
      if (mates.length) { ctx.globalAlpha = 0.38; for (const id of mates) outline(id, 2.5, [0, 1]); ctx.globalAlpha = 1; }
      if (held.what === 'top' || held.what === 'base') outline(held.id, 3, [held.what === 'top' ? 1 : 0]);
      const own = held.what === 'side' && d.built.parts.find((x) => x.name === held!.part), ends = own && own.ends;
      if (own && ends && 'turn' in own.at) line(3, p.accent, [], ...sloped(own.at, own.steps ?? ends));
      else if (held.what === 'side') { const low = bent(held.line!, (q) => reach(el, d, q)[0]), high = bent(held.line!, (q) => reach(el, d, q)[1]); line(3, p.accent, [], ...low, ...high.reverse(), low[0]!); }
    }
    const ids = session.selection.value;
    // What it was drawn by, in the colour it has in plan.
    if (ids.length <= 50) for (const id of ids) { const at = visible(id)?.placed; if (at?.refZ !== undefined) for (const l of at.drawnBy ?? []) line(1.75, p.refLine, [], ...bent(l, () => at.refZ!)); }
    // The box or plane it fills.
    if (ids.length <= 50) for (const id of ids) {
      const at = visible(id)?.placed;
      for (const l of at?.bounds ?? []) { for (const z of at!.z) line(1, p.refLine, [4, 4], ...bent(l, () => z)); for (const q of [l.a, l.b]) line(1, p.refLine, [4, 4], at3(q, at!.z[0]), at3(q, at!.z[1])); }
    }
    if (ids.length <= 50) for (const id of ids) for (const n of nodesOf(id)) for (const z of shownAt(n)) {
      const s = toScreen(at3(n.at, z)), on = (held?.what === 'node' || (!!n.line && held?.what === 'side')) && held.id === id && held.part === n.part && held.z === z;
      if (s) node(ctx, p, s[0], s[1], on ? 6.5 : 4.5, on);
    }
    return;
  }
  const level = story(), g = palette.value?.grip, draft = state.preview;
  // An opening is shut in 3D, so its plan on the floor shows which way it opens.
  for (const id of (draft && touched.get(draft)) ?? []) {
    const d = draft!.of(id), was = seen.get(id);
    if (d?.placed.hole && (!was || was.plans !== d.plans)) for (const { items } of d.plans) for (const i of items) if (i.t === 'line' && i.when !== 'merged') for (const l of i.pieces) line(1, p.accent, [], ...bent(l, () => level));
  }
  /** Where a place in the air is in plan: its shadow on the floor, and the way it went. */
  const shadow = (q: Pt, z: Mm) => {
    const r = 6 * session.view.value.mmPerPixel;
    if (g && gap(g.at, q) > 1) line(1, p.fine, [2, 4], at3(g.at, level), at3(q, level));
    line(1.25, p.fine, [], at3([q[0] - r, q[1]], level), at3([q[0] + r, q[1]], level));
    line(1.25, p.fine, [], at3([q[0], q[1] - r], level), at3([q[0], q[1] + r], level));
    line(1, p.accent, [4, 4], at3(q, level), at3(q, z));
  };
  if (state.tool === HEIGHT && rising) {
    shadow(rising.through, height);
    // Storey lines near the pulled height, gone after click.
    for (const st of nearStories) {
      const sp = toScreen(at3(rising.through, st.z));
      if (!sp) continue;
      ctx.strokeStyle = Math.abs(st.z - height) < 1 ? p.accent : p.fine;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(Math.max(24, sp[0] - 110), sp[1]); ctx.lineTo(sp[0] + 110, sp[1]); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '11px "Segoe UI Variable Text", system-ui, sans-serif';
      ctx.fillStyle = Math.abs(st.z - height) < 1 ? p.accent : p.fine;
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillText(st.name, sp[0] + 114, sp[1] + 4);
    }
    // Remembered height marks while pulling.
    for (const m of state.hoverMarks ?? []) {
      if (m.what !== 'point') continue;
      const ms = toScreen(at3(m.at, m.z ?? plane));
      if (ms) { ctx.strokeStyle = p.accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ms[0], ms[1], 6, 0, Math.PI * 2); ctx.stroke(); }
    }
    // From what gives the height to the place that takes it.
    if (caughtFrom) line(1, p.accent, [2, 4], caughtFrom, at3(rising.through, caughtFrom[2]));
    const s = toScreen(at3(rising.through, height));
    if (s) marker(ctx, p, s[0], s[1], [show(height - level), ...(caught ? [caught] : [])].join('   '), true);
    return;
  }
  if (state.tool === 'measure') {
    measureUi.value?.paintMeasure3D(ctx, state.marks ?? [], state.snap?.at ?? state.cursor ?? last, p, toScreen);
    const s = snap3d ? toScreen(snap3d.p) : state.snap && toScreen(at3(state.snap.at, lastZ3));
    if (s) marker(ctx, p, s[0], s[1], snap3d ? snap3d.kind : (state.snap!.label ?? state.snap!.kind), false);
    return;
  }
  const at = state.snap?.at ?? last;
  if (at && Math.abs(plane - level) > 1) shadow(at, plane);
  if (snap3d && Math.abs(snap3d.p[2] - plane) > 1) line(1, p.accent, [2, 4], snap3d.p, at3([snap3d.p[0], snap3d.p[1]], plane));
  for (const m of state.hoverMarks ?? []) {
    if (m.what === 'line') { ctx.globalAlpha = 0.55; line(1.5, p.accent, [4, 4], ...bent(m.line, () => plane)); ctx.globalAlpha = 1; }
    else { const ms = toScreen(at3(m.at, m.z ?? plane)); if (ms) { ctx.strokeStyle = p.accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ms[0], ms[1], 6, 0, Math.PI * 2); ctx.stroke(); } }
  }
  const snapGuides = state.snap?.guides ?? (state.snap?.guide ? [state.snap.guide] : []);
  for (const sg of snapGuides) line(1, p.accent, [2, 4], ...bent(sg, () => plane));
  if (state.snap?.lookAt) {
    const ls = toScreen(at3(state.snap.lookAt, plane));
    if (ls) { ctx.strokeStyle = p.accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ls[0], ls[1], 5, 0, Math.PI * 2); ctx.moveTo(ls[0] - 3, ls[1]); ctx.lineTo(ls[0] + 3, ls[1]); ctx.moveTo(ls[0], ls[1] - 3); ctx.lineTo(ls[0], ls[1] + 3); ctx.stroke(); }
  }
  for (const m of state.marks ?? []) { const s = toScreen(at3(m, plane)); if (s) marker(ctx, p, s[0], s[1], null, false); }
  const s = state.snap && toScreen(at3(state.snap.at, plane));
  if (s) marker(ctx, p, s[0], s[1], state.snap!.label ?? state.snap!.kind, false);
  if (state.copying) { const pt = state.snap?.at ?? state.cursor ?? last, cs = pt && toScreen(at3(pt, plane)); if (cs) plusBadge(ctx, p, cs[0] + 14, cs[1] + 14); }
}

/** Shows what a click takes, over the picture. */
export function hover(grip: Grip | null, other: Id | null, cut: CutGrip | null = null) {
  if (lightCut(cut) && shown) ask(true);
  if (grip?.id === held?.id && grip?.part === held?.part && grip?.what === held?.what && grip?.z === held?.z && other === hovered) return;
  held = grip;
  hovered = other;
  if (shown) ask(true);
}
export async function open(el: HTMLCanvasElement, top: HTMLCanvasElement) {
  plate = top;
  await scene.prepare(el);
  app.store.onCommit((c) => { if ([...c.changes.values()].some((x) => (x.after ?? x.before)?.k === 'material')) seen = new Map(); });
  effect(() => { rev.value; LOOK.forEach(setting); dirty = true; });
  effect(() => { if (!toolId.value) { free = rising = snap3d = null; caught = null; caughtFrom = null; nearStories = []; fixed = false; setSectionHeightGuide(null); } });
  effect(() => { if (live(session.selection).value.length) cutChosen.value = null; });
  effect(() => { cutChosen.value; if (shown) ask(true); });
  effect(() => { resting.value; if (shown) { opened = ''; again = true; ask(); } });
  let last3dMode = '', last3dStory = '';
  effect(() => {
    const v = live(session.view).value;
    if (v.stories3d !== last3dMode || (v.stories3d === 'up-to' && v.story !== last3dStory)) { dirty = true; last3dMode = v.stories3d ?? 'all'; last3dStory = v.story; }
    live(session.selection).value; rev.value; size.value; live(app.tools.state).value; live(app.style).value; LOOK.forEach(setting);
    if (!inPlan.value && !onSheet.value) untracked(() => ask());
    else if (cutting.peek()) endCut(false);
    if ((inPlan.value || onSheet.value) && shown) { scene.hide(); shown = false; from.draft = null; }
  });
}
