import { describe, expect, it } from 'vitest';
import type { ModuleSpec, PlanItem, Pt, ResolvedElement } from '../src/contracts';
import { model } from '../src/core/command/list';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { createHost } from '../src/core/module/host';
import { piecesOf } from '../src/core/edit/transform';
import { band } from '../src/core/geo/band';
import { boxOf } from '../src/core/geo/region';
import { createStore } from '../src/core/store';
import { createSvg } from '../src/draw/svg';
import { emptyProject, styles } from '../src/library/start';
import column from '../src/modules/column';
import dimension from '../src/modules/dimension';
import fill from '../src/modules/fill';
import grid from '../src/modules/grid';
import line from '../src/modules/line';
import slab from '../src/modules/slab';
import text from '../src/modules/text';
import zone from '../src/modules/zone';

// A stand-in wall, 100 thick, without joints: its two faces and one outline drawn in the cut pen.
const faces = (el: ResolvedElement) => {
  const p = piecesOf(el.shape as unknown as { pts: Pt[] }, false)[0]!;
  return ([50, -50] as const).map((t, i) => ({ part: i ? 'face.in' : 'face.out', line: band.parallel(p, t)!, z: [0, 3500] as const, open: 'left' as const }));
};
const wall = {
  kind: 'wall', version: 1, api: 1, base: 'path', shapeRule: {}, idPrefix: 'w', labelPrefix: 'W', defaultLayer: 'l-dinding', offers: ['faces'], settings: [], tools: [],
  place: (el: ResolvedElement) => ({ box: boxOf(faces(el).map(f => f.line)), z: [0, 3500], offers: {} }),
  build: (el: ResolvedElement) => ({ offers: { faces: faces(el) }, parts: faces(el).map(f => ({ name: f.part, at: f.line })), handles: [], quantities: [], issues: [] }),
  plan: (el: ResolvedElement) => [{ t: 'line', pieces: faces(el).map(f => f.line), pen: 'cut' }],
  commands: [model('wall.draw', 'path:points', (tx, a) => tx.add({ k: 'wall', id: tx.newId('w'), story: 's1', shape: { base: 'path', pts: (a as { path: Pt[] }).path } }))],
} as unknown as ModuleSpec;

const modules = new Map([wall, grid, column, slab, zone, dimension, text, line, fill].map(m => [m.kind, m]));

function open() {
  const host = createHost([...modules.values()]);
  const store = createStore(emptyProject('t'), k => modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, a: object) => {
    const r = commands.run([{ cmd, args: a as never }], { by: 'user' });
    if (!r.ok) throw new Error(r.say);
    return r;
  };
  const made = (cmd: string, a: object) => run(cmd, a).created[0]!.id;
  const items = (id: string): readonly PlanItem[] => derive.of(id)!.plans[0]!.items;
  const words = (id: string) => items(id).flatMap(i => i.t === 'text' ? [i.text] : []);
  const value = (id: string, key: string) => derive.of(id)!.built.quantities.find(q => q.key === key)!.value;
  /** Four walls, 4000 x 3000 between their middles. */
  const room = () => ([[[0, 0], [4000, 0]], [[4000, 0], [4000, 3000]], [[4000, 3000], [0, 3000]], [[0, 3000], [0, 0]]] as Pt[][]).map(path => made('wall.draw', { path }));
  return { store, derive, run, made, items, words, value, room };
}

