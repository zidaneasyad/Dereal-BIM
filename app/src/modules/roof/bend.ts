/** Thickness and horns: from the reference surface to every layer. Without a horn every layer is a roof of its own, so all sides keep their thickness. With one, the faces become small triangles. */
import type { Loop, Mm, Piece, Pt, Region, SlopePlane } from '../../contracts';
import { combine } from '../../core/geo/combine';
import { boxesTouch, boxOf, inLoop, region } from '../../core/geo/region';
import { cross, dot, left, sub, unit } from '../../core/geo/vec';
import { type Roof, type RoofFace, type RoofLine, type RoofSide, solve } from './planes';

const gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Height over the wall line. */
export const over = (f: RoofFace, p: Pt) => (f.side.lift ?? 0) + dot(f.rise, sub(p, f.at));
/** The faces that lie at a point. */
export const facesAt = (roof: Roof, p: Pt) => roof.faces.filter(f => inLoop(f.loop, p[0], p[1]) || f.loop.some(l => { const u = unit(sub(l.b, l.a)), v = sub(p, l.a), s = dot(u, v); return s > -1 && s < gap(l.a, l.b) + 1 && Math.abs(cross(u, v)) < 1; }));
const upright = (f: RoofFace) => Math.hypot(1, f.rise[0], f.rise[1]);

/** What one end of a ridge does by itself, kept with the side it ends at. */
export interface HornSet { /** Higher than the ridge. */ readonly up?: Mm; /** Further out, along the ridge. */ readonly out?: Mm; /** How far back it begins; half the ridge when left out. */ readonly from?: Mm; readonly straight?: boolean }
export interface RidgeEnd { readonly part: string; readonly at: Pt; /** Outward along the ridge. */ readonly u: Pt; readonly gable: boolean; /** The furthest back a horn can begin. */ readonly reach: Mm; readonly high: Mm; readonly faces: readonly RoofFace[] }
export interface Horn extends RidgeEnd { readonly up: Mm; readonly out: Mm; readonly from: Mm; readonly straight: boolean }

/** The ends of ridges that stand over a side of their own: a gable, or the short face of a hip roof. */
export function ridgeEnds(roof: Roof): RidgeEnd[] {
  const valleys = roof.lines.filter(l => l.kind === 'valley').flatMap(l => [l.piece.a, l.piece.b]);
  return roof.lines.filter(l => l.kind === 'ridge').flatMap(({ piece }) => ([[piece.a, piece.b], [piece.b, piece.a]] as const).flatMap(([at, far]): RidgeEnd[] => {
    const u = unit(sub(at, far)), here = facesAt(roof, at), beside = here.filter(f => facesAt(roof, far).includes(f)), gable = roof.lines.find(l => l.kind === 'gable' && (gap(l.piece.a, at) < 1 || gap(l.piece.b, at) < 1));
    const front = here.filter(f => !beside.includes(f) && dot(unit(sub(f.side.b, f.side.a)), left(u)) > 0.7), part = gable?.part ?? (front.length === 1 && here.length === 3 ? front[0]!.side.part : null);
    if (!part || beside.length !== 2) return [];
    const back = (q: Pt) => dot(sub(at, q), u), stops = valleys.filter(q => back(q) > 1 && facesAt(roof, q).some(f => beside.includes(f))).map(back);
    return [{ part, at, u, gable: !!gable, reach: Math.min(gap(at, far), ...stops), high: over(beside[0]!, at), faces: here }];
  }));
}
export const hornOf = (e: RidgeEnd, s: HornSet | undefined): Horn => ({ ...e, up: s?.up ?? 0, out: e.gable ? s?.out ?? 0 : 0, from: Math.min(e.reach, s?.from ?? e.reach / 2), straight: !!s?.straight });

