import { describe, expect, test } from 'vitest';
import type { AreaShape, ArgValue, Id, PathShape, Pt, ToolInput } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const q = (id: Id, key: string) => derive.of(id)!.built.quantities.find(x => x.key === key)?.value ?? 0;
  return { host, store, derive, run, q, shape: (id: Id) => store.element(id)!.shape as PathShape };
}

/** Draws with the circle tool of one element: centre, then a typed radius. */
function round(m: ReturnType<typeof open>, kind: string, radius: number): Id[] {
  const tool = m.host.modules.get(kind)!.tools!.find(t => t.mode === 'circle')!, story = [...m.store.project.records.values()].find(r => r.k === 'story')!.id;
  const k = { points: { centre: [0, 0], through: [100, 0] }, parts: {}, numbers: { radius }, chain: [], selection: [], story, settings: { set: {} } } as unknown as ToolInput;
  return tool.calls(k, null)!.flatMap(c => m.run(c.cmd, c.args as { [k: string]: ArgValue }).created.map(r => r.id));
}
const far = (pts: readonly Pt[]) => pts.map(p => Math.round(Math.hypot(...p)));

describe('T62.4: circle', () => {
  for (const kind of ['line', 'beam', 'railing', 'vine', 'stripfooting', 'slab', 'fill', 'cutout']) test(`${kind}: one circle, pulled to another radius, no errors`, () => {
    const m = open(), ids = round(m, kind, 2000), id = ids[0]!, ring = () => { const s = m.store.element(id)!.shape as PathShape | AreaShape; return s.base === 'area' ? s.outline : s; };
    expect(ids.length).toBe(1);
    expect(new Set(far(ring().pts))).toEqual(new Set([2000]));
    expect(m.derive.of(id)!.built.issues.filter(i => i.level === 'error')).toEqual([]);
    m.run('edit.stretch', { part: `${id}:edge.0`, to: [0, 3000] });
    expect(new Set(far(ring().pts))).toEqual(new Set([3000]));
    m.run('edit.round', { els: [id], radius: 2500 });
    expect(new Set(far(ring().pts))).toEqual(new Set([2500]));
  });
  test('two half walls stay one circle when one of them is pulled; outside is out', () => {
    const m = open(), ids = round(m, 'wall', 3000);
    expect(ids.length).toBe(2);
    m.run('edit.stretch', { part: `${ids[0]}:ref`, to: [0, -4000] });
    for (const id of ids) { expect(new Set(far(m.shape(id).pts))).toEqual(new Set([4000])); expect(m.shape(id).turns).toEqual([-180]); }
    m.run('edit.round', { els: ids, radius: 3500 });
    for (const id of ids) expect(new Set(far(m.shape(id).pts))).toEqual(new Set([3500]));
  });
  test('a circle line opens into an arc and closes again; its middle node stays', () => {
    const m = open(), id = round(m, 'line', 1000)[0]!;
    m.run('edit.round', { els: [id], arc: 90 });
    expect(m.shape(id).turns).toEqual([90]);
    expect(m.shape(id).pts.map(p => p.map(Math.round))).toEqual([[1000, 0], [0, 1000]]);
    m.run('edit.round', { els: [id], arc: 360 });
    expect(m.shape(id).turns).toEqual([180, 180]);
    expect(() => m.run('edit.removeCorner', { corner: `${id}:corner.1` })).toThrow();
  });
  test('a round stair climbs the whole storey', () => {
    const m = open(), id = round(m, 'stair', 900)[0]!;
    expect(m.derive.of(id)!.built.issues).toEqual([]);
    expect(m.q(id, 'tread') * (m.q(id, 'risers') - 1)).toBeCloseTo(1800 * Math.PI, 0);
  });
});
