import { expect, test } from 'vitest';
import type { ElementRecord, Id, PathShape, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { outer } from '../src/core/group';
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
  const els = (k?: string) => [...store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r && (!k || r.k === k));
  const shape = (id: Id) => store.element(id)!.shape as PathShape;
  return { store, derive, commands, session, tools, run, els, shape };
}

test('hold Ctrl toggles copy live, release returns to move, snap-to-original toggles live', () => {
  const { run, session, tools, els, store } = open();
  const [col] = run('column.place', { at: [[0, 0]] }).created.map(c => c.id) as [Id];
  session.select([col], 'replace');
  tools.start('edit.move');
  tools.move([0, 0], { shift: false });
  tools.click();
  tools.move([2000, 0], { shift: false });
  expect(tools.state.value.copying).toBeUndefined();

  // Moving skips original -> no snap at (20, 0)
  tools.move([20, 0], { shift: false });
  expect(tools.state.value.snap?.of?.el).not.toBe(col);

  // Hold Ctrl -> copying true, original IS snappable
  tools.setCtrl!(true);
  expect(tools.state.value.copying).toBe(true);
  tools.move([20, 0], { shift: false });
  expect(tools.state.value.snap?.of?.el).toBe(col);

  // Release Ctrl -> back to move
  tools.setCtrl!(false, false);
  expect(tools.state.value.copying).toBeUndefined();
  expect(els('column').length).toBe(1);

  // Hold again and click without Ctrl release -> places copy; Esc commits it
  tools.setCtrl!(true);
  tools.move([2000, 0], { shift: false });
  tools.click({ ctrl: true });
  expect(tools.state.value.copyCount).toBe(1);
  tools.key('Escape');
  expect(els('column').length).toBe(2);
  store.undo();
  expect(els('column').length).toBe(1);
});

test('tap Ctrl latches copy for typed distance; second tap unlatches', () => {
  const { run, session, tools, els } = open();
  const [col] = run('column.place', { at: [[0, 0]] }).created.map(c => c.id) as [Id];
  session.select([col], 'replace');
  tools.start('edit.move');
  tools.move([0, 0], { shift: false });
  tools.click();

  // Tap Ctrl ON
  tools.setCtrl!(true);
  tools.setCtrl!(false, true);
  expect(tools.state.value.copying).toBe(true);

  // Second tap OFF
  tools.setCtrl!(true);
  tools.setCtrl!(false, true);
  expect(tools.state.value.copying).toBeUndefined();

  // Tap ON, type 3000, Enter -> copy at (3000, 0)
  tools.setCtrl!(true);
  tools.setCtrl!(false, true);
  tools.move([1000, 0], { shift: false });
  for (const ch of '3000') tools.key(ch);
  tools.key('Enter');
  const cols = els('column');
  expect(cols.length).toBe(2);
  const xs = cols.map(c => (c.shape as { at: Pt }).at[0]).sort((a, b) => a - b);
  expect(xs).toEqual([0, 3000]);
});

test('Ctrl + click places 3 copies in a row as ONE undo step', () => {
  const { run, session, tools, els, store } = open();
  const [col] = run('column.place', { at: [[0, 0]] }).created.map(c => c.id) as [Id];
  session.select([col], 'replace');
  tools.start('edit.move');
  tools.move([0, 0], { shift: false });
  tools.click();

  tools.setCtrl!(true);
  for (const x of [1000, 2000, 3000]) {
    tools.move([x, 0], { shift: false });
    tools.click({ ctrl: true });
  }
  expect(tools.state.value.copyCount).toBe(3);
  // Backspace, and Ctrl+Z in the app, take back the last copy only.
  tools.key('Backspace');
  expect([tools.state.value.copyCount, els('column').length]).toEqual([2, 1]);
  tools.move([3000, 0], { shift: false });
  tools.click({ ctrl: true });
  tools.key('Escape');
  expect(els('column').length).toBe(4);
  store.undo();
  expect(els('column').length).toBe(1);
});

