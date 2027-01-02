import { describe, expect, test } from 'vitest';
import type { ModuleAbout, ModuleSpec } from '../src/contracts';
import { loadAbouts } from '../src/ai/guide';
import { model } from '../src/core/command/list';
import { band } from '../src/core/geo/band';
import { findModules } from '../src/core/module/find';
import { openHeadless } from '../src/headless';

const open = (...more: Parameters<typeof openHeadless> extends [unknown, ...infer R] ? R : never) => {
  const r = openHeadless(null, ...more);
  if (!r.ok) throw new Error(r.reason);
  return r.model;
};

test('every element explains itself to an AI, in about.ts in its own folder', () => {
  const abouts = loadAbouts(), missing = findModules().flatMap((m) => {
    const a = abouts.get(m.kind);
    if (!a) return [`${m.kind} has no about.ts. Write modules/${m.kind}/about.ts, so an AI knows what it is for and how to use it.`];
    return [
      ...m.settings.filter((s) => !a.settings[s.key]).map((s) => `${m.kind}: the setting ${s.key} is not explained in about.ts.`),
      ...m.commands.flatMap((c) => (!a.commands[c.name] ? [`${m.kind}: the command ${c.name} is not explained in about.ts.`] : [
        ...c.args.filter((x) => !a.commands[c.name]!.args[x.name]).map((x) => `${c.name}: ${x.name} is not explained in about.ts.`),
        ...Object.keys(a.commands[c.name]!.example.args).filter((k) => !c.args.some((x) => x.name === k)).map((k) => `${c.name}: its example uses ${k}, which it doesn't take.`),
      ])),
    ];
  });
  expect(missing).toEqual([]);
});

test('a tool made later is found, explained and used without a change to the link', async () => {
  const spec: ModuleSpec = { ...findModules().find((m) => m.kind === 'column')!, kind: 'totem', name: 'Totem', idPrefix: 'tt', tools: [], commands: [model('totem.raise', 'at:point', (tx, a) => { tx.add({ k: 'totem', id: tx.newId('tt'), story: 's1', shape: { base: 'point', at: a.at } } as never); })] };
  const about: ModuleAbout = { title: 'Totem', summary: 'Something nobody made yet.', settings: {}, parts: {}, commands: { 'totem.raise': { does: 'Raises one.', args: { at: 'Where.' }, example: { cmd: 'totem.raise', args: { at: [0, 0] } } } } };
  const m = open([...findModules(), spec], new Map([...loadAbouts(), ['totem', about]]));
  expect(await m.ai.describe({})).toContain('totem: Totem; totem.raise');
  expect(await m.ai.describe({ topic: 'totem' })).toContain('Something nobody made yet.');
  expect((await m.ai.run({ calls: [{ cmd: 'totem.raise', args: { at: [500, 0] } }] })).ok).toBe(true);
  expect(m.ai.find({ kind: 'totem' } as never)).toMatchObject({ ok: true, total: 1 });
  expect(m.ai.find({ kind: 'totem', fields: ['kind', 'nonsense'] } as never)).toMatchObject({ note: expect.stringContaining('nonsense') });
  expect((await m.ai.describe({})).split('\n').length).toBeLessThan(61);
});

