import { expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id, PathShape, PointShape, Prism, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

const round = (n: number) => Math.round(n * 100) / 100;

function open() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const session = createSession({ get: () => undefined } as any, {} as any, async () => ({ ok: false, reason: '' }), store);
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => {
    const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const qty = (id: Id, key: string) => derive.of(id)!.built.quantities.find(q => q.key === key)!.value;
  const xSpanOfSolids = (id: Id): [number, number] => {
    const xs = (derive.of(id)!.built.offers.volume as unknown as Prism[]).flatMap(s => s.region.flatMap(l => l.flatMap(p => [p.a[0], p.b[0]])));
    return [round(Math.min(...xs)), round(Math.max(...xs))];
  };
  const xSpanOfPlan = (id: Id): [number, number] => {
    const xs = derive.of(id)!.plans[0]!.items.flatMap(i => i.t === 'line' ? i.pieces.flatMap(p => [p.a[0], p.b[0]]) : []);
    return [round(Math.min(...xs)), round(Math.max(...xs))];
  };
  const ySpanOfSolids = (id: Id): [number, number] => {
    const ys = (derive.of(id)!.built.offers.volume as unknown as Prism[]).flatMap(s => s.region.flatMap(l => l.flatMap(p => [p.a[1], p.b[1]])));
    return [round(Math.min(...ys)), round(Math.max(...ys))];
  };
  const axisByName = (name: string) => [...store.project.records.values()].find(r => r.k === 'grid' && r.label === name)!.id;
  const colAt = (id: Id): Pt => { const p = (store.element(id)!.shape as PointShape).at; return [round(p[0]), round(p[1])]; };
  const beamPts = (id: Id): Pt[] => (store.element(id)!.shape as PathShape).pts.map(p => [round(p[0]), round(p[1])]);
  return { store, derive, run, qty, xSpanOfSolids, xSpanOfPlan, ySpanOfSolids, axisByName, colAt, beamPts };
}

test('beam between columns on axes stops at column faces and updates on axis move and column resize', () => {
  const m = open();
  const axes = m.run('grid.draw', { origin: [0, 0], across: '4000, 4000, 4000', up: '4000, 4000' }).created.map(c => c.id);
  const g2 = m.axisByName('2');
  const cols = m.run('column.place', { axes }).created.map(c => c.id);
  const colOn = (x: number, y: number) => cols.find(id => Math.hypot(m.colAt(id)[0] - x, m.colAt(id)[1] - y) < 1)!;
  const c1 = colOn(0, 0), c2 = colOn(4000, 0);
  const bm = m.run('beam.draw', { between: [c1, c2] }).created[0]!.id;

  // 4000 - 150 - 150 = 3700
  expect(m.qty(bm, 'length')).toBeCloseTo(3700, 1);
  expect(m.xSpanOfSolids(bm)).toEqual([150, 3850]);
  expect(m.xSpanOfPlan(bm)).toEqual([150, 3850]);

  // Move axis 2 by +500 -> 4500 - 150 - 150 = 4200
  m.run('edit.move', { els: [g2], by: [500, 0] });
  expect(m.qty(bm, 'length')).toBeCloseTo(4200, 1);
  expect(m.qty(bm, 'volume')).toBeCloseTo(0.2 * 0.4 * 4.2, 5);
  expect(m.xSpanOfSolids(bm)).toEqual([150, 4350]);
  expect(m.xSpanOfPlan(bm)).toEqual([150, 4350]);

  // Resize column 1 to width 500 -> 4500 - 250 - 150 = 4100
  m.run('edit.settings', { els: [c1], set: { width: 500 } });
  expect(m.qty(bm, 'length')).toBeCloseTo(4100, 1);
  expect(m.xSpanOfSolids(bm)).toEqual([250, 4350]);
  expect(m.xSpanOfPlan(bm)).toEqual([250, 4350]);
});

test('round column trims beam end at radius', () => {
  const m = open();
  const c1 = m.run('column.place', { at: [[0, 0]], set: { profile: 'round', width: 400 } }).created[0]!.id;
  const bm = m.run('beam.draw', { path: [[0, 0], [4000, 0]] }).created[0]!.id;
  expect(m.store.element(bm)!.links?.hostStart?.el).toBe(c1);
  expect(m.qty(bm, 'length')).toBeCloseTo(3800, 1);
  expect(m.xSpanOfSolids(bm)).toEqual([200, 4000]);
  expect(m.xSpanOfPlan(bm)).toEqual([200, 4000]);
});

test('free columns carry beam ends on move; delete lets go; pulling column off axis pulls beam end along and undo restores', () => {
  const m = open();
  const c1 = m.run('column.place', { at: [[0, 0]] }).created[0]!.id;
  const c2 = m.run('column.place', { at: [[4000, 0]] }).created[0]!.id;
  const bm = m.run('beam.draw', { between: [c1, c2] }).created[0]!.id;
  expect(m.qty(bm, 'length')).toBeCloseTo(3700, 1);

  m.run('edit.move', { els: [c2], by: [500, 0] });
  expect(m.beamPts(bm)).toEqual([[0, 0], [4500, 0]]);
  expect(m.qty(bm, 'length')).toBeCloseTo(4200, 1);

  m.run('edit.delete', { els: [c2] });
  expect(m.store.element(bm)!.links?.hostEnd).toBeUndefined();
  expect(m.qty(bm, 'length')).toBeCloseTo(4350, 1);

  // Column on axis pulled off axis pulls attached beam end with it; undo restores both.
  const a = open();
  a.run('grid.draw', { origin: [0, 0], across: '4000', up: '4000' });
  const ca = a.run('column.place', { at: [[0, 0]] }).created[0]!.id;
  const cb = a.run('column.place', { at: [[4000, 0]] }).created[0]!.id;
  const bma = a.run('beam.draw', { between: [ca, cb] }).created[0]!.id;
  a.run('edit.move', { els: [cb], by: [600, 600] });
  expect(a.colAt(cb)).toEqual([4600, 600]);
  expect(a.beamPts(bma)).toEqual([[0, 0], [4600, 600]]);
  expect(a.store.element(bma)!.links?.['end.0']).toBeUndefined();
  a.store.undo();
  expect(a.colAt(cb)).toEqual([4000, 0]);
  expect(a.beamPts(bma)).toEqual([[0, 0], [4000, 0]]);
  expect(a.store.element(bma)!.links?.['end.0']).toBeDefined();
});

test('beam meeting beam: deeper girder runs through, higher beam runs through, equal T and L corners, storey Z separation', () => {
  const m = open();
  const girder = m.run('beam.draw', { path: [[0, 0], [6000, 0]], set: { width: 250, height: 500 } }).created[0]!.id;
  const sec = m.run('beam.draw', { path: [[3000, 0], [3000, 4000]], set: { width: 200, height: 300 } }).created[0]!.id;
  expect(m.qty(girder, 'length')).toBeCloseTo(6000, 1);
  expect(m.qty(sec, 'length')).toBeCloseTo(3875, 1);
  expect(m.ySpanOfSolids(sec)).toEqual([125, 4000]);

  // Reverse depths: higher incoming beam runs through, host stays trimmed only if it ends inside.
  m.run('edit.settings', { els: [sec], set: { height: 600 } });
  expect(m.qty(sec, 'length')).toBeCloseTo(4000, 1);
  expect(m.ySpanOfSolids(sec)).toEqual([0, 4000]);

  // Equal depth T-junction: incoming beam stops at host side.
  m.run('edit.settings', { els: [sec], set: { height: 500 } });
  expect(m.qty(girder, 'length')).toBeCloseTo(6000, 1);
  expect(m.qty(sec, 'length')).toBeCloseTo(3875, 1);

  // Equal depth L-corner: lower id runs through, higher id stops at its side.
  const l = open();
  const b1 = l.run('beam.draw', { path: [[0, 0], [3000, 0]], set: { width: 200, height: 400 } }).created[0]!.id;
  const b2 = l.run('beam.draw', { path: [[3000, 0], [3000, 3000]], set: { width: 200, height: 400 } }).created[0]!.id;
  expect([l.qty(b1, 'length'), l.qty(b2, 'length')].sort((a, b) => a - b)).toEqual([2900, 3000]);
  expect(b1 < b2 ? l.qty(b1, 'length') : l.qty(b2, 'length')).toBeCloseTo(3000, 1);

  // Different Z / no overlap -> no trim.
  const z = open();
  z.run('beam.draw', { path: [[0, 0], [6000, 0]], set: { width: 250, height: 500, level: 3500 } });
  const upper = z.run('beam.draw', { path: [[3000, 0], [3000, 4000]], set: { width: 200, height: 300, level: 6000 } }).created[0]!.id;
  expect(z.qty(upper, 'length')).toBeCloseTo(4000, 1);
});

test('sloped beam ending in column trims true length and stays continuous', () => {
  const m = open();
  const c1 = m.run('column.place', { at: [[0, 0]], set: { width: 300, height: 4000 } }).created[0]!.id;
  const c2 = m.run('column.place', { at: [[4000, 0]], set: { width: 300, height: 4000 } }).created[0]!.id;
  const bm = m.run('beam.draw', { between: [c1, c2], heights: [3000, 4000] }).created[0]!.id;
  // Horizontal trimmed span = 3700 out of 4000 -> rise = 1000 * 3700/4000 = 925
  expect(m.qty(bm, 'length')).toBeCloseTo(Math.hypot(3700, 925), 1);
  expect(m.xSpanOfSolids(bm)).toEqual([150, 3850]);
  const s = (m.derive.of(bm)!.built.offers.volume as unknown as Prism[])[0]!;
  expect(s.top!.z + (150 - s.top!.at[0]) * s.top!.rise[0]).toBeCloseTo(3037.5, 1);
  expect(s.top!.z + (3850 - s.top!.at[0]) * s.top!.rise[0]).toBeCloseTo(3962.5, 1);
});
