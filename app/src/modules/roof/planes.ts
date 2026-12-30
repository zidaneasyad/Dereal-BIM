/** From sides to roof faces. Every sloped side carries one plane that rises inward from the wall line; a face is where its plane is the lowest that can reach. */
import type { Deg, Loop, Mm, Piece, Pt, Vec } from '../../contracts';
import { inLoop, loopArea } from '../../core/geo/region';
import { cross, dist, dot, left, sub, unit } from '../../core/geo/vec';

/** One side of the wall outline, material on its left. */
export interface RoofSide { readonly part: string; readonly a: Pt; readonly b: Pt; readonly slope: boolean; readonly pitch: Deg; readonly overhang: Mm; /** Height of its plane at the wall line, for a layer above or below the reference surface. */ readonly lift?: Mm }
/** Height above the wall line: the lift of its side at `at`, then `rise` per mm. */
export interface RoofFace { readonly side: RoofSide; readonly loop: Loop; readonly at: Pt; readonly rise: Vec }
export interface RoofLine { readonly kind: 'ridge' | 'hip' | 'valley' | 'eaves' | 'gable'; readonly piece: Piece; /** The face on its left. */ readonly face: number; /** The side it lies on; empty inside the roof. */ readonly part: string }
export interface Roof { readonly outline: Loop; readonly faces: readonly RoofFace[]; readonly lines: readonly RoofLine[] }

/** c[0] x + c[1] y + c[2] */
type Linear = readonly [number, number, number];
const value = (f: Linear, p: Pt) => f[0] * p[0] + f[1] * p[1] + f[2];
const less = (f: Linear, g: Linear): Linear => [f[0] - g[0], f[1] - g[1], f[2] - g[2]];
const NEAR = 0.01;

/** A convex cell cut along f = 0. One cell when the line only touches it. */
function split(cell: readonly Pt[], f: Linear): Pt[][] {
  const g = Math.hypot(f[0], f[1]);
  if (g < 1e-9) return [[...cell]];
  const v = cell.map(p => { const x = value(f, p) / g; return Math.abs(x) < 1e-4 ? 0 : x; });
  if (v.every(x => x >= 0) || v.every(x => x <= 0)) return [[...cell]];
  const up: Pt[] = [], down: Pt[] = [];
  cell.forEach((p, i) => {
    const j = (i + 1) % cell.length, q = cell[j]!, x = v[i]!, y = v[j]!;
    if (x >= 0) up.push(p);
    if (x <= 0) down.push(p);
    if (x * y < 0) { const k = x / (x - y), m: Pt = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; up.push(m); down.push(m); }
  });
  return [up, down];
}
const loopOf = (pts: readonly Pt[]): Loop => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]!, turn: 0 }));
/** Without the points that lie on a straight line. */
const straight = (pts: readonly Pt[]) => pts.filter((p, i) => { const a = pts.at(i - 1)!, b = pts[(i + 1) % pts.length]!; return Math.abs(cross(unit(sub(b, a)), sub(p, a))) > NEAR; });

