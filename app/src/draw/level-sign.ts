import type { Mm, Piece, PlanItem, Pt } from '../contracts';

/** Architectural elevation text in metres with sign: "±0.00", "-0.05", "+3.50". */
export const formatElev = (mm: Mm): string =>
  Math.abs(mm) < 0.5 ? '±0.00' : `${mm > 0 ? '+' : '-'}${(Math.abs(mm) / 1000).toFixed(2)}`;

/** Ceiling label text: "Ceiling +2.80" or "CH 2800" (range when sloped). */
export function formatCeiling(ceil: readonly [Mm, Mm], floor: Mm, fmt: 'plafon' | 'ch'): string {
  const sloped = ceil[1] - ceil[0] >= 1;
  if (fmt === 'ch') {
    const a = Math.round(ceil[0] - floor), b = Math.round(ceil[1] - floor);
    return sloped ? `CH ${a}–${b}` : `CH ${a}`;
  }
  return sloped ? `Ceiling ${formatElev(ceil[0])}–${formatElev(ceil[1])}` : `Ceiling ${formatElev(ceil[0])}`;
}

const seg = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });
const ring = (c: Pt, r: number): Piece[] => {
  const a: Pt = [c[0] - r, c[1]], b: Pt = [c[0] + r, c[1]];
  return [{ a, b, turn: 180 }, { a: b, b: a, turn: 180 }];
};

/** Plan target sign: circle, crosshairs, two filled opposite quadrants (paper mm). */
export function planLevelSign(at: Pt, r = 1.25, paper: Pt = at): PlanItem[] {
  const [x, y] = at, q = (a: Pt, b: Pt, turn: number): Piece => ({ a, b, turn });
  const c: Pt = [x, y], e: Pt = [x + r, y], n: Pt = [x, y + r], w: Pt = [x - r, y], s: Pt = [x, y - r];
  return [
    { t: 'fill', fill: 'cut', mat: '', region: [[seg(c, e), q(e, n, 90), seg(n, c)], [seg(c, w), q(w, s, 90), seg(s, c)]], paper },
    { t: 'line', pieces: [...ring(c, r), seg([x - r * 1.35, y], [x + r * 1.35, y]), seg([x, y - r * 1.35], [x, y + r * 1.35])], pen: 'edge', paper },
  ];
}

/** Section level triangle (paper mm). up=false sits on floor; up=true hangs inverted under ceiling. */
export function sectionLevelSign(at: Pt, up = false, h = 2.2): PlanItem[] {
  const [x, y] = at, d = up ? -h : h, w = h * 0.65;
  const top: Pt = [x, y + d], l: Pt = [x - w, y + d], r: Pt = [x + w, y + d];
  return [
    { t: 'fill', fill: 'cut', mat: '', region: [[seg(at, top), seg(top, up ? l : r), seg(up ? l : r, at)]], paper: at },
    { t: 'line', pieces: [seg(at, l), seg(l, r), seg(r, at)], pen: 'edge', paper: at },
  ];
}
