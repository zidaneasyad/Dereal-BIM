/** Hatches are ordinary lines clipped to a region. Screen, SVG and PDF use this one function. */
import type { HatchId, HatchRecord, Piece, Pt, Region } from '../contracts';
import { band } from '../core/geo/band';
import { flatten } from './paths';
import { patternOf, type Family } from './patterns';

export type Seg = readonly [x0: number, y0: number, x1: number, y1: number];

export interface HatchOptions {
  /** Override real-mm size of one unit: [size] or [width, height]. */
  readonly size?: readonly [number] | readonly [number, number];
  /** Override orientation: 'level' (default) or 'along' the longest side. */
  readonly dir?: 'level' | 'along';
  /** The line it runs along, such as the axis of a wall. */
  readonly run?: Piece;
  /** True when used as a surface pattern (applies 0.5 mm decimation even to paper tiles like gravel). */
  readonly surface?: boolean;
}

export interface Hatch {
  /** Fill the region instead of drawing lines. */
  readonly solid: boolean;
  /** Fill the region with this grey. */
  readonly grey?: string;
  readonly lines: readonly Seg[];
  /** Smallest distance between lines in plan mm, so the screen can leave out what would turn grey. */
  readonly gap: number;
}

const MIN_PAPER_GAP = 0.5;
/** Graduated decimation factor: 1, 2, 4, or 0 (none) so joints never collapse into black. */
export function decimateStep(paperGap: number, minGap = MIN_PAPER_GAP): 0 | 1 | 2 | 4 {
  if (paperGap >= minGap) return 1;
  if (paperGap * 2 >= minGap) return 2;
  if (paperGap * 4 >= minGap) return 4;
  return 0;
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
function along(id: HatchId, loops: readonly (readonly Pt[])[], angle: number, k: number, out: Seg[], length = 0): number {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), us = loops[0]!.map(p => p[0] * c + p[1] * s), vs = loops[0]!.map(p => p[1] * c - p[0] * s);
  let u0 = Math.min(...us);
  const u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), fill = id === 'soft' || id === 'rigid', most = (fill ? 8 : 1.3) * k;
  const rows = Math.max(1, Math.ceil((v1 - v0) / most - 1e-6)), h = (v1 - v0) / rows;
  // A very large floor gets longer steps, never an empty area.
  let step = id === 'rigid' ? h / 1.7 : id === 'soft' ? h * WOOL / 48 : Math.max(0.5 * k, (u1 - u0) * rows / 60000), wave = 1.6 * k;
  if (!(h > 0)) return Infinity;
  if (length && id !== 'plywood') {
    // A whole number of turns from corner to corner: every corner is a mirror, so the next layer goes on with it.
    const whole = id === 'rigid' ? step * 2 : id === 'soft' ? step * 48 : 2 * Math.PI * wave, fit = length / Math.max(1, Math.round(length / whole)) / whole;
    if (id === 'wood') wave *= fit; else step *= fit;
    u0 = Math.floor(u0 / (whole * fit)) * whole * fit;
  }
  const n = Math.ceil((u1 - u0) / step);
  // A huge area gets a coarser pattern, never an empty one.
  if (rows * n > 100000) return along(id, loops, angle, k * 2, out, length);
  for (let r = 0; r < rows; r++) {
    const path: Pt[] = [], put = (u: number, v: number) => { path.push([(u0 + u) * c - (v0 + v) * s, (u0 + u) * s + (v0 + v) * c]); };
    if (id === 'plywood') { if (r) { put(0, r * h); put(u1 - u0, r * h); } }
    else for (let i = 0; i <= n; i++) {
      const u = i * step;
      if (id === 'rigid') put(u, (r + 0.01 + i % 2 * 0.98) * h);
      // A rounded loop that leans over at every turn, as wool is drawn.
      else if (id === 'soft') { const t = i / 48 * Math.PI * 2; put(u + Math.sin(2 * t) * h * WOOL * 0.17, (r + 0.5 - 0.48 * Math.cos(t)) * h); }
      else put(u, (r + 0.5 + 0.24 * (length ? Math.cos : Math.sin)(u / wave)) * h);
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

/** Waterproofing in a cut: a thick dashed line running along the middle of the layer. */
function waterproof(loops: readonly (readonly Pt[])[], angle: number, k: number, out: Seg[]): number {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const us = loops[0]!.map(p => p[0] * c + p[1] * s), vs = loops[0]!.map(p => p[1] * c - p[0] * s);
  const u0 = Math.min(...us), u1 = Math.max(...us), vm = (Math.min(...vs) + Math.max(...vs)) / 2;
  const dash = 3.2 * k, gap = 1.6 * k, period = dash + gap;
  const half = Math.min(0.18 * k, (Math.max(...vs) - Math.min(...vs)) * 0.2);
  const at = (u: number, v: number): Pt => [u * c - v * s, u * s + v * c];
  for (let u = u0; u < u1; u += period) {
    const uEnd = Math.min(u1, u + dash);
    if (uEnd <= u + 1e-4) continue;
    for (const dv of half > 1e-3 ? [-half, 0, half] : [0]) inside(loops, [at(u, vm + dv), at(uEnd, vm + dv)], out);
  }
  return period;
}

/** Fast check: true when rectangle [x0,y0]-[x1,y1] lies strictly inside outer loop and outside every hole loop. */
function rectWhollyInside(loops: readonly (readonly Pt[])[], x0: number, y0: number, x1: number, y1: number): boolean {
  for (const l of loops) {
    for (let k = 0; k < l.length; k++) {
      const p = l[k]!, q = l[(k + 1) % l.length]!;
      if (Math.min(p[0], q[0]) <= x1 && Math.max(p[0], q[0]) >= x0 && Math.min(p[1], q[1]) <= y1 && Math.max(p[1], q[1]) >= y0) return false;
    }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let odd = false;
  for (const l of loops) {
    for (let k = 0; k < l.length; k++) {
      const p = l[k]!, q = l[(k + 1) % l.length]!;
      if (p[1] > cy !== q[1] > cy && cx < p[0] + (q[0] - p[0]) * (cy - p[1]) / (q[1] - p[1])) odd = !odd;
    }
  }
  return odd;
}

/** Laid out straight along its line, hatched, and put back: turned, and bent where the line bends. A mark of the pattern stands on both ends of the line. */
function laid(region: Region, id: HatchId, scale: number, record: HatchRecord | undefined, real: number, { run, ...opts }: HatchOptions & { readonly run: Piece }): Hatch {
  const L = band.length(run), own = record ? undefined : patternOf(id), [dx, dy] = band.directionAt(run, 0);
  // A hatch at 45 degrees leans the same way in two walls that stand square on each other, so it runs on around their corner.
  const quarter = ACROSS.has(id) ? 0 : Math.round(Math.atan2(dy, dx) / Math.PI * 2 + 1e-6), c = [1, 0, -1, 0][quarter & 3]!, s = [0, 1, 0, -1][quarter & 3]!;
  const isReal = record?.size === 'real' || !!own?.real, k = isReal ? real : scale, side = quarter & 1;
  const every = isReal ? 0 : own?.tile ? (side ? own.tile.h : own.tile.w) * k : Math.max(0, ...(record?.lines ?? own?.lines ?? []).map(f => { const a = Math.abs(Math.sin((f.angle - quarter * 90) * Math.PI / 180)); return a > 0.01 ? f.spacing * k / a : 0; }));
  const times = every ? Math.round(L / every) : 0, fit = times > 3 ? L / times / every : 1;
  const flat = region.map(l => { const q = flatten(l).map((p): Pt => { const [u, v] = band.st(run, p), w = u / fit; return [w * c - v * s, w * s + v * c]; }); return q.map((a, i) => ({ a, b: q[(i + 1) % q.length]!, turn: 0 })); });
  const h = hatch(flat, id, scale, record, real, { ...opts, length: L }), lines: Seg[] = [], bends = Math.abs(run.turn) > 0.01, bow = bends ? L / Math.abs(run.turn) * 3 : Infinity;
  const back = (x: number, y: number): [number, number] => [(x * c + y * s) * fit, y * c - x * s];
  for (const [x0, y0, x1, y1] of h.lines) {
    const [u0, v0] = back(x0, y0), [u1, v1] = back(x1, y1), n = Math.max(1, Math.ceil(Math.abs(u1 - u0) / bow));
    let a = band.at(run, u0, v0);
    for (let i = 1; i <= n; i++) { const b = band.at(run, u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * i / n); lines.push([a[0], a[1], b[0], b[1]]); a = b; }
  }
  return { ...h, lines };
}
/** Hatches that stand to the layer itself and not to the sheet. */
const ACROSS: ReadonlySet<HatchId> = new Set<HatchId>(['studs', 'waterproof', 'wood', 'plywood', 'soft', 'rigid', 'endgrain']);

/** scale: 50 means 1:50. record: needed for ids that start with "h-". real: length of a millimetre in the building, when the region isn't in plan millimetres. */
export function hatch(region: Region, id: HatchId, scale: number, record?: HatchRecord, real = 1, opts?: HatchOptions & { /** Set by itself, when it was laid out along a line this long. */ readonly length?: number }): Hatch {
  if (opts?.run && band.length(opts.run) > 1 && id !== 'none' && id !== 'solid' && id !== 'endgrain' && !GREYS[id]) return laid(region, id, scale, record, real, { ...opts, run: opts.run });
  const way = () => (opts?.length ? 0 : longest(region[0] ?? []));
  const none = { solid: false, lines: [], gap: Infinity };
  if (id === 'none') return none;
  if (id === 'solid') return { ...none, solid: true };
  if (GREYS[id]) return { ...none, grey: GREYS[id] };
  const loops = region.map(l => flatten(l));
  const own = record ? undefined : patternOf(id);
  let families = record?.lines ?? own?.lines;
  const isReal = record?.size === 'real' || !!own?.real;
  let k = isReal ? real : scale;
  if (id === 'studs') {
    // Studs stand across the longest side of the outline, every 600 mm in the building.
    families = [{ angle: way() + 90, spacing: 600, from: [0, 0] }];
    k = 1;
  }
  // Too narrow on paper to show stones or fine lines: filled solid.
  if (((id === 'concrete' || id === 'reinforced') && meanWidth(loops) < 1.8 * scale) || (id === 'steel' && meanWidth(loops) < 1.5 * scale)) return { ...none, solid: true };
  if (id === 'waterproof' && loops[0]?.length) {
    const lines: Seg[] = [];
    return { solid: false, gap: waterproof(loops, way(), scale, lines), lines };
  }
  if (id === 'endgrain' && loops[0]?.length) {
    const lines: Seg[] = [];
    across(loops, longest(region[0]!), lines);
    return { solid: false, lines, gap: meanWidth(loops) / 2 };
  }
  if (loops[0]?.length && ['wood', 'plywood', 'soft', 'rigid'].includes(id)) {
    const lines: Seg[] = [];
    return { solid: false, gap: along(id, loops, way(), scale, lines, opts?.length), lines };
  }

  // Optional real-mm unit size override and longest-side rotation.
  let kx = 1, ky = 1;
  const size = opts?.size;
  if (size && size[0] > 0) {
    if (own?.unit) {
      const [uw, uh] = own.unit;
      if (size[1] && size[1] > 0) { kx = size[0] / uw; ky = size[1] / uh; }
      else { const ref = Math.min(uw, uh); kx = ky = size[0] / ref; }
    } else if (own?.tile) {
      const tw = own.tile.w, th = own.tile.h;
      k = real;
      kx = size[0] / tw;
      ky = size[1] && size[1] > 0 ? size[1] / th : kx;
    } else if (record?.size === 'real' && families?.length) {
      const base = Math.max(...families.map(f => f.spacing));
      if (base > 0) { kx = size[0] / base; ky = size[1] && size[1] > 0 ? size[1] / base : kx; }
    }
  }
  const rotDeg = opts?.dir === 'along' && region[0]?.length ? longest(region[0]!) : 0;
  const rotRad = rotDeg * Math.PI / 180, rCos = Math.cos(rotRad), rSin = Math.sin(rotRad);
  const checkDecimate = isReal || !!opts?.surface;

  const lines: Seg[] = [];
  let gap = Infinity;
  const tile = own?.tile;
  if (tile && loops[0]?.length) {
    const sx = k * kx, sy = k * ky;
    let tk = k;
    // A whole site gets larger marks instead of a million small ones.
    const xs = loops[0].map(p => p[0]), ys = loops[0].map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (!own.real && !size) {
      const each = tile.lines.reduce((n, l) => n + l.length - 1, 0);
      while ((x1 - x0) * (y1 - y0) / (tile.w * tile.h * tk * tk) * each > 70000) tk *= 2;
    }
    const ux = size ? sx : tk, uy = size ? sy : tk;
    const rawGap = Math.sqrt(tile.w * ux * tile.h * uy / Math.max(1, tile.lines.length)) * 0.6;
    const step = checkDecimate ? decimateStep(rawGap / scale) : 1;
    if (step === 0) return none;
    gap = rawGap * step;
    const w = tile.w * ux, h = tile.h * uy;
    const keptLines = step === 1 ? tile.lines : tile.lines.filter((_, idx) => idx % step === 0);
    // Transform bounds into tile space when rotated.
    const corners: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const tpts = rotDeg ? corners.map(([px, py]): Pt => [px * rCos + py * rSin, -px * rSin + py * rCos]) : corners;
    const tx0 = Math.min(...tpts.map(p => p[0])), tx1 = Math.max(...tpts.map(p => p[0]));
    const ty0 = Math.min(...tpts.map(p => p[1])), ty1 = Math.max(...tpts.map(p => p[1]));
    for (let i = Math.floor(tx0 / w) - 1; i <= tx1 / w + 1; i++) {
      for (let j = Math.floor(ty0 / h) - 1; j <= ty1 / h + 1; j++) {
        const bx = i * w, by = j * h;
        if (!rotDeg && (bx + w < x0 || bx > x1 || by + h < y0 || by > y1)) continue;
        if (!rotDeg && rectWhollyInside(loops, bx, by, bx + w, by + h)) {
          for (let li = 0; li < keptLines.length; li++) {
            const l = keptLines[li]!;
            for (let m = 1; m < l.length; m++) {
              const a = l[m - 1]!, b = l[m]!;
              lines.push([a[0] * ux + bx, a[1] * uy + by, b[0] * ux + bx, b[1] * uy + by]);
            }
          }
          continue;
        }
        for (let li = 0; li < keptLines.length; li++) {
          const l = keptLines[li]!;
          let allLoX = true, allHiX = true, allLoY = true, allHiY = true;
          const p: Pt[] = new Array(l.length);
          for (let m = 0; m < l.length; m++) {
            const q = l[m]!, lx = q[0] * ux + bx, ly = q[1] * uy + by;
            const px = rotDeg ? lx * rCos - ly * rSin : lx, py = rotDeg ? lx * rSin + ly * rCos : ly;
            p[m] = [px, py];
            if (px >= x0) allLoX = false;
            if (px <= x1) allHiX = false;
            if (py >= y0) allLoY = false;
            if (py <= y1) allHiY = false;
          }
          if (allLoX || allHiX || allLoY || allHiY) continue;
          inside(loops, p, lines);
        }
      }
    }
  }
  if (!families) return tile ? { solid: false, lines, gap } : none;
  if (checkDecimate) {
    let minPaper = Infinity;
    for (const rawFam of families) {
      if (!(rawFam.spacing > 0)) continue;
      const aNorm = ((rawFam.angle % 180) + 180) % 180;
      const spScale = aNorm < 1 || aNorm > 179 ? ky : Math.abs(aNorm - 90) < 1 ? kx : (kx + ky) / 2;
      minPaper = Math.min(minPaper, (rawFam.spacing * spScale * k) / scale);
    }
    if (decimateStep(minPaper) === 0) return none;
  }
  for (const rawFam of families) {
    if (!(rawFam.spacing > 0)) continue;
    // Scale axis-aligned families independently by kx/ky when size override differs in x vs y.
    const aNorm = ((rawFam.angle % 180) + 180) % 180;
    const isH = aNorm < 1 || aNorm > 179, isV = Math.abs(aNorm - 90) < 1;
    const spScale = isH ? ky : isV ? kx : (kx + ky) / 2;
    const alScale = isH ? kx : isV ? ky : (kx + ky) / 2;
    const baseSpacing = rawFam.spacing * spScale;
    const step = checkDecimate ? decimateStep((baseSpacing * k) / scale) : 1;
    if (step === 0) continue;
    const f: Family = {
      angle: rawFam.angle + rotDeg,
      spacing: baseSpacing * step,
      from: [rawFam.from[0] * kx, rawFam.from[1] * ky],
      ...(rawFam.shift !== undefined && { shift: rawFam.shift * alScale * step }),
      ...(rawFam.dash && { dash: rawFam.dash.map(d => d * alScale) }),
    };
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
