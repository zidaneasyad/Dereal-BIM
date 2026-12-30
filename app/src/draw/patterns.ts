/** The built-in patterns: clean drafting symbols with a regular rhythm. Few marks, exact shapes, much white. */
import type { HatchId, HatchRecord, Pt } from '../contracts';

export type Family = HatchRecord['lines'][number];
/** A field that repeats in both directions, with the lines in it. */
export interface Tile { readonly w: number; readonly h: number; readonly lines: readonly (readonly Pt[])[] }
export interface Pattern {
  readonly lines?: readonly Family[];
  readonly tile?: Tile;
  /** Millimetres in the building instead of on paper. The number is the width a small sample shows. */
  readonly real?: number;
  /** Nominal unit size [w, h] in real mm, so surfaceSize can override it. */
  readonly unit?: readonly [w: number, h: number];
}

/** Line k of a family runs through k * spacing + side, sideways; each next line starts `shift` further along. */
const fam = (angle: number, spacing: number, side = 0, shift?: number, dash?: readonly number[], along = 0): Family => {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return { angle, spacing, from: [along * c - side * s, along * s + side * c], shift, dash };
};

/** Always the same row of numbers, so a pattern never changes between two drawings. */
const numbers = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** n places in a repeating square, evenly apart but in no rows. near: the distance to the nearest other one. */
function spread(n: number, size: number, r: () => number): { p: Pt; near: number }[] {
  const gap = (a: Pt, b: Pt) => { const x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1]); return Math.hypot(Math.min(x, size - x), Math.min(y, size - y)); };
  const out: Pt[] = [];
  while (out.length < n) {
    let best: Pt = [0, 0], far = -1;
    for (let k = 0; k < 60; k++) { const p: Pt = [r() * size, r() * size], d = Math.min(size, ...out.map(q => gap(p, q))); if (d > far) { far = d; best = p; } }
    out.push(best);
  }
  return out.map(p => ({ p, near: Math.min(...out.filter(q => q !== p).map(q => gap(p, q))) }));
}
const ring = ([x, y]: Pt, r: number, sides: number, turn = 0, uneven?: () => number): Pt[] => {
  const l = Array.from({ length: sides }, (_, i): Pt => { const a = turn + (i + (uneven ? (uneven() - 0.5) * 0.5 : 0)) * 2 * Math.PI / sides, d = r * (uneven ? 0.85 + uneven() * 0.3 : 1); return [x + d * Math.cos(a), y + d * Math.sin(a)]; });
  return [...l, l[0]!];
};
const circle = (p: Pt, r: number) => ring(p, r, Math.round(9 + r * 11));
const dot = ([x, y]: Pt): Pt[] => [[x, y], [x + 0.12, y]];
type Mark = (at: { p: Pt; near: number }, i: number, r: () => number) => Pt[];
const scatter = (n: number, size: number, seed: number, mark: Mark): Tile => { const r = numbers(seed); return { w: size, h: size, lines: spread(n, size, r).map((at, i) => mark(at, i, r)) }; };

