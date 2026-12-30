import { expect, test } from 'vitest';
import type { Loop, Pt, Solid } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { computeHidden, type HiddenCamera, type HiddenCut, type HiddenDrawing, type HiddenSolid } from '../src/core/hidden';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

const loop = (...p: Pt[]): Loop => p.map((a, i) => ({ a, b: p[(i + 1) % p.length]!, turn: 0 }));
const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat = 'm'): Solid => ({ solid: 'prism', region: [loop([x0, y0], [x1, y0], [x1, y1], [x0, y1])], z: [z0, z1], mat });
const cam = (mode: 'iso' | '3d', more: Partial<HiddenCamera> = {}): HiddenCamera => ({ mode, orbit: mode === 'iso' ? { around: 225, up: 35.264 } : { around: 238, up: 32 }, centre: [2500, 2000], centreZ: 1200, scale: 100, size: [140, 105], ...more });

function room(): HiddenSolid[] {
  const host = createHost(findModules()), store = createStore(emptyProject('hidden'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r.created[0]!.id; };
  const w = run('wall.draw', { path: [[0, 0], [5000, 0], [5000, 4000], [0, 4000], [0, 0]] });
  run('door.place', { host: w, dist: 1000 });
  run('window.place', { host: w, dist: 3200 });
  run('slab.draw', { path: [[-1500, -1500], [6500, -1500], [6500, 5500], [-1500, 5500]] });
  run('column.place', { at: [[7000, -1000]] });
  run('stair.draw', { path: [[900, 2500], [4200, 2500]] });
  return [...store.project.records.values()].flatMap((r) => { const v = 'shape' in r && derive.of(r.id)?.built.offers.volume; return v && v.length ? [{ id: r.id, solids: v }] : []; });
}
const inside = (rings: readonly (readonly Pt[])[], x: number, y: number) => {
  let is = false;
  for (const r of rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length]!; if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) is = !is; });
  return is;
};
/** Millimetres that a lies behind b, for two depths of the drawing. */
const behind = (a: number, b: number, iso: boolean) => iso ? a - b : 1 / -a - 1 / -b;
/** How often the face painted last isn't the nearest one, and how often a line is drawn behind a face. */
function wrong(d: HiddenDrawing, iso: boolean) {
  const [x0, y0, x1, y1] = d.box, at = (f: HiddenDrawing['faces'][number], x: number, y: number) => f.plane.A * x + f.plane.B * y + f.plane.C;
  // Where two run through each other the far part reaches 0.05 mm over the line: some millimetres of depth.
  let faces = 0, lines = 0, seen = 0;
  for (let i = 0; i < 90; i++) for (let j = 0; j < 90; j++) {
    const x = x0 + (x1 - x0) * (i + 0.37) / 90, y = y0 + (y1 - y0) * (j + 0.41) / 90, here = d.faces.filter((f) => inside(f.rings, x, y));
    if (!here.length) continue;
    seen++;
    if (behind(at(here.at(-1)!, x, y), Math.min(...here.map((f) => at(f, x, y))), iso) > 15) faces++;
  }
  for (const l of d.lines) for (const t of [0.13, 0.5, 0.87]) {
    const x = l.a[0] + (l.b[0] - l.a[0]) * t, y = l.a[1] + (l.b[1] - l.a[1]) * t;
    // The place in the model, from the drawing: nearer than everything around it, or it isn't seen.
    const own = d.faces.filter((f) => f.el === l.el && [[0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]].some(([a, b]) => inside(f.rings, x + a!, y + b!))).map((f) => at(f, x, y));
    if (!own.length) { lines++; continue; }
    const nearest = Math.min(...own);
    if (d.faces.some((f) => inside(f.rings, x, y) && [[0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]].every(([a, b]) => inside(f.rings, x + a!, y + b!)) && behind(nearest, at(f, x, y), iso) > 5)) lines++;
  }
  return { faces, lines, seen };
}

test('a room with door, window, stair and slab: the nearest face is painted last, and no line shines through', () => {
  const solids = room(), cuts: (HiddenCut | undefined)[] = [undefined, { kind: 'z', z: 1200 }, { kind: 'plane', at: [0, 2000, 0], normal: [0, 1, 0] }];
  const cams: HiddenCamera[] = [cam('iso'), cam('iso', { orbit: { around: 45, up: 20 } }), cam('3d', { scale: 200 }), cam('3d', { orbit: { around: 300, up: 12 }, scale: 150 }), cam('3d', { orbit: { around: 238, up: 32 }, scale: 600 })];
  for (const c of cams) for (const cut of cuts) {
    const r = wrong(computeHidden(solids, c, cut && { cut }), c.mode === 'iso');
    expect(r.seen).toBeGreaterThan(100);
    expect({ mode: c.mode, orbit: c.orbit, cut: cut?.kind, faces: r.faces, lines: r.lines }).toEqual({ mode: c.mode, orbit: c.orbit, cut: cut?.kind, faces: 0, lines: 0 });
  }
}, 30000);

