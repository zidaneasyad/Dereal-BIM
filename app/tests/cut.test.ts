/** The planes that open 3D views and 3D documents. */
import { expect, test } from 'vitest';
import type { CutPlane, Loop, Pt, Solid, View3dCut, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { computeHidden, type HiddenCamera } from '../src/core/hidden';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { joined, patchesOf, planeOf, planesOf, sliceItems, turned } from '../src/core/slice';
import { createStore } from '../src/core/store';
import { inkAt, widthAt } from '../src/draw/fade';
import { emptyProject } from '../src/library/start';

const loop = (...p: Pt[]): Loop => p.map((a, i) => ({ a, b: p[(i + 1) % p.length]!, turn: 0 }));
const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat = 'm-beton'): Solid => ({ solid: 'prism', region: [loop([x0, y0], [x1, y0], [x1, y1], [x0, y1])], z: [z0, z1], mat });
const app = () => {
  const host = createHost(findModules()), store = createStore(emptyProject('cut'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  return { host, store, run: (cmd: string, args: object) => commands.run([{ cmd, args: args as never }], { by: 'user' }) };
};
const { host, store } = app();
const plane = (c: CutPlane) => planeOf(store, host, c)!;
const block = [{ id: 'a', solids: [box(0, 0, 4000, 3000, 0, 2800)] }];
const size = (b: readonly number[]) => [Math.round(b[2]! - b[0]!), Math.round(b[3]! - b[1]!)];
const front: CutPlane = { kind: 'free', at: [2000, 1000], around: 270 }, side: CutPlane = { kind: 'free', at: [1500, 0], around: 180 }, level: CutPlane = { kind: 'z', z: 1200 };

test('several cuts: each face ends where the next plane takes over', () => {
  expect(size(patchesOf(block, plane(front))[0]!.box)).toEqual([4000, 2800]);
  expect(size(patchesOf(block, plane(front), [plane(side)])[0]!.box)).toEqual([2500, 2800]);
  expect(size(patchesOf(block, plane(front), [plane(side), plane(level)])[0]!.box)).toEqual([2500, 1200]);
  expect(size(patchesOf(block, plane(level), [plane(front)])[0]!.box)).toEqual([4000, 2000]);
  // Behind a parallel plane everything stays, before it nothing does.
  expect(patchesOf(block, plane(front), [plane({ ...front, at: [0, 500] })])).toHaveLength(1);
  expect(patchesOf(block, plane(front), [plane({ ...front, at: [0, 2000] })])).toHaveLength(0);
});

test('turned: the other half stays; twice is as before; off takes nothing away', () => {
  for (const c of [front, level]) {
    expect(plane(turned(c)).normal.map(n => Math.round(n) + 0)).toEqual(plane(c).normal.map(n => -Math.round(n) + 0));
    expect(turned(turned(c))).toEqual(c);
  }
  const many = (cuts: CutPlane[], off?: true): View3dCut => ({ kind: 'many', cuts, ...(off && { off }) });
  expect(planesOf(store, host, many([front, { ...side, off: true }]))).toHaveLength(1);
  expect(planesOf(store, host, many([front, side], true))).toHaveLength(0);
});

test('a drawing with two cuts closes both faces', () => {
  const cam: HiddenCamera = { mode: 'iso', orbit: { around: 225, up: 35.264 }, centre: [2000, 1500], centreZ: 1400, scale: 100, size: [200, 150] };
  const cut = [front, side].map(plane).map(({ at, normal }) => ({ kind: 'plane' as const, at, normal })), d = computeHidden(block, cam, { cut });
  expect(d.faces.filter(f => f.cut)).toHaveLength(2);
  // Outline of both faces and the corner they share; the top closes the third side.
  const upright = d.lines.filter(l => l.kind === 'cut' && Math.abs(l.a3[2] - l.b3[2]) > 2700);
  expect(new Set(upright.map(l => `${Math.round(l.a3[0])},${Math.round(l.a3[1])}`))).toEqual(new Set(['4000,1000', '1500,1000', '1500,3000']));
});

test('a sloped top is cut level only as far as it reaches', () => {
  const wedge: Solid = { ...box(0, 0, 4000, 1000, 0, 2000), top: { at: [0, 0], z: 0, rise: [0.5, 0] } } as Solid;
  expect(size(patchesOf([{ id: 'w', solids: [wedge] }], plane({ kind: 'z', z: 1000 }))[0]!.box)).toEqual([2000, 1000]);
});

test('soil keeps its hatch at small scales, concrete turns solid', () => {
  const priority = (m: string) => (m === 'm-tanah' ? 10 : 800), at = (mat: string) => sliceItems(joined(patchesOf([{ id: 'x', solids: [box(0, 0, 1000, 3000, 0, 1000, mat)] }], plane(front)), priority), priority).find(i => i.t === 'fill' && i.when === 'merged')!;
  expect(at('m-tanah')).toMatchObject({ bare: true });
  expect(at('m-beton')).not.toHaveProperty('bare');
});

test('fading: lighter and thinner with distance, never gone', () => {
  for (const how of ['soft', 'strong'] as const) {
    expect(inkAt(how, 1)).toBeLessThan(inkAt(how, 0));
    expect(inkAt(how, 1)).toBeGreaterThan(0.1);
    expect(widthAt(how, 0.35, 1)).toBeLessThan(widthAt(how, 0.35, 0));
  }
});

test('a saved view keeps its cuts and says what is wrong with a bad one', () => {
  const { run, store: s } = app(), state = (cut3d: unknown) => ({ name: 'Potongan', state: { view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [0, 0], mmPerPixel: 10, orbit: { around: 225, up: 35 }, cut3d, fade: 'soft' } });
  const cut3d = { kind: 'many', cuts: [front, { ...level, off: true }] };
  expect(run('view.save', state(cut3d)).ok).toBe(true);
  expect([...s.project.records.values()].find((r): r is ViewRecord => r.k === 'view')).toMatchObject({ cut3d, fade: 'soft' });
  for (const bad of [{ kind: 'many', cuts: [{ kind: 'z' }] }, { kind: 'many', cuts: [cut3d] }, { kind: 'many' }]) expect(run('view.save', state(bad)).ok).toBe(false);
});