const stones: Mark = ({ p }, i, r) => (i < 13 ? ring(p, 0.42 + r() * 0.2, 3, r() * 7, r) : dot(p));
/** Squared rubble: rows of stones with straight sides and an even joint. */
const rubble = (): Tile => {
  const r = numbers(5), rows = [[3.4, 2.5, 4.1], [2.7, 4, 3.3], [3.9, 2.6, 3.5]], h = 2.4, lines: Pt[][] = [];
  rows.forEach((row, j) => {
    let x = j * 1.7;
    for (const w of row) {
      const n = () => 0.14 + r() * 0.3, y = j * h, c: Pt[] = [[x + n(), y + n()], [x + w - n(), y + n()], [x + w - n(), y + h - n()], [x + n(), y + h - n()]];
      // One corner is knocked off now and then.
      if (r() < 0.5) { const k = Math.floor(r() * 4), a = c[k]!, b = c[(k + 3) % 4]!, d = c[(k + 1) % 4]!; c.splice(k, 1, [a[0] + (b[0] - a[0]) * 0.3, a[1] + (b[1] - a[1]) * 0.3], [a[0] + (d[0] - a[0]) * 0.3, a[1] + (d[1] - a[1]) * 0.3]); }
      lines.push([...c, c[0]!]);
      x += w;
    }
  });
  return { w: 10, h: h * 3, lines };
};
/** Blocks of level strips beside blocks of upright ones. */
const woven = (size: number, strips: number, angle: number, closed: boolean): Family[] => [
  ...Array.from({ length: closed ? strips - 1 : strips }, (_, i) => size * (closed ? i + 1 : i + 0.5) / strips).flatMap(s => [fam(angle, size, s, size, [size, size]), fam(angle + 90, size, -s, size, [size, size], size)]),
  ...(closed ? [fam(angle, size), fam(angle + 90, size)] : []),
];
/** Bricks in rows, each row moved on by a half. */
const bond = (l: number, h: number): Family[] => [fam(0, h), fam(90, l / 2, 0, h, [h, h])];
/** Boards of n times their width, laid in herringbone. */
const herring = (w: number, n: number, angle: number): Family[] => [
  fam(angle, w, 0, w, [(n + 1) * w, (n - 1) * w], -w), fam(angle + 90, w, 0, -w, [(n + 1) * w, (n - 1) * w]),
];
const hexagon = (a: number): Family[] => [0, 60, 120].map(t => {
  const f = t * Math.PI / 180, x = Math.sqrt(3) / 2 * a, y = -a / 2;
  return { angle: 90 + t, spacing: x, from: [x * Math.cos(f) - y * Math.sin(f), x * Math.sin(f) + y * Math.cos(f)], shift: 1.5 * a, dash: [a, 2 * a] };
});
const pantile = (): Tile => {
  const w = 220, h = 320, curve = (y: number): Pt[] => Array.from({ length: 25 }, (_, i): Pt => [w * i / 24, y + 22 * Math.sin(i / 24 * 2 * Math.PI)]);
  return { w, h, lines: [curve(0), [[w * 0.75, -22], [w * 0.75, h - 22]]] };
};
const tufts: Mark = ({ p: [x, y] }) => [[x - 0.6, y + 0.7], [x - 0.15, y], [x, y + 1], [x + 0.15, y], [x + 0.6, y + 0.7]];
/** Exposed concrete formwork panels (1200 x 600) with crisp tie holes. */
const concretePanels = (): Tile => {
  const w = 1200, h = 600, r = 16;
  const holes = [[150, 120], [1050, 120], [150, 480], [1050, 480]].map(([x, y]) => ring([x!, y!], r, 8));
  return { w, h, lines: [[[0, 0], [w, 0]], [[0, 0], [0, h]], ...holes] };
};

