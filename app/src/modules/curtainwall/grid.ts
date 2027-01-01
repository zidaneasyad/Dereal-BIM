/** The grid of a curtain wall, seen from outside: s along it, z up from its foot. A clear area is split by a line: a bar stays, and two clear areas. */
import type { Mm, Pt, Settings } from '../../contracts';

export type Poly = readonly Pt[];
export type Fill = 'glass' | 'solid' | 'louvre' | 'open';
/** What I changed by hand. Everything is found again by a place in it, so it stays where it is when the grid changes. */
export interface Own {
  readonly panels?: readonly (readonly [s: Mm, z: Mm, fill: Fill])[];
  /** off: glass to glass, without a bar. merge: no line at all there. */
  readonly bars?: readonly { readonly at: Pt; readonly to?: Mm; readonly wide?: Mm; readonly off?: true; readonly merge?: true }[];
  /** Lines drawn by hand, straight in any direction. */
  readonly lines?: readonly (readonly [Pt, Pt])[];
}
export interface Panel { readonly area: Poly; readonly fill: Fill; /** Its middle in the clear area it came from. */ readonly at: Pt }
/** home: where the line would be without my changes. */
export interface Bar { readonly area: Poly; readonly dir: 'up' | 'across' | 'free' | 'edge'; readonly home: Pt; readonly pos: Mm; readonly off?: true }
export interface Grid { readonly panels: readonly Panel[]; readonly bars: readonly Bar[] }
export interface Hole { readonly s: readonly [Mm, Mm]; readonly z: readonly [Mm, Mm] }

/** The part of a convex area where nx * s + nz * z >= d. */
function half(p: Poly, nx: number, nz: number, d: number): Poly {
  const out: Pt[] = [], on = (q: Pt) => q[0] * nx + q[1] * nz - d;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!, x = on(a), y = on(b);
    if (x >= 0) out.push(a);
    if ((x > 1e-6 && y < -1e-6) || (x < -1e-6 && y > 1e-6)) out.push([a[0] + (b[0] - a[0]) * x / (x - y), a[1] + (b[1] - a[1]) * x / (x - y)]);
  });
  return out;
}
export const boxOf = (p: Poly) => p.reduce(([a, b, c, d], [s, z]) => [Math.min(a, s), Math.min(b, z), Math.max(c, s), Math.max(d, z)] as const, [Infinity, Infinity, -Infinity, -Infinity] as readonly [number, number, number, number]);
export const areaOf = (p: Poly) => Math.abs(p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]!; return n + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;
export const middle = (p: Poly): Pt => { const [a, b, c, d] = boxOf(p); return [(a + c) / 2, (b + d) / 2]; };
export const rect = (s0: Mm, z0: Mm, s1: Mm, z1: Mm): Poly => [[s0, z0], [s1, z0], [s1, z1], [s0, z1]];
export const isRect = (p: Poly) => { const [a, b, c, d] = boxOf(p); return Math.abs(areaOf(p) - (c - a) * (d - b)) < 1; };
export const inside = (p: Poly, [s, z]: Pt, more = 0) => { const [a, b, c, d] = boxOf(p); return s >= a - more && s <= c + more && z >= b - more && z <= d + more && p.every((q, i) => { const r = p[(i + 1) % p.length]!, L = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return ((r[0] - q[0]) * (z - q[1]) - (r[1] - q[1]) * (s - q[0])) / L >= -more - 1e-6; }); };
const real = (p: Poly) => p.length > 2 && areaOf(p) > 400;

/** Where the lines come between 0 and L. */
export function rule(set: Settings, key: 'col' | 'row', L: Mm): Mm[] {
  const size = Math.max(100, Number(set[`${key}Size`])), n = Math.max(1, Math.min(400, Math.round(Number(set[`${key}Count`])))), from = set[`${key}From`];
  const even = (k: number) => Array.from({ length: k - 1 }, (_, i) => L * (i + 1) / k);
  switch (set[`${key}Rule`]) {
    case 'number': return even(n);
    case 'wave': {
      // Wide and narrow in turn, n panels from one crest to the next, stretched to fit.
      const small = Math.max(100, Math.min(size, Number(set[`${key}Small`]))), w = (i: number) => small + (size - small) * (0.5 + 0.5 * Math.cos(2 * Math.PI * i / Math.max(2, n))), list: number[] = [];
      for (let sum = 0; sum < L && list.length < 400;) { const x = w(list.length); list.push(x); sum += x; }
      const k = L / list.reduce((a, b) => a + b, 0);
      let s = 0;
      return list.slice(0, -1).map(x => (s += x * k));
    }
    case 'sizes': {
      const sizes = (String(set[`${key}Sizes`]).match(/\d+(\.\d+)?/g) ?? []).map(Number).filter(x => x >= 50), list: number[] = [];
      if (!sizes.length) return [];
      for (let s = 0; list.length < 400;) { s += sizes[list.length % sizes.length]!; if (s > L - 50) break; list.push(s); }
      return from === 'end' ? list.map(s => L - s).reverse() : list;
    }
    case 'fixed': {
      const k = Math.floor((L - 50) / size), at = from === 'end' ? L - k * size : from === 'centre' ? (L - Math.floor(L / size) * size) / 2 : size;
      return Array.from({ length: k + 1 }, (_, i) => at + i * size).filter(s => s > 50 && s < L - 50).slice(0, 400);
    }
    default: return even(Math.max(1, Math.ceil(L / size - 1e-6)));
  }
}

