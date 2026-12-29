import { expect, test } from 'vitest';
import type { ArgValue, AreaShape, CommandCall, ElementRecord, Id, Loop, Pt, Region } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { piecesOf } from '../src/core/edit/transform';
import { combine } from '../src/core/geo/combine';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore, isElement } from '../src/core/store';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const loop = (pts: readonly Pt[], turns?: readonly number[]): Loop => piecesOf({ pts, ...(turns && { turns }) }, true);
const hole = (pts: readonly Pt[]): Loop => loop([...pts].reverse());
const total = (r: readonly Region[]) => r.reduce((n, x) => n + region.area(x), 0);
const corners = (r: readonly Region[]) => r.map(x => x.map(l => l.length));
const A = [loop(box(0, 0, 4000, 3000))];

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }), store);
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session), tools = createRunner({ store, derive, host, commands, session: () => session, specs: modifyTools });
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const say = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' }); return r.ok ? null : r.refused; };
  const slab = (path: Pt[], more = {}): Id => run('slab.draw', { path, ...more }).created[0]!.id;
  const shape = (id: Id) => store.element(id)!.shape as AreaShape, text = () => format.write(store.project).split('\n').slice(1).join('\n');
  const els = () => [...store.project.records.values()].filter((r): r is ElementRecord => isElement(r));
  return { store, derive, session, tools, run, say, slab, shape, text, els };
}

test('L shape, hole, two pieces, shared sides, corners that touch, equal and enclosed shapes', () => {
  const add = (b: Pt[]) => combine(A, [loop(b)], 'add'), cut = (b: Pt[]) => combine(A, [loop(b)], 'cut');
  expect([corners(add(box(3000, 2000, 6000, 5000))), total(add(box(3000, 2000, 6000, 5000)))]).toEqual([[[8]], 20e6]);
  expect([corners(cut(box(2000, 1000, 5000, 4000))), corners(cut(box(1000, 1000, 2000, 2000)))]).toEqual([[[6]], [[4, 4]]]);
  expect([corners(cut(box(1000, -10, 1500, 3010))), total(cut(box(1000, -10, 1500, 3010)))]).toEqual([[[4], [4]], 10.5e6]);
  // A shared side leaves no corners behind; a corner alone isn't contact; less than 1 mm isn't left over.
  expect([corners(add(box(4000, 0, 6000, 3000))), corners(add(box(4000, 3000, 6000, 5000))), cut(box(0, 0, 4000, 2999.5))]).toEqual([[[4]], [[4], [4]], []]);
  expect([corners(add(box(0, 0, 4000, 3000))), cut(box(0, 0, 4000, 3000)), corners(add(box(1000, 0, 2000, 3000))), cut(box(-1, -1, 5000, 5000))]).toEqual([[[4]], [], [[4]], []]);
  // A hole is closed again, or opened to the outside.
  const holed = cut(box(1000, 1000, 2000, 2000))[0]!;
  expect([corners(combine(holed, [loop(box(1000, 1000, 2000, 2000))], 'add')), corners(combine(holed, [loop(box(1500, 1500, 2500, 5000))], 'cut'))]).toEqual([[[4]], [[12]]]);
});

test('arcs stay arcs: cut by a rectangle, and whole again when it is put back', () => {
  const D = [loop([[0, 0], [2000, 0], [2000, 2000], [0, 2000]], [0, 180, 0, 0])], b = [loop(box(2500, 500, 4000, 1500))];
  const c = combine(D, b, 'cut')[0]!, arcs = c[0]!.filter(p => p.turn);
  const h = Math.sqrt(750000), inside = h * 500 + 1e6 * Math.asin(0.5) - 500 * 1000;
  expect([c[0]!.length, arcs.length, Math.abs(region.area(D) - region.area(c) - inside) < 0.01]).toEqual([8, 2, true]);
  // What was cut off, put back.
  const back = combine(c, combine(D, c, 'cut')[0]!, 'add')[0]![0]!;
  expect([back.length, back.filter(p => p.turn).map(p => Math.round(p.turn * 1e6) / 1e6)]).toEqual([4, [180]]);
});

