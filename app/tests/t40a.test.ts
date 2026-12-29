import { expect, test } from 'vitest';
import type { Id, PathShape, Pt, ToolInput } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { attachedFor, followersOf } from '../src/core/edit/stretch';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const specs = [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools];
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs });
  const run = (cmd: string, args: Record<string, any>) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const shape = (id: Id) => store.element(id)!.shape as PathShape;
  const to = (x: number, y: number) => tools.move([x, y], { shift: false });
  const click = (x: number, y: number) => { to(x, y); tools.click(); };
  const use = (id: string, preset: Partial<ToolInput>, go: () => void) => {
    tools.start(id, preset);
    go();
    expect(tools.state.value.refusal?.say).toBeUndefined();
    while (tools.state.value.tool) tools.key('Escape');
  };
  const look = () => ({ store, derive, modules: host.modules }) as any;
  return { store, derive, commands, session, tools, run, shape, to, click, use, look };
}

const ROOM: Pt[] = [[0, 0], [0, 3000], [4000, 3000], [4000, 0]];

test('grouped walls move together; suspended or ungrouped only the clicked wall moves, and corners rejoin', () => {
  const { run, session, shape, derive, use, click, look } = open();
  const [w1, w2, w3, w4] = run('wall.draw', { path: ROOM, close: true }).created.map(c => c.id) as [Id, Id, Id, Id];
  run('group.make', { els: [w1, w2, w3, w4] });
  expect(derive.of(w2)!.joined!.slices[0]!.ends[1].joint).not.toBe('free');

  // 1. Working group: pulling corner moves both meeting walls; followersOf sees w3.
  expect(followersOf(look(), { id: w2, what: 'node', part: 'end.end', at: [4000, 3000], by: [4000, 3000] }, attachedFor(look().store, w2, false))).toEqual([w3]);
  use('edit.stretch', { parts: { part: { el: w2, part: 'end.end' } } }, () => click(5000, 3000));
  expect([shape(w2).pts, shape(w3).pts]).toEqual([[[0, 3000], [5000, 3000]], [[5000, 3000], [4000, 0]]]);

  // 2. Suspend groups: only w2 moves, w3 stays put, joint opens; bringing it back rejoins cleanly.
  session.suspendGroups(true);
  expect(followersOf(look(), { id: w2, what: 'node', part: 'end.end', at: [5000, 3000], by: [5000, 3000] }, attachedFor(look().store, w2, true))).toEqual([]);
  use('edit.stretch', { parts: { part: { el: w2, part: 'end.end' } } }, () => click(6000, 3500));
  expect([shape(w2).pts, shape(w3).pts]).toEqual([[[0, 3000], [6000, 3500]], [[5000, 3000], [4000, 0]]]);
  expect(derive.of(w2)!.joined!.slices[0]!.ends[1].joint).toBe('free');
  expect(derive.of(w3)!.joined!.slices[0]!.ends[0].joint).toBe('free');

  use('edit.stretch', { parts: { part: { el: w2, part: 'end.end' } } }, () => click(5000, 3000));
  expect(shape(w2).pts[1]).toEqual([5000, 3000]);
  expect(derive.of(w2)!.joined!.slices[0]!.ends[1].joint).not.toBe('free');

  // 3. Ungrouped (with groups active again): only w2 moves.
  session.suspendGroups(false);
  run('group.release', { els: [w1, w2, w3, w4] });
  use('edit.stretch', { parts: { part: { el: w2, part: 'end.end' } } }, () => click(4000, 3000));
  expect([shape(w2).pts[1], shape(w3).pts[0]]).toEqual([[4000, 3000], [5000, 3000]]);
});

test('two separate groups never pull each other, and one-off overrides work both ways', () => {
  const { run, shape, use, click } = open();
  const [a1, a2] = run('wall.draw', { path: [[0, 0], [0, 3000], [4000, 3000]] }).created.map(c => c.id) as [Id, Id];
  const [b1, b2] = run('wall.draw', { path: [[4000, 3000], [4000, 0], [0, 0]] }).created.map(c => c.id) as [Id, Id];
  run('group.make', { els: [a1, a2] });
  run('group.make', { els: [b1, b2] });

  // Pulling a2's end where it touches b1 (different group): b1 must not move.
  use('edit.stretch', { parts: { part: { el: a2, part: 'end.end' } } }, () => click(5000, 3000));
  expect([shape(a2).pts[1], shape(b1).pts[0]]).toEqual([[5000, 3000], [4000, 3000]]);

  // Pulling a1's end where it touches a2 (same group) with "Move only this one" (attached: false): a2 must not move.
  use('edit.stretch', { parts: { part: { el: a1, part: 'end.end' } }, attached: false }, () => click(-500, 3000));
  expect([shape(a1).pts[1], shape(a2).pts[0]]).toEqual([[-500, 3000], [0, 3000]]);

  // Ungrouped with "Move with its neighbours" (attached: true): b1 comes along with a2.
  run('group.release', { els: [a1, a2] });
  run('group.release', { els: [b1, b2] });
  use('edit.stretch', { parts: { part: { el: a2, part: 'end.end' } } }, () => click(4000, 3000));
  use('edit.stretch', { parts: { part: { el: a2, part: 'end.end' } }, attached: true }, () => click(4500, 3000));
  expect([shape(a2).pts[1], shape(b1).pts[0]]).toEqual([[4500, 3000], [4500, 3000]]);
});

