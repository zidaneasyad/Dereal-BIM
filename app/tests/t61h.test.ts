import { describe, expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { suggest } from '../src/suggest';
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


describe('T61 H: what a drawing misses', () => {
  const room = (m: ReturnType<typeof open>) => m.run('wall.draw', { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]] }).created.map((c) => c.id);
  const texts = (m: ReturnType<typeof open>, id: Id) => m.derive.of(id)!.plans[0]!.items.flatMap((i) => (i.t === 'text' ? [i.text] : []));
  const plan = (m: ReturnType<typeof open>) => suggest(m, { name: 'plan', story: 's1', scale: 100 });

  test('outer chains in plan: openings and total once per direction, gone when they are there, and a new opening joins its chain', () => {
    const m = open(), walls = room(m);
    m.run('door.place', { host: walls[0]!, at: [2000, 0] });
    const first = plan(m);
    expect(first.map((s) => s.name)).toEqual(['Walls and openings, below', 'Total, below', 'Total, left']);
    const made = m.all(first.flatMap((s) => s.calls));
    expect(made.created.map((c) => texts(m, c.id).length)).toEqual([3, 1, 1]);
    expect(Object.keys(m.store.element(made.created[0]!.id)!.links ?? {})).toHaveLength(4);
    expect(plan(m)).toEqual([]);
    m.run('door.place', { host: walls[0]!, at: [4500, 0] });
    const more = plan(m);
    expect(more.map((s) => s.calls.map((c) => c.cmd))).toEqual([['dimension.editPoints', 'dimension.editPoints']]);
    m.all(more[0]!.calls);
    expect(texts(m, made.created[0]!.id)).toHaveLength(5);
    expect(plan(m)).toEqual([]);
  });

  test('storey heights in a section, attached to the storeys', () => {
    const m = open();
    room(m);
    m.run('story.edit', { do: 'addAbove', story: 's1' });
    const cut = m.run('section.draw', { path: [[2000, -2000], [2000, 6000]], toward: [0, 0] }).created[0]!.id, view = { name: 'section', story: cut, scale: 100, left: -3000 } as const;
    const found = suggest(m, view);
    expect(found.map((s) => s.name)).toEqual(['Storey to storey']);
    const id = m.all(found[0]!.calls).created[0]!.id;
    expect(texts(m, id)).toEqual(['3500']);
    expect(suggest(m, view)).toEqual([]);
  });
});