test('perspective from far away: the back edges of a wall of 150 stay hidden', () => {
  const d = computeHidden([{ id: 'a', solids: [box(0, 0, 4000, 10, 0, 3000)] }, { id: 'b', solids: [box(500, 150, 3500, 200, 500, 2500)] }], cam('3d', { orbit: { around: 270, up: 0 }, centre: [2000, 0], centreZ: 1500, scale: 400 }));
  expect(d.lines.filter((l) => l.el === 'b')).toEqual([]);
});

test('a long wall behind a small box is painted first, wherever their middles are', () => {
  const d = computeHidden([{ id: 'box', solids: [box(9000, -1200, 9800, -400, 0, 800)] }, { id: 'wall', solids: [box(0, 0, 10000, 150, 0, 3000)] }], cam('iso', { orbit: { around: 200, up: 30 }, centre: [5000, 0] }));
  expect(wrong(d, true).faces).toBe(0);
});

test('one surface made of pieces has no seams, also when the pieces are not equally high', () => {
  // The wall left, under, over and right of a window.
  const d = computeHidden([{ id: 'w', solids: [box(0, 0, 1000, 150, 0, 3000), box(1000, 0, 2200, 150, 0, 900), box(1000, 0, 2200, 150, 2100, 3000), box(2200, 0, 4000, 150, 0, 3000)] }], cam('iso', { orbit: { around: 250, up: 30 } }));
  const upright = [0, 1000, 2200, 4000].map((x) => { const z = d.lines.filter((l) => [l.a3, l.b3].every((p) => Math.abs(p[0] - x) < 1 && Math.abs(p[1]) < 1)).flatMap((l) => [l.a3[2], l.b3[2]]); return [x, Math.round(Math.min(...z)), Math.round(Math.max(...z))]; });
  expect(upright).toEqual([[0, 0, 3000], [1000, 900, 2100], [2200, 900, 2100], [4000, 0, 3000]]);
});

test('a U cut through both legs gives two cut faces, and no line over the gap', () => {
  const u: Solid = { solid: 'prism', region: [loop([0, 0], [3000, 0], [3000, 2000], [2000, 2000], [2000, 800], [1000, 800], [1000, 2000], [0, 2000])], z: [0, 500], mat: 'm' };
  for (const normal of [[0, 1, 0], [0, -1, 0]] as const) {
    const d = computeHidden([{ id: 'u', solids: [u] }], cam('iso', { orbit: { around: normal[1] > 0 ? 250 : 70, up: 30 } }), { cut: { kind: 'plane', at: [0, 1500, 0], normal } });
    expect(d.faces.filter((f) => f.cut)).toHaveLength(2);
    expect(d.lines.filter((l) => Math.abs(l.a3[1] - 1500) < 1 && Math.abs(l.b3[1] - 1500) < 1 && (l.a3[0] + l.b3[0]) / 2 > 1010 && (l.a3[0] + l.b3[0]) / 2 < 1990)).toEqual([]);
  }
});

test('a line is heavy only where nothing, or something far behind, lies beside it; layers of one element are one body at small scales', () => {
  const front = (gap: number) => computeHidden([{ id: 'wall', solids: [box(-5000, 0, 5000, 150, -3000, 6000)] }, { id: 'box', solids: [box(0, -gap - 100, 1000, -gap, 0, 1000)] }], cam('iso', { orbit: { around: 250, up: 30 }, centre: [0, 0] })).lines.filter((l) => l.el === 'box');
  expect(front(0).some((l) => l.kind === 'silhouette')).toBe(false);
  // Far in front of something: one step finer than against the paper.
  expect(front(3000).some((l) => l.kind === 'step')).toBe(true);
  const layers: HiddenSolid = { id: 'r', solids: [box(0, 0, 3000, 2000, 0, 20, 'a'), box(0, 0, 3000, 2000, 20, 100, 'b')] };
  expect(computeHidden([layers], cam('iso')).lines.length).toBeGreaterThan(9);
  expect(computeHidden([layers], cam('iso'), { solid: true }).lines).toHaveLength(9);
});
