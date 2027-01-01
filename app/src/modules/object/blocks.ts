/**
 * The blocks, as data: one description gives the symbol at each scale and the body. u runs across (0..width), v from the back (0) to the front (depth), in mm.
 * A part is a rounded rectangle [u0, v0, u1, v1, radius, top?, bottom?, more?]: with a top it is a solid (white in plan),
 * without one only a line drawing. No width or no depth makes it a straight line.
 */
export type Shape = readonly [u0: number, v0: number, u1: number, v1: number, r?: number, z1?: number, z0?: number, more?: More];
interface More {
  readonly mat?: string;
  /** Drawn only at 1:50 and larger. */
  readonly fine?: true;
  /** Only part of the body: legs under a top, fronts of a cupboard. */
  readonly hidden?: true;
  /** Lies on its side: round across u, as a wheel. */
  readonly wheel?: true;
  /** Hollowed out from the top, down to `floor`. */
  readonly bowl?: readonly [u0: number, v0: number, u1: number, v1: number, r: number, floor: number];
}
export interface Block {
  readonly size: readonly [width: number, depth: number];
  /** What goes to a wall, a floor edge or a corner: the back, unless this says the middle. */
  readonly snap?: 'centre';
  readonly group: string;
  parts(w: number, d: number): Shape[];
}

const SOFT = 'm-cat', METAL = 'm-aluminium', WHITE = 'm-keramik', DARK = 'm-hollow', STONE = 'm-batualam', GLASS = 'm-kaca';
const fine: More = { fine: true }, soft: More = { mat: SOFT }, steel: More = { mat: METAL };
const times = <T,>(n: number, f: (i: number) => T[]): T[] => Array.from({ length: n }, (_, i) => f(i)).flat();
const fit = (length: number, each: number) => Math.max(1, Math.round(length / each));
const line = (u0: number, v0: number, u1: number, v1: number, more?: More): Shape => [u0, v0, u1, v1, 0, undefined, undefined, more];
const ring = (u: number, v: number, r: number, more?: More): Shape => [u - r, v - r, u + r, v + r, r, undefined, undefined, more];
const post = (u: number, v: number, r: number, z1: number, z0 = 0, more: More = {}): Shape => [u - r, v - r, u + r, v + r, r, z1, z0, more];
/** Four legs, this far from the edges. */
const legs = (u0: number, v0: number, u1: number, v1: number, top: number, s = 50, mat?: string): Shape[] =>
  [[u0, v0], [u1 - s, v0], [u0, v1 - s], [u1 - s, v1 - s]].map(([u, v]) => [u!, v!, u! + s, v! + s, 0, top, 0, { hidden: true, ...(mat && { mat }) }]);

