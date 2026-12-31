import { expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id, PathShape, PointShape, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

const round = (n: number) => Math.round(n * 100) / 100;

function open(project = emptyProject('t')) {
  const host = createHost(findModules());
  const store = createStore(project, k => host.modules.get(k));
  const derive = createDerive(store, host);
  const session = createSession({ get: () => undefined } as any, {} as any, async () => ({ ok: false, reason: '' }), store);
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => {
    const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const at = (id: Id): Pt => { const p = (store.element(id)!.shape as PointShape).at; return [round(p[0]), round(p[1])]; };
  const pts = (id: Id): Pt[] => (store.element(id)!.shape as PathShape).pts.map(p => [round(p[0]), round(p[1])]);
  const links = (id: Id) => Object.values(store.element(id)!.links ?? {}).map(l => l.el);
  const axisByName = (name: string) => [...store.project.records.values()].find(r => r.k === 'grid' && r.label === name)!.id;
  return { host, store, derive, commands, run, at, pts, links, axisByName };
}

test('columns and beams link to axes on placement and follow move, spacing, and live preview', () => {
  const m = open();
  const axes = m.run('grid.draw', { origin: [0, 0], across: '4000, 4000, 4000', up: '4000, 4000' }).created.map(c => c.id);
  const g1 = m.axisByName('1'), g2 = m.axisByName('2'), gA = m.axisByName('A'), gC = m.axisByName('C');
  const cols = m.run('column.place', { axes }).created.map(c => c.id);
  expect(cols).toHaveLength(12);
  const colOn = (x: number, y: number) => cols.find(id => Math.hypot(m.at(id)[0] - x, m.at(id)[1] - y) < 1)!;
  const cA2 = colOn(4000, 8000), cC1 = colOn(0, 0), cC2 = colOn(4000, 0);
  expect(m.links(cA2).sort()).toEqual([g2, gA].sort());

  // Direct placement at a crossing also links.
  const cDirect = m.run('column.place', { at: [[4000, 4000]] }).created[0]!.id;
  expect(m.links(cDirect).sort()).toEqual([g2, m.axisByName('B')].sort());

  // Beam between 1 and 2 along C links both ends.
  const bm = m.run('beam.draw', { between: [cC1, cC2] }).created[0]!.id;
  expect(m.store.element(bm)!.links?.['start.0']?.el).toBe(gC);
  expect(m.store.element(bm)!.links?.['start.1']?.el).toBe(g1);
  expect(m.store.element(bm)!.links?.['end.0']?.el).toBe(gC);
  expect(m.store.element(bm)!.links?.['end.1']?.el).toBe(g2);

  // Dimension attached to axis 1 and axis 2 follows when axis 2 moves.
  const dim = m.run('dimension.draw', { points: [[0, 0], [4000, 0]], line: [0, -1000] }).created[0]!.id;
  const dimWords = (id: Id) => m.derive.of(id)!.plans[0]!.items.flatMap(i => i.t === 'text' ? [i.text] : []);
  expect(dimWords(dim)).toEqual(['4000']);

  // Live preview of moving axis 2 by +500 moves cA2, cC2, bm end without committing.
  const prev = m.commands.preview([{ cmd: 'edit.move', args: { els: [g2], by: [500, 0] } }]);
  expect(prev.result.ok).toBe(true);
  expect(m.at(cA2)).toEqual([4000, 8000]);
  expect((prev.derive.of(cA2)!.placed.box[0] + prev.derive.of(cA2)!.placed.box[2]) / 2).toBeCloseTo(4500, 1);

  // Commit move of axis 2 by +500.
  m.run('edit.move', { els: [g2], by: [500, 0] });
  expect(m.at(cA2)).toEqual([4500, 8000]);
  expect(m.at(cC2)).toEqual([4500, 0]);
  expect(m.pts(bm)).toEqual([[0, 0], [4500, 0]]);
  expect(dimWords(dim)).toEqual(['4500']);

  // Moving axis 2 and cA2 together does NOT double-move or drop links.
  m.run('edit.move', { els: [g2, cA2], by: [200, 0] });
  expect(m.at(cA2)).toEqual([4700, 8000]);
  expect(m.links(cA2).sort()).toEqual([g2, gA].sort());

  // grid.spacing on axis 2 moves linked columns and beams back to 4000 spacing.
  m.run('grid.spacing', { el: g2, spacing: 4000, one: true });
  expect(m.at(cA2)).toEqual([4000, 8000]);
  expect(m.pts(bm)).toEqual([[0, 0], [4000, 0]]);
});

test('single-axis link: move, turn, and collinear bubble stretch', () => {
  const m = open();
  const g1 = m.run('grid.draw', { path: [[0, 0], [0, 8000]], name: '1' }).created[0]!.id;
  // Column right on axis 1, y = 4000.
  const c = m.run('column.place', { at: [[0, 4000]] }).created[0]!.id;
  expect(m.links(c)).toEqual([g1]);

  // Lengthen top bubble end only -> column stays put.
  m.run('edit.stretch', { part: `${g1}:end.end`, to: [0, 10000] });
  expect(m.at(c)).toEqual([0, 4000]);

  // Move axis rigidly by [300, 200] -> column follows rigidly.
  m.run('edit.move', { els: [g1], by: [300, 200] });
  expect(m.at(c)).toEqual([300, 4200]);

  // Turn axis 90 degrees counter-clockwise around its start [300, 200].
  m.run('edit.rotate', { els: [g1], centre: [300, 200], angle: 90 });
  expect(m.at(c)).toEqual([-3700, 200]);
  expect((m.store.element(g1)!.shape as PathShape).pts[0]!.map(round)).toEqual([300, 200]);
  expect(round((m.store.element(c)!.shape as PointShape).angle ?? 0)).toBe(90);
});

test('drag off lets go, undo twice restores, drop onto crossing re-links, edit.unlink and delete axis', () => {
  const m = open();
  const axes = m.run('grid.draw', { origin: [0, 0], across: '4000', up: '4000' }).created.map(c => c.id);
  const g1 = m.axisByName('1'), g2 = m.axisByName('2'), gA = m.axisByName('A'), gB = m.axisByName('B');
  const [c] = m.run('column.place', { at: [[4000, 4000]] }).created.map(x => x.id) as [Id];
  expect(m.links(c).sort()).toEqual([g2, gA].sort());

  // Drag column off crossing -> lets go.
  m.run('edit.move', { els: [c], by: [600, 600] });
  expect(m.links(c)).toEqual([]);
  // Move axis 2 -> column stays.
  m.run('edit.move', { els: [g2], by: [500, 0] });
  expect(m.at(c)).toEqual([4600, 4600]);
  // Undo twice -> column back on [4000, 4000] and linked again.
  m.store.undo();
  m.store.undo();
  expect(m.at(c)).toEqual([4000, 4000]);
  expect(m.links(c).sort()).toEqual([g2, gA].sort());

  // Free column dropped onto crossing [0, 0] links again.
  const cFree = m.run('column.place', { at: [[1500, 1500]] }).created[0]!.id;
  expect(m.links(cFree)).toEqual([]);
  m.run('edit.move', { els: [cFree], by: [-1500, -1500] });
  expect(m.links(cFree).sort()).toEqual([g1, gB].sort());

  // edit.unlink lets go, undo restores.
  m.run('edit.unlink', { els: [c], link: 'axis' });
  expect(m.links(c)).toEqual([]);
  m.store.undo();
  expect(m.links(c).sort()).toEqual([g2, gA].sort());

  // Deleting one axis lets go of that axis and keeps the other.
  m.run('edit.delete', { els: [g2] });
  expect(m.links(c)).toEqual([gA]);
  expect(axes).toHaveLength(4);
});

test('old file without links opens unchanged and nothing links itself', () => {
  const m = open();
  m.run('grid.draw', { origin: [0, 0], across: '4000', up: '4000' });
  const c = m.run('column.place', { at: [[0, 0]] }).created[0]!.id;
  const g1 = m.axisByName('1');
  m.run('edit.unlink', { els: [c], link: 'axis' });
  const text = format.write(m.store.project);
  const read = format.read(text, m.host.modules);
  if (!read.ok) throw new Error(read.reason);
  const loaded = open(read.project);
  expect(loaded.links(c)).toEqual([]);
  loaded.run('edit.move', { els: [g1], by: [500, 0] });
  expect(loaded.at(c)).toEqual([0, 0]);
});

test('40 columns and 40 beams on one axis preview under 16 ms per step', () => {
  const m = open();
  const gMain = m.run('grid.draw', { path: [[0, -1000], [0, 160000]], name: '1' }).created[0]!.id;
  for (let i = 0; i < 40; i++) {
    const y = i * 4000;
    const cross = m.run('grid.draw', { path: [[-1000, y], [5000, y]], name: `X${i}` }).created[0]!.id;
    m.run('column.place', { axes: [gMain, cross] });
    m.run('beam.draw', { path: [[0, y], [4000, y]] });
  }
  // Warm up derive so we measure live drag steps, not initial model build.
  m.derive.issues();
  const times: number[] = [];
  let prev = m.commands.preview([{ cmd: 'edit.move', args: { els: [gMain], by: [100, 0] } }]);
  for (let i = 1; i <= 5; i++) {
    const t0 = performance.now();
    prev = m.commands.preview([{ cmd: 'edit.move', args: { els: [gMain], by: [100 * i, 0] } }]);
    times.push(performance.now() - t0);
  }
  const med = [...times].sort((a, b) => a - b)[2]!;
  console.log(`T11 axes perf (40 columns + 40 beams): median=${med.toFixed(2)} ms [${times.map(t => t.toFixed(2)).join(', ')}]`);
  expect(prev.result.ok).toBe(true);
  expect(med).toBeLessThan(16);
}, 15000);

test('cycle safety: mutual links A -> B -> A do not hang when A moves', () => {
  const m = open();
  const a = m.run('grid.draw', { path: [[0, 0], [0, 5000]], name: 'A' }).created[0]!.id;
  const b = m.run('grid.draw', { path: [[2000, 0], [2000, 5000]], name: 'B' }).created[0]!.id;
  const tx = m.store.begin('cycle', 'user');
  tx.patch(a, { links: { 'axis.0': { el: b, part: 'ref' } } });
  tx.patch(b, { links: { 'axis.0': { el: a, part: 'ref' } } });
  m.store.commit(tx);
  const r = m.commands.run([{ cmd: 'edit.move', args: { els: [a], by: [200, 0] } }], { by: 'user' });
  expect(r.ok).toBe(true);
});
