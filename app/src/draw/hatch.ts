/** Hatches are ordinary lines clipped to a region. Screen, SVG and PDF use this one function. */
import type { HatchId, HatchRecord, Pt, Region } from '../contracts';
import { flatten } from './paths';

export type Seg = readonly [x0: number, y0: number, x1: number, y1: number];
type Family = HatchRecord['lines'][number];

export interface Hatch {
  /** Fill the region instead of drawing lines. */
  readonly solid: boolean;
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
  concrete: [fam(45, 2), fam(0, 1.7, 0.6, 0.85, [0.18, 1.52])],
  dots: [fam(0, 1, 0, 0.5, [0.16, 0.84])],
};

/** scale: 50 means 1:50. record: needed for ids that start with "h-". */
export function hatch(region: Region, id: HatchId, scale: number, record?: HatchRecord): Hatch {
  const none = { solid: false, lines: [], gap: Infinity };
  if (id === 'solid') return { ...none, solid: true };
  const loops = region.map(l => flatten(l));
  let families = record?.lines ?? builtIn[id], k = record?.size === 'real' ? 1 : scale;
  if (id === 'studs') {
    // Studs stand across the longest side of the outline, every 600 mm in the building.
    let best = 0, angle = 0;
    for (const p of region[0] ?? []) {
      const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], d = Math.hypot(dx, dy);
      if (d > best) { best = d; angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 180; }
    }
    families = [fam(angle + 90, 600)];
    k = 1;
  }
  // Concrete narrower than 4 mm on paper is filled solid.
  if (id === 'concrete' && meanWidth(loops) < 4 * scale) return { ...none, solid: true };
  if (!families) return none;
  const lines: Seg[] = [];
  let gap = Infinity;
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
