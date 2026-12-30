/** Hatches are ordinary lines clipped to a region. Screen, SVG and PDF use this one function. */
import type { HatchId, HatchRecord, Pt, Region } from '../contracts';
import { flatten } from './paths';

export type Seg = readonly [x0: number, y0: number, x1: number, y1: number];
type Family = HatchRecord['lines'][number];

export interface Hatch {
  /** Fill the region instead of drawing lines. */
  readonly solid: boolean;
  /** Fill the region with this grey. */
  readonly grey?: string;
  readonly lines: readonly Seg[];
  /** Smallest distance between lines in plan mm, so the screen can leave out what would turn grey. */
  readonly gap: number;
}

/** Line k of a family runs through from + k * spacing sideways; dots are very short dashes. */
const fam = (angle: number, spacing: number, side = 0, shift?: number, dash?: readonly number[]): Family => {
  const a = angle * Math.PI / 180;
  return { angle, spacing, from: [-Math.sin(a) * side, Math.cos(a) * side], shift, dash };
};

const builtIn: Partial<Record<HatchId, readonly Family[]>> = {
  diagonal: [fam(45, 1.2)],
  cross: [fam(45, 1.6), fam(135, 1.6)],
  brick: [fam(45, 1.6), fam(45, 1.6, 0.4)],
  steel: [fam(45, 0.8)],
  glass: [fam(45, 6), fam(45, 6, 0.7), fam(45, 6, 1.4)],
  // Three strokes one way, three the other, like a woven mat.
  earth: [0.4, 1.2, 2].flatMap(s => [fam(45, 2.4, s, 2.4, [2.4, 2.4]), fam(135, 2.4, s, 2.4, [2.4, 2.4])]),
};
export const GREYS: Partial<Record<HatchId, string>> = { 'grey-25': '#c4c4c6', 'grey-50': '#8c8c90', 'grey-75': '#525256' };

