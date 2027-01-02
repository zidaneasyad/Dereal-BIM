import { expect, test } from 'vitest';
import type { ArgValue, Id, Prism } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function world() {
  const host = createHost(findModules()), store = createStore(emptyProject('t58'), k => host.modules.get(k));
  const derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as { [k: string]: ArgValue } }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return r.created[0]?.id as Id;
  };
  const solids = (id: Id) => (derive.of(id)!.built.offers.volume ?? []) as unknown as (Prism & { solid: string })[];
  /** Whoever has material at this place. */
  const here = (x: number, y: number, z: number, ids: readonly Id[]) => ids.flatMap(id => solids(id).filter(s => {
    const at = (p: Prism['top'], flat: number) => (p ? p.z + p.rise[0] * (x - p.at[0]) + p.rise[1] * (y - p.at[1]) : flat);
    return region.contains(s.region, [x, y]) && at(s.bottom, s.z[0]) < z && at(s.top, s.z[1]) > z;
  }).map(s => `${id}:${s.mat}`));
  const volume = (id: Id) => derive.of(id)!.built.quantities.filter(q => q.key === 'volume').reduce((n, q) => n + q.value, 0);
  /** Areas and lines of the plan that hold or pass this place. */
  const fills = (id: Id, x: number, y: number) => derive.of(id)!.plans.flatMap(p => p.items).filter(i => i.t === 'fill' && i.fill === 'cut' && region.contains(i.region, [x, y])).length;
  return { host, store, derive, commands, run, solids, here, volume, fills };
}

test('a beam keeps its place in a wall, a wall gives way to a slab, and nothing is counted twice', () => {
  const w = world();
  const wall = w.run('wall.draw', { path: [[0, 0], [6000, 0]], set: { height: 3500 } }), before = w.solids(wall), v0 = w.volume(wall);
  const beam = w.run('beam.draw', { path: [[0, 0], [6000, 0]], set: { width: 150, height: 400, level: 3500 } });
  expect(w.here(3000, -20, 3300, [wall, beam])).toEqual([`${beam}:m-beton`]);
  expect(w.here(3000, -20, 1000, [wall, beam])).toHaveLength(1);
  const cut = w.volume(wall);
  expect(cut).toBeCloseTo(v0 - 0.18, 6);
  const slab = w.run('slab.draw', { path: [[-500, -2000], [6500, -2000], [6500, 2000], [-500, 2000]], set: { level: 3500 } });
  for (const z of [3390, 3450]) expect(new Set(w.here(3000, -20, z, [wall, beam, slab])).size).toBe(1);
  expect(w.derive.of(slab)!.whole).toBeDefined();
  expect(Math.max(...w.solids(wall).map(s => s.z[1]))).toBeLessThan(3400);
  w.store.undo(); w.store.undo();
  expect(w.solids(wall)).toEqual(before);
  expect(w.volume(wall)).toBe(v0);
  w.store.redo();
  expect(w.volume(wall)).toBeCloseTo(cut, 9);
});

test('a column in a wall: plan and body, and the score in the list of materials', () => {
  const w = world();
  const wall = w.run('wall.draw', { path: [[0, 0], [6000, 0]] }), column = w.run('column.place', { at: [[3000, 0]], set: { width: 120, depth: 120 } });
  const both = [wall, column];
  expect(w.here(3000, -20, 1000, both)).toEqual([`${column}:m-beton`]);
  expect(w.fills(wall, 3000, -20)).toBe(0);
  expect(w.fills(wall, 1000, -20)).toBeGreaterThan(0);
  w.run('library.material', { do: 'edit', item: 'm-beton', values: { priority: 10 } });
  expect(w.here(3000, -20, 1000, both).every(x => x.startsWith(wall))).toBe(true);
});

test('steel stays whole in concrete; the same score joins, and what they share counts once', () => {
  const w = world(), at = (size: number, material: string) => w.run('column.place', { at: [[0, 0]], set: { width: size, depth: size, material } });
  const concrete = at(400, 'm-beton'), steel = at(100, 'm-baja');
  expect(w.here(0, 0, 1000, [concrete, steel])).toEqual([`${steel}:m-baja`]);
  expect(w.derive.of(steel)!.whole).toBeUndefined();
  expect(w.volume(concrete)).toBeCloseTo((0.16 - 0.01) * 3.5, 6);
  const a = w.run('column.place', { at: [[5000, 0]], set: { width: 300, depth: 300 } }), b = w.run('beam.draw', { path: [[5000, 0], [8000, 0]], set: { width: 200, height: 400, level: 3500 } });
  expect(w.volume(a) + w.volume(b)).toBeCloseTo(0.09 * 3.5 + 0.08 * (3 - 0.15), 6);
});

test('300 walls with 4 slabs: one edit stays quick', () => {
  const w = world(), walls: Id[] = [];
  const calls = Array.from({ length: 300 }, (_, i) => ({ cmd: 'wall.draw', args: { path: [[(i % 20) * 3000, Math.floor(i / 20) * 4000], [(i % 20) * 3000 + 2500, Math.floor(i / 20) * 4000]] } as never }));
  const r = w.commands.run(calls, { by: 'user' });
  if (!r.ok) throw new Error(r.say);
  walls.push(...r.created.map(c => c.id));
  for (let i = 0; i < 4; i++) w.run('slab.draw', { path: [[i * 15000 - 200, -500], [i * 15000 + 14500, -500], [i * 15000 + 14500, 60000], [i * 15000 - 200, 60000]], set: { level: 3500 } });
  w.derive.of(walls[0]!);
  const times = Array.from({ length: 9 }, (_, i) => { const t = performance.now(); w.run('edit.move', { els: [walls[i * 30]!], by: [0, 50] }); w.derive.of(walls[i * 30]!); return performance.now() - t; }).sort((a, b) => a - b);
  expect(times[4]!).toBeLessThan(30);
}, 60000);