test('the area is right for 200 random pairs', () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) / 2147483647 * n, x = (p: Pt, q: Pt) => p[0] * q[1] - p[1] * q[0];
  const shoelace = (l: readonly Pt[]) => l.reduce((n, p, i) => n + x(p, l[(i + 1) % l.length]!) / 2, 0);
  /** Worked out in another way than combine does: clipped by each side of a rectangle, or measured in slices of a circle. */
  const inBox = (l: readonly Pt[], b: readonly Pt[]) => shoelace(b.reduce((ps, a, i) => {
    const c = b[(i + 1) % 4]!, side = (p: Pt) => x([c[0] - a[0], c[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
    return ps.flatMap((p, k): Pt[] => { const q = ps[(k + 1) % ps.length]!, u = side(p), v = side(q), t = u / (u - v), on: Pt[] = u > 0 !== v > 0 ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : []; return u > 0 ? [p, ...on] : on; });
  }, l as Pt[]));
  const inCircle = (l: readonly Pt[], [cx, cy]: Pt, r: number) => l.reduce((n, P, i) => {
    const Q = l[(i + 1) % l.length]!, p: Pt = [P[0] - cx, P[1] - cy], q: Pt = [Q[0] - cx, Q[1] - cy], d: Pt = [q[0] - p[0], q[1] - p[1]];
    const slice = (u: Pt, v: Pt) => r * r / 2 * Math.atan2(x(u, v), u[0] * v[0] + u[1] * v[1]), a = d[0] ** 2 + d[1] ** 2, h = p[0] * d[0] + p[1] * d[1], D = h * h - a * (p[0] ** 2 + p[1] ** 2 - r * r);
    const t0 = Math.max(0, (-h - Math.sqrt(Math.max(0, D))) / a), t1 = Math.min(1, (-h + Math.sqrt(Math.max(0, D))) / a), at = (t: number): Pt => [p[0] + d[0] * t, p[1] + d[1] * t];
    return n + (D <= 0 || t0 >= t1 ? slice(p, q) : slice(p, at(t0)) + x(at(t0), at(t1)) / 2 + slice(at(t1), q));
  }, 0);
  const round = (n: number, c: Pt, r: () => number): Pt[] => Array.from({ length: n }, (_, i) => { const g = (i + rnd(0.6)) / n * Math.PI * 2, k = r(); return [c[0] + k * Math.cos(g), c[1] + k * Math.sin(g)]; });
  let worst = 0;
  for (let i = 0; i < 200; i++) {
    const out = round(5 + Math.floor(rnd(9)), [0, 0], () => 2000 + rnd(3000)), inner = round(4, [0, 0], () => 300 + rnd(600)), a = [loop(out), hole(inner)];
    const c: Pt = [rnd(8000) - 4000, rnd(8000) - 4000], r = 500 + rnd(2500), g = rnd(6), sq = [0, 1, 2, 3].map((k): Pt => [c[0] + r * Math.cos(g + k * Math.PI / 2), c[1] + r * Math.sin(g + k * Math.PI / 2)]);
    const circle = i % 2 > 0, b = [circle ? loop([[c[0] - r, c[1]], [c[0] + r, c[1]]], [180, 180]) : loop(sq)], common = circle ? inCircle(out, c, r) - inCircle(inner, c, r) : inBox(out, sq) - inBox(inner, sq);
    worst = Math.max(worst, Math.abs(total(combine(a, b, 'add')) - region.area(a) - region.area(b) + common), Math.abs(total(combine(a, b, 'cut')) - region.area(a) + common));
  }
  expect(worst).toBeLessThan(1);
});

test('elements: pieces keep settings and group, names follow, a followed room lets go, one undo step', () => {
  const { store, derive, run, say, slab, shape, text, els } = open();
  const a = slab(box(0, 0, 6000, 3000), { set: { thickness: 150 } }), other = slab(box(0, 5000, 1000, 6000));
  run('group.make', { els: [a, other] });
  run('dimension.draw', { points: [[0, 0], [6000, 0]], line: [3000, -1000], along: 'horizontal' });
  const before = text(), width = () => { const l = derive.of(els().find(e => e.k === 'dimension')!.id)!.built.parts[0]!.at as { a: Pt; b: Pt }; return l.b[0] - l.a[0]; };
  const r = run('edit.cutArea', { els: [a], path: box(4000, -500, 4500, 3500) }), b = store.element(r.created[0]!.id)!;
  expect([r.created.length, b.set?.thickness, b.group === store.element(a)!.group, shape(a).outline.pts.length, b.shape.base === 'area' && b.shape.outline.pts.length, width()]).toEqual([1, 150, true, 4, 4, 6000]);
  store.undo();
  expect(text()).toBe(before);
  // A side that is built out or cut off takes the dimension along.
  run('edit.addArea', { els: [a], path: box(6000, 0, 7000, 3000) });
  run('edit.cutArea', { els: [a], path: box(-10, -10, 500, 3010) });
  expect(width()).toBe(6500);
  store.undo(); store.undo();
  run('edit.cutArea', { els: [a], path: box(1000, 1000, 2000, 2000) });
  expect([shape(a).holes?.length, shape(a).outline.pts]).toEqual([1, box(0, 0, 6000, 3000)]);
  run('edit.addArea', { els: [a], path: [[6000, 0], [6000, 3000]], turns: [180, 0] });
  expect([shape(a).outline.turns?.filter(t => t), shape(a).holes?.length]).toEqual([[180], 1]);
  expect([say('edit.addArea', { els: [a], path: box(20000, 0, 21000, 1000) }), say('edit.cutArea', { els: [a], path: box(-9000, -9000, 19000, 19000) }), say('edit.cutArea', { els: [a], path: [[0, 0], [2000, 2000], [2000, 0], [0, 1000]] })])
    .toEqual(['not-for-this-element', 'zero-size', 'bad-argument']);
  run('wall.draw', { path: [[10000, 0], [14000, 0], [14000, 3000], [10000, 3000], [10000, 0]] });
  const room = run('slab.room', { at: [12000, 1500] }).created[0]!.id;
  run('edit.cutArea', { els: [room], path: box(9000, -1000, 11000, 1000) });
  expect([store.element(room)!.set?.followWalls, shape(room).outline.pts.length]).toEqual([undefined, 6]);
});

test('tools: the preview is the result, and a polygon has as many corners as I click', () => {
  const { store, session, tools, derive, slab, shape } = open(), a = slab(box(0, 0, 6000, 3000));
  const go = (p: Pt) => { tools.move(p, { shift: false }); tools.click(); };
  session.select([a], 'replace');
  tools.start('edit.cutArea.rectangle');
  go([5000, 2000]);
  tools.move([7000, 4000], { shift: false });
  const seen = tools.state.value.preview!.of(a)!.placed.box;
  tools.click();
  expect([shape(a).outline.pts.length, derive.of(a)!.placed.box, tools.state.value.tool]).toEqual([6, seen, null]);
  store.undo();
  tools.start('edit.addArea.polygon');
  for (const p of [[2000, 3000], [2000, 5000], [3000, 6500], [4000, 5000]] as Pt[]) go(p);
  tools.move([4000, 3000], { shift: false });
  expect(tools.state.value.preview).toBeTruthy();
  tools.click();
  tools.key('Escape');
  go([4000, 3000]);
  tools.key('Enter');
  expect([tools.state.value.tool, shape(a).outline.pts.length]).toEqual([null, 9]);
  store.undo();
  expect(shape(a).outline.pts.length).toBe(4);
});
