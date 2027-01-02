import { describe, expect, test } from 'vitest';
import type { ArgValue, Id, PathShape, Solid } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const q = (id: Id, key: string) => derive.of(id)!.built.quantities.find(x => x.key === key)?.value ?? 0;
  return { store, derive, run, q, shape: (id: Id) => store.element(id)!.shape as PathShape };
}

describe('T62.2 and 3: stair', () => {
  test('a curved stair has its going on the walking line, ends where the line ends, and goes the same way back', () => {
    const m = open(), id = m.run('stair.draw', { path: [[3200, 0], [0, 3200]], turns: [90] }).created[0]!.id, long = 3200 * Math.PI / 2;
    const n = m.q(id, 'risers'), T = m.q(id, 'tread');
    expect((n - 1) * T).toBeCloseTo(long, 1);
    expect(T).toBeGreaterThanOrEqual(250);
    expect(m.shape(id).pts).toEqual([[3200, 0], [0, 3200]]);
    // Steps between radius 2700 and 3700, and the slab under them: the same as a straight one of this length.
    const straight = m.run('stair.draw', { path: [[9000, 0], [9000 + long, 0]] }).created[0]!.id;
    expect(m.q(id, 'volume') / m.q(straight, 'volume')).toBeCloseTo(1, 1);
    const b = m.derive.of(id)!.placed.box;
    expect([b[2], b[3]].map(Math.round)).toEqual([3700, 3700]);
    m.run('stair.flip', { els: [id] });
    expect(m.q(id, 'risers')).toBe(n);
    expect(m.derive.of(id)!.built.issues).toEqual([]);
    // Too short a line grows along its own curve.
    const short = m.run('stair.draw', { path: [[3000, 0], [0, 3000]], turns: [90] }).created[0]!.id, now = m.shape(short), k = (m.q(short, 'risers') - 1) * m.q(short, 'tread');
    expect(now.turns![0]! * Math.PI / 180 * 3000).toBeCloseTo(k, 0);
    expect(Math.hypot(...now.pts[1]!)).toBeCloseTo(3000, 0);
  });
  test('straight, then round without a corner: no landing; a side can be curved and made straight again', () => {
    const m = open(), id = m.run('stair.draw', { path: [[0, 0], [2000, 0], [4000, 2000]], turns: [0, 90] }).created[0]!.id, all = (m.derive.of(id)!.built.offers.volume as Solid[]).length;
    expect(m.q(id, 'risers') - 1).toBe(Math.round((2000 + 1000 * Math.PI) / m.q(id, 'tread')));
    expect(all).toBeGreaterThan(10);
    const s = m.run('stair.draw', { path: [[0, 9000], [5000, 9000]] }).created[0]!.id, before = m.q(s, 'volume');
    m.run('edit.curveEdge', { part: `${s}:ref`, turn: 60 });
    expect(m.shape(s).turns).toEqual([60]);
    m.run('edit.curveEdge', { part: `${s}:ref`, turn: 0 });
    expect(m.q(s, 'volume')).toBeCloseTo(before, 6);
  });
  test('the material of the steps is the one chosen, and the plan is plain until asked', () => {
    const m = open(), id = m.run('stair.draw', { path: [[0, 0], [5000, 0]], set: { material: 'm-kayu' } }).created[0]!.id, d = m.derive.of(id)!;
    expect(new Set((d.built.offers.volume as Solid[]).map(s => s.mat))).toEqual(new Set(['m-kayu']));
    const fills = d.plans.flatMap(c => c.items).filter(i => i.t === 'fill' && i.fill === 'surface');
    expect(fills.length).toBeGreaterThan(0);
    expect(fills.every(i => i.t === 'fill' && i.hatch === 'none')).toBe(true);
  });
});
