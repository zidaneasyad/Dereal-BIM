import { expect, test } from 'vitest';
import type { Loop, Pt, Solid } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { computeHidden, type HiddenCamera, type HiddenSolid } from '../src/core/hidden';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

const rect = (x0: number, y0: number, x1: number, y1: number): Loop => [
  { a: [x0, y0], b: [x1, y0], turn: 0 },
  { a: [x1, y0], b: [x1, y1], turn: 0 },
  { a: [x1, y1], b: [x0, y1], turn: 0 },
  { a: [x0, y1], b: [x0, y0], turn: 0 },
];

const boxSolid = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat = 'm-beton'): Solid => ({
  solid: 'prism', region: [rect(x0, y0, x1, y1)], z: [z0, z1], mat,
});

const ISO: HiddenCamera = {
  mode: 'iso',
  orbit: { around: 225, up: Math.atan(1 / Math.SQRT2) * 180 / Math.PI },
  centre: [500, 500],
  centreZ: 500,
  scale: 100,
  size: [200, 150],
};

test('T38 A: cube of 1000 in isometric has 9 visible equal-length edges and 3 visible faces', () => {
  const cube: HiddenSolid = { id: 'c1', solids: [boxSolid(0, 0, 1000, 1000, 0, 1000)] };
  const d = computeHidden([cube], ISO);
  expect(d.lines).toHaveLength(9);
  expect(d.faces).toHaveLength(3);
  const expected = 1000 * Math.sqrt(2 / 3) / 100; // ~8.165 mm
  for (const l of d.lines) {
    const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    expect(Math.abs(len - expected)).toBeLessThan(0.02);
  }
  const sil = d.lines.filter(l => l.kind === 'silhouette');
  const inner = d.lines.filter(l => l.kind === 'edge');
  expect(sil).toHaveLength(6);
  expect(inner).toHaveLength(3);
  const tones = new Set(d.faces.map(f => f.tone));
  expect(tones.size).toBeGreaterThanOrEqual(2);
});

test('T38 A: cube behind another cube stops cleanly at the front silhouette', () => {
  const front: HiddenSolid = { id: 'f', solids: [boxSolid(0, 0, 1000, 1000, 0, 1000)] };
  const back: HiddenSolid = { id: 'b', solids: [boxSolid(1000, 1000, 2000, 2000, -600, 400)] };
  const d = computeHidden([front, back], ISO);
  // Front cube has all 9 edges visible; back cube is partially occluded (no edge leaks inside front).
  const frontLines = d.lines.filter(l => l.el === 'f');
  const backLines = d.lines.filter(l => l.el === 'b');
  expect(frontLines).toHaveLength(9);
  expect(backLines.length).toBeGreaterThan(0);
  // No visible line midpoint of the back cube lands strictly inside any front-cube face.
  const frontOnly = computeHidden([front], ISO);
  const inFace = (rings: readonly (readonly Pt[])[], x: number, y: number) => {
    let ins = false;
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) ins = !ins;
    }
    return ins;
  };
  for (const l of backLines) {
    const mx = (l.a[0] + l.b[0]) / 2, my = (l.a[1] + l.b[1]) / 2;
    const insideAny = frontOnly.faces.some(f => inFace(f.rings, mx, my));
    expect(insideAny).toBe(false);
  }
});

test('T38 A: 4000 mm axis length in 1:100 isometric matches sqrt(2/3) * 4000 / 100', () => {
  const bar: HiddenSolid = { id: 'w1', solids: [boxSolid(0, 0, 4000, 150, 0, 3000)] };
  const d = computeHidden([bar], { ...ISO, centre: [2000, 75], centreZ: 1500 });
  const alongX = d.lines.filter(l => Math.abs(Math.abs(l.b3[0] - l.a3[0]) - 4000) < 1);
  expect(alongX.length).toBeGreaterThanOrEqual(2);
  const want = 4000 * Math.sqrt(2 / 3) / 100; // 32.66 mm
  for (const l of alongX) {
    const got = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    expect(Math.abs(got - want)).toBeLessThan(0.05);
  }
});

test('T38 A: perspective clips near plane cleanly without NaN or infinite coords', () => {
  const long: HiddenSolid = { id: 'room', solids: [boxSolid(-5000, -5000, 5000, 5000, 0, 3000)] };
  const cam: HiddenCamera = {
    mode: '3d',
    orbit: { around: 225, up: 10 },
    centre: [0, 0],
    centreZ: 1500,
    scale: 100,
    size: [140, 100],
  };
  const d = computeHidden([long], cam);
  expect(d.lines.length).toBeGreaterThan(0);
  for (const l of d.lines) {
    expect(Number.isFinite(l.a[0]) && Number.isFinite(l.a[1]) && Number.isFinite(l.b[0]) && Number.isFinite(l.b[1])).toBe(true);
  }
});

