import { expect, test, vi } from 'vitest';
import { emptyProject } from '../src/library/start';
import { createStore } from '../src/core/store';
import { createSettings, SETTINGS_KEY } from '../src/settings/settings';
import { actual, another, surprise } from '../src/themes/now';

test('Surprise me never wears the same style twice in a row, and a new style joins by itself', () => {
  for (let i = 0; i < 50; i++) { const was = actual('surprise'); surprise(); expect(actual('surprise')).not.toBe(was); }
  expect(new Set([0, 0.4, 0.99].map((c) => another('b', ['a', 'b', 'c', 'd'], c)))).toEqual(new Set(['a', 'c', 'd']));
});

test('who still has the theme of the computer stored gets Light', () => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === SETTINGS_KEY ? JSON.stringify({ settings: 1, values: { theme: { v: 'system', at: 1 } } }) : null), setItem() {} });
  expect(createSettings(createStore(emptyProject('x'))).get('theme')).toBe('light');
  vi.unstubAllGlobals();
});
