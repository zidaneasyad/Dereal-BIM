import { expect, test } from 'vitest';
import { undersideAt } from '../src/abilities/underside';
import type { ArgValue, CommandCall, Id, Prism, Pt } from '../src/contracts';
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
  return { store, derive, run, roof, built, issues, under, lines, amount, text };
}
const solids = (a: ReturnType<typeof open>, id: Id) => a.built(id).offers.volume as readonly Prism[];

test('hip on a rectangle: ridge, hips, volume, eaves and one own pitch', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000));
  expect([a.lines(r, 'ridge'), a.lines(r, 'hip').length, a.lines(r, 'valley').length, solids(a, r).length]).toEqual([[[[3000, 3000], [7000, 3000]]], 4, 0, 4]);
  expect([a.under(r, 5000, 0), a.under(r, 5000, 3000), a.under(r, 5000, -700)]).toEqual([3500, round(3500 + 3000 * TAN), round(3500 - 700 * TAN)]);
  expect(a.amount(r, 'volume')).toBeCloseTo(11.6 * 7.6 * 0.2 / COS, 6);
  expect(a.derive.of(r)!.placed.offers.eaves!.map(e => [e.part, round(e.drains / 1e4)]).sort()).toEqual([['edge.0', 2964], ['edge.1', 1444], ['edge.2', 2964], ['edge.3', 1444]]);
  // Tops meet as exactly as undersides, also when one side is steeper.
  a.run('roof.edge', { part: `${r}:edge.0`, pitch: 45 });
  const at = (p: { at: Pt; z: number; rise: readonly number[] }, q: Pt) => p.z + (q[0] - p.at[0]) * p.rise[0]! + (q[1] - p.at[1]) * p.rise[1]!;
  const [b, c] = a.lines(r, 'ridge')[0]!, tops = solids(a, r).map(s => round(at(s.top!, [(b![0]! + c![0]!) / 2, b![1]!]))).sort((x, y) => x - y);
  expect([a.issues(r), a.lines(r, 'ridge').length, b![1]! < 3000, Math.abs(tops[0]! - tops[1]!) <= 1]).toEqual([[], 1, true, true]);
});

test('gable, shed and flat', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000), { form: 'gable' });
  expect([a.lines(r, 'ridge'), a.lines(r, 'hip'), solids(a, r).length]).toEqual([[[[-800, 3000], [10800, 3000]]], [], 2]);
  a.run('roof.turn', { els: [r] });
  expect(a.lines(r, 'ridge')).toEqual([[[5000, -800], [5000, 6800]]]);
  const s = a.roof(box(0, 0, 10000, 6000), { form: 'shed' }), f = a.roof(box(0, 0, 10000, 6000), { form: 'flat' });
  expect([solids(a, s).length, a.under(s, 5000, 6000), solids(a, f).length, a.under(f, 100, 5900), a.derive.of(f)!.placed.z]).toEqual([1, round(3500 + 6000 * TAN), 1, 3500, [3500, 3700]]);
});

test('L, T, U and Z close with valleys; what can not close says so', () => {
  const a = open(), L: Pt[] = [[0, 0], [12000, 0], [12000, 5000], [5000, 5000], [5000, 9000], [0, 9000]];
  const T: Pt[] = [[0, 0], [12000, 0], [12000, 5000], [7000, 5000], [7000, 10000], [4000, 10000], [4000, 5000], [0, 5000]];
  const U: Pt[] = [[0, 0], [14000, 0], [14000, 9000], [10000, 9000], [10000, 4000], [5000, 4000], [5000, 8000], [0, 8000]];
  const Z: Pt[] = [[0, 0], [8000, 0], [8000, 4000], [14000, 4000], [14000, 9000], [5000, 9000], [5000, 5000], [0, 5000]];
  const got = [L, T, U, Z, [...L].reverse()].flatMap(p => ['hip', 'gable'].map(form => {
    const r = a.roof(p, { form }), all = solids(a, r), plan = all.reduce((n, s) => n + region.area(s.region), 0);
    return [a.issues(r).length, a.lines(r, 'valley').length, all.length, Math.abs(plan / 1e6 - a.amount(r, 'area.plan')) < 1e-6];
  }));
  expect(got).toEqual([[0, 1, 6, true], [0, 1, 4, true], [0, 2, 7, true], [0, 2, 4, true], [0, 2, 8, true], [0, 2, 6, true], [0, 2, 8, true], [0, 2, 6, true], [0, 1, 6, true], [0, 1, 4, true]]);
  const l = a.roof(L);
  expect(a.under(l, 4000, 8000)).toBe(round(3500 + 1000 * TAN));
  for (const i of [0, 1, 2, 3, 4, 5]) a.run('roof.edge', { part: `${l}:edge.${i}`, gable: true });
  expect([a.issues(l), solids(a, l), a.derive.of(l)!.plans[0]!.items.length]).toEqual([['roof:open'], [], 1]);
});

test('own sides stay when a corner comes; undo gives the same text', () => {
  const a = open(), r = a.roof(box(0, 0, 10000, 6000));
  a.run('roof.edge', { part: `${r}:edge.1`, gable: true });
  const before = a.text();
  a.run('edit.addCorner', { part: `${r}:edge.0`, at: [4000, 0] });
  expect([Object.keys(a.store.element(r)!.set!.sides as object), a.issues(r), solids(a, r).length]).toEqual([['edge.2'], [], 3]);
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
