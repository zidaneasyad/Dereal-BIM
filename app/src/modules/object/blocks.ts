/**
 * The blocks, as data. u runs across (0..width), v from the back (0) to the front (depth), in mm.
 * A part is a rounded rectangle [u0, v0, u1, v1, radius, top?, bottom?]: with a top it is a solid (white in plan, a box in 3D),
 * without one only a line drawing. No width or no depth makes it a straight line.
 */
export type Shape = readonly [u0: number, v0: number, u1: number, v1: number, r?: number, z1?: number, z0?: number];
export interface Block {
  readonly size: readonly [width: number, depth: number];
  /** Ceramic or appliance instead of wood. */
  readonly ceramic?: true;
  /** What goes to a wall, a floor edge or a corner: the back, unless this says the middle. */
  readonly snap?: 'centre';
  parts(w: number, d: number): Shape[];
}

const bed = (pillows: number) => (w: number, d: number): Shape[] => [
  [0, 0, w, d, 40, 450], [0, 650, w, 650],
  ...Array.from({ length: pillows }, (_, i): Shape => [i * w / pillows + 100, 100, (i + 1) * w / pillows - 100, 450, 80, 550, 450]),
];
/** Arms and back keep their width; only the seats grow. */
const sofa = (seats: number) => (w: number, d: number): Shape[] => [
  [0, 0, w, d, 80, 420],
  [0, 0, w, 220, 60, 800, 420], [0, 220, 180, d, 60, 600, 420], [w - 180, 220, w, d, 60, 600, 420],
  ...Array.from({ length: seats - 1 }, (_, i): Shape => { const u = 180 + (i + 1) * (w - 360) / seats; return [u, 220, u, d]; }),
];
/** Chairs stay 450 x 400; the table takes what is left between them. */
const dining = (side: number) => (w: number, d: number): Shape[] => [
  [0, 400, w, d - 400, 30, 750, 720],
  [60, 460, 120, 520, 0, 720], [w - 120, 460, w - 60, 520, 0, 720], [60, d - 520, 120, d - 460, 0, 720], [w - 120, d - 520, w - 60, d - 460, 0, 720],
  ...Array.from({ length: side }, (_, i) => (i + 0.5) * w / side).flatMap((u): Shape[] => [
    [u - 225, 0, u + 225, 400, 80, 450, 400], [u - 225, 0, u + 225, 60, 20, 900, 450],
    [u - 225, d - 400, u + 225, d, 80, 450, 400], [u - 225, d - 60, u + 225, d, 20, 900, 450],
  ]),
];
const tap = (w: number, v: number, z: number): Shape => [w / 2 - 25, v - 25, w / 2 + 25, v + 25, 25, z + 100, z];
const ring = (u: number, v: number, r: number): Shape => [u - r, v - r, u + r, v + r, r];

export const BLOCKS: Record<string, Block> = {
  'single-bed': { size: [1000, 2000], parts: bed(1) },
  'double-bed': { size: [1600, 2000], parts: bed(2) },
  wardrobe: { size: [1200, 600], parts: (w, d) => [[0, 0, w, d, 0, 2000], [0, d - 40, w, d - 40], [w / 2, d - 40, w / 2, d], [40, d / 2, w - 40, d / 2]] },
  'sofa-2': { size: [1500, 850], parts: sofa(2) },
  'sofa-3': { size: [2100, 850], parts: sofa(3) },
  armchair: { size: [900, 850], parts: sofa(1) },
  'coffee-table': { size: [1000, 550], snap: 'centre', parts: (w, d) => [[0, 0, w, d, 60, 400, 360], [60, 60, w - 60, d - 60, 30], [60, 60, 120, 120, 0, 360], [w - 120, 60, w - 60, 120, 0, 360], [60, d - 120, 120, d - 60, 0, 360], [w - 120, d - 120, w - 60, d - 60, 0, 360]] },
  'dining-table-4': { size: [1200, 1600], snap: 'centre', parts: dining(2) },
  'dining-table-6': { size: [1800, 1700], snap: 'centre', parts: dining(3) },
  'desk-chair': { size: [1400, 1150], parts: (w, d) => [[0, 0, w, 600, 0, 750, 720], [0, 0, 40, 600, 0, 720], [w - 40, 0, w, 600, 0, 720], [w / 2 - 225, d - 450, w / 2 + 225, d, 120, 450, 400], [w / 2 - 225, d - 60, w / 2 + 225, d, 30, 900, 450]] },
  'kitchen-counter': { size: [1800, 600], parts: (w, d) => [[0, 0, w, d, 0, 850], [0, d - 30, w, d - 30]] },
  sink: { size: [800, 600], ceramic: true, parts: (w, d) => [[0, 0, w, d, 0, 850], [80, 120, w - 80, d - 70, 70], tap(w, 60, 850)] },
  stove: { size: [600, 600], ceramic: true, parts: (w, d) => [[0, 0, w, d, 0, 850], ring(w * 0.28, d * 0.28, 70), ring(w * 0.72, d * 0.28, 95), ring(w * 0.28, d * 0.72, 95), ring(w * 0.72, d * 0.72, 70)] },
  fridge: { size: [700, 700], ceramic: true, parts: (w, d) => [[0, 0, w, d, 40, 1700], [0, d - 60, w, d - 60], [80, d - 60, 80, d]] },
  toilet: { size: [400, 700], ceramic: true, parts: (w, d) => [[0, 0, w, 180, 30, 750], [25, 190, w - 25, d, 175, 400], [75, 250, w - 75, d - 50, 125]] },
  basin: { size: [550, 450], ceramic: true, parts: (w, d) => [[0, 0, w, d, 80, 850, 700], [60, 110, w - 60, d - 50, 140], tap(w, 60, 850)] },
  shower: { size: [900, 900], ceramic: true, parts: (w, d) => [[0, 0, w, d, 0, 60], [50, 50, w - 50, d - 50, 40], ring(w / 2, d / 2, 45)] },
};
