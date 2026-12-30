import { expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id, PathShape, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';


function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const wall = (path: Pt[], more: { [k: string]: ArgValue } = {}): Id[] => run('wall.draw', { path, ...more }).created.map(c => c.id);
  const shape = (id: Id) => store.element(id)!.shape as PathShape;
  // The next free id only goes up, so the first line isn't compared.
  const text = () => format.write(store.project).split('\n').slice(1).join('\n');
  /** Runs, checks that the preview said the same, and that undo gives back the same text. */
  const edit = (cmd: string, args: { [k: string]: ArgValue }, check: (r: ReturnType<typeof run>) => void) => {
    const before = text(), calls: CommandCall[] = [{ cmd, args }], seen = commands.preview(calls);
    expect(text()).toBe(before);
    const r = run(cmd, args);
    expect(seen.result.ok && [seen.result.created, seen.result.changed, seen.result.followed, seen.result.removed]).toEqual([r.created, r.changed, r.followed, r.removed]);
    check(r);
    store.undo();
    expect(text()).toBe(before);
  };
  const say = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }], { by: 'user' }); return r.ok ? null : `${r.refused}: ${r.say}`; };
  return { store, derive, commands, run, wall, shape, text, edit, say };
}
const ROOM: Pt[] = [[0, 0], [0, 3000], [4000, 3000], [4000, 0]];
const near = (a: readonly number[], b: readonly number[], by = 0.11) => a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${a} and ${b}`).toBeLessThan(by));

test('move, rotate, mirror and multiply', () => {
  const { wall, edit, shape, store } = open();
  const [a] = wall([[0, 0], [3000, 0]], { set: { endFinish: ['bare', 'wrap'] } }) as [Id], [c] = wall([[0, 2000], [3000, 2000]], { turns: [90] }) as [Id];
  edit('edit.move', { els: [a, c], by: [100, 50] }, () => { expect(shape(a).pts).toEqual([[100, 50], [3100, 50]]); expect(shape(c).turns).toEqual([90]); });
  edit('edit.move', { els: [a], from: [0, 0], to: [0, 1000], keep: true }, r => { expect(r.created).toHaveLength(1); expect(shape(r.created[0]!.id).pts).toEqual([[0, 1000], [3000, 1000]]); });
  edit('edit.rotate', { els: [a, c], centre: [0, 0], angle: 90 }, () => expect([shape(a).pts, shape(c).pts, shape(c).turns]).toEqual([[[0, 0], [0, 3000]], [[-2000, 0], [-2000, 3000]], [90]]));
  // Start and end swap, so the left side stays the left side and what belongs to an end goes along.
  edit('edit.mirror', { els: [a, c], a: [0, 0], b: [0, 1000] }, () => { expect([shape(a).pts, shape(c).pts, shape(c).turns]).toEqual([[[-3000, 0], [0, 0]], [[-3000, 2000], [0, 2000]], [90]]); expect(store.element(a)!.set).toEqual({ endFinish: ['wrap', 'bare'] }); });
  edit('edit.multiply', { els: [a, c], how: { way: 'row', by: [0, 5000], count: 3, spacing: 'each' } }, r => expect(r.created.map(x => shape(x.id).pts[0]![1])).toEqual([5000, 7000, 10000, 12000]));
  edit('edit.multiply', { els: [a], how: { way: 'around', centre: [0, 0], angle: 360, count: 4, spacing: 'total' } }, r => expect(r.created.map(x => shape(x.id).pts[1])).toEqual([[0, 3000], [-3000, 0], [0, -3000]]));
});

test('stretch: an end takes its neighbours along, a side resizes the room', () => {
  const { wall, edit, shape, say } = open();
  const [w1, w2, w3] = wall(ROOM, { close: true }) as [Id, Id, Id], [inner] = wall([[2000, 3000], [2000, 0]]) as [Id];
  edit('edit.stretch', { part: `${w2}:end.end`, to: [5000, 3000] }, r => {
    expect([shape(w2).pts, shape(w3).pts]).toEqual([[[0, 3000], [5000, 3000]], [[5000, 3000], [4000, 0]]]);
    expect(r.followed.map(f => f.id)).toEqual([w3]);
  });
  edit('edit.stretch', { part: `${w2}:middle`, to: [1500, 3500] }, r => {
    expect([shape(w1).pts, shape(w2).pts, shape(w3).pts, shape(inner).pts[0]]).toEqual([[[0, 0], [0, 3500]], [[0, 3500], [4000, 3500]], [[4000, 3500], [4000, 0]], [2000, 3500]]);
    expect(r.changed.map(c => c.id)).toEqual([w2]);
    expect(r.followed.map(f => f.id).sort()).toEqual([w1, w3, inner].sort());
  });
  edit('edit.stretch', { part: `${w2}:middle`, to: [1500, 3500], attached: false }, () => expect(shape(w1).pts[1]).toEqual([0, 3000]));
  expect(say('edit.stretch', { part: `${w2}:middle`, to: [1500, -100] })).toContain('no room');
  // A curved side goes out along its own circle's centre lines, and the straight neighbours follow.
  const [s1, arc] = [...wall([[10000, 0], [10000, 3000]]), ...wall([[10000, 3000], [14000, 3000]], { turns: [-90] })] as [Id, Id];
  edit('edit.stretch', { part: `${arc}:middle`, to: [12000, 3000 + 2000 * (Math.SQRT2 - 1) + 200] }, () => {
    expect(shape(s1).pts[1]).toEqual(shape(arc).pts[0]);
    expect(shape(arc).pts[0]![0]).toBe(10000);
    expect(shape(arc).pts[0]![1]).toBeGreaterThan(3200);
  });
  edit('edit.stretch', { part: `${arc}:end.end`, to: [15000, 3000] }, () => expect(shape(arc)).toMatchObject({ pts: [[10000, 3000], [15000, 3000]], turns: [-90] }));
});

test('split keeps doors, end settings and joint choices on the right half', () => {
  const { store, wall, edit, shape, run } = open();
  const [a] = wall([[0, 0], [6000, 0]], { set: { endFinish: ['bare', 'flush'] } }) as [Id], [end] = wall([[6000, 0], [6000, 3000]]) as [Id];
  run('wall.jointOverride', { el: end, end: 'start', do: a });
  const tx = store.begin('doors', 'user');
  for (const [id, hold, dist] of [['h1', 'start', 500], ['h2', 'start', 4000], ['h3', 'end', 700], ['h4', 'end', 5000]] as const) tx.add({ k: 'hole', id, story: 's1', shape: { base: 'hole', host: a, hold, dist } });
  store.commit(tx);
  edit('edit.split', { els: [a], at: [2000, 300] }, r => {
    const b = r.created[0]!.id, hole = (id: Id) => store.element(id)!.shape;
    expect([shape(a).pts, shape(b).pts]).toEqual([[[0, 0], [2000, 0]], [[2000, 0], [6000, 0]]]);
    expect(['h1', 'h2', 'h3', 'h4'].map(hole)).toEqual([
      { base: 'hole', host: a, hold: 'start', dist: 500 }, { base: 'hole', host: b, hold: 'start', dist: 2000 },
      { base: 'hole', host: b, hold: 'end', dist: 700 }, { base: 'hole', host: a, hold: 'end', dist: 1000 }]);
    expect([store.element(a)!.set, store.element(b)!.set]).toEqual([{ endFinish: ['bare', 'wrap'] }, { endFinish: ['wrap', 'flush'] }]);
    expect(store.element(end)!.set).toEqual({ joint: [b, 'auto'] });
    // Removing the corner between the halves gives the first wall back.
    run('edit.removeCorner', { part: `${a}:end.end` });
    expect([shape(a).pts, store.element(a)!.set, hole('h2'), store.get(b), store.element(end)!.set]).toEqual([[[0, 0], [6000, 0]], { endFinish: ['bare', 'flush'] }, { base: 'hole', host: a, hold: 'start', dist: 4000 }, undefined, { joint: [a, 'auto'] }]);
    store.undo();
  });
  const [c] = wall([[0, 5000], [4000, 5000]], { turns: [90] }) as [Id];
  edit('edit.split', { els: [c], line: [[2000, 0], [2000, 9000]] }, r => { expect([shape(c).turns, shape(r.created[0]!.id).turns]).toEqual([[45], [45]]); expect(shape(c).pts[1]).toEqual(shape(r.created[0]!.id).pts[0]); });
});

test('trim, extend and offset, straight and curved', () => {
  const { wall, edit, shape, say } = open();
  const [goal] = wall([[5000, -3000], [5000, 3000]]) as [Id], [short] = wall([[0, 0], [3000, 0]]) as [Id], [long] = wall([[0, 1000], [8000, 1000]]) as [Id], [arc] = wall([[0, 0], [3000, 3000]], { turns: [60] }) as [Id];
  edit('edit.trim', { part: `${short}:end.end`, to: goal }, () => expect(shape(short).pts).toEqual([[0, 0], [5000, 0]]));
  edit('edit.trim', { part: `${long}:end.end`, to: goal }, () => expect(shape(long).pts).toEqual([[0, 1000], [5000, 1000]]));
  edit('edit.trim', { part: `${short}:end.end`, to: `${goal}:end.end`, both: true }, () => expect([shape(short).pts[1], shape(goal).pts[1]]).toEqual([[5000, 0], [5000, 0]]));
  edit('edit.trim', { part: `${arc}:end.end`, to: long }, () => { expect(shape(arc).pts[1]![1]).toBe(1000); expect(shape(arc).turns![0]).toBeLessThan(60); expect(shape(arc).turns![0]).toBeGreaterThan(5); });
  expect(say('edit.trim', { part: `${short}:end.end`, to: long })).toContain('never meets');
  edit('edit.offset', { part: short, distance: 1000, side: 'left', count: 2 }, r => expect(r.created.map(c => shape(c.id).pts[0])).toEqual([[0, 1000], [0, 2000]]));
  // Turning 60 degrees, the radius equals the chord, so 200 further out both grow by 200.
  edit('edit.offset', { part: arc, distance: 200, side: 'right' }, r => { const { pts: [p, q], turns } = shape(r.created[0]!.id); expect(turns).toEqual([60]); near([Math.hypot(q![0] - p![0], q![1] - p![1])], [Math.hypot(3000, 3000) + 200], 0.2); });
});

test('corners, curves and heights', () => {
  const { wall, edit, shape, store, say } = open();
  const [w1, w2] = wall([[0, 0], [0, 3000], [4000, 3000]]) as [Id, Id], [inner] = wall([[2000, 3000], [2000, 0]]) as [Id];
  edit('edit.addCorner', { part: w2, at: [1000, 3500] }, r => { const b = r.created[0]!.id; expect([shape(w2).pts[1], shape(b).pts]).toEqual([[1000, 3500], [[1000, 3500], [4000, 3000]]]); near(shape(inner).pts[0]!, [2000, 3333.3]); });
  edit('edit.roundCorner', { part: `${w1}:end.end`, radius: 500 }, r => {
    expect([shape(w1).pts[1], shape(w2).pts[0], shape(r.created[0]!.id)]).toEqual([[0, 2500], [500, 3000], { base: 'path', pts: [[0, 2500], [500, 3000]], turns: [-90] }]);
  });
  edit('edit.chamferCorner', { part: `${w1}:end.end`, distance: 400 }, r => expect(shape(r.created[0]!.id)).toEqual({ base: 'path', pts: [[0, 2600], [400, 3000]] }));
  expect(say('edit.roundCorner', { part: `${w1}:end.end`, radius: 9000 })).toContain('largest that fits is 2999');
  expect(say('edit.roundCorner', { part: `${w1}:end.start`, radius: 100 })).toContain('Nothing meets');
  edit('edit.curveEdge', { part: w2, through: [2000, 4000] }, () => { near([shape(w2).turns![0]!], [-106.2602], 0.001); expect(shape(inner).pts[0]).toEqual([2000, 4000]); });
  edit('edit.curveEdge', { part: w2, radius: 2500, side: 'left' }, () => near([shape(w2).turns![0]!], [-106.2602], 0.001));
  edit('edit.heightChange', { part: `${w2}:top`, change: { slope: [3500, 2800] } }, () => expect(store.element(w2)!.edges).toEqual({ top: { slope: [3500, 2800] } }));
});

test('another reference side: the line stays and the wall moves, so corners keep meeting', () => {
  const { wall, edit, derive, shape } = open();
  const walls = wall(ROOM, { close: true }), lines = walls.map(id => shape(id).pts), box = derive.of(walls[0]!)!.placed.box;
  edit('edit.settings', { els: walls, set: { refLine: 'inside' } }, () => {
    expect(walls.map(id => shape(id).pts)).toEqual(lines);
    expect(Math.abs(derive.of(walls[0]!)!.placed.box[0] - box[0])).toBeCloseTo(130);
    expect(derive.issues().filter(i => i.level !== 'note')).toEqual([]);
  });
});

test('wall settings: the body stays where it is', () => {
  const { wall, edit, derive, shape, store, say } = open();
  const walls = wall(ROOM, { close: true }), body = (id: Id) => derive.of(id)!.placed.box.map(v => Math.round(v));
  const across = (id: Id) => { const b = body(id); return b[2]! - b[0]! < b[3]! - b[1]! ? [b[0], b[2]] : [b[1], b[3]]; };
  const before = walls.map(across);
  edit('wall.setReference', { els: walls, refLine: 'inside' }, () => { expect(walls.map(across)).toEqual(before); expect(shape(walls[0]!).pts).toEqual([[130, 130], [130, 2870]]); });
  edit('wall.reverse', { els: walls }, () => { expect(walls.map(across)).toEqual(before); expect(store.element(walls[0]!)!.set).toEqual({ flip: true, refLine: 'inside' }); });
  expect(say('edit.settings', { els: walls, set: { height: 0 } })).toContain('from 1 to 30000');
});

test('saved views always name a combination; sheets hold them', () => {
  const { run, store, say } = open();
  run('layer.set', { layer: 'l-kolom', hidden: true });
  const view = (name: string) => [...store.project.records.values()].find(r => r.k === 'view' && (r as any).name === name) as any;
  run('view.save', { name: 'Denah', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [0, 0], mmPerPixel: 10 } });
  expect(store.get(view('Denah').combo)).toMatchObject({ name: 'Denah', hidden: ['l-kolom'] });
  run('layer.combination', { do: 'apply', name: 'b-arsitektur' });
  run('view.duplicate', { view: view('Denah').id });
  run('view.update', { view: view('Denah 2').id, state: { scale: 100 } });
  run('view.order', { view: view('Denah 2').id, order: 0 });
  expect([view('Denah 2').combo, view('Denah 2').scale, view('Denah 2').order, view('Denah').order]).toEqual(['b-arsitektur', 100, 0, 1]);
  run('sheet.new', { name: 'Denah' });
  const sheet = () => [...store.project.records.values()].find(r => r.k === 'sheet') as any;
  run('sheet.place', { sheet: sheet().id, view: view('Denah').id, at: [20, 20], size: [200, 150] });
  expect(sheet()).toMatchObject({ number: 'A-101', placed: [{ at: [20, 20], size: [200, 150] }] });
  expect(say('view.delete', { view: view('Denah').id })).toContain('A-101');
});
