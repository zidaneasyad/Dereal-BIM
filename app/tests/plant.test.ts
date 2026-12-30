import { expect, test } from 'vitest';
import { createCommands } from '../src/core/command/run';
import cutOf from '../src/core/cut/mesh';
import { region } from '../src/core/geo/region';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { draw } from '../src/core/section';
import { createStore } from '../src/core/store';
import type { Mesh } from '../src/contracts';
import { emptyProject } from '../src/library/start';
import { grow, SPECIES } from '../src/modules/plant/grow';

const s = SPECIES['ketapang-kencana']!;
test('the same number grows the same tree, another number another one, within its size', () => {
  const a = grow(s, 7000, 5800, 7), b = grow(s, 7000, 5800, 7), c = grow(s, 7000, 5800, 8);
  expect(b).toEqual(a);
  expect(c.limbs).not.toEqual(a.limbs);
  for (const t of [a, c]) {
    const z = t.rosettes.map((r) => r.at[2]);
    expect(Math.max(...z)).toBeLessThan(7400);
    expect(Math.min(...z)).toBeGreaterThan(1500);
    expect(Math.max(...t.crown.map((p) => Math.hypot(...p)))).toBeLessThan(5800 / 2 * 1.35);
  }
});
test('plants placed one after the other differ, and another one can be grown', () => {
  const host = createHost(findModules()), store = createStore(emptyProject('p'), (k) => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); expect(r.ok).toBe(true); };
  run('plant.place', { at: [[0, 0], [9000, 0]], story: 's1' });
  const [a, b] = [...store.project.records.values()].filter((r) => r.k === 'plant') as unknown as { id: string; set: { seed: number } }[], volume = derive.of(a!.id)!.built.offers.volume;
  expect(a!.set.seed).not.toBe(b!.set.seed);
  const crown = derive.of(a!.id)!.plans.flatMap((c) => c.items).find((i) => i.t === 'fill' && i.fill === 'white');
  expect(crown?.t === 'fill' && region.contains(crown.region, [1200, 900])).toBe(true);
  run('plant.another', { els: [a!.id] });
  expect((store.element(a!.id)!.set as { seed: number }).seed).not.toBe(a!.set.seed);
  store.undo();
  expect(derive.of(a!.id)!.built.offers.volume).toEqual(volume);
  // A plane through the foot cuts the trunk as one closed piece, level and upright; leaves are never cut.
  const [trunk] = volume as unknown as Mesh[], leaves = volume!.filter((s) => (s as unknown as Mesh).sheet) as unknown as Mesh[];
  expect(cutOf.level(trunk!, 1000)).toHaveLength(1);
  // The trunk leans, so an upright plane leaves it where its axis is further away than its radius.
  const { trunk: t } = grow(s, 7000, 5800, a!.set.seed), out = t.path.findIndex((p, i) => Math.abs(p[1]) > t.r[i]!), top = Math.max(...cutOf.cut(trunk!, [0, 0], [1, 0])[0]!.map((p) => p[1]));
  expect(top).toBeGreaterThan(t.path[out - 2]![2]);
  expect(top).toBeLessThan(t.path[out + 1]![2]);
  expect(leaves.length).toBeGreaterThan(2);
  for (const l of leaves) expect(cutOf.level(l, 3000)).toEqual([]);
});
test('a section shows a plant whole when its foot is behind the line, and not at all in front of it', () => {
  const g = grow(s, 7000, 5800, 7), at = g.trunk.path.flatMap(([x, y, z], i) => [x - g.trunk.r[i]!, y, z, x + g.trunk.r[i]!, y, z]), whole = [0, 0] as const;
  const solids = [{ solid: 'mesh' as const, mat: 'm', at, faces: g.trunk.path.slice(1).map((_, i) => [i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]), sheet: true as const, whole }];
  const seen = (y: number) => draw([{ id: 'p1', solids }], { line: { a: [-5000, y], b: [5000, y], turn: 0 }, depth: 0, cropped: false }, { priority: () => 0, stories: [], ground: 0 }).box[3];
  expect(seen(0)).toBeGreaterThan(6800);
  expect(seen(10)).toBe(3000);
});
