import { expect, test } from 'vitest';
import { undersideAt } from '../src/abilities/underside';
import type { AreaShape, ArgValue, CommandCall, Id, Prism, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const TAN = Math.tan(Math.PI / 6), COS = Math.cos(Math.PI / 6), round = (n: number) => Math.round(n);

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: () => undefined } as any, {} as any, async () => ({ ok: false, reason: '' }), store);
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const roof = (path: Pt[], set = {}): Id => run('roof.draw', { path, set }).created[0]!.id;
  const built = (id: Id) => derive.of(id)!.built, issues = (id: Id) => built(id).issues.map(i => i.code);
  const under = (id: Id, x: number, y: number) => { const u = undersideAt(derive.of(id)!.placed.offers.underside ?? [], [x, y]); return u && round(u.z); };
  const lines = (id: Id, kind: string) => built(id).parts.filter(p => p.name.startsWith(kind)).map(p => { const l = p.at as { a: Pt; b: Pt }; return [l.a, l.b].map(q => q.map(round)).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!); });
  const amount = (id: Id, key: string) => built(id).quantities.filter(q => q.key === key).reduce((n, q) => n + q.value, 0);
  const text = () => format.write(store.project).split('\n').slice(1).join('\n');
  return { store, derive, commands, run, roof, built, issues, under, lines, amount, text };
}
const solids = (a: ReturnType<typeof open>, id: Id) => (a.derive.of(id)!.whole ?? a.built(id).offers.volume) as readonly Prism[];
/** One layer of a roof: one solid per face. */
const tiles = (a: ReturnType<typeof open>, id: Id) => solids(a, id).filter(s => s.mat === 'm-genteng');

test('hip on a rectangle: ridge, hips, volume, eaves and one own pitch', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000));
  expect([a.lines(r, 'ridge'), a.lines(r, 'hip').length, a.lines(r, 'valley').length, tiles(a, r).length]).toEqual([[[[3000, 3000], [7000, 3000]]], 4, 0, 4]);
  expect([a.under(r, 5000, 0), a.under(r, 5000, 3000), a.under(r, 5000, -700)]).toEqual([3500, round(3500 + 3000 * TAN), round(3500 - 700 * TAN)]);
  // Tile, batten and rafter, each its own material, from the top down.
  expect([0, 4, 8].map(i => solids(a, r)[i]!).map(s => [s.mat, round((s.top!.z - s.bottom!.z) * COS)])).toEqual([['m-genteng', 40], ['m-reng', 30], ['m-kayu', 130]]);
  expect(a.amount(r, 'volume')).toBeCloseTo(11.6 * 7.6 * 0.2 / COS, 6);
  expect(a.derive.of(r)!.placed.offers.eaves!.map(e => [e.part, round(e.drains / 1e4)]).sort()).toEqual([['edge.0', 2964], ['edge.1', 1444], ['edge.2', 2964], ['edge.3', 1444]]);
  // Tops meet as exactly as undersides, also when one side is steeper.
  a.run('roof.edge', { part: `${r}:edge.0`, pitch: 45 });
  const at = (p: { at: Pt; z: number; rise: readonly number[] }, q: Pt) => p.z + (q[0] - p.at[0]) * p.rise[0]! + (q[1] - p.at[1]) * p.rise[1]!;
  const [b, c] = a.lines(r, 'ridge')[0]!, tops = tiles(a, r).map(s => round(at(s.top!, [(b![0]! + c![0]!) / 2, b![1]!]))).sort((x, y) => x - y);
  expect([a.issues(r), a.lines(r, 'ridge').length, b![1]! < 3000, Math.abs(tops[0]! - tops[1]!) <= 1]).toEqual([[], 1, true, true]);
});

test('gable, shed and flat', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000), { form: 'gable' });
  expect([a.lines(r, 'ridge'), a.lines(r, 'hip'), tiles(a, r).length]).toEqual([[[[-800, 3000], [10800, 3000]]], [], 2]);
  a.run('roof.turn', { els: [r] });
  expect(a.lines(r, 'ridge')).toEqual([[[5000, -800], [5000, 6800]]]);
  const s = a.roof(box(0, 0, 10000, 6000), { form: 'shed' }), f = a.roof(box(0, 0, 10000, 6000), { form: 'flat' });
  expect([tiles(a, s).length, a.under(s, 5000, 6000), tiles(a, f).length, a.under(f, 100, 5900), a.derive.of(f)!.placed.z]).toEqual([1, round(3500 + 6000 * TAN), 1, 3500, [3500, 3700]]);
});