interface Corner { readonly p: Pt; readonly z: Mm; /** Upright measure of a thickness of 1. */ k: number }
interface Tri { readonly c: readonly [Corner, Corner, Corner]; readonly face: number }
export interface Patch { readonly region: Region; readonly top: SlopePlane; readonly bottom: SlopePlane; readonly face: number; /** Sides where the same face goes on in the next piece. */ readonly seams?: readonly number[]; /** The slope at each corner, for smooth light. */ readonly bend?: readonly Pt[] }
export interface Shape {
  /** The surface the height of the wall line belongs to, without horns. */
  readonly roof: Roof;
  readonly horns: readonly Horn[];
  readonly outline: Loop;
  readonly lines: readonly RoofLine[];
  /** Where a point of a ridge, hip or valley of the reference surface without horns ends up in plan, in the layer this far above. */
  moved(p: Pt, up: Mm): Pt;
  /** Height of a layer over a point, measured square to the roof from the reference surface. */
  at(p: Pt, up: Mm): Mm;
  /** Everything between two layers. */
  between(low: Mm, high: Mm): readonly Patch[];
  /** One layer as planes. */
  layer(up: Mm): readonly { readonly region: Region; readonly plane: SlopePlane; readonly face: number }[];
}

const loopOf = (pts: readonly Pt[]): Loop => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]!, turn: 0 }));
const same = (a: Loop, b: Loop) => a.length === b.length && a.every((p, i) => gap(p.a, b[i]!.a) < 0.01);
const bulges = (l: Loop) => l.every((p, i) => cross(sub(p.b, p.a), sub(l[(i + 1) % l.length]!.b, p.b)) > 0);
/** Left of a line. */
const inward = (a: Pt, u: Pt): Line => { const w = left(u); return [w[0], w[1], -dot(w, a)]; };
const keep = (cell: readonly Pt[], line: Line): readonly Pt[] => { const all = split(cell, line), mean = (c: readonly Pt[]) => c.reduce((n, p) => n + line[0] * p[0] + line[1] * p[1] + line[2], 0); return all.find(c => mean(c) > 0) ?? []; };
function shared(a: Loop, b: Loop): readonly Region[] {
  if (same(a, b)) return [[a]];
  if (!boxesTouch(boxOf(a), boxOf(b))) return [];
  if (bulges(a) && bulges(b)) {
    const r = [loopOf(b.reduce<readonly Pt[]>((c, p) => c.length ? keep(c, inward(p.a, unit(sub(p.b, p.a)))) : c, a.map(p => p.a)))];
    return r[0]!.length > 2 && region.area(r) > 100 ? [r] : [];
  }
  const rest = combine([a], [b], 'cut');
  return rest.reduce<readonly Region[]>((all, r) => all.flatMap(x => combine(x, r, 'cut')), [[a]]).filter(r => region.area(r) > 100);
}

export type EdgeCut = 'vertical' | 'perpendicular' | 'horizontal';
/** Under this slope a level cut would run far into the roof. */
export const LEVEL_FROM = 10;
/** How much further out than the reference surface the eaves of a layer end. rise: the slope there. */
const beyond = (cut: EdgeCut, rise: number, by: Mm) => cut === 'vertical' || rise < 1e-6 || (cut === 'horizontal' && rise < Math.tan(LEVEL_FROM * Math.PI / 180)) ? 0 : by * (cut === 'perpendicular' ? rise / Math.hypot(1, rise) : Math.hypot(1, rise) / rise);
const riseOf = (s: RoofSide) => s.slope ? Math.tan(s.pitch * Math.PI / 180) : 0;

/** low and high: the underside and the top, square to the roof from the reference surface. */
export function shapeOf(sides: readonly RoofSide[], sets: { readonly [part: string]: HornSet }, cut: EdgeCut, low: Mm, high: Mm): Shape | null {
  const roof = solve(sides);
  if (!roof) return null;
  const horns = ridgeEnds(roof).map(e => hornOf(e, sets[e.part])).filter(h => h.up || h.out);
  if (!horns.length) return plain(roof, sides, cut, high);
  // With horns every layer starts from the outline of the lowest one.
  const lowest = cut === 'vertical' || !low ? roof : solve(sides.map(s => ({ ...s, overhang: s.overhang + beyond(cut, riseOf(s), low) })));
  return lowest && bent(lowest, ridgeEnds(lowest).map(e => hornOf(e, sets[e.part])).filter(h => h.up || h.out), cut, low, high);
}
/** How high the top of one ridge end gets with this horn, without working out the rest of the roof. */
export function hornTop(roof: Roof, sets: { readonly [part: string]: HornSet }, end: RidgeEnd, high: Mm): Mm | null {
  const horns = ridgeEnds(roof).map(e => hornOf(e, sets[e.part])).filter(h => h.up || h.out), s = horns.length ? bent(roof, horns, 'vertical', 0, high, end.at) : null;
  return s && s.at(s.moved(end.at, high), high);
}

