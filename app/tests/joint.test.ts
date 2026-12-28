import { expect, test } from 'vitest';
import type { JointMap, Pt, Strip, StripEnd } from '../src/contracts';
import { region } from '../src/core/geo/region';
import { joint, noJoints, updateJoints } from '../src/core/joint/solve';

const PRIORITY: Record<string, number> = { beton: 900, merah: 500, ringan: 480, plester: 150 };
type Skins = readonly (readonly [mat: string, t: number])[];
const BR100: Skins = [['plester', 15], ['ringan', 100], ['plester', 15]], BR150: Skins = [['plester', 15], ['ringan', 150], ['plester', 15]], BT200: Skins = [['beton', 200]], BM: Skins = [['plester', 20], ['merah', 110], ['plester', 20]];
/** Reference line in the centre, or on the left face. */
function strip(id: string, a: Pt, b: Pt, skins: Skins, more: { ref?: 'left'; turn?: number; top?: number; ends?: [StripEnd, StripEnd] } = {}): Strip {
  let t = more.ref ? 0 : skins.reduce((n, s) => n + s[1], 0) / 2;
  const layers = skins.map(([mat, w]) => ({ t1: t, t0: t -= w, mat, priority: PRIORITY[mat]!, core: mat !== 'plester' })).reverse();
  return { id, axis: { a, b, turn: more.turn ?? 0 }, layers, z: [0, more.top ?? 3500], ends: more.ends ?? [{ finish: 'wrap' }, { finish: 'wrap' }], wrapFrom: 'left' };
}
const O: Pt = [0, 0];
const slicesOf = (map: JointMap, id: string, z = 1100) => joint.solve(map, id).joined.slices.find(s => s.z[0] < z && s.z[1] > z)!;
const skins = (map: JointMap, id: string, layer: number, z?: number) => slicesOf(map, id, z).skins.filter(s => s.layer === layer);
const areas = (map: JointMap, id: string, layer: number, z?: number) => skins(map, id, layer, z).map(s => region.area(s.region)).sort((a, b) => a - b);
const near = (got: readonly number[], want: readonly number[], by = 1) => {
  expect(got.length).toBe(want.length);
  got.forEach((g, i) => expect(Math.abs(g - want[i]!), `${g} should be ${want[i]}`).toBeLessThanOrEqual(by));
};
const total = (map: JointMap, z?: number) => [...map.strips.keys()].reduce((n, id) => n + slicesOf(map, id, z).skins.reduce((m, s) => m + region.area(s.region), 0), 0);
const has = (map: JointMap, ids: string, ...want: Pt[]) => {
  const pts = ids.split(' ').flatMap(id => slicesOf(map, id).skins.flatMap(s => s.region.flatMap(l => l.map(p => p.a))));
  for (const [x, y] of want) expect(Math.min(...pts.map(p => Math.hypot(p[0] - x, p[1] - y))), `corner ${x},${y}`).toBeLessThanOrEqual(0.05);
};
const open = (map: JointMap) => [...map.strips.keys()].flatMap(id => joint.solve(map, id).issues.map(i => i.code));

test('J1 to J3: corners', () => {
  const j1 = joint.nodes([strip('a', O, [3000, 0], BR100), strip('b', O, [0, 3000], BR100)]);
  near([...areas(j1, 'a', 1), ...areas(j1, 'b', 1), total(j1)], [298500, 298500, 780000]);
  has(j1, 'a', [-50, -50], [2985, -50], [2985, 50], [50, 50], [-65, -65], [65, 65]);
  expect(slicesOf(j1, 'a').ends).toEqual([{ joint: 'corner', with: ['b'] }, { joint: 'free', with: [] }]);

  const j2 = joint.nodes([strip('a', [-3000, 0], O, BR150, { ref: 'left' }), strip('b', O, [0, -3000], BR100, { ref: 'left' })]);
  near([...areas(j2, 'a', 1), ...areas(j2, 'b', 1), total(j2)], [438000, 289500, 906600]);
  has(j2, 'a', [-2985, -165], [-115, -165], [-15, -15], [-2985, -15], [0, 0], [-130, -180]);

  const j3 = joint.nodes([strip('a', O, [2000, 0], BT200), strip('b', O, [0, 2000], BR100)]);
  near([...areas(j3, 'a', 0), ...areas(j3, 'b', 1)], [410000, 188500]);
  has(j3, 'b', [50, 100], [50, 1985], [-50, 1985], [-65, -100], [-50, -100]);
});

