import { describe, expect, test } from 'vitest';
import { createAiTools } from '../src/ai/tools';
import { loadAbouts } from '../src/ai/guide';
import { band } from '../src/core/geo/band';
import { aiCore, allModules, openHeadless } from '../src/headless';

const open = () => {
  const r = openHeadless(null, allModules());
  if (!r.ok) throw new Error(r.reason);
  return r.model;
};

describe('about.ts completeness and guide index', () => {
  test('every module has complete about.ts and index is under 60 lines', async () => {
    const m = open(), abouts = loadAbouts();
    for (const [kind, spec] of m.host.modules) {
      const ab = abouts.get(kind);
      expect(ab, `missing about.ts for ${kind}`).toBeDefined();
      expect(ab!.title.length).toBeGreaterThan(0);
      expect(ab!.summary.length).toBeGreaterThan(0);
      for (const s of spec.settings) {
        expect(ab!.settings[s.key], `${kind} missing setting doc: ${s.key}`).toBeDefined();
      }
      for (const c of spec.commands) {
        const doc = ab!.commands[c.name];
        expect(doc, `${kind} missing command doc: ${c.name}`).toBeDefined();
        for (const a of c.args) {
          expect(doc!.args[a.name], `${c.name} missing arg doc: ${a.name}`).toBeDefined();
        }
        expect(doc!.example.cmd).toBe(c.name);
      }
    }
    const index = await m.ai.describe({});
    expect(index.split('\n').length).toBeLessThan(60);
    expect(await m.ai.describe({ topic: 'wall' })).toContain('refLine');
    expect(await m.ai.describe({ topic: 'where' })).toContain('between');
    expect(await m.ai.describe({ topic: 'library' })).toContain('c-ringan-100');
  });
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

describe('AI safety, look, and find edge cases', () => {
  test('enforces only-by-user, changed-meanwhile, user-is-editing, look text/svg, and empty find note', async () => {
    const m = open();
    const noAi = await m.ai.run({ calls: [{ cmd: 'file.restore', args: { keep: 'mine' } }] });
    expect(noAi.ok).toBe(false);
    if (!noAi.ok) expect(noAi.refused).toBe('only-by-user');

    const empty = m.ai.find({ where: { find: { kind: 'column' } } });
    expect(empty.ok).toBe(true);
    if (empty.ok) { expect(empty.total).toBe(0); expect(empty.note).toBeTruthy(); }

    const u = m.commands.run([{ cmd: 'wall.draw', args: { path: [[0, 0], [2000, 0]] } }], { by: 'user' });
    expect(u.ok).toBe(true);
    if (!u.ok) return;
    const wid = u.created[0]!.id;
    const badUndo = m.ai.undo({ rev: m.store.rev });
    expect(badUndo.ok).toBe(false);

    const busyAi = createAiTools({ store: m.store, derive: m.derive, host: m.host, commands: m.commands, core: aiCore, editingIds: () => [wid] });
    const blocked = await busyAi.run({ calls: [{ cmd: 'edit.move', args: { els: wid, by: [100, 0] } }] });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.refused).toBe('user-is-editing');

    const stale = await m.ai.run({ basedOn: 0, calls: [{ cmd: 'edit.move', args: { els: wid, by: [100, 0] } }] });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.refused).toBe('changed-meanwhile');

    const txt = await m.ai.look({ as: 'text' });
    expect('text' in txt).toBe(true);
    if ('text' in txt) expect(txt.text.split('\n')).toHaveLength(2);
    const pic = await m.ai.look({ as: 'picture' });
    expect('mime' in pic).toBe(true);
    if ('mime' in pic) { expect(pic.mime).toBe('image/svg+xml'); expect(pic.data).toContain(`data-id="${wid}"`); }
  });

  test('T2 round 2: numeric filters, unknown filter refusal, direct find form, describe lookup, arg hints, curve metrics, and CLI undo', async () => {
    const m = open();
    const r = await m.ai.run({
      calls: [
        { cmd: 'wall.draw', args: { path: [[0, 0], [3000, 0]], type: 'c-ringan-100', set: { height: 1200 } } },
        { cmd: 'wall.draw', args: { path: [[0, 2000], [3000, 2000]], type: 'c-ringan-100', set: { height: 3000 } } },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const w2 = r.created[0]!.id;
    await m.ai.run({ calls: [{ cmd: 'edit.settings', args: { els: w2, label: 'W-020' } }] });

    // Point 1: numeric operators lt/gt/min/max work; unknown filter key/operator refuses instead of returning 0.
    const lt = m.ai.find({ where: { find: { kind: 'wall', set: { height: { lt: 2000 } } } } });
    expect(lt.ok && lt.total === 1 && lt.items[0]!.id === w2).toBe(true);
    const badOp = m.ai.find({ where: { find: { kind: 'wall', set: { height: { below: 2000 } } } } } as never);
    expect(badOp.ok).toBe(false);
    if (!badOp.ok) { expect(badOp.refused).toBe('bad-argument'); expect(badOp.say).toContain('lt, gt, min, max'); }
    const badKey = m.ai.find({ where: { find: { bogus: 1 } } } as never);
    expect(badKey.ok).toBe(false);
    if (!badKey.ok) { expect(badKey.refused).toBe('bad-argument'); expect(badKey.say).toContain('kind'); }

    // Point 3: direct filter form { kind: 'wall' } works; empty query never prints "undefined".
    const direct = m.ai.find({ kind: 'wall' } as never);
    expect(direct.ok && direct.total === 2).toBe(true);
    if (direct.ok) { expect(direct.items[0]!.short).toContain('3000 mm long'); expect(direct.items[0]!.short).toContain('t=130 mm'); }
    const empty = m.ai.find({} as never);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.say).not.toContain('undefined');

    // Point 4: describe finds element by label/id and command by short name.
    const elDoc = await m.ai.describe({ topic: 'W-020' });
    expect(elDoc).toContain(w2);
    expect(elDoc).toContain('parts=[');
    expect(elDoc).toContain('height=1200mm');
    const cmdDoc = await m.ai.describe({ topic: 'curveEdge' });
    expect(cmdDoc).toContain('edit.curveEdge');
    expect(cmdDoc).toContain('part');

    // Point 2 & Point 8: plaster/composite guide and look ~20 KB warning.
    expect(await m.ai.describe({ topic: 'plaster' })).toContain('library.composite');
    expect(await m.ai.describe({ topic: 'look' })).toContain('20 KB');

    // Point 5: wrong arg name names the right argument with example.
    const badArg = await m.ai.run({ calls: [{ cmd: 'edit.curveEdge', args: { el: w2, rise: -300 } }] });
    expect(badArg.ok).toBe(false);
    if (!badArg.ok) { expect(badArg.say).toContain('"part"'); expect(badArg.say).toContain('W-002:middle'); }

    // Point 7: edit.curveEdge reports radius and rise in note.
    const curved = await m.ai.run({ calls: [{ cmd: 'edit.curveEdge', args: { part: `${w2}:edge.0`, rise: -300 } }] });
    expect(curved.ok).toBe(true);
    if (curved.ok) { expect(curved.note).toContain('radius='); expect(curved.note).toContain('rise=-300'); }

    // Point 6: single-shot CLI mode explains why undo cannot run and mentions dry.
    const cli = openHeadless(null, allModules(), { singleShot: true });
    expect(cli.ok).toBe(true);
    if (cli.ok) {
      const cu = cli.model.ai.undo({ rev: cli.model.store.rev });
      expect(cu.ok).toBe(false);
      if (!cu.ok) { expect(cu.say).toContain('starts fresh'); expect(cu.say).toContain('dry'); }
    }
  });
});