/** Where faces that meet in a point meet when each is raised square to itself: how far beside that point, and how much higher. Square to the line between two, or in the one point of three. */
export function meeting(rises: readonly Pt[], by: Mm): { readonly by: Pt; readonly up: Mm } {
  const k = (r: Pt) => by * Math.hypot(1, r[0], r[1]), [f, g, h] = rises;
  let d: Pt = [0, 0];
  if (f && g) {
    const a = sub(f, g), up = k(g) - k(f), b = h && sub(f, h), D = b ? cross(a, b) : 0, L = dot(a, a);
    if (b && Math.abs(D) > 1e-6) { const w = k(h) - k(f); d = [(up * b[1] - w * a[1]) / D, (w * a[0] - up * b[0]) / D]; }
    else if (L > 1e-9) d = [a[0] * up / L, a[1] * up / L];
  }
  return { by: d, up: f ? k(f) + dot(f, d) : by };
}
/** What of a face lies outside another roof. */
function without(l: Loop, roof: Roof): readonly Region[] {
  if (!bulges(l) || !bulges(roof.outline)) return roof.faces.reduce<readonly Region[]>((all, u) => all.flatMap(r => boxesTouch(boxOf(r[0]!), boxOf(u.loop)) ? combine(r, [u.loop], 'cut') : [r]), [[l]]);
  const out: Region[] = [];
  let left = l.map(p => p.a) as readonly Pt[];
  for (const p of roof.outline) {
    const u = unit(sub(p.b, p.a)), off = keep(left, inward(p.a, [-u[0], -u[1]]));
    if (off.length > 2) out.push([loopOf(off)]);
    left = keep(left, inward(p.a, u));
    if (left.length < 3) break;
  }
  return out;
}

/** Flat faces. With one pitch all layers meet on the same lines; with more, each layer meets on its own. */
function plain(roof: Roof, sides: readonly RoofSide[], cut: EdgeCut, high: Mm): Shape {
  const ks = roof.faces.map(upright), even = Math.max(...ks) - Math.min(...ks) < 1e-6, plumb = !sides.some(s => beyond(cut, riseOf(s), 1)), made = new Map<number, Roof>();
  const up = (s: RoofSide, by: Mm) => by / Math.cos((s.slope ? s.pitch : 0) * Math.PI / 180);
  const surface = (by: Mm): { roof: Roof; more: (f: RoofFace) => Mm } => {
    if ((even && plumb) || !by) return { roof, more: f => by * upright(f) };
    let r = made.get(by);
    if (!r) made.set(by, r = solve(sides.map(s => ({ ...s, lift: up(s, by), overhang: s.overhang + beyond(cut, riseOf(s), by) }))) ?? undefined!);
    // Where a layer alone doesn't close, the lines of the reference surface do.
    return r ? { roof: r, more: () => 0 } : { roof, more: f => by * upright(f) };
  };
  const plane = (f: RoofFace, more: Mm): SlopePlane => ({ at: f.at, z: (f.side.lift ?? 0) + more, rise: f.rise });
  return {
    roof, horns: [], get outline() { return surface(high).roof.outline; }, lines: roof.lines,
    moved(p, by) {
      const d = even ? null : meeting(facesAt(roof, p).map(f => f.rise), by);
      return d ? [p[0] + d.by[0], p[1] + d.by[1]] : p;
    },
    at(p, by) { const f = facesAt(roof, p); return f.length ? Math.min(...f.map(x => over(x, p) + by * upright(x))) : 0; },
    between(low, high) {
      const a = surface(low), b = surface(high);
      if (a.roof === b.roof) return roof.faces.map((f, face) => ({ region: [f.loop], top: plane(f, b.more(f)), bottom: plane(f, a.more(f)), face }));
      return b.roof.faces.flatMap((t, face) => {
        const top = plane(t, b.more(t)), under = a.roof.faces.flatMap(u => shared(t.loop, u.loop).map((region): Patch => ({ region, top, bottom: plane(u, a.more(u)), face })));
        if (plumb) return under;
        // What hangs out past the layer below ends on the cut itself.
        const s = riseOf(t.side), edge = beyond(cut, s, 1), w = left(unit(sub(t.side.b, t.side.a))), n = Math.hypot(1, s), o = t.side.overhang - beyond(cut, s, high - low);
        const p: Pt = [t.side.a[0] - w[0] * o, t.side.a[1] - w[1] * o], slope = edge ? (n - s * edge) / edge : 0;
        const bottom: SlopePlane = { at: p, z: a.roof === roof ? over(t, p) - (t.side.lift ?? 0) + low * n : over(t, p) - (high - low) * n, rise: [-w[0] * slope, -w[1] * slope] };
        const rest = without(t.loop, a.roof);
        return [...under, ...rest.filter(r => region.area(r) > 100).map((region): Patch => ({ region, top, bottom, face }))];
      });
    },
    layer(by) { const s = surface(by); return s.roof.faces.map((f, face) => ({ region: [f.loop], plane: plane(f, s.more(f)), face })); },
  };
}

