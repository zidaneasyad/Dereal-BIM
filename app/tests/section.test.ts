import { expect, test } from 'vitest';
import type { ElementRecord, PlanItem, Prism } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { draw, pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function world() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), (k) => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); expect(r).toMatchObject({ ok: true }); return (r as unknown as { created: { id: string }[] }).created[0]?.id ?? ''; };
  return { host, store, commands, run, picture: (id: string) => pictureOf(store, derive, host, id)! };
}
const cuts = (items: readonly PlanItem[], when = 'fine') => items.flatMap((i) => (i.t === 'fill' && i.when === when ? [{ mat: i.mat, box: region.box(i.region).map(Math.round) }] : []));
const size = (r: readonly number[]) => [r[2]! - r[0]!, r[3]! - r[1]!];
const near = { priority: () => 500, stories: [], ground: -300 };
const block = (x: number, y: number, w: number, d: number, h: number, more: Partial<Prism> = {}) => {
  const p = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]] as const;
  return { solid: 'prism' as const, region: [p.map((a, i) => ({ a, b: p[(i + 1) % 4]!, turn: 0 }))], z: [0, h] as const, mat: 'm', ...more };
};
const edges = (items: readonly PlanItem[]) => items.flatMap((i) => (i.t === 'line' && i.pen === 'edge' && !i.when ? i.pieces : []));

test('a wall cut across shows its layers, and a door leaves a hole with the wall above it', () => {
  const { run, picture } = world();
  const wall = run('wall.draw', { path: [[0, 0], [4000, 0]], type: 'c-ringan-100' });
  const cut = run('section.draw', { path: [[1000, -2000], [1000, 2000]], toward: [3000, 0] });
  expect(cuts(picture(cut).items).map((c) => [c.mat, ...size(c.box)])).toEqual([['m-ringan', 100, 3500], ['m-plester', 15, 3500], ['m-plester', 15, 3500]]);
  run('door.place', { host: wall, at: [1000, 0] });
  const brick = cuts(picture(cut).items).filter((c) => c.mat === 'm-ringan');
  expect(brick).toHaveLength(1);
  expect(brick[0]!.box[1]).toBeGreaterThan(1900);
});

test('a sloped top is cut along its slope', () => {
  const p = draw([{ id: 'a', solids: [block(0, 0, 1000, 4000, 3000, { top: { at: [0, 0], z: 3000, rise: [0, -0.25] } })] }], { line: { a: [500, -1000], b: [500, 5000], turn: 0 }, depth: 0 }, near);
  const cut = p.items.find((i) => i.t === 'fill' && i.fill === 'cut') as Extract<PlanItem, { t: 'fill' }>;
  expect(region.area(cut.region)).toBeCloseTo(4000 * 2500, -1);
});

test('what is near covers what is far, and flush faces have no line between them', () => {
  const line = { a: [0, -1000], b: [6000, -1000], turn: 0 } as const, far = { id: 'far', solids: [block(1000, 3000, 1000, 100, 2000)] };
  expect(edges(draw([far], { line, depth: 0 }, near).items)).toHaveLength(4);
  const both = draw([far, { id: 'l', solids: [block(0, 0, 1500, 100, 3000)] }, { id: 'r', solids: [block(1500, 0, 1500, 100, 3000)] }], { line, depth: 0 }, near);
  expect(edges(both.items).some((p) => Math.abs(p.a[0] - 1500) < 1 && Math.abs(p.b[0] - 1500) < 1)).toBe(false);
  expect(both.of('far')).toHaveLength(0);
  expect(both.at([1200, 1000])).toBe('l');
});

test('it follows the building, and drawings in it go when it goes', () => {
  const { run, picture, store } = world();
  const wall = run('wall.draw', { path: [[0, 0], [4000, 0]] }), cut = run('section.draw', { path: [[1000, -2000], [1000, 2000]] }), before = picture(cut);
  const note = run('line.draw', { path: [[0, 0], [1000, 0]], story: cut });
  expect(picture(cut)).toBe(before);
  run('edit.settings', { els: [wall], set: { height: 5000 } });
  expect(picture(cut).box[3]).toBe(5000);
  run('edit.delete', { els: [cut] });
  expect(store.element(note) as ElementRecord | undefined).toBeUndefined();
});

test('300 walls stay quick', () => {
  const { store, host, commands, run } = world(), calls = [];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) for (const to of [[i * 3000 + 3000, j * 3000], [i * 3000, j * 3000 + 3000]]) calls.push({ cmd: 'wall.draw', args: { path: [[i * 3000, j * 3000], to] } });
  expect(commands.run(calls as never, { by: 'user' }).ok).toBe(true);
  const cut = run('section.draw', { path: [[-1000, 4000], [46000, 4000]], toward: [0, 9000] }), wall = [...store.project.records.values()].find((r) => r.k === 'wall')!.id, derive = createDerive(store, host);
  let best = Infinity;
  for (let i = 0; i < 6; i++) {
    run('edit.settings', { els: [wall], set: { height: 3600 + i } });
    derive.of(cut);
    const t = performance.now();
    pictureOf(store, derive, host, cut);
    best = Math.min(best, performance.now() - t);
  }
  console.log('section of 300 walls', best.toFixed(1), 'ms');
  // Under 60 ms on its own; this leaves room for a busy computer.
  expect(best).toBeLessThan(150);
});
