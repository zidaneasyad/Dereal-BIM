/** What a plane cuts, with the joints between materials: the same for sections, the open 3D view and 3D documents. */
import type { Box, Id, Mm, Piece, PlanItem, Pt, Region, Solid, Store, StoryRecord, ModuleHost, View3dCut, CutPlane } from '../contracts';
import { combine } from './geo/combine';
import { track } from './geo/band';
import { boxOf, clipRegion, region } from './geo/region';
import { looksOf } from './looks';
import type { CutKind } from './section';
import { cutOfStory } from './stories';

export type P3 = readonly [Mm, Mm, Mm];
export const kinds = new Map(Object.values(import.meta.glob<CutKind<Solid>>('./cut/*.ts', { eager: true, import: 'default' })).map(k => [k.solid, k]));

export const TOL = 0.3;
/** Materials from this priority up carry the heavy outline; what is under it is finish, as in plan. */
export const STRONG = 300;
/** Under this priority it is ground, such as soil, sand and gravel: never filled solid, however small the scale. */
export const GROUND = 50;
export const straight = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });
export const loopOf = (pts: readonly Pt[]): Piece[] => pts.map((p, i) => straight(p, pts[(i + 1) % pts.length]!));

export interface Patch { readonly id: Id; readonly mat: Id; readonly r: Region; readonly box: Box }
export type Joined = Omit<Patch, 'id'>;
const meets = (a: Box, b: Box, by: number) => a[0] < b[2] + by && b[0] < a[2] + by && a[1] < b[3] + by && b[1] < a[3] + by;

/** A piece of cut face with the box of every side, so what lies far apart isn't compared. */
interface Own { readonly r: Region; readonly box: Box; readonly sides: readonly Box[] }
const own1 = (r: Region): Own => { const sides = r.flat().map(p => boxOf([p])); return { r, sides, box: boxOf(r.flat()) }; };
const near = (a: Own, b: Own, by: number) => meets(a.box, b.box, by) && (a.sides.length < b.sides.length ? b.sides.some(s => meets(s, a.box, by)) && a.sides.some(s => meets(s, b.box, by)) : a.sides.some(s => meets(s, b.box, by)) && b.sides.some(s => meets(s, a.box, by)));

/** Same materials that touch become one; where two different ones overlap, the stronger runs through. */
export function joined(raw: readonly Patch[], priority: (mat: Id) => number): Joined[] {
  const done: (Own & { readonly mat: Id })[] = [];
  for (const mat of [...new Set(raw.map(c => c.mat))].sort((a, b) => priority(b) - priority(a) || (a < b ? -1 : 1))) {
    let own: Own[] = [];
    for (const c of raw) if (c.mat === mat) {
      let now = own1(c.r);
      own = own.filter(o => {
        // Sides that stay apart: one may still lie wholly within the other.
        if (!meets(o.box, now.box, TOL) || (!near(o, now, TOL) && !within(o, now) && !within(now, o))) return true;
        const one = combine(o.r, now.r, 'add');
        if (one.length !== 1) return true;
        now = own1(one[0]!);
        return false;
      });
      own.push(now);
    }
    for (const over of done.slice()) own = own.flatMap(o => !meets(o.box, over.box, -TOL) ? [o] : near(o, over, -TOL) || within(over, o) ? combine(o.r, over.r, 'cut').map(own1) : within(o, over) ? [] : [o]);
    for (const o of own) done.push({ mat, ...o });
  }
  return done;
}
/** Whether a, whose sides don't cross those of b, lies in b. Asked a little inside of a, as it may touch b from outside. */
function within(a: Own, b: Own): boolean {
  const p = a.r[0]?.[0], l = p ? Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) || 1 : 1;
  return !!p && meets(a.box, b.box, 0) && region.contains(b.r, [(p.a[0] + p.b[0]) / 2 - (p.b[1] - p.a[1]) / l * TOL, (p.a[1] + p.b[1]) / 2 + (p.b[0] - p.a[0]) / l * TOL]);
}