// ───────────── horns

const RIM = 300;
type Line = readonly [number, number, number];
/** A convex cell cut along a line. */
function split(cell: readonly Pt[], [a, b, c]: Line): (readonly Pt[])[] {
  const v = cell.map(p => { const x = a * p[0] + b * p[1] + c; return Math.abs(x) < 0.05 ? 0 : x; });
  if (v.every(x => x >= 0) || v.every(x => x <= 0)) return [cell];
  const up: Pt[] = [], down: Pt[] = [];
  cell.forEach((p, i) => {
    const j = (i + 1) % cell.length, q = cell[j]!, x = v[i]!, y = v[j]!;
    if (x >= 0) up.push(p);
    if (x <= 0) down.push(p);
    if (x * y < 0) { const k = x / (x - y), m: Pt = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; up.push(m); down.push(m); }
  });
  return [up, down];
}
const turnAt = (p: readonly Pt[], i: number) => cross(sub(p[i]!, p.at(i - 1)!), sub(p[(i + 1) % p.length]!, p[i]!));
/** Triangles of any outline. */
function ears(given: readonly Pt[]): (readonly Pt[])[] {
  const pts = [...given], out: Pt[][] = [];
  while (pts.length > 3) {
    const i = pts.findIndex((p, i) => {
      if (turnAt(pts, i) <= 0) return false;
      const a = pts.at(i - 1)!, b = pts[(i + 1) % pts.length]!;
      return !pts.some(q => q !== a && q !== b && q !== p && cross(sub(p, a), sub(q, a)) >= 0 && cross(sub(b, p), sub(q, p)) >= 0 && cross(sub(a, b), sub(q, b)) >= 0);
    });
    if (i < 0) break;
    out.push([pts.at(i - 1)!, pts[i]!, pts[(i + 1) % pts.length]!]);
    pts.splice(i, 1);
  }
  return [...out, pts];
}
/** The cell with a rim along the given sides, so that a different thickness beside it only shows there. */
function rimmed(pts: readonly Pt[], rim: readonly boolean[]): (readonly Pt[])[] {
  if (!rim.some(x => x)) return [pts];
  const n = pts.length, lines = pts.map((a, i): Line => { const w = left(unit(sub(pts[(i + 1) % n]!, a))); return [w[0], w[1], -dot(w, a) - (rim[i] ? RIM : 0)]; });
  const inner = pts.map((_, i): Pt => { const P = lines.at(i - 1)!, Q = lines[i]!, D = P[0] * Q[1] - P[1] * Q[0]; return [(P[1] * Q[2] - P[2] * Q[1]) / D, (P[2] * Q[0] - P[0] * Q[2]) / D]; });
  if (inner.some((p, i) => dot(sub(inner[(i + 1) % n]!, p), sub(pts[(i + 1) % n]!, pts[i]!)) <= 1)) return [pts];
  return [inner, ...pts.flatMap((a, i) => rim[i] ? [[a, pts[(i + 1) % n]!, inner[(i + 1) % n]!, inner[i]!].filter((p, k, l) => gap(p, l.at(k - 1)!) > 0.05)] : [])];
}

