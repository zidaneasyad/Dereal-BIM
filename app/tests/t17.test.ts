import { describe, expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id, PathShape, PointShape, Prism, Solid } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const all = (calls: readonly CommandCall[]) => {
    const r = commands.run(calls, { by: 'user' });
    if (!r.ok) throw new Error(`${calls[0]!.cmd}: ${r.say}`);
    return r;
  };
  const run = (cmd: string, args: { [k: string]: ArgValue }) => all([{ cmd, args }]);
  return { host, store, derive, commands, run, all };
}


describe('T17: pad foundation', () => {
  const q = (m: ReturnType<typeof open>, id: Id, key: string) => m.derive.of(id)!.built.quantities.find((x) => x.key === key)?.value;
  const at = (m: ReturnType<typeof open>, id: Id) => (m.store.element(id)!.shape as PointShape).at;

  test('20 columns get 20 pads in one step, and not twice', () => {
    const m = open(), cols = m.run('column.place', { at: Array.from({ length: 20 }, (_, i) => [i * 3000, 0]) as never }).created.map((c) => c.id);
    const pads = m.run('footing.place', { els: cols }).created.filter((c) => m.store.element(c.id)?.k === 'footing');
    expect(pads).toHaveLength(20);
    expect(m.store.element(pads[3]!.id)!.links).toEqual({ on: { el: cols[3] } });
    expect(m.commands.run([{ cmd: 'footing.place', args: { els: cols } }], { by: 'user' }).ok).toBe(false);
  });

  test('the concrete is counted, a taper too; the pedestal is as large as its column and reaches its foot', () => {
    const m = open(), col = m.run('column.place', { at: [[0, 0]], set: { width: 300, depth: 300 } }).created[0]!.id;
    const pad = m.run('footing.place', { els: [col], set: { underside: -1000 } }).created[0]!.id;
    expect(q(m, pad, 'volume')).toBeCloseTo(0.363, 6);
    m.run('edit.settings', { els: [pad], set: { rim: 150 } });
    expect(q(m, pad, 'volume')).toBeCloseTo(0.15 + 0.15 * (1 + 0.09 + 4 * 0.65 * 0.65) / 6 + 0.063, 6);
    m.run('edit.settings', { els: [col], set: { baseOffset: -200 } });
    expect(m.derive.of(pad)!.placed.z[1]).toBe(-200);
  });

  test('what was aside stays aside when the column moves; without its column it stays; piles keep their distance to the edge', () => {
    const m = open(), col = m.run('column.place', { at: [[0, 0]] }).created[0]!.id, pad = m.run('footing.place', { els: [col], set: { piles: 4 } }).created[0]!.id;
    m.run('edit.move', { els: [pad], from: [0, 0], to: [200, 0] });
    expect(at(m, pad)).toEqual([200, 0]);
    // The pedestal stays under the column.
    const stem = (m.derive.of(pad)!.built.offers.volume as readonly Solid[]).find((x): x is Solid & Prism => x.solid === 'prism' && x.z[1] === 0)!;
    expect(stem.region[0]!.map((p) => p.a[0]).sort((a, b) => a - b)[0]).toBeCloseTo(-150, 6);
    m.run('edit.move', { els: [col], from: [0, 0], to: [1000, 500] });
    expect(at(m, pad)).toEqual([1200, 500]);
    m.run('edit.move', { els: [col, pad], from: [0, 0], to: [-1000, -500] });
    expect(at(m, pad)).toEqual([200, 0]);
    m.run('edit.settings', { els: [pad], set: { width: 1600 } });
    const pile = m.derive.of(pad)!.built.parts.filter((p) => p.name === 'pile.0');
    expect(Math.min(...pile.map((p) => (p.at as readonly number[])[0]!))).toBeCloseTo(200 - 800 + 250, 6);
    m.run('edit.delete', { els: [col] });
    expect(m.store.element(pad)!.links).toBeUndefined();
  });
});