test('L, T, U and Z close with valleys; what can not close says so', () => {
  const a = open(), L: Pt[] = [[0, 0], [12000, 0], [12000, 5000], [5000, 5000], [5000, 9000], [0, 9000]];
  const T: Pt[] = [[0, 0], [12000, 0], [12000, 5000], [7000, 5000], [7000, 10000], [4000, 10000], [4000, 5000], [0, 5000]];
  const U: Pt[] = [[0, 0], [14000, 0], [14000, 9000], [10000, 9000], [10000, 4000], [5000, 4000], [5000, 8000], [0, 8000]];
  const Z: Pt[] = [[0, 0], [8000, 0], [8000, 4000], [14000, 4000], [14000, 9000], [5000, 9000], [5000, 5000], [0, 5000]];
  let n = 0;
  const got = [L, T, U, Z, [...L].reverse()].flatMap(p => ['hip', 'gable'].map(form => {
    n++;
    const r = a.roof(p.map(([x, y]): Pt => [x + 20000 * n, y]), { form }), all = tiles(a, r), plan = all.reduce((n, s) => n + region.area(s.region), 0);
    return [a.issues(r).length, a.lines(r, 'valley').length, all.length, Math.abs(plan / 1e6 - a.amount(r, 'area.plan')) < 1e-6];
  }));
  expect(got).toEqual([[0, 1, 6, true], [0, 1, 4, true], [0, 2, 7, true], [0, 2, 4, true], [0, 2, 8, true], [0, 2, 6, true], [0, 2, 8, true], [0, 2, 6, true], [0, 1, 6, true], [0, 1, 4, true]]);
  const l = a.roof(L);
  expect(a.under(l, 4000, 8000)).toBe(round(3500 + 1000 * TAN));
  for (const i of [0, 1, 2, 3, 4, 5]) a.run('roof.edge', { part: `${l}:edge.${i}`, gable: true });
  expect([a.issues(l), tiles(a, l), a.derive.of(l)!.plans[0]!.items.length]).toEqual([['roof:open'], [], 1]);
});

test('own sides stay when a corner comes; undo gives the same text', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000));
  a.run('roof.edge', { part: `${r}:edge.1`, gable: true });
  const before = a.text();
  a.run('edit.addCorner', { part: `${r}:edge.0`, at: [4000, 0] });
  expect([Object.keys(a.store.element(r)!.set!.sides as object), a.issues(r), tiles(a, r).length]).toEqual([['edge.2'], [], 3]);
  a.store.undo();
  expect(a.text()).toBe(before);
});

test('walls end under the roof: gable walls get a point, side walls the slope', () => {
  const a = open(), P = box(0, 0, 10000, 6000), w = a.run('wall.draw', { path: P, close: true, outside: 'right' }).created.map(c => c.id);
  const r = a.roof(P, { form: 'gable' }), before = a.text();
  a.run('roof.trimWall', { els: w, on: true });
  const top = (id: Id) => round(a.derive.of(id)!.placed.z[1]);
  expect([top(w[1]!), top(w[3]!), a.issues(w[1]!)]).toEqual([round(3500 + 3000 * TAN), round(3500 + 3000 * TAN), []]);
  const tops = solids(a, w[1]!).filter(s => s.top), rises = new Set(tops.map(s => Math.sign(round(s.top!.rise[1]! * 1000))));
  expect([tops.length > 0, rises]).toEqual([true, new Set([1, -1])]);
  // The side wall follows the slope across its thickness.
  expect(solids(a, w[0]!).some(s => s.top && Math.abs(s.top.rise[1]! - TAN) < 1e-9)).toBe(true);
  a.run('edit.settings', { els: [r], set: { pitch: 45 } });
  expect(top(w[1]!)).toBe(6500);
  a.store.undo(); a.store.undo();
  expect(a.text()).toBe(before);
});

