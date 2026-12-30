import { expect, test } from 'vitest';
import type { ArgValue, HoleShape, Id, PlanItem, Prism, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { heldAt } from '../src/core/edit/holes';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore, isElement } from '../src/core/store';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools] });
  const run = (cmd: string, args: { [k: string]: ArgValue }) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r.created.map(c => c.id);
  };
  const say = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }], { by: 'user' }); return r.ok ? null : r.say; };
  const wall = (path: Pt[], more: { [k: string]: ArgValue } = {}) => run('wall.draw', { path, ...more });
  const click = (x: number, y: number) => { tools.move([x, y], { shift: false }); tools.click(); };
  const type = (text: string) => [...text].forEach(k => tools.key(k));
  const text = () => format.write(store.project).split('\n').slice(1).join('\n');
  const hole = (id: Id) => derive.of(id)!.placed.hole!, shape = (id: Id) => store.element(id)!.shape as HoleShape, set = (id: Id) => store.element(id)!.set ?? {};
  const pens = (id: Id) => new Set(derive.of(id)!.plans[0]!.items.flatMap((i: PlanItem) => i.t === 'line' ? [i.pen] : []));
  const volume = (id: Id, mat?: string) => (derive.of(id)!.built.offers.volume ?? []).reduce((n, s) => n + (s.solid === 'prism' && (!mat || s.mat === mat) ? region.area(s.region) * (s.z[1] - s.z[0]) : 0), 0) / 1e9;
  const problems = () => derive.issues().filter(i => i.level !== 'note').map(i => i.code);
  const last = () => [...store.project.records.values()].filter(isElement).at(-1)!.id;
  return { store, derive, session, commands, tools, run, say, wall, click, type, text, hole, shape, set, pens, volume, problems, last };
}
type App = ReturnType<typeof open>;
const near = (a: readonly number[], b: readonly number[], by = 0.11) => { expect(a).toHaveLength(b.length); a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${a} and ${b}`).toBeLessThan(by)); };
/** Outside on the drawn line, walls 130 thick: the faces inside are 130 from the corners. */
const room = (m: App) => m.wall([[0, 0], [0, 3000], [4000, 3000], [4000, 0]], { close: true });

test('a door by mouse: typed distance from the face of the meeting wall, then side and hinge; undo gives the same text', () => {
  const m = open(), [, top] = room(m) as [Id, Id], before = m.text(), whole = m.volume(top);
  m.tools.start('door.place');
  m.tools.move([900, 2800], { shift: false });
  // The preview is the real thing: the wall is open, and the tracker shows the distance.
  expect(m.volume(top)).toBe(whole);
  const seen = m.tools.state.value;
  expect(seen.preview!.of(top)!.built.offers.faces![0]!.gaps).toHaveLength(1);
  expect(seen.tracker[0]).toMatchObject({ field: 'distance', value: 320, fixed: false });
  m.type('100');
  m.tools.key('Enter');
  expect(m.text()).toBe(before);
  // Into the room, near the far end.
  m.click(1000, 2500);
  const id = m.last();
  near(m.hole(id).s!, [230, 1130]);
  expect([m.shape(id), m.set(id), m.store.element(id)!.label]).toEqual([{ base: 'hole', host: top, hold: 'start', dist: 100 }, { hinge: 'end' }, 'D1']);
  expect(heldAt(m, id)).toMatchObject({ hold: 'start', dist: 100 });
  expect(whole - m.volume(top)).toBeCloseTo(0.9 * 2.1 * 0.13, 6);
  // The leaf stands in the room, on the right of this wall.
  const box = m.derive.of(id)!.placed.box;
  near([box[1], box[3]], [3000 - 130 - 810, 3000], 1);
  expect(m.problems()).toEqual([]);
  expect(m.tools.state.value).toMatchObject({ tool: 'door.place', step: 0 });
  m.store.undo();
  expect(m.text()).toBe(before);
});

test('the distance holds when the wall gets longer or thicker neighbours come; it stops fitting and recovers', () => {
  const m = open(), [left, top, right] = room(m) as [Id, Id, Id];
  const [a] = m.run('door.place', { host: top, at: [600, 3000], dist: 100 }) as [Id], [b] = m.run('door.place', { host: top, at: [3500, 3000], dist: 200 }) as [Id];
  near([...m.hole(a).s!, ...m.hole(b).s!], [230, 1130, 2770, 3670]);
  m.run('edit.stretch', { part: `${right}:middle`, to: [5000, 1500] });
  near([...m.hole(a).s!, ...m.hole(b).s!], [230, 1130, 3770, 4670]);
  m.store.undo();
  m.run('edit.settings', { els: [left], type: 'c-ringan-200' });
  near(m.hole(a).s!, [330, 1230]);
  m.store.undo();
  const text = m.text(), whole = m.volume(top);
  // Only 740 between the walls: both close, each says why, and both come back by themselves.
  m.run('edit.stretch', { part: `${right}:middle`, to: [1000, 1500] });
  expect([m.hole(a).fits, m.hole(b).fits, [...m.pens(a)]]).toEqual([false, false, ['problem']]);
  expect(m.derive.issues().find(i => i.els[0] === a)).toMatchObject({ code: 'hole-does-not-fit', say: 'This door is 900 wide and there is only 740 between the walls here. Make it narrower, or move it.' });
  expect(m.derive.of(top)!.built.offers.faces![0]!.gaps).toBeUndefined();
  m.store.undo();
  expect([m.problems(), m.text(), m.volume(top)]).toEqual([[], text, whole]);
  m.run('edit.settings', { els: [a], set: { height: 4000 } });
  expect(m.derive.issues()[0]!.say).toContain('reaches 4000 and the wall stops at 3500');
});

test('flip, hinge, centre, held from, repeat, and moving along and to another wall', () => {
  const m = open(), [, top, right] = room(m) as [Id, Id, Id], [a] = m.run('door.place', { host: top, at: [600, 3000], dist: 100 }) as [Id];
  m.run('door.flip', { els: [a] });
  m.run('door.hinge', { els: [a] });
  expect(m.set(a)).toEqual({ side: 'left', hinge: 'end' });
  expect(m.derive.of(a)!.placed.box[3]).toBeGreaterThan(3700);
  m.run('door.flip', { els: [a] });
  expect(m.set(a)).toEqual({ hinge: 'end' });
  m.run('door.hold', { els: [a], hold: 'end' });
  near(m.hole(a).s!, [230, 1130]);
  m.run('door.hold', { els: [a], dist: 300 });
  near(m.hole(a).s!, [2670, 3570]);
  m.run('door.centre', { els: [a] });
  expect(m.shape(a)).toEqual({ base: 'hole', host: top, hold: 'middle', dist: 0 });
  m.run('edit.move', { els: [a], by: [-500, 0] });
  near(m.hole(a).s!, [1050, 1950]);
  m.run('edit.stretch', { part: `${a}:middle`, to: [3950, 1200] });
  expect(m.shape(a).host).toBe(right);
  near(m.hole(a).s!, [1350, 2250]);
  // Pulling a jamb changes the width; the other one stays.
  m.run('edit.stretch', { part: `${a}:jamb.end`, to: [3950, 1000] });
  near(m.hole(a).s!, [1350, 2000]);
  expect(m.set(a).width).toBe(650);
  const more = m.run('door.repeat', { els: [a], count: 3 }), gaps = [a, ...more].map(i => m.hole(i).s!);
  near(gaps.flat(), [327.5, 977.5, 1175, 1825, 2022.5, 2672.5], 0.2);
  expect(more.map(i => m.store.element(i)!.label)).toEqual([m.store.element(a)!.label, m.store.element(a)!.label]);
  expect(m.say('door.repeat', { els: [a], count: 9 })).toContain('There is room for 4');
  expect(m.problems()).toEqual([]);
});

test('a partition halfway: distances count from its face, doors stop at it, and a split keeps each door in its half', () => {
  const m = open(), [, top] = room(m) as [Id, Id], [mid] = m.wall([[2000, 2935], [2000, 0]], { set: { refLine: 'centre' } }) as [Id];
  expect(m.derive.of(mid)).toBeTruthy();
  const [a] = m.run('door.place', { host: top, at: [2300, 3000], dist: 100 }) as [Id], [b] = m.run('door.place', { host: top, at: [1900, 3000] }) as [Id];
  near([...m.hole(a).s!, ...m.hole(b).s!], [2165, 3065, 1035, 1935]);
  expect(heldAt(m, a)!.dist).toBeCloseTo(100, 1);
  const before = m.text(), was = [a, b].map(i => m.derive.of(i)!.built.parts.find(p => p.name === 'middle')!.at as Pt);
  expect(m.say('edit.split', { els: [top], at: [2500, 3000] })).toContain('The cut would go through D1');
  const [second] = m.run('edit.split', { els: [top], at: [2000, 3000] }) as [Id];
  expect([m.shape(a).host, m.shape(b).host]).toEqual([second, top]);
  [a, b].forEach((i, n) => near(m.derive.of(i)!.built.parts.find(p => p.name === 'middle')!.at as Pt, was[n]!));
  expect(m.problems()).toEqual([]);
  m.store.undo();
  expect(m.text()).toBe(before);
  // Mirrored with its wall: hinge and hold change ends, the side stays.
  const [w2] = m.wall([[0, 9000], [3000, 9000]]) as [Id], [c] = m.run('door.place', { host: w2, at: [500, 9000], dist: 100 }) as [Id];
  m.run('edit.mirror', { els: [w2], a: [5000, 0], b: [5000, 1000] });
  expect([m.shape(c), m.set(c)]).toEqual([{ base: 'hole', host: w2, hold: 'end', dist: 100 }, { hinge: 'end' }]);
});

test('windows and openings, also in a curved wall', () => {
  const m = open(), [w] = m.wall([[0, 0], [6000, 0]]) as [Id], [curve] = m.wall([[0, 5000], [6000, 5000]], { turns: [90] }) as [Id];
  m.tools.start('window.row');
  m.click(3000, 0);
  m.type('3');
  m.tools.key('Enter');
  const row = [...m.store.project.records.values()].filter(isElement).filter(e => e.k === 'window').map(e => e.id);
  near(row.flatMap(i => m.hole(i).s!), [600, 1800, 2400, 3600, 4200, 5400]);
  expect(row.map(i => m.store.element(i)!.label)).toEqual(['W1', 'W1', 'W1']);
  expect(m.volume(row[0]!, 'm-kaca')).toBeCloseTo((1.2 - 3 * 0.045) * (1.2 - 0.09) * 0.008, 6);
  expect(m.derive.of(w)!.built.offers.faces!.map(f => f.gaps!.length)).toEqual([3, 3]);
  // Above the cut: dashed, and the wall below stays whole.
  m.run('edit.settings', { els: [row[1]!], set: { sill: 1800, height: 400 } });
  expect([...m.pens(row[1]!)]).toEqual(['above']);
  m.tools.key('Escape');
  m.tools.start('opening.one-click');
  const c = 5000 - 3000 * (Math.SQRT2 - 1);
  m.click(3000, c - 100);
  const o = m.last(), full = Math.PI / 2 * 3000 * Math.SQRT2;
  expect(m.shape(o)).toEqual({ base: 'hole', host: curve, hold: 'middle', dist: 0 });
  near(m.hole(o).s!, [full / 2 - 500, full / 2 + 500]);
  m.run('edit.settings', { els: [o], set: { toTop: true } });
  expect(m.derive.of(o)!.placed.z).toEqual([0, 3500]);
  const [d] = m.run('door.place', { host: curve, at: [600, 4600], set: { leaf: 'double', frame: 'wood' } }) as [Id];
  expect(m.problems()).toEqual([]);
  // The frame closes the hole: its outer jamb follows the cut, the rest is straight.
  const at = m.derive.of(d)!.built.parts, jamb = at.find(p => p.name === 'jamb.start')!.at as { a: Pt; b: Pt };
  const cut = m.derive.of(curve)!.built.offers.volume!.some(s => (s as Prism).region.flat().some(p => Math.hypot(p.a[0] - jamb.a[0], p.a[1] - jamb.a[1]) < 1));
  expect(cut).toBe(true);
  for (const leaf of ['sliding', 'folding', 'none', 'single']) { m.run('edit.settings', { els: [d], set: { leaf } }); expect(m.problems()).toEqual([]); }
  expect(m.derive.of(d)!.built.quantities).toEqual([{ key: 'count', unit: 'count', value: 1 }, { key: 'area', unit: 'm2', value: expect.closeTo(1.89, 6) }]);
  m.run('edit.delete', { els: [curve] });
  expect([m.store.get(d), m.store.get(o)]).toEqual([undefined, undefined]);
});

test('pulling the middle with the mouse, typing, and Space in the one-click way', () => {
  const m = open(), [w] = m.wall([[0, 0], [5000, 0]]) as [Id];
  m.tools.start('door.one-click');
  m.tools.move([1000, 100], { shift: false });
  m.tools.key(' ');
  expect(m.session.picked.value!.set).toEqual({ hinge: 'end' });
  m.tools.key(' ');
  expect(m.session.picked.value!.set).toEqual({ hinge: 'start', side: 'left' });
  m.click(1000, 0);
  const id = m.last();
  expect([m.hole(id).s, m.set(id)]).toEqual([[550, 1450], { side: 'left' }]);
  m.tools.key('Escape');
  m.tools.start('edit.stretch', { parts: { part: { el: id, part: 'middle' } }, selection: [id] });
  m.tools.move([3903, 40], { shift: false });
  expect(m.tools.state.value.tracker).toMatchObject([{ field: 'distance', value: 650 }]);
  m.type('250');
  m.tools.key('Enter');
  expect([m.shape(id), m.tools.state.value.tool]).toEqual([{ base: 'hole', host: w, hold: 'end', dist: 250 }, null]);
  // Beside every wall there is nothing to place in.
  m.tools.start('door.place');
  m.click(1000, 2000);
  expect(m.tools.state.value).toMatchObject({ step: 0, preview: null, refusal: { refused: 'not-found' } });
});