/** Sides run counterclockwise. Null when these sides don't close to one roof. */
export function solve(given: readonly RoofSide[]): Roof | null {
  // Two sides in one line with the same roof are one.
  const all = [...given];
  for (let i = 0; all.length > 3 && i < all.length; i++) {
    const j = (i + 1) % all.length, p = all[i]!, q = all[j]!;
    if (Math.abs(cross(unit(sub(p.b, p.a)), unit(sub(q.b, q.a)))) > 1e-4 || p.slope !== q.slope || p.pitch !== q.pitch || p.overhang !== q.overhang) continue;
    all[i] = { ...p, b: q.b };
    all.splice(j, 1);
    i = -1;
  }
  const n = all.length, S = all.map(side => {
    const u = unit(sub(side.b, side.a)), w = left(u), t = side.slope ? Math.tan(side.pitch * Math.PI / 180) : 0, d = -dot(side.a, w);
    return { side, u, rise: [w[0] * t, w[1] * t] as Vec, z: [w[0] * t, w[1] * t, d * t + (side.lift ?? 0)] as Linear, edge: [w[0], w[1], d + side.overhang] as Linear };
  });
  type S = typeof S[0];
  const next = (i: number, by: 1 | -1) => (i + by + n) % n;
  const corners: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const P = S[next(i, -1)]!.edge, Q = S[i]!.edge, D = P[0] * Q[1] - P[1] * Q[0];
    if (Math.abs(D) < 1e-4) {
      if (S[next(i, -1)]!.side.overhang !== S[i]!.side.overhang) return null;
      const { a, overhang: o } = S[i]!.side;
      corners.push([a[0] - Q[0] * o, a[1] - Q[1] * o]);
    } else corners.push([(P[1] * Q[2] - P[2] * Q[1]) / D, (P[2] * Q[0] - P[0] * Q[2]) / D]);
  }
  // An overhang wider than the notch it hangs in turns a side round.
  if (S.some((s, i) => dot(sub(corners[next(i, 1)]!, corners[i]!), s.u) <= NEAR)) return null;
  const outline = loopOf(corners), size = loopArea(outline), sloped = S.filter(s => s.side.slope);
  if (!sloped.length) return null;
  if (sloped.every(s => !s.rise[0] && !s.rise[1])) {
    return { outline, faces: [{ side: S[0]!.side, loop: outline, at: corners[0]!, rise: [0, 0] }], lines: outline.map((piece, i) => ({ kind: 'eaves', piece, face: 0, part: S[i]!.side.part })) };
  }

  // Cut the ground along every side and every corner line; in each cell the same planes can reach.
  const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]), x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
  let ground: Pt[][] = [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
  const middle = (c: readonly Pt[]): Pt => [c.reduce((m, p) => m + p[0], 0) / c.length, c.reduce((m, p) => m + p[1], 0) / c.length];
  const bends = S.map((s, i) => cross(S[next(i, -1)]!.u, s.u)); // at the start of the side; positive is an outer corner
  for (const s of S) ground = ground.flatMap(c => split(c, s.edge));
  ground = ground.filter(c => { const m = middle(c); return inLoop(outline, m[0], m[1]); });
  S.forEach((s, i) => { const o = S[next(i, 1)]!; if (s.side.slope && o.side.slope) ground = ground.flatMap(c => split(c, less(s.z, o.z))); });

  /** At an inner corner a plane stops at the valley. At an outer one it stops at the hip too, unless the outline is simple enough to go past it. */
  const beside = (i: number) => ([1, -1] as const).map(by => ({ o: S[next(i, by)]!, bend: bends[by > 0 ? next(i, 1) : i]! }));
  const reaches = (i: number, p: Pt, free: boolean) => (value(S[i]!.edge, p) >= 0
    // With two pitches at an inner corner the valley comes out beside the corner, so the flatter side goes on a little past its own eaves.
    || beside(i).some(({ o, bend }) => bend < -1e-4 && o.side.slope && value(o.edge, p) >= 0 && value(S[i]!.z, p) >= value(o.z, p))) && beside(i).every(({ o, bend }) => {
    if (Math.abs(bend) < 1e-4 || (bend > 0 && free)) return true;
    const far = o.side.slope ? value(o.z, p) - value(S[i]!.z, p) : value(o.edge, p);
    return bend > 0 ? far >= -1e-6 : far <= 1e-6;
  });
  /** Sides in one line with the same slope share a plane, and so a face where they touch. */
  const first = (i: number) => S.findIndex(s => s.side.slope && Math.abs(s.z[0] - S[i]!.z[0]) + Math.abs(s.z[1] - S[i]!.z[1]) < 1e-9 && Math.abs(s.z[2] - S[i]!.z[2]) < NEAR);
  const lowest = (c: Pt[], free: boolean): { c: Pt[]; of: number }[] | null => {
    const m = middle(c), able = S.flatMap((s, i) => s.side.slope && reaches(i, m, free) ? [i] : []);
    if (!able.length) return null;
    const of = able.reduce((k, i) => value(S[i]!.z, m) < value(S[k]!.z, m) - 1e-6 ? i : k);
    for (const i of able) if (i !== of) {
      const two = split(c, less(S[i]!.z, S[of]!.z));
      if (two.length < 2) continue;
      const parts = two.map(x => lowest(x, free));
      return parts.every(x => x) ? parts.flatMap(x => x!) : null;
    }
    return [{ c, of: first(of) }];
  };
  const convex = bends.every(b => b > -1e-4);
  for (const free of convex ? [true] : [false, true]) {
    const cells = ground.map(c => lowest(c, free));
    const roof = cells.every(c => c) && join(cells.flatMap(c => c!));
    if (roof) return roof;
  }
  return null;

  /** Cells into faces, with the lines between them. Null as soon as something isn't a roof: a step, a loose part, a side without its own face. */
  function join(cells: readonly { c: Pt[]; of: number }[]): Roof | null {
    const nodes: Pt[] = [], owner = new Map<string, number>();
    const node = (p: Pt) => { const k = nodes.findIndex(q => dist(p, q) < NEAR); return k < 0 ? nodes.push(p) - 1 : k; };
    const rings = cells.map(({ c, of }) => ({ of, ids: c.map(node).filter((k, i, l) => k !== l.at(i - 1)) }));
    for (const { of, ids } of rings) ids.forEach((a, i) => {
      const b = ids[(i + 1) % ids.length]!, A = nodes[a]!, L = dist(A, nodes[b]!), u = unit(sub(nodes[b]!, A));
      const on = nodes.flatMap((p, k) => { const v = sub(p, A), s = dot(u, v); return s > NEAR && s < L - NEAR && Math.abs(cross(u, v)) < NEAR ? [{ k, s }] : []; }).sort((x, y) => x.s - y.s).map(x => x.k);
      [a, ...on, b].forEach((k, j, l) => { if (j) owner.set(`${l[j - 1]},${k}`, of); });
    });

    // Round every face, material on the left.
    const faces: RoofFace[] = [], faceOf = new Map<string, number>(), edges = [...owner].flatMap(([key, of]) => { const [i, j] = key.split(',').map(Number) as [number, number]; return owner.get(`${j},${i}`) === of ? [] : [{ key, of, i, j }]; });
    const from = new Map<string, typeof edges>(), way = (e: typeof edges[0]) => sub(nodes[e.j]!, nodes[e.i]!);
    for (const e of edges) { const k = `${e.of}/${e.i}`, l = from.get(k); if (l) l.push(e); else from.set(k, [e]); }
    // Where two parts only touch in a point, the sharpest turn to the left keeps them apart.
    const after = (e: typeof edges[0]) => { const v = way(e), turn = (o: typeof e) => Math.atan2(cross(v, way(o)), dot(v, way(o))); return from.get(`${e.of}/${e.j}`)?.reduce((a, b) => turn(b) > turn(a) ? b : a); };
    for (const e of edges) {
      if (faceOf.has(e.key)) continue;
      const pts: Pt[] = [];
      for (let x: typeof e | undefined = e; x && !faceOf.has(x.key); x = after(x)) { pts.push(nodes[x.i]!); faceOf.set(x.key, faces.length); }
      const { side, rise } = S[e.of]!, loop = loopOf(straight(pts));
      if (!(loopArea(loop) > 0)) return null;
      faces.push({ side, loop, at: side.a, rise });
    }

    const found: { key: string; kind: RoofLine['kind']; face: number; part: string; a: Pt; b: Pt }[] = [];
    for (const { key, of: e, i, j } of edges) {
      const g = owner.get(`${j},${i}`), a = nodes[i]!, b = nodes[j]!, E = S[e]!, face = faceOf.get(key)!;
      if (g === undefined) {
        const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = S.findIndex((s, i) => Math.abs(value(s.edge, m)) < 1 && dot(s.u, sub(b, a)) > 0 && dot(sub(m, corners[i]!), s.u) > 0 && dot(sub(m, corners[next(i, 1)]!), s.u) < 0);
        if (k < 0) return null;
        const own = S[k]!.side.slope && first(k) === e;
        // Beside a corner the neighbour may reach a little further, when the two overhangs or pitches differ.
        if (S[k]!.side.slope && !own && ![1, -1].some(by => { const o = next(k, by as 1); return S[o]!.side.slope && first(o) === e; })) return null;
        found.push({ key: `${face}/${k}`, kind: own ? 'eaves' : 'gable', face, part: S[k]!.side.part, a, b });
        continue;
      }
      const G = S[g]!, step = less(E.z, G.z);
      if (Math.abs(value(step, a)) > 0.5 || Math.abs(value(step, b)) > 0.5) return null;
      if (e > g) continue;
      const u = unit(sub(b, a)), falls = dot(sub(E.rise, G.rise), left(u)) < 0;
      found.push({ key: `${face}|${faceOf.get(`${j},${i}`)}`, kind: !falls ? 'valley' : Math.abs(dot(E.rise, u)) < 1e-4 ? 'ridge' : 'hip', face, part: '', a, b });
    }
    // Every sloped side has its own edge, and no face hangs loose from the eaves.
    const eaves = found.filter(x => x.kind === 'eaves');
    if (new Set(eaves.map(x => x.part)).size < sloped.length || new Set(eaves.map(x => x.face)).size < faces.length) return null;
    if (Math.abs(faces.reduce((m, f) => m + loopArea(f.loop), 0) - size) > 100 + size * 1e-6) return null;

    const lines: RoofLine[] = [];
    for (const key of new Set(found.map(x => x.key))) {
      const own = found.filter(x => x.key === key), o = own[0]!, u = unit(sub(o.b, o.a)), at = (p: Pt) => dot(sub(p, o.a), u);
      let run: { a: Pt; b: Pt } | null = null;
      for (const x of own.sort((x, y) => at(x.a) - at(y.a))) {
        if (run && dist(run.b, x.a) < NEAR) { run.b = x.b; continue; }
        if (run) lines.push({ kind: o.kind, piece: { ...run, turn: 0 }, face: o.face, part: o.part });
        run = { a: x.a, b: x.b };
      }
      lines.push({ kind: o.kind, piece: { ...run!, turn: 0 }, face: o.face, part: o.part });
    }
    return { outline, faces, lines };
  }
}
