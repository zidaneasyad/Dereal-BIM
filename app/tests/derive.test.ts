import { afterEach, expect, test, vi } from 'vitest';
import type { AnyRecord, Built, Derived, ElementRecord, ModuleSpec, Placed, Prism, Pt, Settings, Store } from '../src/contracts';
import { createDerive } from '../src/core/derive';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import wall from '../src/modules/wall/index';

/** A hole in a path, from s0 to s1 along it. Just enough to see what its host does. */
const hole: ModuleSpec = {
  kind: 'hole', version: 1, api: 1, base: 'hole', shapeRule: {}, idPrefix: 'h', labelPrefix: 'H', defaultLayer: 'l-pintu', settings: [], offers: [], commands: [], tools: [],
  place(el, ask): Placed {
    const host = (el.shape as { host: string }).host, { s, z } = el.set as { s: [number, number]; z: [number, number] }, on = ask.of(host, 'hosting');
    const free = ['left', 'right'].map(x => ask.clearRun(host, x as 'left' | 'right', (s[0] + s[1]) / 2)), fits = !!on && free.every(r => r && r[0] <= s[0] && r[1] >= s[1]);
    return { box: [0, 0, 1, 1], z, hole: { id: el.id, s, z, fits }, offers: {} };
  },
  build: (): Built => ({ offers: {}, parts: [], handles: [], quantities: [], issues: [] }),
  plan: () => [],
};
const el = (id: string, a: Pt, b: Pt, set: Settings = {}, more: Partial<ElementRecord> = {}): ElementRecord => ({ k: 'wall', id, story: 's1', shape: { base: 'path', pts: [a, b] }, set: { refLine: 'centre', ...set }, ...more });
const cut = (id: string, host: string, s: Pt, z: Pt = [0, 2100]): ElementRecord => ({ k: 'hole', id, story: 's1', shape: { base: 'hole', host }, set: { s, z } });

function open(...els: AnyRecord[]) { return openWith([wall, hole], ...els); }
function openWith(specs: ModuleSpec[], ...els: AnyRecord[]) {
  const host = createHost(specs), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  edit(store, ...els);
  return { host, store, derive };
}
function edit(store: Store, ...els: (AnyRecord | string)[]) {
  const tx = store.begin('edit', 'user');
  for (const e of els) typeof e === 'string' ? tx.remove(e) : tx.put(e as never);
  store.commit(tx);
}
const volume = (d: Derived | null) => d!.built.quantities.filter(q => q.key === 'volume').reduce((n, q) => n + q.value, 0);
const solids = (d: Derived | null) => d!.built.offers.volume!.reduce((n, s) => { const p = s as Prism; return n + region.area(p.region) * (p.z[1] - p.z[0]); }, 0) / 1e9;
const fills = (d: Derived | null, when: 'fine' | 'merged') => d!.plans[0]!.items.flatMap(i => i.t === 'fill' && i.when === when ? [region.area(i.region)] : []).reduce((a, b) => a + b, 0);
const near = (a: number, b: number, by: number) => expect(Math.abs(a - b), `${a} should be ${b}`).toBeLessThanOrEqual(by);
afterEach(() => { vi.restoreAllMocks(); });

test('two walls at a corner: drawing, volume and faces belong together', () => {
  const { derive } = open(el('w1', [0, 0], [3000, 0]), el('w2', [0, 0], [0, 3000])), d = derive.of('w1')!;
  near(volume(d) + volume(derive.of('w2')), 780000 * 3500 / 1e9, 1e-5);
  near(volume(d), solids(d), 1e-9);
  near(fills(d, 'fine') * 3500 / 1e9, volume(d), 1e-6);
  near(fills(d, 'merged'), fills(d, 'fine'), 1);
  expect(d.plans[0]!.cut.z).toBe(1100);
  const inner = d.built.offers.faces!.find(f => f.part === 'face.out')!;
  near(inner.line.a[0], 65, 0.05);
  expect(inner.open).toBe('left');
  expect(d.built.quantities.find(q => q.key === 'length')!.value).toBe(3000);
  near(d.built.quantities.find(q => q.key === 'area.out')!.value, 2.935 * 3.5, 1e-6);
  expect(derive.issues()).toEqual([]);
});

