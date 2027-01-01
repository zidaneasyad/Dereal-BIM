import { expect, test } from 'vitest';
import type { Pt } from '../src/contracts';
import { createCommands, createLook } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { blueOf } from '../src/core/tool/box';
import { gripAt } from '../src/core/tool/grip';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1', name: '3d' });
  const commands = createCommands(store, derive, host, () => session), look = createLook(store, derive, host);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools] });
  const add = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as any }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r.created[0]!.id; };
  const blue = (id: string) => blueOf(store.element(id)!, derive.of(id)!), z = (id: string) => derive.of(id)!.placed.z;
  return { store, session, commands, tools, add, blue, z, grip: (id: string, x: number, y: number) => gripAt([x, y], 80, look, [id]), at: (id: string) => (store.element(id)!.shape as { at: Pt }).at };
}

test('a turned column has eight corners of its own, something skewed has the box around it', () => {
  const { add, blue } = open(), c = add('column.place', { at: [[0, 0]], angle: 30, story: 's1' }), s = add('slab.draw', { path: [[0, 0], [4000, 0], [5000, 3000], [0, 2000]], story: 's1' });
  expect([blue(c).nodes.length, blue(c).box]).toEqual([8, null]);
  expect(blue(s).nodes).toHaveLength(8);
  expect(blue(s).box!.pts).toHaveLength(4);
});

test('a corner of the body moves it, the node of its own line changes it', () => {
  const { add, grip, blue } = open(), c = add('column.place', { at: [[0, 0]], story: 's1' }), [x, y] = blue(c).nodes[0]!;
  expect(grip(c, x, y)).toMatchObject({ what: 'body', blue: 'node' });
  const s = add('slab.draw', { path: [[9000, 0], [13000, 0], [13000, 3000], [9000, 3000]], story: 's1' });
  expect(grip(s, 13000, 3000)).toMatchObject({ what: 'node', part: 'corner.2' });
});

test('a move goes up too, by the arrow key and a number, and what can\'t rise says so', () => {
  const { add, session, tools, z, at, commands } = open(), c = add('column.place', { at: [[0, 0]], story: 's1' }), [low, high] = z(c);
  session.select([c], 'replace');
  tools.start('edit.move', {}, { id: c, what: 'body', at: [0, 0], by: [0, 0], z: low, blue: 'node' });
  tools.move([10, 0], { shift: false, up: low });
  tools.key('ArrowUp');
  tools.move([10, 0], { shift: false, up: low + 40, upright: true });
  expect(tools.state.value.axis).toEqual({ name: 'z', locked: true });
  for (const k of '500') tools.key(k);
  tools.key('Enter');
  expect([z(c), at(c)]).toEqual([[low + 500, high + 500], [0, 0]]);
  tools.start('edit.move', {}, { id: c, what: 'body', at: [0, 0], by: [0, 0], z: low + 500, blue: 'node' });
  tools.key('ArrowRight');
  tools.move([1000, 700], { shift: false, up: low + 500 });
  tools.click();
  expect(at(c)).toEqual([1000, 0]);
  const g = add('grid.draw', { path: [[0, 0], [5000, 0]] });
  expect(commands.run([{ cmd: 'edit.move', args: { els: [g], up: 100 } as never }], { by: 'user' }).ok).toBe(false);
});