test('mirror keeps the side of a shed, a gable and own values, also in a copy', () => {
  const a = open(), P = box(0, 0, 10000, 6000), shed = a.roof(P, { form: 'shed' }), hip = a.roof(P);
  a.run('roof.edge', { part: `${hip}:edge.1`, gable: true });
  a.run('roof.edge', { part: `${hip}:edge.0`, pitch: 45, overhang: 300 });
  const eaves = (id: Id) => a.derive.of(id)!.placed.offers.eaves!.map(({ line: { a: p, b: q } }) => (p[0] === q[0] ? `x${round(p[0])}` : `y${round(p[1])}`)).sort();
  expect([eaves(shed), eaves(hip)]).toEqual([['y-800'], ['x-800', 'y-300', 'y6800']]);
  a.run('edit.mirror', { els: [shed, hip], a: [0, 0], b: [100, 0] });
  expect([eaves(shed), eaves(hip)]).toEqual([['y800'], ['x-800', 'y-6800', 'y300']]);
  a.run('roof.turn', { els: [shed] });
  const [side] = eaves(shed), copy = a.run('edit.mirror', { els: [shed], a: [0, 0], b: [0, 100], keep: true }).created[0]!.id;
  expect([side![0], eaves(copy)]).toEqual(['x', [`x${-Number(side!.slice(1))}`]]);
});

test('plus and minus area: hole, corner cut off and two pieces keep the values of their sides', () => {
  const a = open(), make = (set = {}) => a.roof(box(0, 0, 12000, 6000), set), own = (id: Id) => (a.store.element(id)!.set?.sides ?? {}) as Record<string, object>;
  const pts = (id: Id) => (a.store.element(id)!.shape as AreaShape).outline.pts;
  /** The sides that have this value, each as its two ends. */
  const having = (id: Id, key: string) => Object.entries(own(id)).flatMap(([k, v]) => { const i = Number(k.slice(5)), p = pts(id); return key in v ? [[p[i]!, p[(i + 1) % p.length]!].map(q => q.join()).sort().join(' ')] : []; }).sort();
  const cut = (id: Id, path: Pt[]) => a.run('edit.cutArea', { els: [id], path }).created[0]?.id, r = make();
  a.run('roof.edge', { part: `${r}:edge.1`, gable: true });
  const full = a.amount(r, 'area.plan'), ridge = a.lines(r, 'ridge');
  cut(r, box(3000, 1000, 4000, 2000));
  expect([a.lines(r, 'ridge'), round((full - a.amount(r, 'area.plan')) * 1000), a.issues(r)]).toEqual([ridge, 1000, []]);
  // The gable at the right gets shorter and stays the only one.
  cut(r, box(9000, 3000, 13000, 7000));
  expect([having(r, 'gable'), a.issues(r)]).toEqual([['12000,0 12000,3000'], []]);
  // A shed falls the same way in both pieces.
  const s = make({ form: 'shed' }), t = cut(s, box(-1000, 2500, 13000, 3500))!;
  expect([s, t].map(id => having(id, 'first')).sort()).toEqual([['0,0 12000,0'], ['0,3500 12000,3500']]);
  // A side that is cut in two keeps its value on both parts, in one roof and in two.
  const h = make();
  a.run('roof.edge', { part: `${h}:edge.0`, pitch: 40 });
  const u = cut(h, box(5000, -1000, 6000, 7000))!;
  cut(h, box(having(h, 'pitch')[0]!.startsWith('0') ? 2000 : 8000, -1000, having(h, 'pitch')[0]!.startsWith('0') ? 3000 : 9000, 1000));
  expect([having(h, 'pitch').length, having(u, 'pitch').length]).toEqual([2, 1]);
});

test('a trimmed wall stays under the roof and nowhere has its top under its bottom', () => {
  for (const form of ['hip', 'gable', 'shed']) {
    const a = open(), P: Pt[] = [[0, 0], [12000, 0], [12000, 5000], [5000, 5000], [5000, 9000], [0, 9000]];
    const w = [P, [[130, 3000], [9870, 3000]] as Pt[], [[3000, 130], [4000, 4870]] as Pt[]].flatMap((path, i) => a.run('wall.draw', { path, ...(!i && { close: true, outside: 'right' }) }).created.map(c => c.id));
    const r = a.roof(P, { form }), under = a.derive.of(r)!.placed.offers.underside!;
    a.run('roof.trimWall', { els: w, on: true });
    const h = (p: Prism['top'], q: Pt, flat: number) => p ? p.z + (q[0] - p.at[0]) * p.rise[0] + (q[1] - p.at[1]) * p.rise[1] : flat;
    const off = w.flatMap(id => solids(a, id)).flatMap(s => s.region.flat().flatMap(({ a: q }) => {
      const top = h(s.top, q, s.z[1]), low = h(s.bottom, q, s.z[0]), roof = Math.max(-1e9, ...under.filter(u => region.contains(u.region, q)).map(u => h(u.plane, q, 0)));
      return top < low - 0.2 || (roof > 0 && top > roof + 0.5) ? [[form, round(top - low), round(top - roof)]] : [];
    }));
    expect(off).toEqual([]);
  }
});