test('J4 to J6: T and X', () => {
  const a = strip('a', [-2000, 0], [2000, 0], BR100), j4 = joint.nodes([a, strip('b', O, [0, 2000], BR100)]);
  near([...areas(j4, 'a', 1), ...areas(j4, 'b', 1)], [397000, 193500]);
  near(areas(j4, 'a', 2), [30637.5, 30637.5]);
  has(j4, 'a', [-50, 50], [-65, 65], [50, 50], [65, 65]);
  expect(slicesOf(j4, 'a').lines.some(l => l.kind === 'core' && !l.open && l.other === 'b')).toBe(false);
  expect(slicesOf(j4, 'b').ends[0].joint).toBe('tee');

  const j5 = joint.nodes([a, strip('b', O, [0, 2000], BT200)]);
  near([...areas(j5, 'b', 0), ...areas(j5, 'a', 1), ...areas(j5, 'a', 0)], [410000, 188500, 188500, 60000]);

  const j6 = joint.nodes([strip('a', [-2000, 0], [2000, 0], BR150), strip('b', [0, -2000], [0, 2000], BR100)]);
  near([...areas(j6, 'a', 1), ...areas(j6, 'b', 1)], [595500, 191000, 191000]);
  has(j6, 'a b', [65, 90], [-65, 90], [65, -90], [-65, -90], [50, 75], [-50, -75]);
});

test('J7 to J11: steps, angles, three at a point, a curve', () => {
  const j7 = joint.nodes([strip('a', O, [2000, 0], BR100), strip('b', [2000, 0], [4000, 0], BR150)]);
  near([...areas(j7, 'b', 1), ...areas(j7, 'b', 0)], [297000, 30375]);
  has(j7, 'b', [2015, -75], [2015, 50], [2000, 50], [2000, -50], [2015, -50], [2000, -90]);
  expect(slicesOf(j7, 'a').ends[1].joint).toBe('straight');

  const j8 = joint.nodes([strip('a', O, [2000, 0], BR100), strip('b', O, [1000, 1732.1], BR100)]);
  near(areas(j8, 'a', 1), [198500]);
  has(j8, 'a', [-86.6, -50], [86.6, 50], [-112.58, -65], [112.58, 65]);

  const j9 = joint.nodes([strip('a', O, [2500, 0], BR100), strip('b', O, [2462, 434.1], BR100)]);
  has(j9, 'a b', [2.84, -65], [-8.49, 64.51], [16.58, -50], [7.65, 52.12], [571.52, 50], [742.98, 65]);

  const j10 = joint.nodes([strip('a', O, [2000, 0], BR100), strip('b', O, [-1000, 1732.1], BR100), strip('c', O, [-1000, -1732.1], BR100)]);
  near(areas(j10, 'a', 1), [197056.6]);
  // The rounded input puts two corner points 0.006 mm apart; they become one, which moves the sum by up to 3.
  near([total(j10)], [772693], 3);
  has(j10, 'a b c', [0, 0], [28.87, 50], [28.87, -50], [-57.73, 0], [37.53, 65], [-75.05, 0]);

  const j11 = joint.nodes([strip('a', [-1500, 0], [1500, 0], BR150, { turn: -90 }), strip('b', [0, 621.3], [0, 2000], BR100)]);
  near([...areas(j11, 'b', 1), ...areas(j11, 'a', 1)], [128886.9, 495324.3]);
  has(j11, 'a b', [50, 695.75], [-50, 695.75], [65, 710.36], [-65, 710.36]);
});

test('J12: a room, with a low strip that joins only over its own height', () => {
  const L = { ref: 'left' } as const, map = joint.nodes([
    strip('w1', O, [0, 3260], BR100, L), strip('w2', [0, 3260], [4260, 3260], BR100, L), strip('w3', [4260, 3260], [4260, 0], BR100, L), strip('w4', [4260, 0], O, BR100, L),
    strip('w5', [2695, 3260], [2695, 0], BR100), strip('w6', [0, 1500], [900, 1500], BM, { top: 1000 }),
    strip('w7', [4260, 3260], [5760, 4760], BR100, { turn: 90, ends: [{ finish: 'wrap' }, { finish: 'bare' }] }),
  ]);
  near([...areas(map, 'w5', 1), ...areas(map, 'w1', 1)], [303000, 313000]);
  has(map, 'w5', [2645, 115], [2745, 115], [2745, 3145], [2645, 3145]);
  near(areas(map, 'w1', 1, 900), [138000, 164000]);
  expect(joint.solve(map, 'w1').joined.slices.map(s => s.z)).toEqual([[0, 1000], [1000, 3500]]);
  expect(open(map)).toEqual([]);
});