const bed = (pillows: number) => (w: number, d: number): Shape[] => [
  [0, 0, w, d, 30, 300, 80], [20, 50, w - 20, d - 20, 60, 500, 300, { ...soft, hidden: true }], [0, 0, w, 40, 0, 950, 0],
  ...times(pillows, (i): Shape[] => [[i * w / pillows + 70, 90, (i + 1) * w / pillows - 70, 470, 90, 600, 500, soft]]),
  line(0, 620, w, 620), line(0, 760, w, 760, fine),
];
/** Arms and back keep their width; only the seats grow. */
const sofa = (seats: number) => (w: number, d: number): Shape[] => [
  [0, 0, w, d, 80, 300, 60, soft],
  [0, 0, w, 220, 60, 800, 300, soft], [0, 220, 180, d, 60, 600, 300, soft], [w - 180, 220, w, d, 60, 600, 300, soft],
  ...times(seats, (i): Shape[] => { const s = (w - 360) / seats, u = 180 + i * s; return [[u + 5, 220, u + s - 5, d - 20, 40, 430, 300, soft], [u + 30, 225, u + s - 30, 360, 50, 700, 430, { ...soft, fine: true }]]; }),
];
/** A chair of 450 x 450 around u, with its back at v and its front towards `to`. The last 100 stand under the table. */
const chair = (u: number, v: number, to: 1 | -1): Shape[] => {
  const a = Math.min(v, v + to * 450), back = to > 0 ? v : v - 50;
  return [[u - 225, to > 0 ? v : v - 350, u + 225, to > 0 ? v + 350 : v, 50, 460, 420], [u - 200, a, u + 200, a + 450, 30, 455, 425, { hidden: true }], ...legs(u - 205, a + 20, u + 205, a + 430, 420, 35), [u - 210, back, u + 210, back + 50, 20, 850, 460]];
};
/** Chairs keep their size and stand 100 under the table; the table takes what is left between them. */
const dining = (each: number) => (w: number, d: number): Shape[] => {
  const n = fit(w, each), at = (i: number) => (i + 0.5) * w / n;
  return [...times(n, (i) => [...chair(at(i), 0, 1), ...chair(at(i), d, -1)]), [0, 350, w, d - 350, 20, 750, 715], ...legs(50, 400, w - 50, d - 400, 715, 60)];
};
const office = (u: number, v: number): Shape[] => [
  [u - 240, v - 240, u + 240, v + 240, 130, 480, 420, { mat: DARK }], [u - 220, v + 190, u + 220, v + 250, 30, 980, 520, { mat: DARK }],
  [u - 290, v - 140, u - 240, v + 140, 20, 680, 650, { mat: DARK, fine: true }], [u + 240, v - 140, u + 290, v + 140, 20, 680, 650, { mat: DARK, fine: true }],
  post(u, v, 30, 420, 60, { mat: METAL, hidden: true }), post(u, v, 280, 60, 30, { mat: DARK, hidden: true }),
];
/** Doors in front of a cupboard, as many as the width asks for. */
const fronts = (w: number, d: number, z0: number, z1: number, each: number, more: More = {}): Shape[] => {
  const n = fit(w, each);
  return times(n, (i): Shape[] => [[i * w / n + 2, d - 20, (i + 1) * w / n - 2, d, 0, z1, z0, { hidden: true, ...more }], ...(i ? [line(i * w / n, d - 40, i * w / n, d, fine)] : [])]);
};
/** Plinth, body, fronts and a worktop, with a bowl when there is one. */
const counter = (w: number, d: number, bowl?: More['bowl']): Shape[] => [
  [0, 0, w, d, 0, 860, 820, { mat: STONE, ...(bowl && { bowl }) }],
  [0, 0, w, d - 80, 0, 100, 0, { hidden: true, mat: DARK }], [0, 0, w, d - 40, 0, bowl ? 640 : 820, 100, { hidden: true }], ...fronts(w, d - 20, 110, 810, 600),
];
const tap = (u: number, v: number, z: number, reach = 130): Shape[] => [post(u, v, 18, z + 200, z, steel), [u - 9, v, u + 9, v + reach, 9, z + 200, z + 180, steel]];
const top = (w: number, d: number, z: number, t: number, r: number, inset: number, leg: number): Shape[] => [[0, 0, w, d, r, z, z - t], ...legs(inset, inset, w - inset, d - inset, z - t, leg)];
const wheel = (u: number, v: number, w: number, r: number): Shape => [u - w / 2, v - r, u + w / 2, v + r, 0, r * 2, 0, { mat: DARK, hidden: true, wheel: true }];