describe('T17: strip foundation', () => {
  const q = (m: ReturnType<typeof open>, id: Id, key: string) => m.derive.of(id)!.built.quantities.find((x) => x.key === key)?.value;
  const pts = (m: ReturnType<typeof open>, id: Id) => (m.store.element(id)!.shape as PathShape).pts;
  const strips = (m: ReturnType<typeof open>) => [...m.store.project.records.values()].filter((r) => r.k === 'stripfooting').map((r) => r.id);
  function room() {
    const m = open(), c: [number, number][] = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], walls = c.map((p, i) => m.run('wall.draw', { path: [p, c[(i + 1) % 4]!] as never }).created[0]!.id);
    return { m, walls };
  }

  test('four walls of a room get one strip all the way round; the stone is counted once in the corners', () => {
    const { m, walls } = room();
    m.run('stripfooting.draw', { els: [walls[2]!, walls[0]!, walls[3]!, walls[1]!] });
    const [s, ...more] = strips(m), other = room();
    other.m.run('stripfooting.draw', { els: [other.walls[1]!], run: true });
    expect(q(other.m, strips(other.m)[0]!, 'length')).toBeCloseTo(q(m, s!, 'length')!, 3);
    expect(more).toHaveLength(0);
    expect(Object.keys(m.store.element(s!)!.links!)).toHaveLength(4);
    const l = q(m, s!, 'length')!;
    expect(Math.abs(l - 20000)).toBeLessThan(1000);
    expect(q(m, s!, 'volume')).toBeCloseTo(0.5 * 0.7 * l / 1000, 6);
    expect(q(m, s!, 'volume.sloof')).toBeCloseTo(0.03 * l / 1000, 6);
  });

  test('it follows its walls, a wall cut in two stays carried, and a wall taken away leaves its stretch', () => {
    const { m, walls } = room();
    m.run('stripfooting.draw', { els: walls });
    const s = strips(m)[0]!, before = q(m, s, 'length')!;
    m.run('edit.move', { els: walls, from: [0, 0], to: [500, 0] });
    expect(q(m, s, 'length')).toBeCloseTo(before, 3);
    expect(Math.min(...pts(m, s).map((p) => p[0]))).toBeGreaterThan(300);
    m.run('edit.split', { els: [walls[0]!], at: [3000, 0] } as never);
    expect(strips(m)).toEqual([s]);
    expect(Object.keys(m.store.element(s)!.links!)).toHaveLength(5);
    expect(q(m, s, 'length')).toBeCloseTo(before, 3);
    m.run('edit.delete', { els: [walls[2]!] });
    expect(strips(m)).toEqual([s]);
    expect(q(m, s, 'length')).toBeCloseTo(before, 3);
  });

  test('moved by hand it lets its walls go; drawn free its top is at 0', () => {
    const { m, walls } = room();
    m.run('stripfooting.draw', { els: [walls[0]!] });
    const s = strips(m)[0]!;
    m.run('edit.move', { els: [s], from: [0, 0], to: [0, 300] });
    expect(Object.keys(m.store.element(s)!.links ?? {})).toHaveLength(0);
    const free = m.run('stripfooting.draw', { path: [[0, 9000], [3000, 9000], [3000, 12000]] as never }).created.find((c) => m.store.element(c.id)?.k === 'stripfooting')!.id;
    expect(m.derive.of(free)!.placed.z).toEqual([-1100, 0]);
  });
});

describe('T62: where a foundation stands', () => {
  const box = (m: ReturnType<typeof open>, id: Id) => m.derive.of(id)!.placed.box.map((v) => Math.round(v));
  test('with the anchor at a corner the pedestal stays under the column, flush with two edges of the plate', () => {
    const m = open(), col = m.run('column.place', { at: [[0, 0]], set: { width: 300, depth: 300 } }).created[0]!.id, pad = m.run('footing.place', { els: [col], set: { anchor: 'bottom-left', sticksOut: 0 } }).created[0]!.id;
    expect(box(m, pad)).toEqual([-150, -150, 850, 850]);
    m.run('edit.stretch', { part: `${pad}:corner.2`, to: [1050, 1250] });
    expect(box(m, pad)).toEqual([-150, -150, 1050, 1250]);
  });
  test('a strip at the outside face is square there and flush with the wall, and the line says where it is', () => {
    const m = open(), wall = m.run('wall.draw', { path: [[0, 0], [6000, 0]], set: { refLine: 'centre' } }).created.find((c) => m.store.element(c.id)?.k === 'wall')!.id, face = box(m, wall)[3]!;
    const fs = m.run('stripfooting.draw', { els: [wall] }).created.find((c) => m.store.element(c.id)?.k === 'stripfooting')!.id, before = m.derive.of(fs)!.built.quantities.find((x) => x.key === 'volume')!.value;
    expect([box(m, fs)[1], box(m, fs)[3]]).toEqual([-400, 400]);
    m.run('edit.settings', { els: [fs], set: { refLine: 'outside' } });
    expect((m.store.element(fs)!.shape as PathShape).pts[0]![1]).toBeCloseTo(face, 6);
    expect([box(m, fs)[1], box(m, fs)[3]]).toEqual([face - 750, face]);
    expect(Object.keys(m.store.element(fs)!.links ?? {})).toEqual(['on.0']);
    expect(m.derive.of(fs)!.built.quantities.find((x) => x.key === 'volume')!.value).toBeCloseTo(before, 6);
    m.run('edit.move', { els: [wall], by: [0, 1000] });
    expect(box(m, fs)[3]).toBe(face + 1000);
  });
});