/** The lines around it: heavy around the structure, finer around finishes and between equals. */
export function linesAround(done: readonly Joined[], strong: (mat: Id) => boolean) {
  const fine: Record<'cut' | 'edge' | 'skin', Piece[]> = { cut: [], edge: [], skin: [] }, outline: Piece[] = [];
  const sides = done.flatMap((d, i) => d.r.flat().map(p => { const l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) || 1; return { p, i, l, x: (p.b[0] - p.a[0]) / l, y: (p.b[1] - p.a[1]) / l, box: boxOf([p]), strong: strong(d.mat) }; }));
  const of = done.map((): (typeof sides[number])[] => []);
  for (const e of sides) of[e.i]!.push(e);
  const beside = done.map((d, i) => done.flatMap((o, k) => (k !== i && meets(d.box, o.box, TOL) ? of[k]! : [])));
  for (const e of sides) {
    const against: [number, number][] = [], part = (a: number, b: number) => a === 0 && b === 1 ? e.p : straight([e.p.a[0] + e.x * e.l * a, e.p.a[1] + e.y * e.l * a], [e.p.a[0] + e.x * e.l * b, e.p.a[1] + e.y * e.l * b]);
    if (!e.p.turn) for (const o of beside[e.i]!) {
      if (o.p.turn || !meets(e.box, o.box, TOL) || o.x * e.x + o.y * e.y > -0.9999) continue;
      const s = (q: Pt) => ((q[0] - e.p.a[0]) * e.x + (q[1] - e.p.a[1]) * e.y) / e.l, t = (q: Pt) => Math.abs((q[1] - e.p.a[1]) * e.x - (q[0] - e.p.a[0]) * e.y);
      const a = Math.max(0, s(o.p.b)), b = Math.min(1, s(o.p.a));
      if (t(o.p.a) > TOL || t(o.p.b) > TOL || (b - a) * e.l < TOL) continue;
      against.push([a, b]);
      if (e.strong !== o.strong ? e.strong : e.i < o.i) fine[e.strong !== o.strong ? 'cut' : 'skin'].push(part(a, b));
    }
    let at = 0;
    for (const [a, b] of [...against.sort((x, y) => x[0] - y[0]), [1, 1] as const]) {
      if ((a - at) * e.l > TOL) { const p = part(at, a); outline.push(p); fine[e.strong ? 'cut' : 'edge'].push(p); }
      at = Math.max(at, b);
    }
  }
  return { outline, fine };
}

// ───────────── a plane in space

/** normal: into the half that stays. u runs to the right and v up, as seen from the open side. */
export interface Plane { readonly at: P3; readonly normal: P3; readonly u: P3; readonly v: P3 }
export function planeAt(at: P3, normal: P3): Plane {
  return Math.abs(normal[2]) > 0.5 ? { at: [0, 0, at[2]], normal, u: [1, 0, 0], v: [0, 1, 0] } : { at: [at[0], at[1], 0], normal, u: [normal[1], -normal[0], 0], v: [0, 0, 1] };
}
/** The place of a point of the plane in space. */
export const inSpace = ({ at, u, v }: Plane, x: number, y: number): P3 => [at[0] + u[0] * x + v[0] * y, at[1] + u[1] * x + v[1] * y, at[2] + u[2] * x + v[2] * y];
/** How far a place lies behind the plane; below zero is taken away. */
export const behind = ({ at, normal }: Pick<Plane, 'at' | 'normal'>, p: P3) => (p[0] - at[0]) * normal[0] + (p[1] - at[1]) * normal[1] + (p[2] - at[2]) * normal[2];

export const cutsOf = (cut: View3dCut | undefined): readonly CutPlane[] => (!cut || cut.kind === 'off' ? [] : cut.kind === 'many' ? cut.cuts : [cut]);
/** Whether the cuts are switched on, all together. */
export const isOpen = (cut: View3dCut | undefined) => !!cut && cut.kind !== 'off' && !(cut.kind === 'many' && cut.off);
/** The same plane, opened from its other side. */
export function turned(cut: CutPlane): CutPlane {
  if (cut.kind === 'free') return { ...cut, around: (cut.around + 180) % 360 };
  const { turned: was, ...rest } = cut;
  return was ? rest : { ...rest, turned: true };
}
/** The planes that take something away. */
export const planesOf = (store: Store, host: ModuleHost, cut: View3dCut | undefined): Plane[] =>
  isOpen(cut) ? cutsOf(cut).flatMap(c => (c.off ? [] : planeOf(store, host, c) ?? [])) : [];
/** Null when its line or storey is gone. */
export function planeOf(store: Store, host: ModuleHost, cut: CutPlane): Plane | null {
  const p = straightPlane(store, host, cut);
  return p && cut.turned ? planeAt(p.at, [-p.normal[0], -p.normal[1], -p.normal[2]]) : p;
}
function straightPlane(store: Store, host: ModuleHost, cut: CutPlane): Plane | null {
  if (cut.kind === 'free') { const a = cut.around * Math.PI / 180; return planeAt([cut.at[0], cut.at[1], 0], [-Math.cos(a), -Math.sin(a), 0]); }
  if (cut.kind === 'section') {
    const line = looksOf(store, host, cut.section)?.line;
    if (!line) return null;
    const dx = line.b[0] - line.a[0], dy = line.b[1] - line.a[1], L = Math.hypot(dx, dy) || 1;
    return planeAt([line.a[0], line.a[1], 0], [-dy / L, dx / L, 0]);
  }
  const story = cut.kind === 'story' ? store.get(cut.story) as StoryRecord | undefined : null;
  if (cut.kind === 'story' && !story) return null;
  return planeAt([0, 0, cut.kind === 'z' ? cut.z : cutOfStory(story!).z], [0, 0, -1]);
}

