/** Hatches are ordinary lines clipped to a region. Screen, SVG and PDF use this one function. */
import type { HatchId, HatchRecord, Pt, Region } from '../contracts';
import { flatten } from './paths';
import { patternOf, type Family } from './patterns';

export type Seg = readonly [x0: number, y0: number, x1: number, y1: number];

export interface Hatch {
  /** Fill the region instead of drawing lines. */
  readonly solid: boolean;
  /** Fill the region with this grey. */
  readonly grey?: string;
  readonly lines: readonly Seg[];
  /** Smallest distance between lines in plan mm, so the screen can leave out what would turn grey. */
  readonly gap: number;
}

export const GREYS: Partial<Record<HatchId, string>> = { 'grey-25': '#c4c4c6', 'grey-50': '#8c8c90', 'grey-75': '#525256' };

/** The part of each line that lies in the region. */
function inside(loops: readonly (readonly Pt[])[], path: readonly Pt[], out: Seg[]): void {
  if (path.length < 2) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of path) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  // Most marks touch no side at all: they lie wholly inside or outside.
  if (!loops.some(l => l.some((p, k) => { const q = l[(k + 1) % l.length]!; return Math.min(p[0], q[0]) <= x1 && Math.max(p[0], q[0]) >= x0 && Math.min(p[1], q[1]) <= y1 && Math.max(p[1], q[1]) >= y0; }))) {
    const [x, y] = path[0]!;
    let odd = false;
    for (const l of loops) l.forEach((p, k) => { const q = l[(k + 1) % l.length]!; if (p[1] > y !== q[1] > y && x < p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])) odd = !odd; });
    if (odd) for (let i = 1; i < path.length; i++) out.push([path[i - 1]![0], path[i - 1]![1], path[i]![0], path[i]![1]]);
    return;
  }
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
/** Width of one loop of wool, as a part of the layer's thickness. */
const WOOL = 0.6;
/** Timber cut across: a cross from corner to corner. */
function across(loops: readonly (readonly Pt[])[], angle: number, out: Seg[]): void {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), us = loops[0]!.map(p => p[0] * c + p[1] * s), vs = loops[0]!.map(p => p[1] * c - p[0] * s);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], at = (u: number, v: number): Pt => [u * c - v * s, u * s + v * c];
  // A hair inside, so the ends don't lie on the corners themselves.
  const e = 1e-4, a0 = u0 + (u1 - u0) * e, a1 = u1 - (u1 - u0) * e, b0 = v0 + (v1 - v0) * e, b1 = v1 - (v1 - v0) * e;
  inside(loops, [at(a0, b0), at(a1, b1)], out);
  inside(loops, [at(a0, b1), at(a1, b0)], out);
}
/** Layers that run along the longest side: grain, plies, insulation. */
function along(id: HatchId, loops: readonly (readonly Pt[])[], angle: number, k: number, out: Seg[]): number {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), us = loops[0]!.map(p => p[0] * c + p[1] * s), vs = loops[0]!.map(p => p[1] * c - p[0] * s);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), fill = id === 'soft' || id === 'rigid', most = (fill ? 8 : 1.3) * k;
  const rows = Math.max(1, Math.ceil((v1 - v0) / most - 1e-6)), h = (v1 - v0) / rows;
  // A very large floor gets longer steps, never an empty area.
  const step = id === 'rigid' ? h / 1.7 : id === 'soft' ? h * WOOL / 48 : Math.max(0.5 * k, (u1 - u0) * rows / 60000), n = Math.ceil((u1 - u0) / step);
  if (!(h > 0)) return Infinity;
  // A huge area gets a coarser pattern, never an empty one.
  if (rows * n > 100000) return along(id, loops, angle, k * 2, out);
  for (let r = 0; r < rows; r++) {
    const path: Pt[] = [], put = (u: number, v: number) => { path.push([(u0 + u) * c - (v0 + v) * s, (u0 + u) * s + (v0 + v) * c]); };
    if (id === 'plywood') { if (r) { put(0, r * h); put(u1 - u0, r * h); } }
    else for (let i = 0; i <= n; i++) {
      const u = i * step;
      if (id === 'rigid') put(u, (r + 0.01 + i % 2 * 0.98) * h);
      // A rounded loop that leans over at every turn, as wool is drawn.
      else if (id === 'soft') { const t = i / 48 * Math.PI * 2; put(u + Math.sin(2 * t) * h * WOOL * 0.17, (r + 0.5 - 0.48 * Math.cos(t)) * h); }
      else put(u, (r + 0.5 + 0.24 * Math.sin(u / (1.6 * k))) * h);
    }
    inside(loops, path, out);
    // Every second ply is end grain.
    if (id === 'plywood' && r % 2) for (let u = -h; u < u1 - u0; u += 0.9 * k) { path.length = 0; put(u, r * h); put(u + h, (r + 1) * h); inside(loops, path, out); }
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

/** scale: 50 means 1:50. record: needed for ids that start with "h-". real: length of a millimetre in the building, when the region isn't in plan millimetres. */
export function hatch(region: Region, id: HatchId, scale: number, record?: HatchRecord, real = 1): Hatch {
  const none = { solid: false, lines: [], gap: Infinity };
  if (id === 'solid') return { ...none, solid: true };
  if (GREYS[id]) return { ...none, grey: GREYS[id] };
  const loops = region.map(l => flatten(l));
  const own = record ? undefined : patternOf(id);
  let families = record?.lines ?? own?.lines, k = record?.size === 'real' || own?.real ? real : scale;
  if (id === 'studs') {
    // Studs stand across the longest side of the outline, every 600 mm in the building.
    families = [{ angle: longest(region[0] ?? []) + 90, spacing: 600, from: [0, 0] }];
    k = 1;
  }
  // Too narrow on paper to show stones or fine lines: filled solid.
  if (((id === 'concrete' || id === 'reinforced') && meanWidth(loops) < 1.8 * scale) || (id === 'steel' && meanWidth(loops) < 1.5 * scale)) return { ...none, solid: true };
  const lines: Seg[] = [];
  let gap = Infinity;
  const tile = own?.tile;
  if (tile && loops[0]?.length) {
    const xs = loops[0].map(p => p[0]), ys = loops[0].map(p => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // A whole site gets larger marks instead of a million small ones.
    if (!own.real) { const each = tile.lines.reduce((n, l) => n + l.length - 1, 0); while ((x1 - x0) * (y1 - y0) / (tile.w * tile.h * k * k) * each > 70000) k *= 2; }
    gap = Math.sqrt(tile.w * tile.h / tile.lines.length) * k * 0.6;
    if (own.real && gap < 0.45 * scale) return none;
    const w = tile.w * k, h = tile.h * k;
    // Marks may reach over the side of their field, so one field more all around.
    for (let i = Math.floor(x0 / w) - 1; i <= x1 / w + 1; i++) for (let j = Math.floor(y0 / h) - 1; j <= y1 / h + 1; j++) for (const l of tile.lines) {
      const p = l.map((q): Pt => [q[0] * k + i * w, q[1] * k + j * h]);
      if (p.every(q => q[0] < x0) || p.every(q => q[0] > x1) || p.every(q => q[1] < y0) || p.every(q => q[1] > y1)) continue;
      inside(loops, p, lines);
    }
  }
  if (id === 'endgrain' && loops[0]?.length) { across(loops, longest(region[0]!), lines); return { solid: false, lines, gap: meanWidth(loops) / 2 }; }
  if (loops[0]?.length && ['wood', 'plywood', 'soft', 'rigid'].includes(id)) return { solid: false, gap: along(id, loops, longest(region[0]!), scale, lines), lines };
  if (!families) return tile ? { solid: false, lines, gap } : none;
  // Joints closer than this on paper would run together into a grey area.
  if (own?.real && Math.min(...families.map(f => f.spacing)) * k < 0.45 * scale) return none;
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