test('every node and line of a roof can be pulled: the faces that meet there go through the new place', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000)), at = (part: string) => a.built(r).handles.find(h => h.name === part)!, z = (part: string) => round(at(part).z!);
  const peak = (x: number) => a.built(r).handles.find(h => h.name.startsWith('peak') && Math.abs(h.at[0] - x) < 1)!;
  const top = round(peak(3000).z!);
  // Along the ridge: only the short face changes, the ridge stays where it is.
  run(a, 'edit.stretch', { part: `${r}:${peak(3000).name}`, to: [2000, 3000] });
  expect(a.lines(r, 'ridge')).toEqual([[[2000, 3000], [7000, 3000]]]);
  expect(a.under(r, 5000, 3000)).toBe(round(3500 + 3000 * TAN));
  // The ridge sideways, at the same height.
  run(a, 'edit.stretch', { part: `${r}:ridge.0`, to: [5000, 3600] });
  expect(a.lines(r, 'ridge')[0]!.map((p: number[]) => p[1])).toEqual([3600, 3600]);
  expect(Math.abs(a.under(r, 5000, 3600)! - (3500 + 3000 * TAN))).toBeLessThan(30);
  expect(a.issues(r)).toEqual([]);
  // Up: 400 higher where it is, and the walls keep their line.
  const before = z('ridge.0');
  run(a, 'edit.pointHeight', { part: `${r}:ridge.0`, z: before + 400 });
  expect(Math.abs(z('ridge.0') - before - 400)).toBeLessThan(2);
  expect([a.under(r, 5000, 0), a.lines(r, 'ridge')[0]![0]![1]]).toEqual([3500, 3600]);
  // A hip bends the corner; a corner at the wall line takes the whole roof up.
  run(a, 'edit.stretch', { part: `${r}:hip.0`, to: [at('hip.0').at[0] + 200, at('hip.0').at[1]] });
  expect(a.issues(r)).toEqual([]);
  run(a, 'edit.pointHeight', { part: `${r}:corner.0`, z: z('corner.0') + 250 });
  expect(a.under(r, 5000, 0)).toBe(3750);
  expect(top).toBeGreaterThan(3500);
  expect(() => run(a, 'edit.stretch', { part: `${r}:ridge.0`, to: [5000, -500] })).toThrow('inside the walls');
  // The high side of a shed, and the ridge of a gable.
  const s = a.roof(box(20000, 0, 26000, 4000), { form: 'shed' }), high = [0, 1, 2, 3].map(i => a.built(s).handles.find(h => h.name === `edge.${i}`)!).sort((x, y) => y.z! - x.z!)[0]!;
  run(a, 'edit.pointHeight', { part: `${s}:${high.name}`, z: high.z! + 300 });
  expect(Math.abs(a.built(s).handles.find(h => h.name === high.name)!.z! - high.z! - 300)).toBeLessThan(2);
  const g = a.roof(box(40000, 0, 48000, 6000), { form: 'gable' });
  run(a, 'edit.stretch', { part: `${g}:ridge.0`, to: [44000, 2500] });
  expect(a.lines(g, 'ridge')[0]!.map((p: number[]) => p[1])).toEqual([2500, 2500]);
  expect(a.issues(g)).toEqual([]);
});
const run = (a: ReturnType<typeof open>, cmd: string, args: { [k: string]: ArgValue }) => a.run(cmd, args);

/** Height of the top and the underside over a point, and the thickness square to the slope there. */
const through = (a: ReturnType<typeof open>, id: Id, x: number, y: number) => {
  const at = (p: { at: Pt; z: number; rise: readonly number[] }) => p.z + (x - p.at[0]) * p.rise[0]! + (y - p.at[1]) * p.rise[1]!;
  const here = solids(a, id).filter(s => region.contains(s.region, [x, y])), top = Math.max(...here.map(s => at(s.top!))), low = Math.min(...here.map(s => at(s.bottom!))), under = here.find(s => Math.abs(at(s.bottom!) - low) < 0.01)!;
  return { top, low, square: (top - low) / Math.hypot(1, ...under.bottom!.rise) };
};

