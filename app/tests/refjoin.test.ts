import { expect, test } from 'vitest';
import type { Pt, Settings } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { createSession } from '../src/session';
import { emptyProject } from '../src/library/start';

test('a wall joins only where its reference line ends on the other one, not where the bodies touch', () => {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => ({ picked: { value: null }, setPicked() {} }) as never);
  const wall = (path: Pt[], set: Settings = {}) => { const r = commands.run([{ cmd: 'wall.draw', args: { path, set } }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r.created[0]!.id; };
  const a = wall([[0, 0], [6000, 0]], { refLine: 'centre' });
  const alone = JSON.stringify(derive.of(a)!.built);
  const now = () => JSON.stringify(derive.of(a)!.built);
  wall([[2000, 3000], [2000, 60]]);
  expect(now()).toBe(alone);
  wall([[4000, 3000], [4000, 0]]);
  expect(now()).not.toBe(alone);
});

test('plan and 3D each keep the camera they were left with', () => {
  const s = createSession({} as never, {} as never, (() => {}) as never);
  s.setView({ centre: [100, 200], mmPerPixel: 10 });
  s.setView({ name: '3d' });
  s.setView({ centre: [9000, 9000], mmPerPixel: 400, centreZ: 50 });
  s.setView({ name: 'plan' });
  expect(s.view.value).toMatchObject({ centre: [100, 200], mmPerPixel: 10 });
  s.setView({ name: '3d' });
  expect(s.view.value).toMatchObject({ centre: [9000, 9000], mmPerPixel: 400, centreZ: 50 });
});