/** s0 to s1: what is free between the walls it meets. The rule counts over the drawn length L. */
export function gridOf(set: Settings, L: Mm, H: Mm, [s0, s1]: readonly [Mm, Mm], holes: readonly Hole[] = []): Grid {
  const own = (set.own ?? {}) as Own, w = Number(set.frameWidth), e = Number(set.edgeWidth) || w, bars: Bar[] = [], changes = own.bars ?? [];
  const all = rect(s0, 0, s1, H), edge = (area: Poly) => { if (real(area)) bars.push({ area, dir: 'edge', home: middle(area), pos: 0 }); };
  edge(rect(s0, 0, s0 + e, H)); edge(rect(s1 - e, 0, s1, H)); edge(rect(s0 + e, 0, s1 - e, e)); edge(rect(s0 + e, H - e, s1 - e, H));

  /** Splits a clear area by the line where n * place = d. */
  const split = (p: Poly, nx: number, nz: number, d: number, dir: Bar['dir']): Poly[] => {
    const line = half(half(p, nx, nz, d - 0.5), -nx, -nz, -d - 0.5);
    if (line.length < 3) return [p];
    const home = middle(line), mine = changes.findLast(c => inside(line, c.at, 3)), to = dir === 'free' ? d : mine?.to ?? d, wide = mine?.off ? 0 : mine?.wide ?? w;
    if (mine?.merge) return [p];
    const area = half(half(p, nx, nz, to - wide / 2), -nx, -nz, -to - wide / 2);
    if (wide && real(area)) bars.push({ area, dir, home, pos: to });
    else if (!wide) bars.push({ area: half(half(p, nx, nz, to - 4), -nx, -nz, -to - 4), dir, home, pos: to, off: true });
    return [half(p, -nx, -nz, -to + wide / 2), half(p, nx, nz, to + wide / 2)].filter(real);
  };
  const cut = (list: readonly Poly[], at: readonly Mm[], up: boolean) => at.reduce<readonly Poly[]>((l, x) => l.flatMap(p => split(p, up ? 1 : 0, up ? 0 : 1, x, up ? 'up' : 'across')), list);
  const cols = rule(set, 'col', L), rows = rule(set, 'row', H), clear = rect(s0 + e, e, s1 - e, H - e);
  let cells: readonly Poly[] = [clear];
  if (set.stagger) {
    // Rows run through, and every second row is half a panel further.
    const mid = cols.map((c, i) => (c + (cols[i - 1] ?? 0)) / 2).concat(cols.length ? [(cols.at(-1)! + L) / 2] : []);
    cells = cut(cells, rows, false).flatMap(r => cut([r], rows.filter(z => z < middle(r)[1]).length % 2 ? mid : cols, true));
  } else cells = set.through === 'rows' ? cut(cut(cells, rows, false), cols, true) : cut(cut(cells, cols, true), rows, false);
  if (set.diagonal) cells = cells.flatMap((p, i) => {
    const [a, b, c, d] = boxOf(p), flip = i % 2 ? -1 : 1, x = d - b, y = (a - c) * flip, n = Math.hypot(x, y) || 1, [ms, mz] = middle(p);
    return split(p, x / n, y / n, (ms * x + mz * y) / n, 'free');
  });
  for (const [a, b] of own.lines ?? []) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 10) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len] as const, n = [-u[1], u[0]] as const, d = a[0] * n[0] + a[1] * n[1];
    cells = cells.flatMap(p => {
      const line = half(half(p, n[0], n[1], d - 0.5), -n[0], -n[1], -d - 0.5), along = line.map(q => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]);
      // It splits a panel when it runs through at least half of it.
      const from = Math.min(...along), to = Math.max(...along);
      return line.length > 2 && Math.min(to, len) - Math.max(from, 0) >= (to - from) / 2 ? split(p, n[0], n[1], d, 'free') : [p];
    });
  }
  let panels: Panel[] = cells.map(p => ({ area: p, at: middle(p), fill: (own.panels ?? []).findLast(([s, z]) => inside(p, [s, z]))?.[2] ?? set.panelFill as Fill }));
  let solid: Bar[] = bars;
  for (const h of holes) {
    // A door stands in a frame: where no bar is beside it, it gets one.
    const [a, b] = h.s, [lo, hi] = [Math.max(0, h.z[0]), Math.min(H, h.z[1])], sides = [[a - w, lo, a, hi], [b, lo, b + w, hi], [a - w, hi, b + w, hi + w], ...(lo > 1 ? [[a - w, lo - w, b + w, lo]] : [])] as const;
    const bare = sides.filter(([x0, z0, x1, z1]) => x0 >= s0 - 1 && x1 <= s1 + 1 && z1 <= H + 1 && !solid.some(q => inside(q.area, [(x0 + x1) / 2, (z0 + z1) / 2]) && !q.off));
    const out = (p: Poly) => [[a, lo, b, hi] as const, ...bare].reduce<readonly Poly[]>((l, [x0, z0, x1, z1]) => l.flatMap(q => [half(q, -1, 0, -x0), half(half(half(q, 1, 0, x0), -1, 0, -x1), 0, -1, -z0), half(half(half(q, 1, 0, x0), -1, 0, -x1), 0, 1, z1), half(q, 1, 0, x1)].filter(real)), [p]);
    const touched = (p: Poly) => { const [x0, z0, x1, z1] = boxOf(p); return x1 > a - w && x0 < b + w && z1 > lo - w && z0 < hi + w; };
    panels = panels.flatMap(p => touched(p.area) ? out(p.area).map(area => ({ ...p, area })) : [p]);
    solid = solid.flatMap(q => touched(q.area) ? out(q.area).map(area => ({ ...q, area })) : [q]);
    solid.push(...bare.flatMap(([x0, z0, x1, z1]): Bar[] => { const area = half(half(half(half(all, 1, 0, x0), -1, 0, -x1), 0, 1, z0), 0, -1, -z1); return real(area) ? [{ area, dir: 'edge', home: middle(area), pos: 0 }] : []; }));
  }
  return { panels, bars: solid };
}