test('the thickness stays the same square to every side when the ridge moves', () => {
  const a = open(), g = a.roof(box(0, 0, 10000, 6000), { form: 'gable' });
  run(a, 'edit.stretch', { part: `${g}:ridge.0`, to: [5000, 2000] });
  const thick = () => [through(a, g, 5000, 700).square, through(a, g, 5000, 4800).square].map(round);
  expect(thick()).toEqual([200, 200]);
  const z = a.built(g).handles.find(h => h.name === 'ridge.0')!.z!;
  run(a, 'edit.pointHeight', { part: `${g}:ridge.0`, z: z + 900 });
  expect(thick()).toEqual([200, 200]);
  expect(Math.abs(a.built(g).handles.find(h => h.name === 'ridge.0')!.z! - z - 900)).toBeLessThan(1);
  // No gap and no overlap between the layers: together they are as much as the whole.
  const plan = solids(a, g).filter(s => s.mat === 'm-genteng').reduce((n, s) => n + region.area(s.region), 0);
  expect(Math.abs(plan - 11600 * 7600)).toBeLessThan(2000);
});

test('a ridge end becomes a horn: up and out by itself, curved, and the rest of the roof stays', () => {
  const a = open(), g = a.roof(box(0, 0, 10000, 6000), { form: 'gable' }), peak = (x: number) => a.built(g).handles.filter(h => h.name.startsWith('peak')).sort((p, q) => Math.abs(p.at[0] - x) - Math.abs(q.at[0] - x))[0]!;
  const was = through(a, g, 5000, 2990), before = a.text(), p = peak(10800);
  run(a, 'edit.pointHeight', { part: `${g}:${p.name}`, z: p.z! + 2000 });
  expect(Math.abs(peak(10800).z! - p.z! - 2000)).toBeLessThan(5);
  run(a, 'edit.stretch', { part: `${g}:${peak(10800).name}`, to: [12300, 3400] });
  expect(peak(12300).at.map(round)).toEqual([12300, 3000]);
  expect(a.issues(g)).toEqual([]);
  for (const x of [2000, 5000]) expect(Math.abs(through(a, g, x, 2990).top - was.top)).toBeLessThan(2);
  // Curved: halfway along the horn much less than half as high.
  expect(through(a, g, 9000, 2990).top - was.top).toBeLessThan(1000);
  for (const [x, y] of [[7000, 2000], [9000, 1200], [10500, 2500], [10000, 4000]] as Pt[]) expect(Math.abs(through(a, g, x, y).square - 200)).toBeLessThan(7);
  expect(a.derive.of(g)!.placed.box[2]).toBeCloseTo(12300, 0);
  // Solids have no top under their bottom.
  for (const s of solids(a, g)) for (const q of s.region[0]!) { const t = (o: { at: Pt; z: number; rise: readonly number[] }) => o.z + (q.a[0] - o.at[0]) * o.rise[0]! + (q.a[1] - o.at[1]) * o.rise[1]!; expect(t(s.top!)).toBeGreaterThan(t(s.bottom!)); }
  // Turned, mirrored and taken away again.
  const c = a.run('edit.mirror', { els: [g], a: [20000, 0], b: [20000, 1000], keep: true }).created[0]!.id;
  expect(a.derive.of(c)!.placed.box[0]).toBeCloseTo(40000 - 12300, 0);
  run(a, 'roof.horn', { part: `${g}:edge.1`, up: 0, out: 0 });
  a.run('edit.delete', { els: [c] });
  expect(a.text()).toBe(before);
  // The short side of a hip roof too.
  const h = a.roof(box(0, 20000, 10000, 26000)), q = a.built(h).handles.find(x => x.name === 'peak.0')!;
  run(a, 'edit.pointHeight', { part: `${h}:${q.name}`, z: q.z! + 1500 });
  expect([a.issues(h), Math.abs(a.built(h).handles.find(x => x.name === 'peak.0')!.z! - q.z! - 1500) < 1]).toEqual([[], true]);
});