test('only what changed is new; a draft shares the rest', () => {
  const { store, derive } = open(el('w1', [0, 0], [3000, 0]), el('w2', [3000, 0], [3000, 3000]), el('w3', [9000, 0], [9000, 3000]));
  const [a, b, c] = ['w1', 'w2', 'w3'].map(id => derive.of(id)!);
  expect(derive.takeChanged().map(x => x.id).sort()).toEqual(['w1', 'w2', 'w3']);
  const draft = store.draft();
  edit(draft, el('w1', [0, 500], [3000, 0]), el('w4', [9000, 0], [12000, 0]));
  const preview = derive.onDraft(draft);
  expect(preview.takeChanged().map(x => x.id).sort()).toEqual(['w1', 'w2', 'w3', 'w4']);
  expect(derive.of('w1')).toBe(a);
  expect(derive.takeChanged()).toEqual([]);

  edit(store, el('w1', [0, 500], [3000, 0]));
  const changed = derive.takeChanged();
  expect(changed.map(x => x.id).sort()).toEqual(['w1', 'w2']);
  expect(changed.every(x => x.before && x.after)).toBe(true);
  expect(derive.of('w2')!.plans).not.toBe(b!.plans);
  expect(derive.of('w3')).toBe(c);
  edit(store, 'w1');
  expect(derive.of('w1')).toBeNull();
  expect(derive.takeChanged().find(x => x.id === 'w1')!.after).toBeNull();
  // A layer nobody uses changes nothing at all.
  const plans = derive.of('w2')!.plans;
  edit(store, { k: 'layer', id: 'l-extra', name: 'Extra' });
  expect(derive.of('w2')!.plans).toBe(plans);
  expect(derive.takeChanged()).toEqual([]);
});

test('a hole opens the plan, splits the solid and gives the faces a gap', () => {
  const { store, derive } = open(el('w1', [0, 0], [4000, 0]), el('w2', [0, 0], [0, 3000])), whole = volume(derive.of('w1')), plan = fills(derive.of('w1'), 'fine');
  edit(store, cut('h1', 'w1', [1000, 1900]));
  const d = derive.of('w1')!, faces = d.built.offers.faces!;
  near(whole - volume(d), 0.9 * 0.13 * 2.1, 1e-6);
  near(volume(d), solids(d), 1e-9);
  near(plan - fills(d, 'fine'), 900 * 130, 1);
  near(plan - fills(d, 'merged'), 900 * 130, 1);
  expect(d.built.offers.volume!.some(p => p.solid === 'prism' && p.z[0] === 2100 && p.z[1] === 3500)).toBe(true);
  near(faces[0]!.gaps![0]!.s[1] - faces[0]!.gaps![0]!.s[0], 900, 0.01);
  near(faces.find(f => f.part === 'face.out')!.gaps![0]!.s[0], 1000 - 65, 0.05);
  const closing = d.plans[0]!.items.flatMap(i => i.t === 'line' && i.pen === 'cut' && i.when !== 'merged' ? i.pieces : []).filter(p => Math.abs(p.a[0] - p.b[0]) < 0.01 && Math.abs(p.a[0] - 1000) < 0.01);
  expect(closing.length).toBe(1);

  // Above the cut: drawn whole. Into the corner: stays closed. On top of another: the lower number cuts.
  edit(store, cut('h1', 'w1', [1000, 1900], [1500, 2100]));
  near(fills(derive.of('w1'), 'fine'), plan, 1);
  edit(store, cut('h1', 'w1', [20, 900]));
  near(volume(derive.of('w1')), whole, 1e-9);
  expect(derive.issues().map(i => i.code)).toEqual(['hole-does-not-fit']);
  edit(store, cut('h1', 'w1', [1000, 1900]), cut('h2', 'w1', [1500, 2500]));
  near(whole - volume(derive.of('w1')), 0.9 * 0.13 * 2.1, 1e-6);
  expect(derive.issues().map(i => [i.code, i.els[0]])).toEqual([['holes-overlap', 'h2']]);
  expect(derive.of('h2')!.placed.hole!.fits).toBe(false);
});

test('slopes and steps on top, a low wall, and a curved wall with a hole', () => {
  const { store, derive } = open(el('w1', [0, 0], [4000, 0], {}, { edges: { top: { slope: [3500, 2500] } } }), el('w2', [0, 5000], [4000, 5000], { height: 900 }),
    el('w3', [0, 9000], [4000, 9000], {}, { edges: { top: { steps: [{ s: 0, z: 3000 }, { s: 1000, z: 1000 }] } } }));
  near(volume(derive.of('w1')), 4 * 0.13 * 3, 1e-6);
  near(volume(derive.of('w3')), 0.13 * (3 + 3 * 1), 1e-6);
  near(fills(derive.of('w3'), 'fine'), 1000 * 130, 1);
  const low = derive.of('w2')!.plans[0]!.items;
  expect(low.length).toBeGreaterThan(1);
  expect(low.every(i => i.t === 'line' ? i.pen === 'edge' : i.t === 'fill' && i.fill === 'white')).toBe(true);
  edit(store, { ...el('w4', [0, 0], [0, 0]), shape: { base: 'path', pts: [[0, 20000], [4000, 20000]], turns: [90] } });
  const before = volume(derive.of('w4'));
  edit(store, cut('h1', 'w4', [1000, 1900]));
  near(before - volume(derive.of('w4')), 0.9 * 0.13 * 2.1, 1e-6);
  expect(derive.issues()).toEqual([]);
});