/** Of a body that stays as it is, so moving something else leaves it alone. */
const known = new WeakMap<readonly Solid[], readonly { readonly key: string; readonly raw: readonly Patch[] }[]>();
/** The part of a cut face that the other planes leave. */
function trimmed(c: Patch, p: Plane, others: readonly Plane[]): Patch[] {
  let left = [c.r];
  for (const o of others) {
    // How far a place of this plane lies behind the other one: a x + b y + d.
    const dot = (q: P3) => q[0] * o.normal[0] + q[1] * o.normal[1] + q[2] * o.normal[2], a = dot(p.u), b = dot(p.v), d = behind(o, p.at), l = Math.hypot(a, b);
    if (l < 1e-6) { if (d < 0) return []; continue; }
    const at: Pt = [-d * a / l / l, -d * b / l / l], way = track({ a: at, b: [at[0] + a / l * 1e6, at[1] + b / l * 1e6], turn: 0 });
    left = left.flatMap(r => clipRegion(r, way, 0, way.L, 'inside').regions);
  }
  return left.map(r => ({ ...c, r, box: boxOf(r[0]!) }));
}
const spans = new WeakMap<Solid, Box | null>();
/** Whether the plane can meet this body at all: most of a building lies to one side of it. */
function reaches(s: Solid, { at, normal: [nx, ny, nz] }: Plane): boolean {
  let b = spans.get(s);
  if (b === undefined) spans.set(s, b = s.solid === 'prism' && s.region.length ? boxOf(s.region.flat()) : null);
  if (!b || nz) return true;
  const [x0, y0, x1, y1] = b, mid = ((x0 + x1) / 2 - at[0]) * nx + ((y0 + y1) / 2 - at[1]) * ny;
  return Math.abs(mid) <= ((x1 - x0) * Math.abs(nx) + (y1 - y0) * Math.abs(ny)) / 2 + 1;
}
/** What the plane cuts of every element, before the joints, as far as the other planes leave it. */
export function patchesOf(parts: readonly { readonly id: Id; readonly solids: readonly Solid[] }[], p: Plane, others: readonly Plane[] = []): Patch[] {
  const key = [...p.at, ...p.normal].join(), level = !!p.normal[2];
  return parts.flatMap(({ id, solids }) => {
    const kept = known.get(solids) ?? [];
    let own = kept.find(k => k.key === key);
    if (!own) known.set(solids, [own = { key, raw: solids.flatMap((s): Patch[] => {
      if (!reaches(s, p)) return [];
      const k = kinds.get(s.solid);
      const cut = !k ? [] : level ? k.level(s, p.at[2]) : k.cut(s, [p.at[0], p.at[1]], [p.u[0], p.u[1]]).map(l => [loopOf(l)]);
      return cut.map(r => ({ id, mat: s.mat, r, box: boxOf(r[0]!) }));
    }) }, ...kept.slice(0, 3)]);
    return others.length ? own.raw.flatMap(c => trimmed(c, p, others)) : own.raw;
  });
}

/** The cut as a drawing: fills and lines, heavy to fine, in millimetres of the plane. */
export function sliceItems(done: readonly Joined[], priority: (mat: Id) => number): PlanItem[] {
  const strong = (mat: Id) => priority(mat) >= STRONG, { outline, fine } = linesAround(done, strong);
  return [
    ...done.flatMap(({ mat, r }): PlanItem[] => [{ t: 'fill', region: r, fill: 'cut', mat, ...(priority(mat) < GROUND && { bare: true as const }), when: 'merged' }, { t: 'fill', region: r, fill: 'cut', mat, ...(!strong(mat) && { bare: true as const }), when: 'fine' }]),
    ...(outline.length ? [{ t: 'line', pieces: outline, pen: 'cut', when: 'merged' } as const] : []),
    ...(['skin', 'edge', 'cut'] as const).flatMap((pen): PlanItem[] => fine[pen].length ? [{ t: 'line', pieces: fine[pen], pen, when: 'fine' }] : []),
  ];
}