test('ends kept apart, another one running through, and two on top of each other', () => {
  const b = strip('b', O, [0, 3000], BR100), end = (e: Partial<StripEnd>): [StripEnd, StripEnd] => [{ finish: 'flush', ...e }, { finish: 'flush' }];
  const apart = joint.nodes([strip('a', O, [3000, 0], BR100, { ends: end({ apart: true }) }), b]);
  near(areas(apart, 'a', 1), [300000]);
  const through = joint.nodes([strip('a', O, [3000, 0], BR100, { ends: end({ through: 'b' }) }), b]);
  expect(joint.ownerAt(through, [-40, -45], 1100)).toEqual({ id: 'b', layer: 1 });
  expect(open(joint.nodes([strip('a', O, [3000, 0], BR100, { ends: end({ through: 'q' }) }), b]))).toEqual(['override-unused']);
  expect(open(joint.nodes([strip('a', O, [3000, 0], BR100), strip('b', [500, 20], [2500, 20], BR100)]))).toContain('overlap');
});

/** Always the same numbers, so a failure can be repeated. */
function dice(seed: number) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

test('200 random joints: nothing overlaps, nothing is left open', () => {
  const next = dice(11), pick = <T>(a: readonly T[]) => a[Math.floor(next() * a.length)]!;
  let square = 0;
  for (let k = 0; k < 200; k++) {
    const used: number[] = [], list: Strip[] = [];
    for (let i = 0, n = 2 + Math.floor(next() * 3); i < n; i++) {
      const g = pick([0, 90, 180, 270, next() * 360, next() * 360]), turn = k % 4 ? 0 : pick([0, 30, -45]);
      if (used.some(u => Math.abs(((u - g) % 360 + 540) % 360 - 180) < 18)) continue;
      used.push(g);
      const r = (g + turn / 2) * Math.PI / 180;
      list.push(strip(`w${i}`, O, [Math.round(22000 * Math.cos(r)) / 10, Math.round(22000 * Math.sin(r)) / 10], pick([BR100, BR150, BT200, BM]), { turn }));
    }
    const map = joint.nodes(list);
    if (open(map).includes('joint-fallback')) { square++; continue; }
    const all = list.flatMap(s => slicesOf(map, s.id).skins.map(x => ({ id: s.id, ...x })));
    for (let q = 0; q < 150; q++) {
      const p: Pt = [(next() - .5) * 900, (next() - .5) * 900], own = all.filter(s => region.contains(s.region, p)), who = joint.ownerAt(map, p, 1100);
      expect(own.map(o => [o.id, o.layer]), `joint ${k} at ${p}`).toEqual(who ? [[who.id, who.layer]] : []);
    }
  }
  expect(square).toBeLessThan(6);
});

test('a moved strip solved locally equals everything solved again', () => {
  const next = dice(3), list: Strip[] = [];
  for (let i = 0; i < 6; i++) list.push(strip(`w${i}`, [0, i * 3000], [15000, i * 3000], BR150), strip(`w${i + 10}`, [i * 3000, 0], [i * 3000, 15000], i % 2 ? BR100 : BM));
  for (let i = 0; i < 20; i++) list.push(strip(`w${i + 20}`, [i % 5 * 3000 + 1200, Math.floor(i / 5) * 3000], [i % 5 * 3000 + 1200 + (i % 3) * 400, Math.floor(i / 5) * 3000 + 1500], BR100));
  let state = updateJoints(noJoints, list, []).state;
  for (let k = 0; k < 12; k++) {
    const i = Math.floor(next() * list.length), s = list[i]!, by = [Math.round(next() * 600), Math.round(next() * 400)] as const, move = (p: Pt): Pt => [p[0] + by[0], p[1] + by[1]];
    list[i] = { ...s, axis: { a: move(s.axis.a), b: move(s.axis.b), turn: 0 } };
    const was = state, step = updateJoints(state, [list[i]!], []), full = updateJoints(noJoints, list, []).state;
    state = step.state;
    for (const { id } of list) {
      expect(state.results.get(id)!.joined).toEqual(full.results.get(id)!.joined);
      if (!step.changed.has(id)) expect(state.results.get(id)!.joined).toBe(was.results.get(id)!.joined);
    }
  }
});

test('awkward input ends quickly and loses nobody', () => {
  const a = strip('a', O, [3000, 0], BR100), b = strip('b', O, [0, 3000], BR100);
  // c is almost on top of a and joined to it only through b; their lines cross kilometres away.
  for (const c of [strip('c', O, [3000, 20], BM), strip('c', O, [3000, 0.1], BR150), strip('c', O, [60, 0], BR150), strip('c', [-0.8, 0.5], [2, 0], BT200), strip('c', [3000, 1], [0, 1], BR100)]) {
    const map = joint.nodes([a, b, c]);
    for (const id of ['a', 'b']) expect(slicesOf(map, id).skins.length).toBeGreaterThan(0);
    expect(joint.solve(map, 'c').joined.slices.length).toBe(1);
  }
});
