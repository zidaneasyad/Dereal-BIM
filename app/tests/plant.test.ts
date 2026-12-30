import { expect, test } from 'vitest';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { grow, SPECIES } from '../src/modules/plant/grow';

const s = SPECIES['ketapang-kencana']!;
test('the same number grows the same tree, another number another one, within its size', () => {
  const a = grow(s, 7000, 5800, 7), b = grow(s, 7000, 5800, 7), c = grow(s, 7000, 5800, 8);
  expect(b).toEqual(a);
  expect(c.wood).not.toEqual(a.wood);
  for (const t of [a, c]) {
    expect(Math.max(...t.leaves.map((l) => l.at[2]))).toBeLessThan(7400);
    expect(Math.max(...t.reach)).toBeLessThan(5800 / 2 * 1.3);
    expect(Math.min(...t.leaves.map((l) => l.at[2]))).toBeGreaterThan(1500);
  }
});
test('plants placed one after the other differ, and another one can be grown', () => {
  const host = createHost(findModules()), store = createStore(emptyProject('p'), (k) => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); expect(r.ok).toBe(true); };
  run('plant.place', { at: [[0, 0], [9000, 0]], story: 's1' });
  const [a, b] = [...store.project.records.values()].filter((r) => r.k === 'plant') as unknown as { id: string; set: { seed: number } }[], volume = derive.of(a!.id)!.built.offers.volume;
  expect(a!.set.seed).not.toBe(b!.set.seed);
  run('plant.another', { els: [a!.id] });
  expect((store.element(a!.id)!.set as { seed: number }).seed).not.toBe(a!.set.seed);
  store.undo();
  expect(derive.of(a!.id)!.built.offers.volume).toEqual(volume);
});
