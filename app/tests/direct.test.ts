import { expect, test } from 'vitest';
import type { AreaShape, PathShape, Pt } from '../src/contracts';
import { createCommands, createLook } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { gripAt } from '../src/core/tool/grip';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session), look = createLook(store, derive, host);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools] });
  const add = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as any }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r.created.map(c => c.id); };
  const grip = (x: number, y: number) => gripAt([x, y], 80, look, session.selection.value)!;
  const to = (x: number, y: number) => tools.move([x, y], { shift: false }), click = (x: number, y: number) => { to(x, y); tools.click(); };
  return { store, derive, session, tools, add, grip, to, click, path: (id: string) => (store.element(id)!.shape as PathShape).pts, area: (id: string) => (store.element(id)!.shape as AreaShape).outline.pts };
}
const slab: Pt[] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]];

test('a node sticks to the pointer, and a click where it was taken changes nothing', () => {
  const { tools, session, add, grip, to, click, area, store } = open(), [id] = add('slab.draw', { path: slab });
  session.select([id!], 'replace');
  const g = grip(3970, 2960), rev = store.rev;
  expect(g).toMatchObject({ what: 'node', part: 'corner.2', at: [4000, 3000] });
  tools.start('edit.stretch', {}, g);
  tools.click();
  expect([store.rev, tools.state.value.tool]).toEqual([rev, null]);
  tools.start('edit.stretch', {}, g);
  to(4630, 3410);
  expect(tools.state.value.tracker.map(f => f.field)).toEqual(['distance', 'angle']);
  // Its own old edges don't hold it.
  click(4630, 3040);
  expect(area(id!)[2]).toEqual([4630, 3000]); // level with where it was: a direction, not the old edge
  expect(session.selection.value).toEqual([id]);
});

test('the line a wall is drawn by goes parallel to itself; its faces and corners take all of it', () => {
  const { tools, session, add, grip, to, path, derive } = open(), [w] = add('wall.draw', { path: [[0, 0], [4000, 0]] });
  session.select([w!], 'replace');
  const faces = derive.of(w!)!.built.offers.faces!.filter(f => Math.abs(f.line.a[1] - f.line.b[1]) < 1).map(f => f.line.a[1]), own = faces.find(y => Math.abs(y) < 1) ?? 0;
  for (const y of faces) if (Math.abs(y - own) > 1) expect(grip(1000, y * 1.3)).toMatchObject({ what: 'body', blue: 'edge' });
  const sides = [grip(1000, 0)];
  expect(sides[0]).toMatchObject({ what: 'side', part: 'edge.0' });
  tools.start('edit.stretch', {}, sides[0]!);
  to(1000, sides[0]!.at[1] - 300);
  for (const k of '500') tools.key(k);
  tools.key('Enter');
  expect(path(w!)).toEqual([[0, -500], [4000, -500]]);
});

test('another action goes on from the same spot', () => {
  const { tools, session, add, grip, to, click, path, area } = open(), [w] = add('wall.draw', { path: [[0, 0], [4000, 0]] }), [s] = add('slab.draw', { path: slab.map(([x, y]) => [x, y + 5000]) });
  session.select([w!, s!], 'replace');
  const g = grip(2000, 6500);
  expect(g.what).toBe('body');
  tools.start('edit.stretch', {}, g);
  // The body moves everything that is selected, from where it was clicked.
  tools.start('edit.move', {}, g);
  to(2300, 6700); click(3000, 6500);
  expect([path(w!)[0], area(s!)[0]]).toEqual([[1000, 0], [1000, 5000]]);
  // A node added to a side starts at the clicked place, and what was typed counts from there.
  const side = grip(2500, 5010);
  expect(side).toMatchObject({ id: s, what: 'side', at: [2500, 5000] });
  tools.start('edit.addCorner', {}, side);
  to(2510, 4400);
  for (const k of '700') tools.key(k);
  tools.key('Enter');
  expect(area(s!)[1]).toEqual([2500, 4300]);
});

test('one point of a beam goes up alone; a wall and a slab are pulled by the settings that say so', () => {
  const { tools, session, add, store, derive } = open(), [b] = add('beam.draw', { path: [[0, 0], [4000, 0], [8000, 0]] });
  add('edit.pointHeight', { part: `${b}:corner.1`, z: 4200 });
  expect((store.element(b!)!.shape as PathShape).heights).toEqual([3500, 4200, 3500]);
  add('edit.pointHeight', { part: `${b}:corner.1`, z: 3500 });
  // A number asked in 3D comes from the pointer, and typing wins.
  const spec = { id: 'x', command: 'edit.pointHeight', then: 'finish' as const, steps: [{ key: 'z', ask: 'number' as const, fields: ['level' as const], prompt: '' }],
    calls: (k: any) => k.numbers.z === undefined ? null : [{ cmd: 'edit.pointHeight', args: { part: `${b}:end.end`, z: k.numbers.z } }] };
  const grip = { id: b!, what: 'node' as const, part: 'end.end', at: [8000, 0] as Pt, by: [8000, 0] as Pt, z: 3500, value: 3500 };
  session.select([b!], 'replace');
  tools.start(spec, {}, grip);
  tools.move([8000, 0], { shift: false, value: 3000 });
  expect([tools.state.value.tracker[0]!.value, tools.state.value.preview!.of(b!)!.placed.offers.axis!.z]).toEqual([3000, [3500, 3500, 3000]]);
  for (const k of '2800') tools.key(k);
  tools.key('Enter');
  expect(derive.of(b!)!.placed.offers.axis!.z).toEqual([3500, 3500, 2800]);
});