test('a hidden layer takes its walls out of the joints', () => {
  const { store, derive } = open(el('w1', [0, 0], [3000, 0]), el('w2', [0, 0], [0, 3000], {}, { layer: 'l-kolom' }), cut('h1', 'w2', [1000, 1900]));
  expect(derive.of('w1')!.joined!.slices[0]!.ends[0].joint).toBe('corner');
  edit(store, { k: 'layer', id: 'l-kolom', name: 'Columns', hidden: true });
  expect(derive.of('w2')).toBeNull();
  expect(derive.of('h1')).toBeNull();
  expect(derive.of('w1')!.joined!.slices[0]!.ends[0].joint).toBe('free');
  store.undo();
  expect(derive.of('w1')!.joined!.slices[0]!.ends[0].joint).toBe('corner');
  expect(derive.of('w2')).not.toBeNull();
});

test('questions: around and linkedBy are asked again, a circle ends, a missing composite is reported', () => {
  const built = (issues: Built['issues'] = []): Built => ({ offers: {}, parts: [], handles: [], quantities: [], issues });
  let runs = 0;
  const probe: ModuleSpec = {
    ...hole, kind: 'probe', base: 'point', offers: ['axis'],
    place: (e, ask) => { if (e.set.asks) ask.of(e.set.asks as string, 'axis'); return { box: [0, 0, 1, 1], z: [0, 1], offers: {} }; },
    build(_, __, ___, ask) { runs++; return { ...built(), quantities: [{ key: 'found', unit: 'count', value: ask.around([-10, -10, 2000, 2000], 'faces').length }, { key: 'named', unit: 'count', value: ask.linkedBy('p1', 'to').length }] }; },
  };
  const p = (id: string, more: Partial<ElementRecord> = {}): ElementRecord => ({ k: 'probe', id, story: 's1', shape: { base: 'point', at: [0, 0] }, ...more });
  const { store, derive } = openWith([wall, probe], p('p1'), el('w1', [0, 0], [3000, 0])), found = () => derive.of('p1')!.built.quantities.map(q => q.value);
  expect(found()).toEqual([1, 0]);
  edit(store, el('w2', [0, 1000], [3000, 1000]), p('p2', { links: { to: { el: 'p1' } } }));
  expect(found()).toEqual([2, 1]);
  const count = runs;
  edit(store, el('w3', [0, 9000], [3000, 9000]));
  derive.of('p1');
  expect(runs).toBe(count);
  edit(store, p('p3', { set: { asks: 'p4' } }), p('p4', { set: { asks: 'p3' } }), el('w5', [0, 12000], [3000, 12000], {}, { type: 'c-gone' }));
  expect(derive.issues().map(i => i.code).sort()).toEqual(['circle', 'type-missing']);
});

test('a module that fails gives a placeholder and is switched off after three times', () => {
  const bad: ModuleSpec = { ...wall, kind: 'bad', joins: undefined, place: () => { throw new Error('oops'); } };
  const as = (id: string, k: string): ElementRecord => ({ ...el(id, [0, 0], [1000, 0]), k });
  const { host, derive } = openWith([wall, bad], el('w1', [0, 0], [3000, 0]), as('b1', 'bad'), as('b2', 'bad'), as('b3', 'bad'), as('q1', 'unknown'));
  expect(derive.of('w1')!.plans[0]!.items.length).toBeGreaterThan(3);
  expect(derive.of('b1')!.plans[0]!.items[0]).toMatchObject({ t: 'line', pen: 'placeholder' });
  expect(derive.of('q1')!.built.issues[0]!.code).toBe('module-missing');
  expect(derive.issues().filter(i => i.code === 'module-failed').length).toBe(3);
  expect(host.off.has('bad')).toBe(true);
  expect(findModules().some(m => m.kind === 'wall')).toBe(true);
});
