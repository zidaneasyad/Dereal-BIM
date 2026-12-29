import { describe, expect, test } from 'vitest';
import type { ArgValue, Id, PathShape, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const tryRun = (cmd: string, args: { [k: string]: ArgValue }) => commands.run([{ cmd, args }], { by: 'user' });
  const q = (id: Id, key: string) => derive.of(id)?.built.quantities.find(x => x.key === key)?.value;
  const text = () => format.write(store.project).split('\n').slice(1).join('\n');
  return { host, store, derive, commands, run, tryRun, q, text };
}

describe('railing styles, post spacing, slopes, curves, and performance', () => {
  test('all five styles build solids, quantities, and respect curved and sloped paths', () => {
    const { run, derive, q } = open();
    for (const style of ['balcony', 'glass', 'bars', 'fence', 'panel']) {
      const id = run('railing.draw', { path: [[0, 0], [3000, 0]], set: { style } }).created[0]!.id;
      const d = derive.of(id)!;
      expect(d.built.offers.volume!.length).toBeGreaterThan(0);
      expect(q(id, 'length')).toBe(3000);
      expect(q(id, 'posts')).toBeGreaterThanOrEqual(2);
      expect(q(id, 'infillArea')).toBeGreaterThan(0);
    }

    const curved = run('railing.draw', { path: [[0, 0], [3000, 0]], turns: [60], set: { style: 'glass' } }).created[0]!.id;
    expect(derive.of(curved)!.built.offers.volume!.length).toBeGreaterThan(0);
    expect(q(curved, 'length')).toBeGreaterThan(3000);

    const sloped = run('railing.draw', { path: [[0, 0], [3000, 0]], heights: [0, 1000], set: { style: 'bars' } }).created[0]!.id;
    const pz = derive.of(sloped)!.placed.z;
    expect(pz[0]).toBe(0);
    expect(pz[1]).toBe(2000);
    expect(derive.of(sloped)!.built.offers.volume!.some(s => s.solid === 'prism' && !!s.top)).toBe(true);
  });

  test('posts divide each segment evenly, always sit at ends/corners, and railing.post edits them', () => {
    const { run, store, q, text } = open();
    // Two 2500 mm segments with postSpacing 1000 => 3 bays each => 7 posts total (ends + corner + 2 inner each).
    const id = run('railing.draw', { path: [[0, 0], [2500, 0], [2500, 2500]], set: { style: 'balcony', postSpacing: 1000 } }).created[0]!.id;
    expect(q(id, 'posts')).toBe(7);

    const before = text();
    run('railing.post', { el: id, do: 'add', at: 400 });
    expect(q(id, 'posts')).toBe(8);
    store.undo();
    expect(text()).toBe(before);

    run('railing.post', { el: id, do: 'remove', at: 833 });
    expect(q(id, 'posts')).toBe(6);
    run('railing.post', { el: id, do: 'move', at: 1667, to: 1800 });
    expect(q(id, 'posts')).toBe(6);
  });

  test('a 20 m garden fence builds in under 60 ms', () => {
    const { run, derive, q } = open();
    const t0 = performance.now();
    const id = run('railing.draw', { path: [[0, 0], [20000, 0]], set: { style: 'fence' } }).created[0]!.id;
    const d = derive.of(id)!;
    const dt = performance.now() - t0;
    expect(d.built.offers.volume!.length).toBeGreaterThan(20);
    expect(q(id, 'length')).toBe(20000);
    expect(dt).toBeLessThan(60);
  });
});