test('the reference plane stays at its height and the roof moves', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000), { form: 'gable' }), ref = () => a.derive.of(r)!.placed.refZ, wall = () => { const t = through(a, r, 5000, 1); return [round(t.low), round(t.top)]; };
  const [low, high] = wall();
  expect(ref()).toBe(3500);
  a.run('edit.settings', { els: [r], set: { plane: 'top' } });
  expect([ref(), round(wall()[1]! - 3500), round(high! - low! - (wall()[1]! - wall()[0]!))]).toEqual([3500, 1, 0]);
  a.run('edit.settings', { els: [r], set: { plane: 'core top' } });
  expect(Math.abs(through(a, r, 5000, 1).top - 3500 - 70 / COS)).toBeLessThan(2);
});

test('the eaves are cut square to the roof, level or upright, in every layer and on horns', () => {
  const at = (p: { at: Pt; z: number; rise: readonly number[] }, q: Pt) => p.z + (q[0] - p.at[0]) * p.rise[0]! + (q[1] - p.at[1]) * p.rise[1]!;
  for (const form of ['gable', 'hip']) for (const plane of ['bottom', 'top']) for (const horn of [false, true]) {
    const a = open(), r = a.roof(box(0, 0, 10000, 6000), { form, plane }), box4 = () => a.derive.of(r)!.placed.box;
    if (horn) { const p = a.built(r).handles.find(h => h.name === 'peak.0')!; run(a, 'edit.pointHeight', { part: `${r}:peak.0`, z: p.z! + 1500 }); }
    // The eaves in the middle of the long side, away from the horn: [y, z] of the lowest and the outermost point.
    const eaves = () => { const x = 5000.5, all = solids(a, r).flatMap(s => s.region[0]!.flatMap(l => (l.a[0] - x) * (l.b[0] - x) <= 0 && l.a[0] !== l.b[0] ? [l].map(({ a: p, b: q }) => { const k = (x - p[0]) / (q[0] - p[0]), m: Pt = [x, p[1] + (q[1] - p[1]) * k]; return { y: m[1], top: at(s.top!, m), low: at(s.bottom!, m) }; }) : [])).filter(e => e.y < 500);
      const out = Math.min(...all.map(e => e.y)), low = Math.min(...all.map(e => e.low)); return { out, tip: Math.max(...all.filter(e => e.y < out + 0.5).map(e => e.top)), low, foot: Math.min(...all.filter(e => e.low < low + 0.5).map(e => e.y)) }; };
    a.run('edit.settings', { els: [r], set: { edge: 'perpendicular' } });
    const p = eaves(), name = `${form} ${plane} ${horn}`;
    expect([a.issues(r), Math.abs(p.foot - p.out - 100) < 2, Math.abs(p.tip - p.low - 200 * COS) < 2], name).toEqual([[], true, true]);
    if (!horn) expect(Math.abs(box4()[1] - p.out), name).toBeLessThan(1);
    a.run('edit.settings', { els: [r], set: { edge: 'horizontal' } });
    const l = eaves();
    expect([Math.abs(l.tip - l.low) < 2, Math.abs(l.foot - l.out) < 401], name).toEqual([true, true]);
    for (const s of solids(a, r)) for (const q of s.region[0]!) expect(at(s.top!, q.a) - at(s.bottom!, q.a), name).toBeGreaterThan(-2);
    // Square to the roof the volume is the slope times the thickness; no layer is lost or doubled.
    if (!horn && form === 'gable') { a.run('edit.settings', { els: [r], set: { edge: 'perpendicular' } }); expect(a.amount(r, 'volume'), name).toBeCloseTo(11.6 * 2 * 0.2 * (3.8 / COS - (plane === 'bottom' ? -0.1 : 0.1) * TAN), 1); }
  }
});

test('a roof that changes later takes the bodies of its walls along, not only their heights', () => {
  const walls = (late: boolean) => {
    const a = open(), P = box(0, 0, 10000, 6000), w = a.run('wall.draw', { path: P, close: true, outside: 'right' }).created.map(c => c.id);
    const r = a.roof(P, { form: late ? 'hip' : 'gable' });
    a.run('roof.trimWall', { els: w, on: true });
    a.derive.of(w[1]!);
    if (late) a.run('edit.settings', { els: [r], set: { form: 'gable' } });
    return w.map(id => solids(a, id).map(s => s.z.map(round)));
  };
  expect(walls(true)).toEqual(walls(false));
});