/** Always the same number for the same place, so a pattern stays still and joined shapes go on into each other. */
const chance = (i: number, j: number, n: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(n + 1, 974634777);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
type Marks = (i: number, j: number, line: (...p: readonly Pt[]) => void) => void;
/** Patterns that must not look like a grid: size of a field in paper mm, and what lies in it. Coordinates count in fields. */
const loose: Partial<Record<HatchId, readonly [size: number, marks: Marks]>> = {
  // Broken stones among sand.
  concrete: [1.4, (i, j, line) => {
    const r = (n: number) => chance(i, j, n), x = i + 0.3 + r(1) * 0.4, y = j + 0.3 + r(2) * 0.4;
    if (r(0) < 0.45) {
      const at = (n: number): Pt => { const a = r(3) * 7 + n * 2.1 + r(n + 4) * 0.7, d = 0.24 + r(n + 7) * 0.16; return [x + d * Math.cos(a), y + d * Math.sin(a)]; };
      line(at(0), at(1), at(2), at(0));
    } else for (let n = 0; n < 3; n++) dot(i + r(n + 10), j + r(n + 20), line);
  }],
  dots: [1.2, (i, j, line) => { for (let n = 0; n < 3; n++) dot(i + chance(i, j, n), j + chance(i, j, n + 5), line); }],
  stone: [4, (i, j, line) => pebble(i, j, 0.07, line)],
  gravel: [1.5, (i, j, line) => pebble(i, j, 0.16, line)],
};
const dot = (x: number, y: number, line: (...p: readonly Pt[]) => void) => line([x, y], [x + 0.1, y]);
/** A stone between four shifted corners that it shares with its neighbours, with its own corners cut off. */
function pebble(i: number, j: number, gap: number, line: (...p: readonly Pt[]) => void): void {
  const c = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([x, y]): Pt => [i + x + (chance(i + x, j + y, 1) - 0.5) * 0.7, j + y + (chance(i + x, j + y, 2) - 0.5) * 0.7]);
  const m: Pt = [c.reduce((n, p) => n + p[0], 0) / 4, c.reduce((n, p) => n + p[1], 0) / 4];
  const out = c.flatMap((p, k) => [c[(k + 3) % 4]!, c[(k + 1) % 4]!].map((q): Pt => {
    const x = p[0] + (q[0] - p[0]) * 0.22, y = p[1] + (q[1] - p[1]) * 0.22;
    return [x + (m[0] - x) * gap * 2, y + (m[1] - y) * gap * 2];
  }));
  // Every corner cut twice more: round enough at any zoom.
  const ring = coarse ? round(out) : round(round(out));
  line(...ring, ring[0]!);
}
/** Thousands of small stones: fewer points on each. */
let coarse = false;
const round = (l: readonly Pt[]): Pt[] => l.flatMap((p, k) => { const q = l[(k + 1) % l.length]!; return [[p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]] as Pt[]; });
/** The part of each line that lies in the region. */
function inside(loops: readonly (readonly Pt[])[], path: readonly Pt[], out: Seg[]): void {
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]!, [bx, by] = path[i]!, dx = bx - ax, dy = by - ay, ts = [0, 1];
    let odd = false;
    for (const l of loops) l.forEach((p, k) => {
      const q = l[(k + 1) % l.length]!, ex = q[0] - p[0], ey = q[1] - p[1], d = dx * ey - dy * ex;
      if (p[1] > ay !== q[1] > ay && ax < p[0] + ex * (ay - p[1]) / ey) odd = !odd;
      if (!d) return;
      const t = ((p[0] - ax) * ey - (p[1] - ay) * ex) / d, u = ((p[0] - ax) * dy - (p[1] - ay) * dx) / d;
      if (t > 0 && t < 1 && u >= 0 && u < 1) ts.push(t);
    });
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++, odd = !odd) if (odd && ts[k + 1]! > ts[k]!) { const t = ts[k]!, e = ts[k + 1]!; out.push([ax + dx * t, ay + dy * t, e === 1 ? bx : ax + dx * e, e === 1 ? by : ay + dy * e]); }
  }
}
/** Layers that run along the longest side: grain, plies, insulation. */
function along(id: HatchId, loops: readonly (readonly Pt[])[], angle: number, k: number, out: Seg[]): number {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), us = loops[0]!.map(p => p[0] * c + p[1] * s), vs = loops[0]!.map(p => p[1] * c - p[0] * s);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), fill = id === 'soft' || id === 'rigid', most = (fill ? 8 : id === 'wood' ? 0.9 : 1.1) * k;
  const rows = Math.max(1, Math.ceil((v1 - v0) / most - 1e-6)), h = (v1 - v0) / rows;
  // A very large floor gets longer steps, never an empty area.
  const step = id === 'rigid' ? h / 1.7 : id === 'soft' ? h / 48 : Math.max(0.5 * k, (u1 - u0) * rows / 60000), n = Math.ceil((u1 - u0) / step);
  if (!(h > 0) || rows * n > 150000) return Infinity;
  for (let r = 0; r < rows; r++) {
    const path: Pt[] = [], put = (u: number, v: number) => { path.push([(u0 + u) * c - (v0 + v) * s, (u0 + u) * s + (v0 + v) * c]); };
    if (id === 'plywood') { if (r) { put(0, r * h); put(u1 - u0, r * h); } }
    else for (let i = 0; i <= n; i++) {
      const u = i * step;
      if (id === 'rigid') put(u, (r + 0.01 + i % 2 * 0.98) * h);
      // A rounded loop that leans over at every turn, as wool is drawn.
      else if (id === 'soft') { const t = i / 48 * Math.PI * 2; put(u + Math.sin(2 * t) * h * 0.13, (r + 0.5 - 0.48 * Math.cos(t)) * h); }
      else put(u, (r + 0.5 + 0.28 * Math.sin(u / (5 * k) + chance(r, 0, 1) * 1.5) + 0.12 * Math.sin(u / (1.9 * k) + r)) * h);
    }
    inside(loops, path, out);
    // Every second ply is end grain.
    if (id === 'plywood' && r % 2) for (let u = 0; u < u1 - u0; u += 0.7 * k) { path.length = 0; put(u, r * h); put(u, (r + 1) * h); inside(loops, path, out); }
  }
  return fill ? h / 3 : Math.min(h, 0.7 * k);
}
/** Direction of the longest side, 0 to 180. */
function longest(outline: Region[number]): number {
  let best = 0, angle = 0;
  for (const p of outline) {
    const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], d = Math.hypot(dx, dy);
    if (d > best) { best = d; angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 180; }
  }
  return angle;
}

