import { expect, test } from 'vitest';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { makeThumbSvg } from '../src/file/thumbs';
import { emptyProject } from '../src/library/start';
import wall from '../src/modules/wall';
import { createSettings } from '../src/settings/settings';

test('panelSide defaults to left and props/nav fold independently', () => {
  const store = createStore(emptyProject('Test'), () => undefined);
  const settings = createSettings(store);
  expect(settings.get('workspace.panelSide')).toBe('left');
  expect(settings.set('workspace.panelSide', 'right')).toBeUndefined();
  expect(settings.get('workspace.panelSide')).toBe('right');

  expect(settings.set('workspace.docks', { props: 'closed', nav: 'open' })).toBeUndefined();
  expect(settings.get('workspace.docks')).toEqual({ props: 'closed', nav: 'open' });
  expect(settings.set('workspace.docks', { props: 'closed', nav: 'closed' })).toBeUndefined();
  expect(settings.get('workspace.docks')).toEqual({ props: 'closed', nav: 'closed' });
});

test('makeThumbSvg returns null when empty and an SVG plan when elements exist', () => {
  const host = createHost([wall]);
  const store = createStore(emptyProject('Rumah'), (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  expect(makeThumbSvg(store, derive, host)).toBeNull();

  const commands = createCommands(store, derive, host, () => null);
  const r = commands.run([{ cmd: 'wall.draw', args: { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]] } }], { by: 'user' });
  expect(r.ok).toBe(true);

  const svg = makeThumbSvg(store, derive, host);
  expect(svg).not.toBeNull();
  expect(svg!.startsWith('<svg ')).toBe(true);
  expect(svg!).toContain('<path ');
});