test('T38 A: curved prism shows silhouettes without internal facet lines', () => {
  const cyl: Loop = [
    { a: [0, 500], b: [0, -500], turn: 180 },
    { a: [0, -500], b: [0, 500], turn: 180 },
  ];
  const d = computeHidden([{ id: 'col', solids: [{ solid: 'prism', region: [cyl], z: [0, 3000], mat: 'm-beton' }] }], { ...ISO, centre: [0, 0], centreZ: 1500 });
  expect(d.lines.some(l => l.kind === 'silhouette')).toBe(true);
  // No vertical interior 'edge' lines across the curved surface
  const verticalInner = d.lines.filter(l => l.kind === 'edge' && Math.abs(l.b3[2] - l.a3[2]) > 2000);
  expect(verticalInner).toHaveLength(0);
});

test('T38 A: coplanar same-material touching solids suppress flush seam', () => {
  const a: HiddenSolid = { id: 'a', solids: [boxSolid(0, 0, 2000, 150, 0, 3000, 'm-bata')] };
  const b: HiddenSolid = { id: 'b', solids: [boxSolid(2000, 0, 4000, 150, 0, 3000, 'm-bata')] };
  const d = computeHidden([a, b], { ...ISO, centre: [2000, 75], centreZ: 1500 });
  const seam = d.lines.filter(l => Math.abs(l.a3[0] - 2000) < 1 && Math.abs(l.b3[0] - 2000) < 1);
  // Only the vertical outer corners might be absent; check there is no coplanar vertical seam line on the front face (y=0)
  const frontSeam = seam.filter(l => Math.abs(l.a3[1]) < 1 && Math.abs(l.b3[1]) < 1 && Math.abs(l.b3[2] - l.a3[2]) > 2000);
  expect(frontSeam).toHaveLength(0);
});

test('T38 A: horizontal cut at z=1200 produces cut cap face and cut lines', () => {
  const tall: HiddenSolid = { id: 't1', solids: [boxSolid(0, 0, 2000, 150, 0, 3000, 'm-beton')] };
  const d = computeHidden([tall], { ...ISO, centre: [1000, 75], centreZ: 600 }, { cut: { kind: 'z', z: 1200 } });
  const caps = d.faces.filter(f => f.cut);
  expect(caps.length).toBeGreaterThanOrEqual(1);
  expect(d.lines.some(l => l.kind === 'cut')).toBe(true);
  for (const l of d.lines) expect(Math.max(l.a3[2], l.b3[2])).toBeLessThanOrEqual(1200.5);
});

test('T38 A: 300 walls with openings stay under 2 seconds', () => {
  const host = createHost(findModules());
  const store = createStore(emptyProject('perf38'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const calls: { cmd: string; args: object }[] = [];
  for (let i = 0; i < 300; i++) {
    const col = i % 20, row = Math.floor(i / 20);
    const x = col * 3500, y = row * 3500;
    calls.push({ cmd: 'wall.draw', args: { path: [[x, y], [x + 3000, y]] } });
  }
  const res = commands.run(calls as never, { by: 'user' });
  if (!res.ok) throw new Error(res.say);
  const wIds = res.created.map(c => c.id);
  const openings: { cmd: string; args: object }[] = [];
  for (let i = 0; i < 60; i++) {
    openings.push({ cmd: 'window.place', args: { host: wIds[i * 5]!, dist: 1500 } });
  }
  const ro = commands.run(openings as never, { by: 'user' });
  if (!ro.ok) throw new Error(ro.say);

  const solids: HiddenSolid[] = [];
  for (const id of wIds) {
    const d = derive.of(id);
    if (d?.built.offers.volume?.length) solids.push({ id, solids: d.built.offers.volume });
  }
  const t0 = performance.now();
  const drawing = computeHidden(solids, { ...ISO, centre: [35000, 26000], centreZ: 1500, scale: 500 });
  const dt = performance.now() - t0;
  console.log(`T38 300 walls + 60 windows hidden-line: ${dt.toFixed(1)} ms (${drawing.lines.length} lines, ${drawing.faces.length} faces)`);
  expect(drawing.lines.length).toBeGreaterThan(100);
  expect(dt).toBeLessThan(2000);
});