export const BLOCKS: Record<string, Block> = {
  'single-bed': { group: 'Bedroom', size: [1000, 2000], parts: bed(1) },
  'double-bed': { group: 'Bedroom', size: [1600, 2000], parts: bed(2) },
  nightstand: { group: 'Bedroom', size: [450, 400], parts: (w, d) => [[0, 0, w, d, 0, 500, 60], [2, d - 2, w - 2, d, 0, 270, 70, { hidden: true }], ring(w / 2, d / 2, 90, fine)] },
  wardrobe: { group: 'Bedroom', size: [1200, 600], parts: (w, d) => [[0, 0, w, d - 20, 0, 2100], ...fronts(w, d, 60, 2095, 600), line(0, d - 20, w, d - 20), line(40, d / 2, w - 40, d / 2), ...times(Math.floor((w - 160) / 120), (i): Shape[] => [line(100 + i * 120, d / 2 - 200, 130 + i * 120, d / 2 + 200, fine)])] },
  'sofa-2': { group: 'Living', size: [1500, 850], parts: sofa(2) },
  'sofa-3': { group: 'Living', size: [2100, 850], parts: sofa(3) },
  'sofa-corner': { group: 'Living', size: [2600, 1700], parts: (w, d) => [
    [0, 0, w, 850, 80, 300, 60, soft], [0, 800, 900, d, 80, 300, 60, soft], [0, 0, w, 220, 60, 800, 300, soft], [0, 220, 220, d, 60, 800, 300, soft], [w - 180, 220, w, 850, 60, 600, 300, soft],
    [225, 225, 895, 845, 40, 430, 300, soft], [225, 855, 895, d - 20, 40, 430, 300, soft],
    ...times(fit(w - 1085, 750), (i): Shape[] => { const s = (w - 1085) / fit(w - 1085, 750), u = 900 + i * s; return [[u + 5, 225, u + s - 5, 830, 40, 430, 300, soft]]; }),
  ] },
  armchair: { group: 'Living', size: [900, 850], parts: sofa(1) },
  'coffee-table': { group: 'Living', size: [1000, 550], snap: 'centre', parts: (w, d) => top(w, d, 400, 40, 60, 60, 50) },
  'tv-unit': { group: 'Living', size: [1800, 400], parts: (w, d) => [[0, 0, w, d - 20, 0, 450, 80], ...fronts(w, d, 85, 445, 600), line(0, d - 20, w, d - 20), [w / 2 - Math.min(620, w / 2), 60, w / 2 + Math.min(620, w / 2), 100, 10, 1250, 520, { mat: DARK }]] },
  bookshelf: { group: 'Living', size: [900, 300], parts: (w, d) => [[0, 0, w, 20, 0, 2000, 0], [0, 20, 20, d, 0, 2000], [w - 20, 20, w, d, 0, 2000], ...times(6, (i): Shape[] => [[20, 20, w - 20, d, 0, 80 + i * 380, 60 + i * 380, i < 5 ? { hidden: true } : {}]]), line(20, 20, w - 20, d, fine)] },
  'dining-table-4': { group: 'Dining and work', size: [1200, 1600], snap: 'centre', parts: dining(600) },
  'dining-table-6': { group: 'Dining and work', size: [1800, 1700], snap: 'centre', parts: dining(600) },
  'round-table': { group: 'Dining and work', size: [1900, 1900], snap: 'centre', parts: (w, d) => [...chair(w / 2, 0, 1), ...chair(w / 2, d, -1), ...[...chair(d / 2, 0, 1), ...chair(d / 2, w, -1)].map(([a, b, c, e, ...more]): Shape => [b, a, e, c, ...more]), [350, 350, w - 350, d - 350, w, 750, 715], post(w / 2, d / 2, 50, 715, 30, { hidden: true }), post(w / 2, d / 2, 280, 30, 0, { hidden: true })] },
  'meeting-table': { group: 'Dining and work', size: [2800, 2200], snap: 'centre', parts: (w, d) => [...times(fit(w, 750), (i) => { const u = (i + 0.5) * w / fit(w, 750); return [...chair(u, 0, 1), ...chair(u, d, -1)]; }), [0, 400, w, d - 400, 100, 750, 710], [300, d / 2 - 250, 360, d / 2 + 250, 0, 710, 0, { hidden: true, mat: DARK }], [w - 360, d / 2 - 250, w - 300, d / 2 + 250, 0, 710, 0, { hidden: true, mat: DARK }]] },
  'desk-chair': { group: 'Dining and work', size: [1400, 1150], parts: (w, d) => [...office(w / 2, d - 290), [0, 0, w, 600, 0, 750, 720], [0, 0, 40, 600, 0, 720, 0, { hidden: true }], [w - 40, 0, w, 600, 0, 720, 0, { hidden: true }], [w / 2 - 280, 100, w / 2 + 280, 125, 0, 1150, 820, { mat: DARK, fine: true }]] },
  'kitchen-counter': { group: 'Kitchen', size: [1800, 600], parts: (w, d) => [...counter(w, d), line(0, d - 30, w, d - 30, fine)] },
  'wall-cabinet': { group: 'Kitchen', size: [1800, 350], parts: (w, d) => [[0, 0, w, d - 20, 0, 2150, 1450], ...fronts(w, d, 1450, 2150, 600), line(0, 0, w, d, fine)] },
  sink: { group: 'Kitchen', size: [800, 600], parts: (w, d) => [...counter(w, d, [80, 130, w - 80, d - 80, 60, 660]), ...tap(w / 2, 70, 860), ring(w / 2, d / 2 + 25, 30, fine)] },
  stove: { group: 'Kitchen', size: [600, 600], parts: (w, d) => [...counter(w, d), [20, 40, w - 20, d - 40, 15, 870, 860, { mat: DARK }], ...[[0.3, 0.3, 75], [0.7, 0.3, 95], [0.3, 0.7, 95], [0.7, 0.7, 75]].flatMap(([u, v, r]): Shape[] => [ring(w * u!, d * v!, r!), ring(w * u!, d * v!, r! / 2, fine)])] },
  fridge: { group: 'Kitchen', size: [700, 700], parts: (w, d) => [[0, 0, w, d - 80, 10, 1800, 40, steel], [0, d - 78, w, d - 30, 10, 1180, 40, steel], [0, d - 78, w, d - 30, 10, 1800, 1186, { ...steel, hidden: true }], [60, d - 30, 85, d, 8, 1100, 700, { mat: DARK }]] },
  'washing-machine': { group: 'Kitchen', size: [600, 600], parts: (w, d) => [[0, 0, w, d, 20, 850, 0, { mat: SOFT }], ring(w / 2, d / 2, Math.min(w, d) * 0.38), line(0, 110, w, 110, fine)] },
  toilet: { group: 'Bathroom', size: [380, 680], parts: (w, d) => [[0, 0, w, 180, 30, 780, 400, { mat: WHITE }], [70, 60, w - 70, d - 130, 80, 380, 0, { mat: WHITE, hidden: true }], [10, 180, w - 10, d, 175, 410, 200, { mat: WHITE, bowl: [70, 250, w - 70, d - 55, 120, 240] }], [w / 2 - 35, 60, w / 2 + 35, 100, 20, 785, 780, { ...steel, fine: true }]] },
  'squat-toilet': { group: 'Bathroom', size: [450, 560], parts: (w, d) => [[0, 0, w, d, 30, 200, 0, { mat: WHITE, bowl: [w / 2 - 70, 90, w / 2 + 70, d - 90, 70, 40] }], ...[30, w - 130].flatMap((u) => [[u, 130, u + 100, d - 130, 25, 215, 200, { mat: WHITE }] as Shape, ...times(3, (i): Shape[] => [line(u + 15, 200 + i * 60, u + 85, 200 + i * 60, fine)])])] },
  basin: { group: 'Bathroom', size: [550, 450], parts: (w, d) => [[0, 0, w, d, 80, 850, 700, { mat: WHITE, bowl: [55, 120, w - 55, d - 45, 130, 730] }], [w / 2 - 80, 0, w / 2 + 80, 200, 40, 700, 300, { mat: WHITE, hidden: true }], ...tap(w / 2, 65, 850, 100), ring(w / 2, d / 2 + 35, 20, fine)] },
  bathtub: { group: 'Bathroom', size: [1700, 750], parts: (w, d) => [[0, 0, w, d, 40, 560, 0, { mat: WHITE, bowl: [70, 70, w - 70, d - 70, 220, 130] }], ring(w - 260, d / 2, 25, fine), ...tap(w - 120, 35, 560, 120)] },
  shower: { group: 'Bathroom', size: [900, 900], parts: (w, d) => [[0, 0, w, d, 0, 60, 0, { mat: WHITE, bowl: [50, 50, w - 50, d - 50, 30, 30] }], ring(w / 2, d / 2, 45), line(50, 50, w / 2 - 32, d / 2 - 32, fine), line(w - 50, 50, w / 2 + 32, d / 2 - 32, fine), line(50, d - 50, w / 2 - 32, d / 2 + 32, fine), line(w - 50, d - 50, w / 2 + 32, d / 2 + 32, fine), [0, d - 20, w, d - 10, 0, 2000, 60, { mat: GLASS }], post(w / 2, 40, 12, 2100, 1000, steel), post(w / 2, 180, 110, 2110, 2095, { ...steel, hidden: true }), [w / 2 - 10, 30, w / 2 + 10, 180, 0, 2125, 2110, { ...steel, hidden: true }]] },
  car: { group: 'Outside', size: [1980, 4500], snap: 'centre', parts: (w, d) => [
    ...[[185, 0.19], [185, 0.8], [w - 185, 0.19], [w - 185, 0.8]].map(([u, v]) => wheel(u!, d * v!, 190, 320)), [90, 0, w - 90, d, 260, 900, 220, steel],
    [200, d * 0.12, w - 200, d * 0.68, 180, 1400, 900, { mat: GLASS }], [240, d * 0.2, w - 240, d * 0.54, 120, 1450, 1400, steel],
    line(250, d * 0.72, 250, d * 0.95, fine), line(w - 250, d * 0.72, w - 250, d * 0.95, fine), [0, d * 0.62, 90, d * 0.65, 30, 1000, 900, { mat: DARK }], [w - 90, d * 0.62, w, d * 0.65, 30, 1000, 900, { mat: DARK }],
  ] },
  motorbike: { group: 'Outside', size: [700, 1900], snap: 'centre', parts: (w, d) => {
    const m = w / 2, dark: More = { mat: DARK }, paint: More = { mat: METAL };
    return [
      wheel(m, 280, 100, 280), wheel(m, d - 280, 80, 280), [m - 50, 0, m + 50, 140, 30], [m - 40, d - 260, m + 40, d, 30],
      [m - 130, 100, m + 130, d * 0.5, 110, 720, 430, paint], [m - 70, 200, m + 70, d * 0.5, 30, 430, 250, { ...dark, hidden: true }], [m - 125, 140, m + 125, d * 0.48, 100, 800, 720, dark],
      [m - 130, d * 0.46, m + 130, d * 0.68, 30, 330, 260, dark], [m - 190, d * 0.66, m + 190, d * 0.72, 30, 880, 300, paint], [m - 90, d * 0.72, m + 90, d * 0.78, 40, 980, 560, paint],
      [m - 60, d - 480, m + 60, d - 120, 50, 640, 590, paint], [m - 55, d * 0.76, m - 42, d - 260, 0, 590, 270, { ...dark, hidden: true }], [m + 42, d * 0.76, m + 55, d - 260, 0, 590, 270, { ...dark, hidden: true }],
      [0, d * 0.7, w, d * 0.715, 12, 1000, 970, dark], [60, d * 0.72, 150, d * 0.735, 10, 1120, 1020, { ...dark, fine: true }], [w - 150, d * 0.72, w - 60, d * 0.735, 10, 1120, 1020, { ...dark, fine: true }],
    ];
  } },
};
export const GROUPS = [...new Set(Object.values(BLOCKS).map((b) => b.group))].map((g): readonly [string, readonly string[]] => [g, Object.keys(BLOCKS).filter((k) => BLOCKS[k]!.group === g)]);
