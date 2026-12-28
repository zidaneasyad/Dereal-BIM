import { expect, test } from 'vitest';
import type { SheetRecord, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

test('a placed plan keeps showing the same part when something is drawn elsewhere', () => {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), (k) => host.modules.get(k)), derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => expect(commands.run([{ cmd, args: args as never }], { by: 'user' })).toMatchObject({ ok: true });
  const only = <T>(k: string) => [...store.project.records.values()].find((r) => r.k === k) as T;
  run('wall.draw', { path: [[0, 0], [4000, 0]] });
  run('view.save', { name: 'Denah', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [0, 0], mmPerPixel: 10 } });
  run('sheet.new', { name: 'A' });
  run('sheet.place', { sheet: only<SheetRecord>('sheet').id, view: only<ViewRecord>('view').id });
  const before = only<SheetRecord>('sheet').placed[0]!.centre;
  run('wall.draw', { path: [[50000, 0], [54000, 0]] });
  expect(before?.[0]).toBeCloseTo(2000, 0);
  expect(only<SheetRecord>('sheet').placed[0]!.centre).toEqual(before);
});
