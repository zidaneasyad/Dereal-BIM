import { expect, test } from 'vitest';
import type { Piece, PlanItem, Pt, Region } from '../src/contracts';
import { hatch, type Seg } from '../src/draw/hatch';
import { readPat } from '../src/draw/pat';
import { flatten } from '../src/draw/paths';
import { createSvg } from '../src/draw/svg';
import { styles } from '../src/library/start';

const piece = (a: Pt, b: Pt, turn = 0): Piece => ({ a, b, turn });
const loop = (...pts: Pt[]) => pts.map((a, i) => piece(a, pts[(i + 1) % pts.length]!));

function inside(r: Region, p: Pt): boolean {
  let odd = false;
  for (const l of r.map(x => flatten(x))) l.forEach((a, i) => {
    const b = l[(i + 1) % l.length]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1])) odd = !odd;
  });
  return odd;
}
/** Points well along each line are inside, and neighbouring 45 degree lines are 1.2 mm on paper apart. */
function check(r: Region, lines: readonly Seg[]) {
  expect(lines.length).toBeGreaterThan(5);
  for (const [x0, y0, x1, y1] of lines) for (const t of [0.01, 0.3, 0.5, 0.7, 0.99]) expect(inside(r, [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t])).toBe(true);
  const offsets = [...new Set(lines.map(([x, y]) => Math.round((y - x) / Math.SQRT2 * 1000) / 1000))].sort((a, b) => a - b);
  for (let i = 1; i < offsets.length; i++) expect(offsets[i]! - offsets[i - 1]!).toBeCloseTo(75, 2);
  // Counted from the project origin.
  expect(Math.abs(offsets[0]! / 75 - Math.round(offsets[0]! / 75))).toBeLessThan(1e-4);
}

test('hatch stays inside a rectangle with a hole', () => {
  const r: Region = [loop([13, 7], [1013, 7], [1013, 607], [13, 607]), loop([300, 200], [300, 400], [700, 400], [700, 200])];
  check(r, hatch(r, 'diagonal', 50).lines);
});

test('hatch stays inside a region with an arc', () => {
  const r: Region = [[piece([1000, 0], [-1000, 0], 180), piece([-1000, 0], [1000, 0])]];
  const lines = hatch(r, 'diagonal', 50).lines;
  check(r, lines);
  expect(Math.max(...lines.map(l => Math.max(l[1], l[3])))).toBeGreaterThan(900);
});

test('narrow concrete is solid', () => {
  const wall: Region = [loop([0, 0], [3000, 0], [3000, 150], [0, 150])];
  expect(hatch(wall, 'concrete', 100).solid).toBe(true);
  expect(hatch(wall, 'concrete', 50).solid).toBe(false);
});

test('svg picture holds what the scale shows', () => {
  const core = loop([0, 0], [3000, 0], [3000, 100], [0, 100]);
  const items = new Map<string, PlanItem[]>([['w1', [
    { t: 'fill', region: [core], fill: 'cut', mat: 'm-ringan' },
    { t: 'line', pieces: [core[0]!], pen: 'cut', when: 'fine' },
    { t: 'line', pieces: [piece([0, -15], [3000, -15])], pen: 'edge', when: 'fine' },
    { t: 'line', pieces: [piece([3000, 100], [0, 100], 90)], pen: 'cut', when: 'merged' },
    { t: 'text', at: [1500, 300], text: 'A<1', size: 2.5, angle: 0, align: 'centre' },
  ]]]);
  const draw = (scale: number) => createSvg().picture(items, [-100, -100, 3100, 900], styles[0]!, { scale, ids: true, widthPx: 800 });
  const fine = draw(50), small = draw(100);
  expect(fine).toContain('<clipPath id="core">');
  expect(fine).toContain('M100 915L3100 915');
  expect(fine).toContain('stroke="#55555b"');
  expect(fine).toContain('A&lt;1');
  expect(fine).toContain('>w1</text>');
  expect(fine).not.toMatch(/A\d/);
  expect(small).toMatch(/A\d/);
  expect(small).toContain('fill="#161617"');
  expect(small).not.toContain('#55555b');
  expect(small).not.toContain('clipPath');
});

