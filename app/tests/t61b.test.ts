import { expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id, Mesh, PointShape, Prism, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: () => undefined } as any, {} as any, async () => ({ ok: false, reason: '' }), store);
  const commands = createCommands(store, derive, host, () => session);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const ids = (k: string) => [...store.project.records.values()].filter(r => r.k === k).map(r => r.id);
  const draw = (path: Pt[], more: { [k: string]: ArgValue } = {}): Id => { const had = new Set(ids('beam')); run('beam.draw', { path: path as ArgValue, ...more }); return ids('beam').find(x => !had.has(x))!; };
  const solids = (id: Id) => derive.of(id)!.built.offers.volume as unknown as Prism[];
  const volume = (id: Id) => derive.of(id)!.built.quantities.find(q => q.key === 'volume')!.value;
  const xs = (id: Id) => { const all = solids(id).flatMap(s => s.region.flat().map(p => p.a[0])); return [Math.min(...all), Math.max(...all)].map(Math.round); };
  return { store, derive, commands, run, ids, draw, solids, volume, xs };
}
const size = { width: 200, height: 400, level: 3000, at: 'top' };

test('beams meet in a mitre, a deeper one runs through, and nothing is counted twice', () => {
  const t = open();
  const a = t.draw([[0, 0], [4000, 0]], { set: size }), alone = t.volume(a);
  const b = t.draw([[4000, 0], [4000, 3000]], { set: size });
  // Two beams of 200 with a mitre: together as long as their middle lines.
  expect(t.volume(a) + t.volume(b)).toBeCloseTo((4 + 3) * 0.08, 3);
  expect(t.volume(a)).toBeCloseTo(alone, 3);
  expect(t.xs(a)).toEqual([0, 4100]);
  const c = t.draw([[2000, 0], [2000, 3000]], { set: { ...size, height: 300 } });
  expect(t.volume(c)).toBeCloseTo((3 - 0.1) * 0.06, 3);
  t.run('beam.jointOverride', { el: a, end: 'end', do: 'apart' });
  expect(t.xs(a)).toEqual([0, 4000]);
  // A beam of steel keeps its web and flanges through the corner.
  t.run('edit.settings', { els: [a, b], set: { profile: 'I', web: 20, flange: 20 } });
  t.run('beam.jointOverride', { el: a, end: 'end', do: 'auto' });
  expect(t.volume(a)).toBeCloseTo(4 * (0.2 * 0.02 * 2 + 0.36 * 0.02), 3);
});

test('a wall on the same line and a beam leave each other alone', () => {
  const t = open(), b = t.draw([[0, 0], [4000, 0]], { set: size }), before = t.volume(b);
  t.run('wall.draw', { path: [[4000, 0], [4000, 3000]] as ArgValue });
  expect(t.volume(b)).toBe(before);
});

test('curves sideways, upwards and both; ends square, level or plumb', () => {
  const t = open(), a = t.draw([[0, 0], [4000, 0]], { set: size }), flat = t.volume(a);
  t.run('edit.settings', { els: [a], set: { bow: 800 } });
  const z = t.solids(a).flatMap(s => s.z);
  expect(Math.max(...z)).toBeGreaterThan(3780);
  expect(Math.max(...z)).toBeLessThan(3801);
  expect(t.volume(a)).toBeCloseTo(flat, 3);
  const r = t.draw([[0, 9000], [4000, 9000]], { turns: [90], set: { ...size, bow: 500 } });
  expect(t.solids(r).length).toBeGreaterThan(8);
  const s = t.draw([[0, 20000], [4000, 20000]], { set: size });
  t.run('beam.endLevel', { el: s, end: 'end', z: 7000 });
  const plumb = t.volume(s);
  expect(t.xs(s)).toEqual([0, 4000]);
  t.run('edit.settings', { els: [s], set: { cut: ['square', 'square'] } });
  // At 45 degrees the lower edge leans 200 inwards at the foot, and as much outwards at the head.
  expect(t.volume(s)).toBeCloseTo(plumb, 2);
  expect(t.xs(s)).toEqual([0, 4200]);
  t.run('edit.settings', { els: [s], set: { cut: ['plumb', 'level'] } });
  expect(Math.max(...t.solids(s).map(x => x.z[1]))).toBeCloseTo(7000, 0);
});

test('a slanted column: its head follows the beam it holds, its end lies against it, and its length is the true one', () => {
  const t = open(), b = t.draw([[0, 2000], [6000, 2000]], { set: { ...size, level: 3500 } });
  const c = t.run('column.place', { at: [[1000, 0]] as ArgValue, set: { width: 200, depth: 200, height: 3100 } }).created[0]!.id, shape = () => t.store.element(c)!.shape as PointShape;
  const mesh = () => t.derive.of(c)!.built.offers.volume![0] as unknown as Mesh, z = (i: 0 | 1) => { const n = mesh().at.length / 6, zs = mesh().at.filter((_, k) => k % 3 === 2); return i ? zs.slice(n) : zs.slice(0, n); };
  t.run('edit.stretch', { part: `${c}:head`, to: [2000, 2000] });
  expect(t.store.element(c)!.links?.head?.el).toBe(b);
  const length = () => t.derive.of(c)!.built.quantities.find(q => q.key === 'length')!.value;
  expect(length()).toBeCloseTo(Math.hypot(1000, 2000, 3100), 1);
  expect(z(1).every(h => Math.abs(h - 3100) < 0.01)).toBe(true);
  // The beam goes, the head goes with it, the foot stays.
  t.run('edit.move', { els: [b], by: [0, 500] });
  expect(shape().head!.map(Math.round)).toEqual([2000, 2500]);
  expect(shape().at).toEqual([1000, 0]);
  // Along what it meets: the underside of the beam, also when that is higher.
  t.run('edit.settings', { els: [c], set: { ends: ['level', 'along'] } });
  t.run('edit.settings', { els: [b], set: { level: 3800 } });
  expect(z(1).every(h => Math.abs(h - 3400) < 0.01)).toBe(true);
  t.run('edit.settings', { els: [c], set: { ends: ['square', 'square'] } });
  expect(Math.max(...z(0)) - Math.min(...z(0))).toBeGreaterThan(50);
  t.run('edit.rotate', { els: [c], centre: [1000, 0], angle: 90 });
  expect(shape().head!.map(Math.round)).toEqual([-1500, 1000]);
  t.run('column.lean', { els: [c], angle: 45, toward: 0 });
  expect(shape().head!.map(Math.round)).toEqual([1000 + 3100, 0]);
  const again = format.read(format.write(t.store.project), createHost(findModules()).modules);
  if (!again.ok) throw new Error(again.reason);
  expect((again.project.records.get(c) as unknown as { shape: PointShape }).shape.head!.map(Math.round)).toEqual([4100, 0]);
  t.run('column.upright', { els: [c] });
  expect(shape().head).toBeUndefined();
  expect(t.derive.of(c)!.built.offers.volume![0]!.solid).toBe('prism');
});