/** scale: 50 means 1:50. record: needed for ids that start with "h-". */
export function hatch(region: Region, id: HatchId, scale: number, record?: HatchRecord): Hatch {
  const none = { solid: false, lines: [], gap: Infinity };
  if (id === 'solid') return { ...none, solid: true };
  if (GREYS[id]) return { ...none, grey: GREYS[id] };
  const loops = region.map(l => flatten(l));
  let families = record?.lines ?? builtIn[id], k = record?.size === 'real' ? 1 : scale;
  if (id === 'studs') {
    // Studs stand across the longest side of the outline, every 600 mm in the building.
    families = [fam(longest(region[0] ?? []) + 90, 600)];
    k = 1;
  }
  // Too narrow on paper to show stones or fine lines: filled solid.
  if ((id === 'concrete' && meanWidth(loops) < 1.8 * scale) || (id === 'steel' && meanWidth(loops) < scale)) return { ...none, solid: true };
  const lines: Seg[] = [];
  let gap = Infinity;
  const marks = loose[id];
  if (marks && loops[0]?.length) {
    const xs = loops[0].map(p => p[0]), ys = loops[0].map(p => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // In a thin slab the stones are smaller, so it still reads as concrete.
    let size = marks[0] * scale * (meanWidth(loops) < 4 * scale ? 0.7 : 1);
    // A whole site at a large scale gets larger marks instead of a million small ones.
    while ((x1 - x0) * (y1 - y0) / size / size > 12000) size *= 2;
    coarse = (x1 - x0) * (y1 - y0) / size / size > 3000;
    for (let i = Math.floor(x0 / size) - 1; i <= x1 / size + 1; i++) for (let j = Math.floor(y0 / size) - 1; j <= y1 / size + 1; j++)
      marks[1](i, j, (...p) => inside(loops, p.map(q => [q[0] * size, q[1] * size]), lines));
    return { solid: false, lines, gap: size * 0.7 };
  }
  if (loops[0]?.length && ['wood', 'plywood', 'soft', 'rigid'].includes(id)) return { solid: false, gap: along(id, loops, longest(region[0]!), scale, lines), lines };
  if (!families) return none;
  for (const f of families) {
    if (!(f.spacing > 0)) continue;
    gap = Math.min(gap, f.spacing * k);
    scan(loops, f, k, lines);
  }
  return { solid: false, lines, gap };
}

/** 2 * area / outline length: the thickness of a long thin shape. */
function meanWidth(loops: readonly (readonly Pt[])[]): number {
  let area = 0, around = 0;
  for (const l of loops) l.forEach((a, i) => {
    const b = l[(i + 1) % l.length]!;
    area += (a[0] * b[1] - b[0] * a[1]) / 2;
    around += Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  return around ? 2 * Math.abs(area) / around : 0;
}

/** Scanline: turn the region so the lines are level, then pair the crossings (even-odd, so holes stay empty). */
function scan(loops: readonly (readonly Pt[])[], f: Family, k: number, out: Seg[]): void {
  const a = f.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const sp = f.spacing * k, shift = (f.shift ?? 0) * k;
  // Lines are counted from the project origin (plus the family's own start), so joined shapes line up.
  const u0 = (f.from[0] * c + f.from[1] * s) * k, v0 = (-f.from[0] * s + f.from[1] * c) * k;
  const rows = new Map<number, number[]>();
  for (const loop of loops) loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length]!;
    const pu = p[0] * c + p[1] * s, pv = -p[0] * s + p[1] * c, qu = q[0] * c + q[1] * s, qv = -q[0] * s + q[1] * c;
    if (Math.abs(qv - pv) < 1e-9) return;
    const lo = Math.ceil((Math.min(pv, qv) - v0) / sp - 1e-7), hi = Math.ceil((Math.max(pv, qv) - v0) / sp - 1e-7);
    if (hi - lo > 5000) return;
    for (let n = lo; n < hi; n++) {
      let row = rows.get(n);
      if (!row) rows.set(n, row = []);
      row.push(pu + (qu - pu) * (v0 + n * sp - pv) / (qv - pv));
    }
  });
  const dash = f.dash?.map(d => d * k), period = dash?.reduce((x, y) => x + y, 0) ?? 0;
  for (const [n, us] of rows) {
    const v = v0 + n * sp;
    const put = (x: number, y: number) => { if (y - x > 1e-6) out.push([x * c - v * s, x * s + v * c, y * c - v * s, y * s + v * c]); };
    us.sort((x, y) => x - y);
    for (let i = 0; i + 1 < us.length; i += 2) {
      const from = us[i]!, to = us[i + 1]!;
      if (!dash || !(period > 0)) { put(from, to); continue; }
      const start = u0 + n * shift;
      for (let at = start + Math.floor((from - start) / period) * period; at < to; at += period) {
        let x = at;
        dash.forEach((d, j) => { if (j % 2 === 0) put(Math.max(x, from), Math.min(x + d, to)); x += d; });
      }
    }
  }
}