test('every pattern stays inside its shape, holes too, and is the same when drawn again', () => {
  const r: Region = [loop([13, 7], [2013, 7], [2013, 407], [13, 407]), loop([500, 100], [500, 300], [900, 300], [900, 100])];
  for (const id of ['concrete', 'dots', 'stone', 'gravel', 'earth', 'wood', 'plywood', 'soft', 'rigid', 'steel', 'glass'] as const) {
    const lines = hatch(r, id, 50).lines;
    expect(lines.length, id).toBeGreaterThan(5);
    for (const [x0, y0, x1, y1] of lines) if (Math.hypot(x1 - x0, y1 - y0) > 1) expect(inside(r, [(x0 + x1) / 2, (y0 + y1) / 2]), id).toBe(true);
    expect(hatch(r, id, 50).lines).toEqual(lines);
  }
  expect(hatch(r, 'grey-50', 50)).toMatchObject({ solid: false, lines: [], grey: '#8c8c90' });
});

test('new patterns: cut ones on paper, surfaces in real size', () => {
  const r: Region = [loop([0, 0], [6000, 0], [6000, 3000], [0, 3000])];
  for (const id of ['reinforced', 'lightblock', 'pebbles', 'fill', 'screed', 'clay', 'water', 'grass', 'f-brick', 'f-block', 'f-tile', 'f-plank', 'f-herringbone', 'f-parquet', 'f-hexagon', 'f-roof', 'f-mesh'] as const) {
    const lines = hatch(r, id, 20).lines;
    expect(lines.length, id).toBeGreaterThan(5);
    for (const l of lines) expect(l.every((v, i) => v >= -1e-6 && v <= (i % 2 ? 3000 : 6000) + 1e-6), id).toBe(true);
  }
  expect(hatch(r, 'endgrain', 20).lines).toHaveLength(2);
  // Tiles of 600 stay 600 at every scale; bricks at 1:200 decimate to every 2nd row (120 mm >= 0.5 mm), and vanish at 1:500.
  for (const s of [20, 100]) expect(hatch(r, 'f-tile', s).gap).toBe(600);
  expect(hatch(r, 'f-brick', 200).lines.length).toBeGreaterThan(0);
  expect(hatch(r, 'f-brick', 200).gap).toBe(120);
  expect(hatch(r, 'f-brick', 500).lines).toHaveLength(0);
  // Bricks: joints of the next row lie in the middle of this one.
  const up = hatch(r, 'f-brick', 20).lines.filter(l => Math.abs(l[0] - l[2]) < 1e-6), row = (y: number) => [...new Set(up.filter(l => Math.min(l[1], l[3]) < y && Math.max(l[1], l[3]) > y).map(l => Math.round(l[0])))].sort((a, b) => a - b);
  expect(row(30)[2]! - row(30)[1]!).toBe(240);
  expect((row(90)[1]! - row(30)[1]! + 240) % 240).toBe(120);
});

test('a .pat file becomes a hatch, with its unit, dashes and gaps', () => {
  const [brick, dots, back] = readPat(';%UNITS=MM\n*BRICK, Running bond\n;%TYPE=MODEL\n0, 0,0, 0,50\n90, 0,0, 50,100, 50,-50\n*DOTS\n;%TYPE=DRAFTING\n0,0,0,1,2,0,-2\n*BACK,starts with a gap\n;%TYPE=MODEL\n0,0,0,0,-10,-3,5,-2');
  expect(brick).toEqual({ name: 'Running bond', size: 'real', lines: [{ angle: 0, from: [0, 0], spacing: 50 }, { angle: 90, from: [0, 0], spacing: 100, shift: 50, dash: [50, 50] }] });
  expect(dots).toMatchObject({ name: 'DOTS', size: 'paper', lines: [{ spacing: 2, shift: 1, dash: [0.06, 2] }] });
  expect(back!.lines[0]).toMatchObject({ from: [3, 0], spacing: 10, dash: [5, 5] });
  // No unit: an eighth of an inch.
  expect(readPat('*ANSI31, Iron\n45, 0,0, 0,.125')[0]).toMatchObject({ size: 'paper', lines: [{ spacing: 3.175 }] });
  expect(readPat('hello, world')).toEqual([]);
});
