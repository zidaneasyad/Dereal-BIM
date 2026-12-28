import type { Box, Loop, Piece, Pt, Region, RegionApi } from '../../contracts';
import { type Track, at, loc, locate, track } from './band';


export function loopArea(l: Loop): number {
  let sum = 0;
  const o = l[0]?.a ?? [0, 0];
  for (const p of l) {
    sum += ((p.a[0] - o[0]) * (p.b[1] - o[1]) - (p.a[1] - o[1]) * (p.b[0] - o[0])) / 2;
    if (p.turn) { const T = track(p); if (T.arc) sum += T.R * T.R / 2 * (T.f - Math.sin(T.f)); }
  }
  return sum;
}

/** Counts chords crossed to the right, and flips once more for every arc segment the point lies in. */
export function inLoop(l: Loop, x: number, y: number): boolean {
  let is = false;
  for (const { a, b, turn } of l) {
    if (a[1] > y !== b[1] > y && x < a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) is = !is;
    if (!turn) continue;
    const T = track({ a, b, turn }), side = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (T.arc && (x - T.cx) ** 2 + (y - T.cy) ** 2 < T.R * T.R && side * T.sg < 0) is = !is;
  }
  return is;
}

export const growBox = (b: Box, by: number): Box => [b[0] - by, b[1] - by, b[2] + by, b[3] + by];
export const boxesTouch = (a: Box, b: Box): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
export function boxOf(pieces: Iterable<Piece>): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const p of pieces) {
    grow(p.a[0], p.a[1]);
    grow(p.b[0], p.b[1]);
    if (!p.turn) continue;
    const T = track(p);
    if (!T.arc) continue;
    // The furthest points of a circle count when the arc passes them.
    const lo = Math.min(T.a0, T.a0 + T.f), hi = Math.max(T.a0, T.a0 + T.f);
    for (let k = Math.ceil(lo / (Math.PI / 2)); k * Math.PI / 2 <= hi; k++) grow(T.cx + T.R * Math.cos(k * Math.PI / 2), T.cy + T.R * Math.sin(k * Math.PI / 2));
  }
  return [x0, y0, x1, y1];
}

/** Middle of the area. Arcs count as their chord, which is enough for a height on a slope. */
export function centroid(r: Region): Pt {
  let A = 0, X = 0, Y = 0;
  const o = r[0]?.[0]?.a ?? [0, 0];
  for (const l of r) for (const { a, b } of l) {
    const ax = a[0] - o[0], ay = a[1] - o[1], bx = b[0] - o[0], by = b[1] - o[1], c = ax * by - ay * bx;
    A += c; X += (ax + bx) * c; Y += (ay + by) * c;
  }
  return A ? [o[0] + X / 3 / A, o[1] + Y / 3 / A] : o;
}

/** Loops into regions: every hole goes to the outside loop around it. */
export function regionsOf(loops: readonly Loop[]): Region[] {
  const areas = loops.map(loopArea), outer = loops.filter((_, i) => areas[i]! > 0).map(l => [l]), out: Loop[][] = outer;
  loops.forEach((l, i) => {
    if (areas[i]! >= 0) return;
    const p = l[0]!.a;
    (out.find(r => inLoop(r[0]!, p[0], p[1])) ?? out[0])?.push(l);
  });
  return out;
}

/** Splits one piece where it crosses the upright lines at the given distances along T. */
function splitAt(p: Piece, T: Track, cuts: readonly number[]): Piece[] {
  const P = track(p), marks: number[] = [];
  for (const s of cuts) {
    const o = at(T, s, 0), n = at(T, s, 1), nx = n[0] - o[0], ny = n[1] - o[1];
    if (!P.arc) {
      const c = P.dx * ny - P.dy * nx;
      if (Math.abs(c) > 1e-9) marks.push(((o[0] - P.ax) * ny - (o[1] - P.ay) * nx) / c);
    } else {
      const vx = o[0] - P.cx, vy = o[1] - P.cy, b = vx * nx + vy * ny, q = b * b - vx * vx - vy * vy + P.R * P.R;
      if (q > 0) for (const k of [-b - Math.sqrt(q), -b + Math.sqrt(q)]) { locate(P, o[0] + nx * k, o[1] + ny * k); marks.push(loc.s); }
    }
  }
  const u = [0, ...marks.filter(m => m > 1e-6 && m < P.L - 1e-6).sort((a, b) => a - b), P.L];
  if (u.length === 2) return [p];
  return u.slice(1).map((m, i) => ({ a: i ? at(P, u[i]!, 0) : p.a, b: m === P.L ? p.b : at(P, m, 0), turn: p.turn * (m - u[i]!) / P.L }));
}
const middle = (p: Piece, T: Track): number => { const P = track(p), m = at(P, P.L / 2, 0); locate(T, m[0], m[1]); return loc.s; };