const make: Partial<Record<HatchId, () => Pattern>> = {
  // What is cut, in millimetres on paper.
  diagonal: () => ({ lines: [fam(45, 1.5)] }),
  cross: () => ({ lines: [fam(45, 2), fam(135, 2)] }),
  concrete: () => ({ tile: scatter(36, 9, 3, stones) }),
  reinforced: () => ({ lines: [fam(45, 4.5)], tile: scatter(36, 11, 8, stones) }),
  brick: () => ({ lines: [fam(45, 2.4), fam(45, 2.4, 0.6)] }),
  lightblock: () => ({ lines: [fam(45, 3), fam(45, 3, 1.5, 1.5, [1.5, 1.5])] }),
  stone: () => ({ tile: rubble() }),
  gravel: () => ({ tile: scatter(26, 10, 11, ({ p, near }, i, r) => (i < 15 ? ring(p, Math.max(0.35, Math.min(0.85, near * 0.45)), 5 + i % 2, r() * 7, r) : circle(p, 0.14))) }),
  pebbles: () => ({ tile: scatter(17, 10, 4, ({ p, near }, i) => circle(p, Math.min([1, 0.75, 0.5][i % 3]!, near * 0.44))) }),
  fill: () => ({ tile: scatter(18, 10, 21, ({ p, near }, i, r) => ring(p, Math.min(0.9, near * 0.44), i % 2 ? 3 : 4, r() * 7, r)) }),
  dots: () => ({ tile: scatter(70, 8, 2, ({ p }) => dot(p)) }),
  screed: () => ({ tile: scatter(15, 8, 6, ({ p }, i) => circle(p, i % 2 ? 0.13 : 0.2)) }),
  earth: () => ({ lines: woven(3, 3, 45, false) }),
  clay: () => ({ lines: [fam(0, 1.8), fam(0, 1.8, 0.9, 2.2, [2.8, 1.6])] }),
  steel: () => ({ lines: [fam(45, 1.5), fam(45, 1.5, 0.4)] }),
  glass: () => ({ tile: { w: 7, h: 5, lines: [0, 3.5].flatMap((x, j) => [0, 0.55, 1.1].map((d, i): Pt[] => { const y = 0.6 + j * 2.5, k = i === 1 ? 0.35 : 0; return [[x + d + 0.4 - k, y - k], [x + d + 1.8 + k, y + 1.4 + k]]; })) } }),
  water: () => ({ lines: [fam(0, 1.6, 0, 3.5, [4.5, 2.5])] }),
  waterproof: () => ({ lines: [fam(0, 3.6, 0, 0, [3.2, 1.6]), fam(0, 3.6, 0.22, 0, [3.2, 1.6])] }),
  grass: () => ({ tile: scatter(7, 11, 9, tufts) }),
  // What is seen, in millimetres in the building.
  'f-brick': () => ({ real: 720, unit: [240, 60], lines: bond(240, 60) }),
  'f-block': () => ({ real: 1500, unit: [600, 200], lines: bond(600, 200) }),
  'f-tile': () => ({ real: 2000, unit: [600, 600], lines: [fam(0, 600), fam(90, 600)] }),
  'f-tile-small': () => ({ real: 700, unit: [200, 200], lines: [fam(0, 200), fam(90, 200)] }),
  'f-subway': () => ({ real: 700, unit: [200, 100], lines: bond(200, 100) }),
  // Joints 600 further on in each next row.
  'f-plank': () => ({ real: 1500, unit: [600, 150], lines: [fam(0, 150), fam(90, 600, 0, 150, [150, 300])] }),
  'f-herringbone': () => ({ real: 1100, unit: [100, 100], lines: herring(100, 5, 45) }),
  'f-paving': () => ({ real: 700, unit: [100, 100], lines: herring(100, 2, 45) }),
  'f-parquet': () => ({ real: 1000, unit: [300, 300], lines: woven(300, 4, 0, true) }),
  'f-hexagon': () => ({ real: 700, unit: [115, 115], lines: hexagon(115) }),
  'f-roof': () => ({ real: 1200, unit: [220, 320], tile: pantile() }),
  'f-corrugated': () => ({ real: 600, unit: [76, 76], lines: [fam(90, 76), fam(90, 76, 20)] }),
  'f-slats': () => ({ real: 700, unit: [60, 60], lines: [fam(90, 60), fam(90, 60, 20)] }),
  'f-mesh': () => ({ real: 260, unit: [28, 28], lines: [fam(26, 28), fam(154, 28)] }),
  'f-panel': () => ({ real: 2400, unit: [1200, 600], tile: concretePanels() }),
};
const made = new Map<HatchId, Pattern | undefined>();
/** Worked out when it's first used, then kept. */
export function patternOf(id: HatchId): Pattern | undefined {
  if (!made.has(id)) made.set(id, make[id]?.());
  return made.get(id);
}
