/** The parts of a railing and how they meet: rails mitred at corners, posts under or beside them, a bay between two posts. */
import type { Mesh, Mm, PathShape, Piece, Pt, ResolvedElement, Solid, Vec } from '../../contracts';
import { pushEdges } from '../../core/edit/stretch';
import { gap, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';

export type R = readonly [number, number];
export type Ed = { readonly add?: readonly number[]; readonly move?: readonly R[]; readonly drop?: readonly number[]; /** Bays with an infill of their own, by a place in them. */ readonly bays?: readonly (readonly [number, string])[] };
export type Line = ReturnType<typeof lineOf>;
export const ln = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });

/** Another railing that goes on where this one ends: its drawn line, and how far beside it that railing stands. */
export interface Next { readonly line: Piece; readonly side: number }

/** The line of the railing with its heights. next: what goes on before its start and after its end, so the rails can meet there. */
export function lineOf(el: ResolvedElement, level: Mm, next: readonly [Next | null, Next | null] = [null, null]) {
  const s = el.shape as PathShape, base = Number(el.set.baseOffset) || 0, side = Number(el.set.sideOffset) || 0, raw = piecesOf(s, false), closed = raw.length > 2 && gap(s.pts[0]!, s.pts.at(-1)!) < 1;
  const on: readonly (Next | null)[] = closed ? [{ line: raw.at(-1)!, side }, { line: raw[0]!, side }] : next, all = [...(on[0] ? [on[0]] : []), ...raw.map(line => ({ line, side })), ...(on[1] ? [on[1]] : [])], i0 = on[0] ? 1 : 0;
  const ring = all.some(x => x.side) ? pushEdges({ pts: [all[0]!.line.a, ...all.map(x => x.line.b)], turns: all.map(x => x.line.turn) }, false, all.map(x => x.side)) : null, lines = ring ? piecesOf(ring, false) : all.map(x => x.line);
  const pieces = lines.slice(i0, i0 + raw.length), before = on[0] ? lines[0]! : null, after = on[1] ? lines.at(-1)! : null;
  const lens = pieces.map(band.length), starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0)), total = lens.reduce((a, b) => a + b, 0);
  const z = s.pts.map((_, i) => level + (s.heights?.[i] ?? base)), made = new Map<number, readonly Piece[]>();
  /** The line t beside each piece, mitred at the corners. */
  const beside = (t: number): readonly Piece[] => {
    if (!t) return pieces;
    let r = made.get(t);
    if (!r) {
      const all = [...(before ? [before] : []), ...pieces, ...(after ? [after] : [])], off = pushEdges({ pts: [all[0]!.a, ...all.map(p => p.b)], turns: all.map(p => p.turn) }, false, all.map(() => t));
      r = off ? piecesOf(off, false).slice(before ? 1 : 0, (before ? 1 : 0) + pieces.length) : pieces.map(p => band.parallel(p, t) ?? p);
      made.set(t, r);
    }
    return r;
  };
  const pieceAt = (d: number) => Math.max(0, lens.findIndex((L, i) => i === lens.length - 1 || d < starts[i]! + L));
  return {
    raw, side, pieces, lens, starts, total, z, closed, before, after, beside, pieceAt,
    at(d: number) {
      const c = Math.max(0, Math.min(total, d)), k = pieceAt(c), u = c - starts[k]!;
      return { p: band.at(pieces[k]!, u, 0), dir: band.directionAt(pieces[k]!, u), z: z[k]! + (z[k + 1]! - z[k]!) * u / (lens[k]! || 1) };
    },
  };
}

const part = (p: Piece, f0: number, f1: number): Piece => ({ a: f0 ? band.at(p, band.length(p) * f0, 0) : p.a, b: f1 < 1 ? band.at(p, band.length(p) * f1, 0) : p.b, turn: p.turn * (f1 - f0) });
/** The line t beside piece k from s to s (along the whole railing): up to the mitre at a corner, square anywhere else. */
export function edge(g: Line, k: number, a: number, b: number, t: number): Piece {
  const f0 = Math.max(0, (a - g.starts[k]!) / g.lens[k]!), f1 = Math.min(1, (b - g.starts[k]!) / g.lens[k]!), whole = g.beside(t)[k]!;
  if (f0 < 1e-6 && f1 > 1 - 1e-6) return whole;
  const p = part(t ? band.parallel(g.pieces[k]!, t) ?? g.pieces[k]! : g.pieces[k]!, Math.max(0, f0), f1);
  return { ...p, ...(f0 < 1e-6 && { a: whole.a }), ...(f1 > 1 - 1e-6 && { b: whole.b }) };
}

/** A flat body along piece k from s to s, t across, lo to hi above the line it stands on. */
export function bar(g: Line, k: number, a: number, b: number, [t0, t1]: R, lo: number, hi: number, mat: string): Solid[] {
  if (b - a < 1) return [];
  const at = (s: number) => g.z[k]! + (g.z[k + 1]! - g.z[k]!) * (s - g.starts[k]!) / g.lens[k]!, slope = Math.abs(g.z[k + 1]! - g.z[k]!) > 0.1, right = edge(g, k, a, b, t0), left = edge(g, k, a, b, t1);
  const n = slope && right.turn ? Math.max(1, Math.ceil(Math.abs(right.turn) / 12)) : 1;
  return Array.from({ length: n }, (_, i): Solid => {
    const rp = part(right, i / n, (i + 1) / n), lp = part(left, i / n, (i + 1) / n), ra = slope ? ln(rp.a, rp.b) : rp, la = slope ? ln(lp.a, lp.b) : lp;
    const region = [[ra, ln(ra.b, la.b), band.reverse(la), ln(la.a, ra.a)]], s0 = a + (b - a) * i / n, s1 = a + (b - a) * (i + 1) / n, z0 = at(s0), z1 = at(s1);
    if (!slope) return { solid: 'prism', region, z: [z0 + lo, z0 + hi], mat };
    const p0 = g.at(s0).p, p1 = g.at(s1).p, run = gap(p0, p1) || 1, u = [(p1[0] - p0[0]) / run, (p1[1] - p0[1]) / run] as const, k2 = (z1 - z0) / run;
    const plane = (up: number) => ({ at: p0, z: z0 + up, rise: [u[0] * k2, u[1] * k2] as const }), zs = region[0]!.map(q => z0 + ((q.a[0] - p0[0]) * u[0] + (q.a[1] - p0[1]) * u[1]) * k2);
    return { solid: 'prism', region, z: [Math.min(...zs) + lo, Math.max(...zs) + hi], mat, top: plane(hi), bottom: plane(lo) };
  });
}