describe('gates, host compatibility, plan detail, and shared editing', () => {
  test('gate opens the railing, puts posts at both sides, supports single/double/sliding, and enforces host types', () => {
    const { run, tryRun, derive, store, q } = open();
    const wall = run('wall.draw', { path: [[0, 5000], [4000, 5000]] }).created[0]!.id;
    const rl = run('railing.draw', { path: [[0, 0], [4000, 0], [4000, 3000]], set: { style: 'fence' } }).created[0]!.id;

    // Gate refuses a wall; door and window refuse a railing.
    expect(tryRun('gate.place', { host: wall, at: [2000, 5000] }).ok).toBe(false);
    expect(tryRun('door.place', { host: rl, at: [2000, 0] }).ok).toBe(false);
    expect(tryRun('window.place', { host: rl, at: [2000, 0] }).ok).toBe(false);

    // Door still works on the wall.
    const dr = tryRun('door.place', { host: wall, at: [2000, 5000] });
    expect(dr.ok).toBe(true);

    // Gate in the first leg of a multi-segment fence opens the fence and reduces net length by its width (1000).
    const beforePosts = q(rl, 'posts') as number;
    const g = run('gate.place', { host: rl, at: [2000, 0], set: { width: 1000, leaf: 'single' } }).created[0]!.id;
    expect(derive.of(g)!.placed.hole!.fits).toBe(true);
    expect(q(rl, 'length')).toBe(6000);
    expect(q(rl, 'posts')).toBeGreaterThanOrEqual(beforePosts);

    run('gate.flip', { els: [g] });
    expect(store.element(g)!.set?.side).toBe('left');
    run('gate.hinge', { els: [g] });
    expect(store.element(g)!.set?.hinge).toBe('end');

    // Double and sliding leaves both build solids.
    run('edit.settings', { els: [g], set: { leaf: 'double' } });
    expect(derive.of(g)!.built.offers.volume!.length).toBe(2);
    run('edit.settings', { els: [g], set: { leaf: 'sliding' } });
    expect(derive.of(g)!.built.offers.volume!.length).toBe(1);

    // Plan outputs: double rail lines at fine, single rail line at merged, swing arc on gate, dashed above cut.
    run('edit.settings', { els: [g], set: { leaf: 'single' } });
    const rlItems = derive.of(rl)!.plans.flatMap(p => p.items);
    expect(rlItems.some(i => i.t === 'line' && i.when === 'fine')).toBe(true);
    expect(rlItems.some(i => i.t === 'line' && i.when === 'merged')).toBe(true);
    expect(rlItems.some(i => i.t === 'fill')).toBe(true);
    const gItems = derive.of(g)!.plans.flatMap(p => p.items);
    expect(gItems.some(i => i.t === 'line' && i.pen === 'below' && i.pieces.some(pc => Math.abs(pc.turn) > 1))).toBe(true);

    const high = run('railing.draw', { path: [[0, -2000], [2000, -2000]], set: { baseOffset: 1500 } }).created[0]!.id;
    expect(derive.of(high)!.plans.flatMap(p => p.items).some(i => i.t === 'line' && i.pen === 'above')).toBe(true);
  });

  test('shared editing moves, copies, rotates, mirrors, stretches node/side, adds/removes node, splits, offsets, groups, and undoes', () => {
    const { run, store, derive, text } = open();
    const r1 = run('railing.draw', { path: [[0, 0], [4000, 0]], set: { style: 'fence' } }).created[0]!.id;
    const r2 = run('railing.draw', { path: [[4000, 0], [4000, 3000]], set: { style: 'fence' } }).created[0]!.id;
    const g = run('gate.place', { host: r1, at: [2000, 0], set: { width: 1000 } }).created[0]!.id;
    const gBefore = derive.of(g)!.placed.box[0];

    // Move corner node shared by r1 & r2: both legs and gate follow.
    run('edit.stretch', { part: `${r1}:end.end`, to: [5000, 0] });
    expect((store.element(r1)!.shape as PathShape).pts[1]).toEqual([5000, 0]);
    expect((store.element(r2)!.shape as PathShape).pts[0]).toEqual([5000, 0]);
    expect(derive.of(g)!.placed.hole!.fits).toBe(true);
    expect(derive.of(g)!.placed.box[0]).not.toBe(gBefore);

    // Move, copy, rotate, mirror, stretch side, offset, group/ungroup, add/remove corner, split, delete + undo.
    const snap = text();
    run('edit.move', { els: [r1, r2], by: [200, 300] });
    expect((store.element(r1)!.shape as PathShape).pts[0]).toEqual([200, 300]);
    store.undo();
    expect(text()).toBe(snap);

    const copy = run('edit.move', { els: [r2], by: [1000, 0], keep: true }).created[0]!.id;
    run('edit.rotate', { els: [copy], centre: [0, 0], angle: 90 });
    run('edit.mirror', { els: [copy], a: [0, 0], b: [0, 1000] });
    run('edit.stretch', { part: `${r2}:edge.0`, to: [6000, 1500] });
    run('edit.offset', { part: r1, distance: 500, side: 'left' });
    run('group.make', { els: [r1, r2] });
    run('group.release', { els: [r1] });

    run('edit.addCorner', { part: `${copy}:edge.0`, at: [0, 5500] as Pt });
    expect((store.element(copy)!.shape as PathShape).pts.length).toBe(3);
    run('edit.removeCorner', { part: `${copy}:corner.1` });
    expect((store.element(copy)!.shape as PathShape).pts.length).toBe(2);

    const split = run('edit.split', { els: [r1], at: [1000, 0] });
    expect(split.created.length).toBe(1);
    expect(derive.of(g)!.placed.hole!.fits).toBe(true);

    run('edit.delete', { els: [copy] });
    expect(store.element(copy)).toBeUndefined();
    store.undo();
    expect(store.element(copy)).toBeDefined();
  });
});