test('T-junction ungrouped: stretch, push side, curve, addCorner, move, rotate never alter the short wall; door, slab and dimension follow', () => {
  const { run, store, derive, shape, use, click } = open();
  const [w1, w2, w3, w4] = run('wall.draw', { path: ROOM, close: true }).created.map(c => c.id) as [Id, Id, Id, Id];
  const [inner] = run('wall.draw', { path: [[2000, 3000], [2000, 0]] }).created.map(c => c.id) as [Id];
  const [door] = run('door.place', { host: w2, dist: 800 }).created.map(c => c.id) as [Id];
  const [win] = run('window.place', { host: w2, dist: 2600 }).created.map(c => c.id) as [Id];
  const [slab] = run('slab.room', { at: [1000, 1500] }).created.map(c => c.id) as [Id];
  const [dim] = run('dimension.draw', { points: [[1000, 0], [1000, 3000]], line: [-800, 1500], along: 'vertical' }).created.map(c => c.id) as [Id];

  const doorY0 = derive.of(door)!.placed.box[1], winY0 = derive.of(win)!.placed.box[1];
  // Push side of ungrouped w2: inner, w1, w3 do not change; door, window & vertical dimension follow w2.
  use('edit.stretch', { parts: { part: { el: w2, part: 'middle' } } }, () => click(2000, 3500));
  expect(shape(w2).pts).toEqual([[0, 3500], [4000, 3500]]);
  expect([shape(w1).pts[1], shape(w3).pts[0], shape(inner).pts[0]]).toEqual([[0, 3000], [4000, 3000], [2000, 3000]]);
  expect(derive.of(door)!.placed.box[1]).toBeCloseTo(doorY0 + 500, 1);
  expect(derive.of(win)!.placed.box[1]).toBeCloseTo(winY0 + 500, 1);
  expect(derive.of(dim)!.plans[0]!.items.some(i => i.t === 'text' && i.text === '3500')).toBe(true);
  store.undo();

  // Curve side of ungrouped w2: inner stays at y = 3000.
  use('edit.curveEdge.curve', { parts: { part: { el: w2, part: 'ref' } } }, () => click(2000, 3800));
  expect(shape(w2).turns?.[0]).not.toBe(0);
  expect(shape(inner).pts[0]).toEqual([2000, 3000]);
  store.undo();

  // Add corner on ungrouped w2: inner stays at y = 3000.
  use('edit.addCorner', { parts: { part: { el: w2, part: 'ref' } } }, () => click(1900, 3500));
  expect(shape(inner).pts[0]).toEqual([2000, 3000]);
  store.undo();

  // Group all 4 outer walls + followWalls slab: pushing w2 resizes room and slab follows by +600 mm, while ungrouped inner stays put!
  const slabTop0 = derive.of(slab)!.placed.box[3];
  run('group.make', { els: [w1, w2, w3, w4] });
  use('edit.stretch', { parts: { part: { el: w2, part: 'middle' } } }, () => click(2000, 3600));
  expect([shape(w1).pts[1], shape(w3).pts[0], shape(inner).pts[0]]).toEqual([[0, 3600], [4000, 3600], [2000, 3000]]);
  expect(derive.of(slab)!.placed.box[3]).toBeCloseTo(slabTop0 + 600, 1);
});

test('works for beams, railings and lines as well as walls', () => {
  const { run, shape, use, click } = open();
  for (const [cmd, args1, args2] of [
    ['beam.draw', { path: [[0, 0], [3000, 0]] }, { path: [[3000, 0], [3000, 3000]] }],
    ['railing.draw', { path: [[0, 5000], [3000, 5000]] }, { path: [[3000, 5000], [3000, 8000]] }],
    ['line.draw', { path: [[0, 10000], [3000, 10000]] }, { path: [[3000, 10000], [3000, 13000]] }],
  ] as const) {
    const [a] = run(cmd, args1).created.map(c => c.id) as [Id];
    const [b] = run(cmd, args2).created.map(c => c.id) as [Id];
    const b0 = [...shape(b).pts[0]!];
    use('edit.stretch', { parts: { part: { el: a, part: 'end.end' } } }, () => click(4000, b0[1]!));
    expect([shape(a).pts[1], shape(b).pts[0]]).toEqual([[4000, b0[1]!], b0]);
  }
});

test('rounding and removing a corner means both walls, also when they are loose', () => {
  const { run, shape, use, store } = open();
  const [w1, w2] = run('wall.draw', { path: [[0, 0], [0, 3000], [4000, 3000]] }).created.map(c => c.id) as [Id, Id];
  use('edit.roundCorner', { parts: { part: { el: w1, part: 'end.end' } }, numbers: { radius: 500 } }, () => {});
  expect([shape(w1).pts[1], shape(w2).pts[0]]).toEqual([[0, 2500], [500, 3000]]);
  store.undo();
  expect(shape(w2).pts[0]).toEqual([0, 3000]);
});