describe('elements', () => {
  it('grid: a set names the axes 1, 2, 3 and A, B, C', () => {
    const m = open(), r = m.run('grid.draw', { origin: [0, 0], across: '3500, 2000', up: '3000 3000' });
    const axes = r.created.map(c => m.store.element(c.id)!);
    expect(axes.map(a => a.set!.name)).toEqual(['1', '2', '3', 'A', 'B', 'C']);
    // A is the top one.
    expect((axes[3]!.shape as unknown as { pts: Pt[] }).pts[0]![1]).toBe(6000);
    m.run('grid.rename', { el: axes[1]!.id, name: '5', renumber: true });
    expect(axes.slice(0, 3).map(a => m.store.element(a.id)!.set!.name)).toEqual(['1', '5', '6']);
  });

  it('column: covers the wall lines under it, also on grid crossings', () => {
    const m = open(), w = m.made('wall.draw', { path: [[0, 0], [4000, 0]] }), k = m.made('column.place', { at: [[2000, 0]] });
    const picture = createSvg().picture(new Map([[k, m.items(k)], [w, m.items(w)]]), [0, -500, 4000, 500], styles[0]!, { scale: 50, ids: false, widthPx: 800 });
    expect(picture.lastIndexOf(`data-id="${k}"`)).toBeGreaterThan(picture.lastIndexOf(`data-id="${w}"`));
    expect(picture.slice(picture.lastIndexOf(`data-id="${k}"`))).toContain('#161617');
    const g = m.run('grid.draw', { origin: [0, 0], across: '3000', up: '3000' }).created.map(c => c.id);
    expect(m.run('column.place', { axes: g }).created).toHaveLength(4);
  });

  it('slab: area with a hole, drawn click by click', () => {
    const m = open(), id = m.made('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3000]] });
    m.run('slab.draw', { path: [[4000, 3000], [0, 3000]] });
    m.run('slab.hole', { el: id, path: [[500, 500], [1500, 500], [1500, 1500], [500, 1500]] });
    expect(m.value(id, 'area')).toBeCloseTo(11);
    expect(m.value(id, 'volume')).toBeCloseTo(11 * 0.16);
  });

  it('zone: finds the room of four walls and follows a moved wall', () => {
    const m = open(), walls = m.room(), z = m.made('zone.place', { at: [2000, 1500], name: 'Kamar' });
    expect(m.value(z, 'area')).toBeCloseTo(3.9 * 2.9);
    expect(m.words(z)).toEqual(['Kamar', '±0.00', '11.31 m²']);
    m.run('edit.stretch', { part: `${walls[1]}:middle`, to: [4500, 1500] });
    expect(m.value(z, 'area')).toBeGreaterThan(3.9 * 2.9);
    m.run('edit.delete', { els: [walls[0]] });
    expect(m.derive.issues().map(i => i.code)).toContain('not-closed');
    expect(m.words(z)[0]).toBe('Kamar');
  });

  it('zone: a dividing line closes a room', () => {
    const m = open();
    m.room();
    m.made('line.draw', { path: [[1000, 0], [1000, 3000]], set: { divides: true } });
    expect(m.value(m.made('zone.place', { at: [500, 1500] }), 'area')).toBeCloseTo(0.95 * 2.9);
  });

  it('dimension: follows the wall it measures', () => {
    const m = open(), walls = m.room(), d = m.made('dimension.draw', { points: [[50, 50], [3950, 50]], line: [2000, -800] });
    expect(m.words(d)).toEqual(['3900']);
    m.run('edit.move', { els: [walls[1]], by: [500, 0] });
    expect(m.words(d)).toEqual(['4400']);
    m.run('dimension.editPoints', { add: [4550, 50] });
    expect(m.words(d)).toEqual(['4400', '100']);
  });

  it('text: several lines at paper size', () => {
    const m = open(), t = m.made('text.place', { at: [0, 0], text: 'Teras|+0.00' });
    expect(m.words(t)).toEqual(['Teras', '+0.00']);
  });

  it('line: has its length', () => {
    const m = open();
    expect(m.value(m.made('line.draw', { path: [[0, 0], [3000, 4000]] }), 'length')).toBeCloseTo(5000);
  });

  it('fill: has its area', () => {
    const m = open();
    expect(m.value(m.made('fill.draw', { path: [[0, 0], [2000, 0], [2000, 1000], [0, 1000]] }), 'area')).toBeCloseTo(2);
  });
});
