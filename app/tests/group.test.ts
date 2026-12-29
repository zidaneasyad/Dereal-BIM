import { expect, test } from 'vitest';
import type { CommandCall, ElementRecord, GroupRecord, Id } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore, isElement } from '../src/core/store';
import { createRunner } from '../src/core/tool/runner';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : k === 'workspace.autoGroup' } as any, {} as any, async () => ({ ok: false, reason: '' }), store);
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...host.modules.values()].flatMap(m => m.tools) });
  const draw = (tool: string, ...pts: [number, number][]) => { tools.start(tool); for (const p of pts) { tools.move(p, { shift: false }); tools.click(); } while (tools.state.value.tool) tools.key('Escape'); };
  const run = (cmd: string, args: CommandCall['args']) => { const r = commands.run([{ cmd, args }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r; };
  const els = () => [...store.project.records.values()].filter(isElement);
  const groups = () => [...store.project.records.values()].filter((r): r is GroupRecord => r.k === 'group');
  const of = (g: Id | undefined) => els().filter(e => e.group === g).map(e => e.id);
  return { host, store, session, draw, run, els, groups, of };
}
const RECT: [number, number][] = [[0, 0], [4000, 3000]];
const ids = (l: readonly ElementRecord[]) => l.map(e => e.id);

test('a rectangle is one group and one undo step; a click takes all of it, or one wall while suspended', () => {
  const { store, session, draw, els, groups, of } = open();
  draw('wall.rectangle', ...RECT);
  const [a, b] = ids(els()) as [Id, Id];
  expect([groups().length, of(groups()[0]!.id).length]).toEqual([1, 4]);
  session.select([a], 'replace');
  expect(session.selection.value.length).toBe(4);
  session.point(b);
  session.suspendGroups(true);
  expect(session.selection.value).toEqual([b]);
  session.suspendGroups(false);
  expect(session.selection.value.length).toBe(4);
  session.select([a], 'toggle');
  expect(session.selection.value).toEqual([]);
  store.undo();
  expect([els().length, groups().length]).toEqual([0, 0]);
});

test('a chain keeps one group while it grows, one undo step per click', () => {
  const { store, draw, els, groups, of } = open();
  draw('wall.chain', [0, 0], [4000, 0], [4000, 3000], [1000, 3000]);
  expect([groups().length, of(groups()[0]!.id).length]).toEqual([1, 3]);
  store.undo();
  expect(of(groups()[0]!.id).length).toBe(2);
  store.undo();
  expect([els().length, groups().length, els()[0]!.group]).toEqual([1, 0, undefined]);
});

test('copies form a new group with the same nesting; a copy of one member is on its own', () => {
  const { draw, run, els, groups } = open();
  draw('wall.rectangle', ...RECT);
  draw('wall.single', [9000, 0], [9000, 3000]);
  const all = ids(els());
  run('group.make', { els: all });
  run('edit.move', { els: all, by: [20000, 0], keep: true });
  expect([groups().length, groups().filter(g => g.group).length]).toEqual([4, 2]);
  const r = run('edit.move', { els: [all[0]!], by: [0, 9000], keep: true });
  expect(els().find(e => e.id === r.created[0]!.id)!.group).toBeUndefined();
  expect(groups().length).toBe(4);
});

test('both halves of a split member stay in the group', () => {
  const { draw, run, els, groups, of } = open();
  draw('wall.rectangle', ...RECT);
  run('edit.split', { els: [els()[0]!.id], at: [0, 1500] });
  expect(of(groups()[0]!.id).length).toBe(5);
});

test('a group with one member left is gone, in the same step', () => {
  const { store, draw, run, els, groups } = open();
  draw('wall.rectangle', ...RECT);
  run('edit.delete', { els: ids(els()).slice(1) });
  expect([els().length, groups().length, els()[0]!.group]).toEqual([1, 0, undefined]);
  store.undo();
  expect([els().length, groups().length]).toEqual([4, 1]);
  run('edit.delete', { els: groups()[0]!.id });
  expect([els().length, groups().length]).toEqual([0, 0]);
});

test('releasing lets go of the outer group only', () => {
  const { draw, run, els, groups } = open();
  draw('wall.rectangle', ...RECT);
  const inner = groups()[0]!.id;
  draw('wall.rectangle', [9000, 0], [12000, 3000]);
  run('group.make', { els: ids(els()) });
  expect(groups().length).toBe(3);
  run('group.release', { els: [els()[0]!.id] });
  expect(groups().map(g => g.group)).toEqual([undefined, undefined]);
  expect(els()[0]!.group).toBe(inner);
});

test('saved and opened again it is the same text', () => {
  const { host, store, draw, run, els } = open();
  draw('wall.rectangle', ...RECT);
  draw('wall.rectangle', [9000, 0], [12000, 3000]);
  run('group.make', { els: ids(els()) });
  const text = format.write(store.project), r = format.read(text, host.modules);
  if (!r.ok) throw new Error(r.reason);
  expect(r.project.keptLines).toEqual([]);
  expect(text).toMatch(/\{"k":"group","id":"gr\d+","group":"gr\d+"\}/);
  expect(format.write(r.project)).toBe(text);
});
