import { expect, test } from 'vitest';
import type { ElementRecord, ModuleSpec } from '../src/contracts';
import { createStore } from '../src/core/store';
import { units } from '../src/core/units';
import { format } from '../src/file/format';
import { emptyProject, ensureDefaults } from '../src/library/start';

const spec = {
  kind: 'wall', defaultLayer: 'l-dinding', version: 1, typeFrom: { library: 'composite', first: 'c-ringan-100' },
  settings: [{ key: 'height', type: 'mm', initial: 3500, group: 'shape' }, { key: 'joint', type: 'text', initial: 'auto', per: 'end', group: 'shape' }],
  links: [{ name: 'own', whenGone: 'delete' }, { name: 'see', whenGone: 'let-go' }],
} as const satisfies Partial<ModuleSpec>;
const lookup = () => spec;

const wall = (id: string, more?: Partial<ElementRecord>): ElementRecord =>
  ({ k: 'wall', id, story: 's1', shape: { base: 'path', pts: [[0, 0], [1000.04, 0]] }, ...more });

function withWall() {
  const store = createStore(emptyProject('t'), lookup);
  const tx = store.begin('draw', 'user');
  ensureDefaults(tx, spec);
  const id = tx.newId('w');
  tx.add(wall(id, { layer: 'l-dinding', set: { height: 3500, flip: true } }));
  store.commit(tx);
  return { store, id };
}
const body = (text: string) => text.slice(text.indexOf('\n'));

test('rounding, left-out defaults, undo and redo', () => {
  const store = createStore(emptyProject('t'), lookup);
  const empty = format.write(store.project);
  const tx = store.begin('draw', 'user');
  ensureDefaults(tx, spec);
  tx.add(wall(tx.newId('w'), { layer: 'l-dinding', set: { height: 3500, flip: true } }));
  store.commit(tx);
  const drawn = format.write(store.project);
  expect(store.element('w2')).toEqual(wall('w2', { shape: { base: 'path', pts: [[0, 0], [1000, 0]] }, set: { flip: true } }));
  expect(Object.isFrozen(store.element('w2')!.shape)).toBe(true);
  store.undo();
  expect(body(format.write(store.project))).toBe(body(empty));
  store.redo();
  expect(format.write(store.project)).toBe(drawn);
});

test('merge keeps unnamed fields, null resets, no change makes no step', () => {
  const { store, id } = withWall();
  let tx = store.begin('edit', 'user');
  tx.patchSettings(id, { height: 1000 });
  tx.patchShape(id, { turns: [90] });
  tx.patch(id, { label: 'A' });
  store.commit(tx);
  expect(store.element(id)).toMatchObject({ label: 'A', set: { flip: true, height: 1000 }, shape: { pts: [[0, 0], [1000, 0]], turns: [90] } });
  tx = store.begin('reset', 'user');
  tx.patchSettings(id, { height: null });
  store.commit(tx);
  expect(store.element(id)!.set).toEqual({ flip: true });
  const rev = store.rev;
  tx = store.begin('nothing', 'user');
  tx.patchSettings(id, { flip: true });
  tx.patchShape(id, { pts: [[0, 0.001], [1000, 0]] });
  expect(store.commit(tx).changes.size).toBe(0);
  expect(store.rev).toBe(rev);
});

test('draft leaves the original alone and shares records', () => {
  const { store, id } = withWall();
  const before = format.write(store.project);
  const draft = store.draft();
  expect(draft.get('s1')).toBe(store.get('s1'));
  const tx = draft.begin('try', 'user');
  tx.remove(id);
  draft.commit(tx);
  expect(draft.get(id)).toBeUndefined();
  expect(format.write(store.project)).toBe(before);
});

test('remap and links when an element goes', () => {
  const { store, id } = withWall();
  let tx = store.begin('more', 'user');
  tx.add(wall('a1', { links: { own: { el: id, part: 'top' } } }));
  tx.add(wall('a2', { links: { see: { el: id } } }));
  tx.add({ k: 'door', id: 'o1', story: 's1', shape: { base: 'hole', host: id, dist: 100 } });
  store.commit(tx);
  tx = store.begin('split', 'user');
  tx.add(wall('w9'));
  tx.remap([{ from: { el: id, part: 'top' }, to: { el: 'w9', part: 'top' } }]);
  store.commit(tx);
  expect(store.element('a1')!.links).toEqual({ own: { el: 'w9', part: 'top' } });
  tx = store.begin('delete', 'user');
  tx.remove(id);
  tx.remove('w9');
  store.commit(tx);
  expect([store.get('a1'), store.get('o1')]).toEqual([undefined, undefined]);
  expect(store.element('a2')!.links).toBeUndefined();
  store.undo();
  expect(store.element('a2')!.links).toEqual({ see: { el: id } });
});

test('units', () => {
  expect([units.show(3500, 'mm', 0), units.show(3500, 'cm', 0), units.show(3500, 'm', 2)]).toEqual(['3500', '350', '3.50']);
  expect([units.parse('3,5', 'm'), units.parse('350cm', 'mm'), units.parse('3m+150mm', 'cm'), units.parse('3000/2', 'mm'), units.parse('7/2', 'm')])
    .toEqual([3500, 3500, 3150, 1500, 3500]);
  expect(units.parse('abc', 'mm')).toBeNull();
});