describe('section 14 acceptance tasks 1 to 10', () => {
  test('tasks 1 to 8: room, partition, type change, stretch, find, curve, global composite edit, undo', async () => {
    const m = open();

    // Task 1: room clear inside 4000 x 3000, c-ringan-100 (130 mm) -> outer 4260 x 3260 clockwise.
    const t1 = await m.ai.run({
      calls: [{ cmd: 'wall.draw', args: { path: [[0, 0], [0, 3260], [4260, 3260], [4260, 0]], close: true, type: 'c-ringan-100', set: { role: 'exterior' } } }],
    });
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.created).toHaveLength(4);
    expect(m.ai.check({}).issues).toHaveLength(0);
    const [w1, w2, w3, w4] = t1.created.map(x => x.id);
    const x1 = m.derive.of(w1!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    const x3 = m.derive.of(w3!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    expect(Math.round(x3 - x1)).toBe(4000);
    const y4 = m.derive.of(w4!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[1];
    const y2 = m.derive.of(w2!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[1];
    expect(Math.round(y2 - y4)).toBe(3000);

    // Task 2: partition so left part is 2500 clear (inner face 130 + 2500 = 2630 -> centre 2695).
    const t2 = await m.ai.run({
      calls: [{ cmd: 'wall.draw', args: { path: [[2695, 3260], [2695, 0]], type: 'c-ringan-100', set: { refLine: 'centre' } } }],
    });
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    const w5 = t2.created[0]!.id;
    const w5Left = m.derive.of(w5)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    expect(Math.round(w5Left - x1)).toBe(2500);

    // Task 3: make partition bata merah -> only type changed.
    const t3 = await m.ai.run({ calls: [{ cmd: 'edit.settings', args: { els: w5, type: 'c-merah' } }] });
    expect(t3.ok).toBe(true);
    if (!t3.ok) return;
    expect(t3.changed).toHaveLength(1);
    expect(t3.changed[0]!.fields.map(f => f[0])).toEqual(['type']);

    // Task 4: move right wall 500 out; keep room closed -> clear 4500, neighbours in followed.
    const t4 = await m.ai.run({ calls: [{ cmd: 'edit.stretch', args: { part: `${w3}:middle`, to: { at: `${w3}:middle`, plus: [500, 0] } } }] });
    expect(t4.ok).toBe(true);
    if (!t4.ok) return;
    expect(t4.followed.length).toBeGreaterThanOrEqual(2);
    const x3b = m.derive.of(w3!)!.built.offers.faces!.find(f => f.part === 'face.in')!.line.a[0];
    expect(Math.round(x3b - x1)).toBe(4500);
    expect(m.ai.check({}).issues).toHaveLength(0);

    // Task 5: find walls lower than 2000 (add one low wall first, verify find makes no change).
    await m.ai.run({ calls: [{ cmd: 'wall.draw', args: { path: [[1000, 1000], [1800, 1000]], set: { height: 1200, refLine: 'centre' } } }] });
    const revBefore5 = m.store.rev;
    const found = m.ai.find({ where: { find: { kind: 'wall', set: { height: 1200 } } }, fields: ['height'] });
    expect(found.ok).toBe(true);
    if (found.ok) { expect(found.total).toBe(1); expect(found.items[0]!.fields!.height).toBe(1200); }
    expect(m.store.rev).toBe(revBefore5);

    // Task 6: curve top wall 300 outward (left of w2 going east) and confirm turn agrees with radius.
    const t6 = await m.ai.run({ calls: [{ cmd: 'edit.curveEdge', args: { part: `${w2}:edge.0`, rise: 300 } }] });
    expect(t6.ok).toBe(true);
    const f6 = m.ai.find({ where: w2!, fields: ['turn', 'radius', 'length'] });
    expect(f6.ok).toBe(true);
    if (f6.ok) {
      const sh = m.store.element(w2!)!.shape as { pts: readonly (readonly [number, number])[]; turns?: readonly number[] };
      const p = { a: sh.pts[0]!, b: sh.pts[1]!, turn: sh.turns![0]! };
      expect(f6.items[0]!.fields!.radius).toBeCloseTo(Math.round(band.radius(p)! * 10) / 10, 1);
    }

    // Task 7: change c-ringan-100 to 20 mm plaster everywhere (dry run first, then real run = 1 undo step).
    const before7 = m.toText();
    const skins = [{ mat: 'm-plester', t: 20, role: 'finish' }, { mat: 'm-ringan', t: 100, role: 'core' }, { mat: 'm-plester', t: 20, role: 'finish' }];
    const dry7 = await m.ai.run({ dry: true, calls: [{ cmd: 'library.composite', args: { do: 'edit', item: 'c-ringan-100', values: { skins } } }] });
    expect(dry7.ok).toBe(true);
    expect(m.toText()).toBe(before7);
    const real7 = await m.ai.run({ calls: [{ cmd: 'library.composite', args: { do: 'edit', item: 'c-ringan-100', values: { skins } } }] });
    expect(real7.ok).toBe(true);
    if (!real7.ok) return;
    expect(m.toText()).not.toBe(before7);

    // Task 8: undo what AI did last -> file text equals text before.
    const t8 = m.ai.undo({ rev: real7.rev });
    expect(t8.ok).toBe(true);
    expect(m.toText()).toBe(before7);
  });

  test('tasks 9 and 10: door between Dapur and KM opening into KM with hinge near axis 3; ambiguous near KM refuses', async () => {
    const m = open();
    const r = await m.ai.run({
      calls: [
        { cmd: 'wall.draw', args: { path: [[0, 0], [0, 3260], [6260, 3260], [6260, 0]], close: true, type: 'c-ringan-100' } },
        { cmd: 'wall.draw', args: { path: [[3130, 3260], [3130, 0]], type: 'c-ringan-100', set: { refLine: 'centre' } } },
        { cmd: 'grid.draw', args: { path: [[0, 3000], [6260, 3000]], name: '3' } },
        { cmd: 'zone.place', args: { at: [1500, 1500], name: 'Dapur' } },
        { cmd: 'zone.place', args: { at: [4700, 1500], name: 'KM' } },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sharedWall = r.created.filter(x => x.kind === 'wall')[4]!.id;

    // Task 9: door 800 between Dapur and KM, opening into KM, hinge near axis 3.
    const t9 = await m.ai.run({
      calls: [{
        cmd: 'door.place',
        args: { host: { between: ['Dapur', 'KM'], kind: 'wall' }, hold: 'middle', set: { width: 800, side: { toward: 'KM' }, hinge: { near: 'axis 3' } } },
      }],
    });
    expect(t9.ok).toBe(true);
    if (!t9.ok) return;
    const door = m.store.element(t9.created[0]!.id)!;
    expect((door.shape as { host: string }).host).toBe(sharedWall);
    const doorInfo = m.ai.find({ where: door.id, fields: ['side', 'hinge'] });
    expect(doorInfo.ok).toBe(true);
    if (doorInfo.ok) {
      expect(doorInfo.items[0]?.fields?.side).toBe('left');
      expect(doorInfo.items[0]?.fields?.hinge).toBe('start');
    }

    // Task 10: door in the wall next to KM (4 walls border KM) -> refuses ambiguous, draws nothing.
    const before10 = m.toText();
    const t10 = await m.ai.run({
      calls: [{ cmd: 'door.place', args: { host: { near: 'KM', kind: 'wall' }, hold: 'middle', set: { width: 800 } } }],
    });
    expect(t10.ok).toBe(false);
    if (!t10.ok) {
      expect(t10.refused).toBe('ambiguous');
      expect((t10.candidates ?? []).length).toBeGreaterThanOrEqual(3);
    }
    expect(m.toText()).toBe(before10);
  });
});

test('a glass front, a pad under a column, a plant; and only what is an AI\'s own can be taken back', async () => {
  const m = open(), r = await m.ai.run({ say: 'Front and garden', calls: [
    { cmd: 'curtainwall.draw', args: { path: [[0, 0], [6000, 0]], set: { colRule: 'number', colCount: 5 } } },
    { cmd: 'column.place', args: { at: [[3000, 4000]] } },
    { cmd: 'plant.place', args: { at: [[9000, 2000]] } },
  ] });
  expect(r).toMatchObject({ ok: true, newIssues: [] });
  const pad = await m.ai.run({ calls: [{ cmd: 'footing.place', args: { els: { find: { kind: 'column' } } } }] });
  expect(pad).toMatchObject({ ok: true, created: [{ kind: 'footing' }] });
  expect(await m.ai.run({ calls: [{ cmd: 'edit.undo', args: {} }] })).toMatchObject({ ok: false, refused: 'only-by-user' });
  m.commands.run([{ cmd: 'plant.place', args: { at: [[0, 9000]] } }], { by: 'user' });
  expect(m.ai.undo({ rev: m.store.rev })).toMatchObject({ ok: false });
  // My own hand doesn't get the pointing of an AI.
  expect(m.commands.run([{ cmd: 'edit.delete', args: { els: { find: {} } as never } }], { by: 'user' }).ok).toBe(false);
});