/** A round bar along the line from s to s, t beside it, its middle "up" above the line. Mitred at every corner. */
export function tube(g: Line, from: number, to: number, t: number, up: number, r: number, mat: string): Solid & Mesh {
  const spots: { p: Pt; z: number; din: Vec; dout: Vec }[] = [], add = (k: number, s: number) => {
    const u = s - g.starts[k]!, d = band.directionAt(g.pieces[k]!, u), last = spots.at(-1), p = band.at(g.pieces[k]!, u, 0), z = g.z[k]! + (g.z[k + 1]! - g.z[k]!) * u / g.lens[k]!;
    if (last && gap(last.p, p) < 0.5) last.dout = d; else spots.push({ p, z, din: d, dout: d });
  };
  g.pieces.forEach((p, k) => {
    const a = Math.max(from, g.starts[k]!), b = Math.min(to, g.starts[k]! + g.lens[k]!), n = Math.max(1, Math.ceil(Math.abs(p.turn) * (b - a) / g.lens[k]! / 10));
    if (b - a > 0.5) for (let i = 0; i <= n; i++) add(k, a + (b - a) * i / n);
  });
  if (from < 0.5 && g.before) spots[0]!.din = band.directionAt(g.before, band.length(g.before));
  if (to > g.total - 0.5 && g.after) spots.at(-1)!.dout = band.directionAt(g.after, 0);
  const N = 12, at: number[] = [], faces: number[][] = [];
  for (const { p, z, din, dout } of spots) {
    const q = Math.max(0.2, 1 + din[0] * dout[0] + din[1] * dout[1]), m = [-(din[1] + dout[1]) / q, (din[0] + dout[0]) / q] as const;
    for (let j = 0; j < N; j++) { const a = j / N * 2 * Math.PI, c = t + r * Math.cos(a); at.push(p[0] + m[0] * c, p[1] + m[1] * c, z + up + r * Math.sin(a)); }
  }
  for (let i = 1; i < spots.length; i++) for (let j = 0; j < N; j++) { const a = (i - 1) * N, b = i * N, e = (j + 1) % N; faces.push([a + j, a + e, b + e, b + j]); }
  faces.push(Array.from({ length: N }, (_, j) => N - 1 - j), Array.from({ length: N }, (_, j) => (spots.length - 1) * N + j));
  return { solid: 'mesh', mat, at, faces, smooth: true, built: true };
}

/** The stretches that gates leave. */
export function runsOf(total: number, holes: readonly R[]): R[] {
  let r: R[] = [[0, total]];
  for (const [h0, h1] of holes) r = r.flatMap(([a, b]): R[] => h1 <= a || h0 >= b ? [[a, b]] : [...(h0 > a ? [[a, h0] as R] : []), ...(h1 < b ? [[h1, b] as R] : [])]);
  return r.filter(([a, b]) => b - a > 1);
}
/** Posts at the ends, the corners and both sides of a gate, and in equal steps between them. firm: it stays whatever the spacing. */
export function postsAt(g: Pick<Line, 'lens' | 'starts' | 'total'>, sp: number, sz: number, ed: Ed | null, hs: readonly R[]): { readonly s: number; readonly firm: boolean }[] {
  const cl = (s: number) => Math.max(0, Math.min(g.total, s)), tol = Math.max(sz * 0.6, 5), drop = ed?.drop ?? [];
  const all: { s: number; firm: boolean }[] = [{ s: g.total, firm: true }], free = (s: number) => !drop.some(d => Math.abs(d - s) <= tol);
  const own = (ed?.add ?? []).filter(s => s >= 0 && s <= g.total).map(s => ({ s, firm: false }));
  g.lens.forEach((L, k) => {
    const a = g.starts[k]!, n = Math.max(1, Math.ceil(L / sp - 1e-6));
    all.push({ s: a, firm: true });
    for (let i = 1; i < n; i++) { const s = a + L * i / n; if (free(s)) all.push({ s, firm: false }); }
  });
  for (const [f, t] of ed?.move ?? []) { const i = all.findIndex(x => Math.abs(x.s - f) <= Math.max(sz * 2, sp * 0.4)); if (i >= 0) all[i] = { s: cl(t), firm: all[i]!.firm }; }
  all.push(...own);
  return [...all.filter(x => !hs.some(([a, b]) => x.s > a + tol && x.s < b - tol)), ...hs.flatMap(([a, b]) => [{ s: cl(a), firm: true }, { s: cl(b), firm: true }])]
    .sort((a, b) => a.s - b.s || Number(b.firm) - Number(a.firm)).reduce<typeof all>((o, x) => { const q = o.at(-1); if (!q || Math.abs(x.s - q.s) > tol) o.push(x); else if (x.firm && !q.firm) o[o.length - 1] = x; return o; }, []);
}
