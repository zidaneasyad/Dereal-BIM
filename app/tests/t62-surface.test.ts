import { describe, expect, test } from 'vitest';
import type { ArgValue, Id, PathShape } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { kinds } from '../src/core/slice';
import { computeHidden } from '../src/core/hidden';
import { surfaceAt } from '../src/core/paint';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const q = (id: Id, key: string) => derive.of(id)!.built.quantities.find(x => x.key === key)?.value ?? 0;
  return { host, store, derive, run, q, shape: (id: Id) => store.element(id)!.shape as PathShape };
}

type M = ReturnType<typeof open>;
/** The surfaces seen from each direction. */
const seen = (m: M, id: Id) => {
  const out: Record<string, Set<string>> = {};
  for (const s of m.derive.of(id)!.built.offers.volume!) for (const { rings, n } of kinds.get(s.solid)!.faces(s)) {
    const long = Math.hypot(...n), way = n.findIndex((v: number) => Math.abs(v) > 0.7 * long);
    if (way >= 0) (out[`${n[way]! > 0 ? '+' : '-'}${'xyz'[way]}`] ??= new Set()).add(surfaceAt(s, n[0], n[1], n[2], rings[0]!));
  }
  // The elevation leaves out level faces, so those are asked directly.
  for (const s of m.derive.of(id)!.built.offers.volume!) for (const z of [1, -1]) (out[`${z > 0 ? '+' : '-'}z`] ??= new Set()).add(surfaceAt(s, 0, 0, z, [{ p: [0, 0, 0] }]));
  return out;
};
const own = (m: M, id: Id) => m.derive.of(id)!.built.offers.volume!.map(s => s.mat).join();

describe('T62.6: surface override', () => {
  test('a wall outside, inside and edges, its material stays', () => {
    const m = open(), id = m.run('wall.draw', { path: [[0, 0], [5000, 0]], set: { height: 3000 } }).created[0]!.id, before = own(m, id);
    expect(m.derive.of(id)!.built.offers.volume!.some(s => s.paint)).toBe(false);
    m.run('edit.settings', { els: [id], set: { paintOut: 'm-a', paintIn: 'm-b', paintEdge: 'm-c' } });
    const s = seen(m, id);
    expect([...s['+y']!]).toEqual(['m-a']); expect([...s['-y']!]).toEqual(['m-b']);
    expect([...s['+z']!]).toEqual(['m-c']); expect([...s['-x']!]).toEqual(['m-c']);
    m.run('wall.reverse', { els: [id] });
    expect([...seen(m, id)['-y']!]).toEqual(['m-a']);
    expect(own(m, id).split(',').sort()).toEqual(before.split(',').sort());
    m.run('edit.settings', { els: [id], set: { paintOut: null, paintIn: null, paintEdge: null } });
    expect(m.derive.of(id)!.built.offers.volume!.some(s => s.paint)).toBe(false);
  });
  test('a round wall keeps its outside outside', () => {
    const m = open(), id = m.run('wall.draw', { path: [[0, 0], [4000, 0]], turns: [180], set: { height: 3000, paintOut: 'm-a', paintIn: 'm-b' } }).created[0]!.id, hits: Record<string, number> = {};
    for (const s of m.derive.of(id)!.built.offers.volume!) for (const { rings, n } of kinds.get(s.solid)!.faces(s)) {
      if (Math.abs(n[2]) > 1) continue;
      const [x, y] = rings[0]![0]!.p, out = (x - 2000) * n[0] + y * n[1] > 0, mat = surfaceAt(s, n[0], n[1], n[2], rings[0]!);
      hits[`${mat} ${out ? 'away' : 'to the centre'}`] = (hits[`${mat} ${out ? 'away' : 'to the centre'}`] ?? 0) + 1;
    }
    expect(Object.keys(hits).filter(k => /^m-[ab] /.test(k)).length).toBe(2);
  });
  test('top, edges and bottom of a slab, glass stays glass, and the syringe carries it', () => {
    const m = open(), slab = (x: number) => m.run('slab.draw', { path: [[x, 0], [x + 3000, 0], [x + 3000, 3000], [x, 3000]] }).created[0]!.id, a = slab(0), b = slab(9000);
    m.run('edit.settings', { els: [a], set: { paintTop: 'm-a', paintBottom: 'm-b' } });
    expect([...seen(m, a)['+z']!]).toContain('m-a'); expect([...seen(m, a)['-z']!]).toContain('m-b'); expect([...seen(m, a)['+x']!]).not.toContain('m-a');
    m.run('edit.apply', { from: a, els: [b] });
    expect([...seen(m, b)['+z']!]).toContain('m-a');
    const c = m.run('curtainwall.draw', { path: [[0, 9000], [6000, 9000]], set: { paintOut: 'm-a', paintIn: 'm-a', paintEdge: 'm-a' } }).created[0]!.id;
    expect(seen(m, c)['+y']).toEqual(new Set(['m-a', 'm-kaca']));
  });
  test('a 3D document shows the surface, and the own material where it is cut', () => {
    const m = open(), id = m.run('wall.draw', { path: [[0, 0], [5000, 0]], set: { height: 3000, paintOut: 'm-a', paintIn: 'm-a', paintEdge: 'm-a' } }).created[0]!.id;
    const solids = m.derive.of(id)!.built.offers.volume!, camera = { mode: 'iso' as const, orbit: { around: 200, up: 30 }, centre: [2500, 0] as const, centreZ: 1500, scale: 100, size: [140, 105] };
    const d = computeHidden([{ id, solids }], camera as never, { cut: { kind: 'z', z: 1500 } });
    expect(new Set(d.faces.filter(f => !f.cut).map(f => f.mat))).toEqual(new Set(['m-a']));
    expect(d.faces.some(f => f.cut)).toBe(true); expect(d.faces.some(f => f.cut && f.mat === 'm-a')).toBe(false);
  });
  test('a door takes a surface too, also while it is placed', () => {
    const m = open(), w = m.run('wall.draw', { path: [[0, 0], [5000, 0]] }).created[0]!.id, id = m.run('door.place', { host: w, dist: 1000, set: { paintEdge: 'm-a', paintTop: 'm-a', paintBottom: 'm-a' } }).created[0]!.id;
    expect([...seen(m, id)['+y']!]).toContain('m-a');
  });
});