test('walls up to this roof: one click from roof or walls, hip to gable afterwards, storey limit, no-roof message', () => {
  const bodies = (a: ReturnType<typeof open>, ids: Id[]) => ids.map(id => solids(a, id).map(s => ({
    z: s.z.map(round),
    rise: s.top ? [Math.sign(round(s.top.rise[0]! * 1000)), Math.sign(round(s.top.rise[1]! * 1000))] : [0, 0],
  })));
  const setup = (form: 'hip' | 'gable') => {
    const a = open(), P = box(0, 0, 10000, 6000);
    const w = a.run('wall.draw', { path: P, close: true, outside: 'right' }).created.map(c => c.id);
    const out = a.run('wall.draw', { path: [[15000, 0], [19000, 0]] }).created[0]!.id;
    const r = a.roof(P, { form });
    return { a, w, out, r };
  };
  const late = setup('hip'), fresh = setup('gable');
  late.a.run('roof.trimWalls', { els: [late.r] });
  expect(late.w.map(id => late.a.store.element(id)!.set?.underRoof)).toEqual([true, true, true, true]);
  expect(Boolean(late.a.store.element(late.out)!.set?.underRoof)).toBe(false);
  fresh.a.run('roof.trimWalls', { els: [fresh.r] });
  late.a.run('edit.settings', { els: [late.r], set: { form: 'gable' } });
  expect(bodies(late.a, late.w)).toEqual(bodies(fresh.a, fresh.w));
  // Running again takes underRoof off all four in one undo step.
  late.a.run('roof.trimWalls', { els: [late.r] });
  expect(late.w.map(id => Boolean(late.a.store.element(id)!.set?.underRoof))).toEqual([false, false, false, false]);
  late.a.store.undo();
  expect(late.w.map(id => Boolean(late.a.store.element(id)!.set?.underRoof))).toEqual([true, true, true, true]);

  // Multi-storey: roof on s2 reaches s1 below it, not s0 two storeys down.
  const m = open();
  m.run('story.edit', { do: 'addAbove', name: 'Roof', type: 'roof' });
  m.run('story.edit', { do: 'addBelow', name: 'Ground', height: 3000 });
  const list = [...m.store.project.records.values()].filter(x => x.k === 'story').sort((x, y) => (x as { level: number }).level - (y as { level: number }).level);
  const [s0, s1, s2] = list.map(s => s.id) as [Id, Id, Id];
  const w0 = m.run('wall.draw', { path: [[0, 0], [6000, 0]], story: s0 }).created[0]!.id;
  const w1 = m.run('wall.draw', { path: [[0, 0], [6000, 0]], story: s1 }).created[0]!.id;
  const mr = m.run('roof.draw', { path: box(-500, -2000, 6500, 2000), story: s2, set: { form: 'gable' } }).created[0]!.id;
  m.run('roof.trimWalls', { els: [mr] });
  expect(Boolean(m.store.element(w1)!.set?.underRoof)).toBe(true);
  expect(Boolean(m.store.element(w0)!.set?.underRoof)).toBe(false);

  // Wall command: refuses outside wall with plain sentence, toggles walls under roof in one undo step.
  const ref = late.a.commands.run([{ cmd: 'wall.underRoof', args: { els: [late.out] } }], { by: 'user' });
  expect([ref.ok, ref.ok ? '' : ref.say]).toEqual([false, 'There is no roof over this wall.']);
  late.a.run('wall.underRoof', { els: late.w });
  expect(late.w.map(id => Boolean(late.a.store.element(id)!.set?.underRoof))).toEqual([false, false, false, false]);
  late.a.run('wall.underRoof', { els: late.w });
  expect(late.w.map(id => Boolean(late.a.store.element(id)!.set?.underRoof))).toEqual([true, true, true, true]);
  late.a.store.undo();
  expect(late.w.map(id => Boolean(late.a.store.element(id)!.set?.underRoof))).toEqual([false, false, false, false]);
  // Directly switching underRoof on an outside wall gives a plain warning issue.
  late.a.run('edit.settings', { els: [late.out], set: { underRoof: true } });
  expect(late.a.built(late.out).issues.find(i => i.code === 'no-roof')?.say).toBe('There is no roof over this wall.');
});