test('Rotate and Mirror support live Ctrl copy', () => {
  const { run, session, tools, els } = open();
  const [w] = run('wall.draw', { path: [[0, 0], [3000, 0]] }).created.map(c => c.id) as [Id];
  session.select([w], 'replace');

  tools.start('edit.rotate');
  tools.move([0, 0], { shift: false }); tools.click();
  tools.move([3000, 0], { shift: false }); tools.click();
  tools.setCtrl!(true);
  tools.move([0, 3000], { shift: false });
  tools.click({ ctrl: true });
  tools.key('Escape');
  expect(els('wall').length).toBe(2);

  tools.start('edit.mirror');
  tools.move([5000, 0], { shift: false }); tools.click();
  tools.setCtrl!(true);
  tools.move([5000, 3000], { shift: false });
  tools.click({ ctrl: true });
  tools.key('Escape');
  expect(els('wall').length).toBe(3);
});

test('hosted door copy along wall; grouped room copy takes doors, makes new group, and joins', () => {
  const { run, session, tools, els, store, derive } = open();
  const [w1, w2, w3, w4] = run('wall.draw', { path: [[0, 0], [0, 3000], [4000, 3000], [4000, 0]], close: true }).created.map(c => c.id) as [Id, Id, Id, Id];
  const [door] = run('door.place', { host: w2, dist: 800 }).created.map(c => c.id) as [Id];
  run('group.make', { els: [w1, w2, w3, w4] });
  const oldGroup = outer(store, w1);

  // Copy door along wall w2 with edit.stretch + keep: true
  tools.start('edit.stretch', { parts: { part: { el: door, part: 'middle' } }, selection: [door] });
  tools.setCtrl!(true);
  tools.move([2800, 3000], { shift: false });
  tools.click({ ctrl: true });
  tools.key('Escape');
  expect(els('door').length).toBe(2);

  // Copy whole group: brings walls + both doors, creates a NEW group, corners join at new place
  session.select([w1, w2, w3, w4], 'replace');
  tools.start('edit.move');
  tools.move([0, 0], { shift: false }); tools.click();
  tools.setCtrl!(true);
  tools.move([8000, 0], { shift: false });
  tools.click({ ctrl: true });
  tools.key('Escape');
  expect(els('wall').length).toBe(8);
  expect(els('door').length).toBe(4);
  const newWalls = els('wall').filter(w => !([w1, w2, w3, w4] as string[]).includes(w.id));
  const newGroup = outer(store, newWalls[0]!.id);
  expect(newGroup).toBeTruthy();
  expect(newGroup).not.toBe(oldGroup);
  expect(newWalls.every(w => outer(store, w.id) === newGroup)).toBe(true);
  expect(derive.of(newWalls[0]!.id)!.joined!.slices[0]!.ends[0].joint).not.toBe('free');
});

test('rotate, move and mirror first catch the corners and sides of what is selected, furniture too', () => {
  const { run, session, tools } = open();
  // 1000 wide and 2000 deep, its front facing down: corners at 500 and 1000.
  const [bed] = run('object.place', { at: [[0, 0]], set: { width: 1000, depth: 2000 } }).created.map(c => c.id) as [Id];
  const caught = (x: number, y: number) => { tools.move([x, y], { shift: false }); const s = tools.state.value.snap; return s && { ...s, at: s.at.map(Math.round) }; };
  session.select([bed], 'replace');
  for (const tool of ['edit.rotate', 'edit.move', 'edit.mirror']) {
    tools.start(tool);
    expect(caught(530, 980)).toMatchObject({ kind: 'corner', at: [500, 1000] });
    expect(caught(530, 400)).toMatchObject({ kind: 'edge', at: [500, 400] });
    tools.key('Escape');
  }
  tools.start('edit.rotate');
  caught(-500, -1000); tools.click();
  expect(caught(480, -970)).toMatchObject({ kind: 'corner', at: [500, -1000] });
  tools.click();
  // Now it turns with the pointer, so where it was isn't caught any more.
  expect(caught(530, 980)?.of).toBeUndefined();
  // One step back: caught again.
  tools.key('Escape');
  expect(caught(480, -970)).toMatchObject({ kind: 'corner', at: [500, -1000] });
});
