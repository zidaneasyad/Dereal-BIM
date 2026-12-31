import { expect, test } from 'vitest';
import type { DeriveApi, Id, ModelView, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { snap } from '../src/core/tool/snap';
import { emptyProject } from '../src/library/start';

test('while a corner of a slab moves, its other corners and sides can be caught, the moving one not', () => {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => ({ picked: { value: null }, setPicked() {} }) as never);
  const made = commands.run([{ cmd: 'slab.draw', args: { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]] } }], { by: 'user' });
  if (!made.ok) throw new Error(made.say);
  const id = made.created[0]!.id as Id;
  const part = 'corner.2';
  const r = commands.preview([{ cmd: 'edit.stretch', args: { part: `${id}:${part}`, to: [5000, 3100] } }]);
  const look = { store, derive, modules: host.modules, story: 's1' } as unknown as ModelView;
  const at = (p: Pt, after: DeriveApi | null) => snap.find(p, 100, null, look, { on: true, lockDirection: null, skip: [id], lastDirection: null, after })?.kind ?? null;
  if (!r.result.ok) throw new Error(r.result.say);
  expect([at([40, 30], null), at([40, 30], r.derive), at([3010, 20], r.derive), at([1500, 30], r.derive), at([5970, 3980], r.derive)]).toEqual([null, 'corner', 'middle', 'edge', null]);
});