function bent(roof: Roof, horns: readonly Horn[], cut: EdgeCut, base: Mm, high: Mm, near?: Pt): Shape {
  const eaves = Math.max(...roof.lines.filter(l => l.kind === 'eaves').map(l => over(roof.faces[l.face]!, l.piece.a)));
  /** How far a point goes along: not at the eaves, fully on the ridge, and less further back. */
  const pull = (f: RoofFace, p: Pt) => horns.reduce((sum, h) => {
    if (!h.faces.includes(f)) return sum;
    const t = Math.max(0, Math.min(1, 1 - dot(sub(h.at, p), h.u) / h.from)), w = Math.max(0, Math.min(1, (over(f, p) - eaves) / (h.high - eaves)));
    return { up: sum.up + h.up * (h.straight ? t : t * t) * w, x: sum.x + h.u[0] * h.out * t * w, y: sum.y + h.u[1] * h.out * t * w };
  }, { up: 0, x: 0, y: 0 });
  const moved = (p: Pt): Pt => { const f = facesAt(roof, p)[0]; if (!f) return p; const d = pull(f, p); return [p[0] + d.x, p[1] + d.y]; };

  const corners: Corner[] = [], tris: Tri[] = [], grid = new Map<string, Corner[]>();
  const corner = (p: Pt, z: Mm): Corner => {
    const x = Math.round(p[0]), y = Math.round(p[1]);
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const c of grid.get(`${i},${j}`) ?? []) if (gap(c.p, p) < 0.5) return c;
    const c = { p, z, k: 1 }, key = `${x},${y}`, l = grid.get(key);
    if (l) l.push(c); else grid.set(key, [c]);
    corners.push(c);
    return c;
  };
  const plane = ([a, b, c]: Tri['c'], z: (c: Corner) => Mm): SlopePlane => {
    const u = sub(b.p, a.p), v = sub(c.p, a.p), D = cross(u, v), du = z(b) - z(a), dv = z(c) - z(a);
    return { at: a.p, z: z(a), rise: [(du * v[1] - dv * u[1]) / D, (dv * u[0] - du * v[0]) / D] };
  };
  roof.faces.forEach((f, face) => {
    const pts = f.loop.map(l => l.a), own = horns.filter(h => h.faces.includes(f)), convex = pts.every((_, i) => turnAt(pts, i) > 0);
    const rim = f.loop.map(l => { const m: Pt = [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], o = facesAt(roof, m).find(x => x !== f); return !!o && (Math.abs(upright(o) - upright(f)) > 1e-3 || own.some(h => !h.gable && h.up && h.faces.includes(o) && Math.abs(dot(unit(sub(l.b, l.a)), h.u)) < 0.999)); });
    let cells = convex ? rimmed(pts, rim) : ears(pts);
    if (own.length && f.loop.some(l => over(f, l.a) < eaves - 1)) cells = cells.flatMap(c => split(c, [f.rise[0], f.rise[1], (f.side.lift ?? 0) - dot(f.rise, f.at) - eaves]));
    // Closer together near the end, where a horn is steepest. One over a hip runs over more faces, so wider there.
    for (const h of own) for (let i = 0, n = h.gable ? 7 : 5; i <= n; i++) cells = cells.flatMap(c => split(c, [-h.u[0], -h.u[1], dot(h.at, h.u) - h.from * (i / n) ** 1.3]));
    for (const c of cells) {
      if (near && !c.some(p => gap(p, near) < 1)) continue;
      const put = (p: Pt) => { const d = pull(f, p); return corner([p[0] + d.x, p[1] + d.y], over(f, p) + d.up); }, all = c.map(put);
      // A twisted piece gets its middle too, so a cut through it runs on without steps.
      const m: Pt = [c.reduce((n, p) => n + p[0], 0) / c.length, c.reduce((n, p) => n + p[1], 0) / c.length], [u, v, w] = all, r = c.length > 3 ? plane([u!, v!, w!], q => q.z) : null;
      if (r && all.some(q => Math.abs(r.z + dot(r.rise, sub(q.p, r.at)) - q.z) > 30)) { const o = put(m); all.forEach((q, i) => tris.push({ c: [o, q, all[(i + 1) % all.length]!], face })); }
      else for (let i = 1; i + 1 < all.length; i++) if (cross(sub(all[i]!.p, all[0]!.p), sub(all[i + 1]!.p, all[0]!.p)) > 1) tris.push({ c: [all[0]!, all[i]!, all[i + 1]!], face });
    }
  });
  const steep = new Map<Corner, number[]>(), slopes = roof.faces.map(() => new Map<Corner, Pt[]>());
  for (const t of tris) { const { rise } = plane(t.c, c => c.z), k = Math.hypot(1, rise[0], rise[1]), own = slopes[t.face]!; for (const c of t.c) { const s = own.get(c); if (s) s.push(rise as Pt); else own.set(c, [rise as Pt]); const l = steep.get(c); if (l) l.push(k); else steep.set(c, [k]); } }
  for (const [c, l] of steep) c.k = l.reduce((a, b) => a + b, 0) / l.length;

  /** Within one face, so a ridge stays sharp. */
  const slope = (face: number, c: Corner): Pt => { const l = slopes[face]!.get(c)!; return [l.reduce((n, r) => n + r[0], 0) / l.length, l.reduce((n, r) => n + r[1], 0) / l.length]; };
  // The eaves of every layer: how far out a corner goes there, and how steep the roof is beside it.
  const outerSides = new Set<string>(), rims: { readonly a: Corner; readonly b: Corner; readonly face: number }[] = [], fall = new Map<Corner, { rise: number[]; out: Pt[] }>();
  if (cut !== 'vertical') for (const l of roof.lines) if (l.kind === 'eaves' && beyond(cut, riseOf(roof.faces[l.face]!.side), 1)) {
    const u = unit(sub(l.piece.b, l.piece.a)), long = gap(l.piece.a, l.piece.b), on = (c: Corner) => { const v = sub(c.p, l.piece.a), s = dot(v, u); return Math.abs(cross(u, v)) < 0.5 && s > -0.5 && s < long + 0.5; };
    for (const [k, t] of tris.entries()) if (t.face === l.face) for (let i = 0; i < 3; i++) {
      const a = t.c[i]!, b = t.c[(i + 1) % 3]!;
      if (!on(a) || !on(b)) continue;
      rims.push({ a, b, face: t.face });
      outerSides.add(`${k}/${i}`);
      for (const c of [a, b]) { const x = fall.get(c) ?? { rise: [], out: [] }; x.rise.push(Math.max(0, dot(plane(t.c, q => q.z).rise, left(u)))); if (!x.out.some(o => dot(o, left(u)) < -0.999)) x.out.push([u[1], -u[0]]); fall.set(c, x); }
    }
  }
  const riseAt = (c: Corner) => { const { rise } = fall.get(c)!; return rise.reduce((a, b) => a + b, 0) / rise.length; };
  /** The corner of a layer at the eaves. Where two eaves meet it stays on both. */
  const hung = (c: Corner, up: Mm): Pt => { const [m, n = m] = fall.get(c)!.out, d = beyond(cut, riseAt(c), up - base) / (1 + dot(m!, n!)); return [c.p[0] + (m![0] + n![0]) * d, c.p[1] + (m![1] + n![1]) * d]; };
  const hungZ = (c: Corner, at: Mm, up: Mm) => c.z + up * c.k - beyond(cut, riseAt(c), at - base) * riseAt(c);
  /** Outside the faces: the layer itself as far as the one below it goes, then what ends on the cut. */
  const goesOn = (c: Corner, face: number) => rims.filter(r => r.face === face && (r.a === c || r.b === c)).length > 1;
  const eavesOf = (low: Mm, high: Mm): Patch[] => rims.flatMap(({ a, b, face }) => ([[base, low, low], [low, high, null]] as const).flatMap(([from, to, under]) => {
    if (to - from < 1e-6) return [];
    const q = [{ c: b, at: from }, { c: a, at: from }, { c: a, at: to }, { c: b, at: to }].map(({ c, at }) => ({ of: c, p: hung(c, at), k: 1, z: 0, top: hungZ(c, at, high), low: hungZ(c, at, under ?? at) }));
    return [[q[0]!, q[1]!, q[2]!], [q[0]!, q[2]!, q[3]!]].flatMap((c, k): Patch[] => cross(sub(c[1]!.p, c[0]!.p), sub(c[2]!.p, c[0]!.p)) > 1 ? [{ region: [loopOf(c.map(x => x.p))], top: plane(c as unknown as Tri['c'], x => (x as typeof q[0]).top), bottom: plane(c as unknown as Tri['c'], x => (x as typeof q[0]).low), face, seams: k ? [0, ...(under === null ? [] : [1]), ...(goesOn(b, face) ? [2] : [])] : [0, ...(goesOn(a, face) ? [1] : []), 2], bend: c.map(x => slope(face, x.of)) }] : []);
  }));

  const regions = tris.map(t => [loopOf(t.c.map(c => c.p))]), level = (t: Tri, up: Mm) => plane(t.c, c => c.z + up * c.k);
  /** Only bodies need these, a look at one height doesn't. */
  let made: { readonly bends: readonly (readonly Pt[])[]; readonly seams: readonly (readonly number[])[] } | null = null;
  const forBodies = () => {
    if (made) return made;
    const names = new Map(corners.map((c, i) => [c, i])), uses = new Map<number, number>();
    const side = (t: Tri, i: number) => { const a = names.get(t.c[i]!)!, b = names.get(t.c[(i + 1) % 3]!)!; return (Math.min(a, b) * corners.length + Math.max(a, b)) * roof.faces.length + t.face; };
    for (const t of tris) for (let i = 0; i < 3; i++) { const k = side(t, i); uses.set(k, (uses.get(k) ?? 0) + 1); }
    return made = { bends: tris.map(t => t.c.map(c => slope(t.face, c))), seams: tris.map((t, k) => [0, 1, 2].filter(i => uses.get(side(t, i))! > 1 || outerSides.has(`${k}/${i}`))) };
  };
  const lines = roof.lines.map((l): RoofLine => ({ ...l, piece: { a: moved(l.piece.a), b: moved(l.piece.b), turn: 0 } }));
  const outer = (p: Pt) => { const c = [...fall.keys()].find(c => gap(c.p, p) < 1); return c ? hung(c, high) : p; };
  return {
    roof, horns, moved: p => moved(p), lines,
    outline: horns.some(h => h.out) || rims.length ? around(lines.filter(l => l.kind === 'eaves' || l.kind === 'gable').map(({ piece: { a, b } }) => ({ a: outer(a), b: outer(b), turn: 0 }))) ?? roof.outline : roof.outline,
    at(p, up) {
      const c = corners.find(c => gap(c.p, p) < 1);
      if (c) return c.z + up * c.k;
      const i = regions.findIndex(r => r[0]!.every(({ a, b }) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > -2000)), s = i < 0 ? null : level(tris[i]!, up);
      return s ? s.z + dot(s.rise, sub(p, s.at)) : 0;
    },
    between(low, high) { const { bends, seams } = forBodies(); return tris.map((t, i): Patch => ({ region: regions[i]!, top: level(t, high), bottom: level(t, low), face: t.face, seams: seams[i]!, bend: bends[i]! })).concat(eavesOf(low, high)); },
    layer: up => tris.map((t, i) => ({ region: regions[i]!, plane: level(t, up), face: t.face })),
  };
}
/** Loose sides, end to end. */
function around(all: readonly Piece[]): Loop | null {
  const rest = [...all], out = [rest.shift()!];
  while (rest.length) {
    const i = rest.findIndex(p => gap(p.a, out.at(-1)!.b) < 1);
    if (i < 0) return null;
    out.push(rest.splice(i, 1)[0]!);
  }
  return out.map((p, i) => ({ ...p, b: out[(i + 1) % out.length]!.a }));
}
