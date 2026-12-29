import { describe, expect, it } from 'vitest';
import type { PathShape, Prism } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import beam from '../src/modules/beam';
import column from '../src/modules/column';

const modules = new Map([beam, column].map(m => [m.kind, m]));
function open() {
  const host = createHost([...modules.values()]);
  const store = createStore(emptyProject('t'), k => modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, a: object) => {
    const r = commands.run([{ cmd, args: a as never }], { by: 'user' });
    if (!r.ok) throw new Error(r.say);
    return r;
  };
  const made = (a: object) => run('beam.draw', a).created[0]!.id;
  const value = (id: string, key: string) => derive.of(id)!.built.quantities.find(q => q.key === key)!.value;
  const shape = (id: string) => store.element(id)!.shape as PathShape;
  const solids = (id: string) => derive.of(id)!.built.offers.volume as unknown as Prism[];
  return { store, derive, run, made, value, shape, solids };
}
const path = [[0, 0], [4000, 0]];

describe('beam', () => {
  it('slanted: volume, true length, sloped planes; level moves it as a whole', () => {
    const m = open(), id = m.made({ path, heights: [3000, 4000] });
    expect(m.value(id, 'volume')).toBeCloseTo(0.32, 6);
    expect(m.value(id, 'length')).toBeCloseTo(Math.hypot(4000, 1000), 3);
    expect(m.solids(id)[0]!.top).toMatchObject({ z: 3000, rise: [0.25, 0] });
    expect(m.solids(id)[0]!.bottom).toMatchObject({ z: 2600 });
    expect(m.store.element(id)!.set!.level).toBe(3000);
    m.run('edit.settings', { els: [id], set: { level: 4000 } });
    expect(m.shape(id).heights).toEqual([4000, 5000]);
    m.run('beam.endLevel', { el: id, end: 'end', z: 4000 });
    expect(m.shape(id).heights).toBeUndefined();
    expect(m.store.element(id)!.set!.level).toBe(4000);
  });
  it('plan: dashed above the cut, solid below it, with its size', () => {
    const m = open(), id = m.made({ path, set: { showSize: true } });
    const items = () => m.derive.of(id)!.plans[0]!.items;
    expect(items()[0]).toMatchObject({ t: 'line', pen: 'above' });
    expect(items()[1]).toMatchObject({ t: 'text', text: 'B1 200x400' });
    m.run('edit.settings', { els: [id], set: { level: 600 } });
    expect(items()[0]).toMatchObject({ pen: 'below' });
  });
  it('I shape: three prisms with the volume of the profile', () => {
    const m = open(), id = m.made({ path, set: { profile: 'I', width: 200, height: 400, web: 8, flange: 13, material: 'm-baja' } });
    expect(m.solids(id)).toHaveLength(3);
    expect(m.value(id, 'volume')).toBeCloseTo((2 * 200 * 13 + 8 * 374) * 4000 / 1e9, 8);
  });
  it('split keeps the slope; two columns carry a beam from axis to axis; corners are mitred', () => {
    const m = open(), id = m.made({ path, heights: [3000, 4000] });
    const second = m.run('edit.split', { els: [id], at: [1000, 0] }).created[0]!.id;
    expect([m.shape(id).heights, m.shape(second).heights]).toEqual([[3000, 3250], [3250, 4000]]);
    const columns = m.run('column.place', { at: [[0, 2000], [5000, 2000]] }).created.map(c => c.id);
    expect(m.shape(m.made({ between: columns })).pts).toEqual([[0, 2000], [5000, 2000]]);
    const bent = m.made({ path: [[0, 5000], [3000, 5000], [3000, 8000]] });
    expect(m.value(bent, 'volume')).toBeCloseTo(0.48, 6);
    expect(m.derive.of(bent)!.placed.box).toEqual([0, 4900, 3100, 8000]);
  });
  it('curved and slanted: short straight pieces along the arc', () => {
    const m = open(), id = m.made({ path, turns: [90], heights: [3000, 3500] });
    const arc = 90 * Math.PI / 180 * (4000 / Math.SQRT2);
    expect(m.solids(id)).toHaveLength(12);
    expect(m.value(id, 'volume')).toBeCloseTo(0.08 * arc / 1000, 6);
    expect(m.value(id, 'length')).toBeCloseTo(Math.hypot(arc, 500), 2);
  });
  it('undo gives the same text', () => {
    const m = open();
    m.made({ path, heights: [3000, 4000] });
    const id = m.store.element('bm2')!.id, before = format.write(m.store.project);
    m.run('beam.endLevel', { el: id, end: 'start', z: 2500 });
    m.store.undo();
    expect(format.write(m.store.project).split('\n').slice(1)).toEqual(before.split('\n').slice(1));
  });
  it('rounding keeps the slope of each side, inside one beam and between two', () => {
    const m = open(), one = m.made({ path: [[0, 0], [2000, 0], [2000, 2000]], heights: [3000, 3500, 4000] });
    m.run('edit.roundCorner', { part: `${one}:corner.1`, radius: 500 });
    expect(m.shape(one).heights).toEqual([3000, 3375, 3625, 4000]);
    const a = m.made({ path: [[0, 5000], [4000, 5000]], heights: [3000, 3400] }), b = m.made({ path: [[4000, 5000], [4000, 8000]], heights: [3400, 4000] });
    const arc = m.run('edit.roundCorner', { part: `${a}:end.end`, radius: 500 }).created[0]!.id;
    expect([m.shape(a).heights, m.shape(arc).heights, m.shape(b).heights]).toEqual([[3000, 3350], [3350, 3500], [3500, 4000]]);
  });
  it('split at a corner leaves no empty piece and keeps heights of 0', () => {
    const m = open(), id = m.made({ path: [[0, 0], [2000, 0], [4000, 0]], heights: [1000, 0, 0] });
    const second = m.run('edit.split', { els: [id], at: [2000, 0] }).created[0]!.id;
    expect([m.shape(id).pts, m.shape(second).pts]).toEqual([[[0, 0], [2000, 0]], [[2000, 0], [4000, 0]]]);
    expect([m.shape(id).heights, m.shape(second).heights]).toEqual([[1000, 0], [0, 0]]);
  });
  it('a column on an upper story is cut by the plan like on the ground', () => {
    const m = open(), tx = m.store.begin('story', 'user');
    tx.put({ k: 'story', id: 's2', name: 'Lantai 2', level: 3500, height: 3500 });
    m.store.commit(tx);
    const id = m.run('column.place', { at: [[0, 0]], story: 's2' }).created[0]!.id;
    expect(m.derive.of(id)!.plans[0]!.items[0]!.t).toBe('fill');
  });
});