/** A straight piece that lies wholly inside or outside s0 to s1 needs no cutting. Null: it may cross. */
function inRun(p: Piece, T: Track, s0: number, s1: number): boolean | null {
  if (T.arc || Math.abs(p.turn) >= 1e-4) return null;
  locate(T, p.a[0], p.a[1]);
  const a = loc.s;
  locate(T, p.b[0], p.b[1]);
  const b = loc.s, e = 1e-6;
  return (a <= s0 + e && b <= s0 + e) || (a >= s1 - e && b >= s1 - e) ? false : a >= s0 - e && b >= s0 - e && a <= s1 + e && b <= s1 + e ? true : null;
}
/** The pieces cut at s0 and s1, and which of the parts lie between. */
function cutAt(ps: readonly Piece[], T: Track, s0: number, s1: number): { readonly parts: Piece[]; readonly inside: boolean[] } {
  const parts: Piece[] = [], inside: boolean[] = [];
  for (const p of ps) {
    const is = inRun(p, T, s0, s1);
    if (is !== null) { parts.push(p); inside.push(is); }
    else for (const q of splitAt(p, T, [s0, s1])) { const s = middle(q, T); parts.push(q); inside.push(s > s0 && s < s1); }
  }
  return { parts, inside };
}

/** The parts of these pieces with s between s0 and s1 along T, or the parts outside it. */
export function clipPieces(ps: readonly Piece[], T: Track, s0: number, s1: number, keep: 'inside' | 'outside'): Piece[] {
  const { parts, inside } = cutAt(ps, T, s0, s1);
  return parts.filter((_, i) => inside[i] === (keep === 'inside'));
}

/** Cuts a region square across T at s0 and s1. ends: the new closing lines, material on their left. */
export function clipRegion(r: Region, T: Track, s0: number, s1: number, keep: 'inside' | 'outside'): { readonly regions: Region[]; readonly ends: Piece[] } {
  const closed: Loop[] = [], open: Piece[][] = [];
  let cutAny = false;
  for (const loop of r) {
    const { parts, inside } = cutAt(loop, T, s0, s1), kept = inside.map(x => x === (keep === 'inside'));
    if (kept.every(k => k)) { closed.push(loop); continue; }
    cutAny = true;
    const first = kept.findIndex((k, i) => k && !kept[(i + kept.length - 1) % kept.length]);
    if (first < 0) continue;
    for (let i = 0; i < parts.length; i++) {
      const k = (first + i) % parts.length;
      if (!kept[k]) continue;
      if (i && kept[(k + parts.length - 1) % parts.length]) open.at(-1)!.push(parts[k]!); else open.push([parts[k]!]);
    }
  }
  if (!cutAny) return { regions: [r], ends: [] };
  // On each cut, the crossing points in order of t belong together two by two.
  const ends: Piece[] = [], next = new Map<Piece[], Piece[]>();
  for (const [s, up] of [[s0, keep === 'outside'], [s1, keep === 'inside']] as const) {
    const marks: { t: number; run: Piece[]; leaves: boolean; p: Pt }[] = [];
    for (const run of open) for (const leaves of [true, false]) {
      const p = leaves ? run.at(-1)!.b : run[0]!.a;
      locate(T, p[0], p[1]);
      if (Math.abs(loc.s - s) < Math.min(.01, (s1 - s0) / 4)) marks.push({ t: loc.t, run, leaves, p });
    }
    marks.sort((a, b) => a.t - b.t);
    for (let i = 0; i + 1 < marks.length; i += 2) {
      const [from, to] = up ? [marks[i]!, marks[i + 1]!] : [marks[i + 1]!, marks[i]!];
      if (!from.leaves || to.leaves) continue;
      const end: Piece = { a: from.p, b: to.p, turn: 0 };
      ends.push(end);
      from.run.push(end);
      next.set(from.run, to.run);
    }
  }
  const used = new Set<Piece[]>();
  for (const run of open) {
    if (used.has(run)) continue;
    const loop: Piece[] = [];
    for (let x: Piece[] | undefined = run; x && !used.has(x); x = next.get(x)) { used.add(x); loop.push(...x); }
    closed.push(loop);
  }
  return { regions: regionsOf(closed), ends };
}

export const region: RegionApi = {
  area: r => r.reduce((n, l) => n + loopArea(l), 0),
  contains: (r, p) => r.reduce((is, l) => is !== inLoop(l, p[0], p[1]), false),
  box: r => boxOf(r.flat()),
};
