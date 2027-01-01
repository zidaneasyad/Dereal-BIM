import { describe, expect, it } from 'vitest';
import type { PathShape, Prism } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { region } from '../src/core/geo/region';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import slab from '../src/modules/slab';
import stair from '../src/modules/stair';

const modules = new Map([stair, slab].map(m => [m.kind, m]));
function open() {
  const host = createHost([...modules.values()]);
  const store = createStore(emptyProject('t'), k => modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, a: object) => {
    const r = commands.run([{ cmd, args: a as never }], { by: 'user' });
    if (!r.ok) throw new Error(r.say);
    return r;
  };
  const made = (path: number[][], set = {}) => run('stair.draw', { path, set: { fit: 'keep tread', share: 'shared', ...set } }).created[0]!.id;
  const value = (id: string, key: string) => derive.of(id)!.built.quantities.find(q => q.key === key)!.value;
  const pts = (id: string) => (store.element(id)!.shape as PathShape).pts;
  const solids = (id: string) => derive.of(id)!.built.offers.volume as unknown as Prism[];
  return { store, derive, run, made, value, pts, solids };
}
const U = [[0, 0], [3500, 0], [3500, 1100], [0, 1100]];
/** Highest and lowest point of the body at a place. */
function heights(solids: readonly Prism[], x: number, y: number) {
  const here = solids.filter(s => region.contains(s.region, [x, y]));
  const at = (p: Prism['top'], flat: number) => p ? p.z + p.rise[0] * (x - p.at[0]) + p.rise[1] * (y - p.at[1]) : flat;
  return here.map(s => [at(s.bottom, s.z[0]), at(s.top, s.z[1])] as const).sort((a, b) => a[0] - b[0]);
}

describe('stair', () => {
  it('straight: risers from the height, the end where the steps end, flip and mirror climb the right way', () => {
    const m = open(), id = m.made([[0, 0], [3000, 0]]);
    expect([m.value(id, 'risers'), m.value(id, 'riser'), m.pts(id)[1]]).toEqual([20, 175, [5320, 0]]);
    m.run('edit.settings', { els: [id], set: { height: 3700 } });
    expect(m.value(id, 'risers')).toBe(21);
    m.run('stair.flip', { els: [id] });
    expect(m.derive.of(id)!.placed.offers.axis!.pieces[0]!.a).toEqual([5600, 0]);
    m.run('edit.mirror', { els: [id], a: [0, 1000], b: [1000, 1000] });
    expect(m.derive.of(id)!.placed.offers.axis!.pieces[0]!.a).toEqual([5600, 2000]);
  });
  it('U: treads stay 280 and the landing takes the difference; fit to length changes the tread', () => {
    const m = open(), id = m.made(U), box = () => m.derive.of(id)!.placed.box;
    expect(m.value(id, 'tread')).toBe(280);
    expect(box()).toEqual([0, -500, 4000, 1600]);
    const landing = m.solids(id).find(s => s.z[1] === 1750 && s.z[0] === 1600)!;
    expect(landing.region[0]!.map(p => p.a[0]).sort((a, b) => a - b)[0]).toBe(2520);
    m.run('stair.fit', { els: [id], on: true });
    expect(m.value(id, 'tread')).toBeCloseTo(3000 / 9, 6);
  });
  it('plan: solid below the break, dashed above it', () => {
    const m = open(), id = m.made([[0, 0], [3000, 0]]), lines = m.derive.of(id)!.plans[0]!.items.filter(i => i.t === 'line');
    const across = (pen: string, x: number) => lines.some(i => i.pen === pen && i.pieces.some(p => Math.abs(p.a[0] - x) < 0.1 && Math.abs(p.b[0] - x) < 0.1 && Math.abs(p.a[1] - p.b[1]) > 900));
    expect([across('skin', 560), across('above', 560), across('skin', 4480), across('above', 4480)]).toEqual([true, false, false, true]);
  });
  it('the body has no gaps or overlaps, with finish and winders too, and the floor above opens', () => {
    const m = open();
    for (const [path, set] of [[[[0, 0], [3000, 0]], {}], [U, {}], [U, { finish: 30 }], [[[0, 0], [3000, 0], [3000, 3000]], { turn: 'winders' }], [U, { turn: 'winders', finish: 30 }]] as const) {
      const id = m.made(path as unknown as number[][], set), all = m.solids(id), l = m.derive.of(id)!.placed;
      const line = l.offers.axis!.pieces;
      for (const p of line) for (let f = 0.013; f < 1; f += 0.037) {
        const x = p.a[0] + (p.b[0] - p.a[0]) * f + 7, y = p.a[1] + (p.b[1] - p.a[1]) * f + 11, stack = heights(all, x, y);
        expect(stack.length).toBeGreaterThan(0);
        stack.forEach(([low], i) => i && expect(low).toBeCloseTo(stack[i - 1]![1], 3));
      }
      m.run('edit.delete', { els: [id] });
    }
    const floor = m.run('slab.draw', { path: [[-1000, -1000], [7000, -1000], [7000, 3000], [-1000, 3000]], set: { level: 3500 } }).created[0]!.id, whole = m.value(floor, 'area'), id = m.made([[0, 0], [3000, 0]]);
    // Bottom of the floor 3340: open from the 8th tread (1400 + 2000) to the last riser.
    expect(whole - m.value(floor, 'area')).toBeCloseTo(12 * 0.28, 6);
    expect(m.derive.issues()).toEqual([]);
    // 19 half steps on a 150 waist that stands level on the floor and runs on under the one above.
    const deep = 150 * Math.hypot(1, 175 / 280), foot = 280 * deep - 140 * 175 + 140 * (deep - 175), head = (low: number) => (175 + deep - low) ** 2 * 280 / 175 / 2;
    for (const low of [100, 160, 200]) {
      m.run('edit.settings', { els: [floor], set: { thickness: low } });
      expect(m.value(id, 'volume')).toBeCloseTo((19 * 280 * 175 / 2 + 5320 * deep - foot + head(low)) / 1e6, 6);
      expect([heights(m.solids(id), 5340, 0).at(-1)![1], heights(m.solids(floor), 5340, 0)]).toEqual([3500 - low, [[3500 - low, 3500]]]);
    }
    expect(m.solids(id).every(s => s.region[0]!.every(p => Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) > 20))).toBe(true);
    m.run('edit.settings', { els: [id], set: { opensFloor: false } });
    expect(m.value(floor, 'area')).toBe(whole);
    expect(m.derive.issues().map(i => i.code)).toEqual(['stair:headroom']);
  });
  it('undo gives the same text', () => {
    const m = open(), id = m.made(U), before = format.write(m.store.project);
    m.run('edit.stretch', { part: `${id}:corner.1`, to: [5000, 0] });
    m.store.undo();
    expect(format.write(m.store.project).split('\n').slice(1)).toEqual(before.split('\n').slice(1));
  });
});
