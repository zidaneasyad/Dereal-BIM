import { describe, expect, test } from 'vitest';
import type { ArgValue, Id, PathShape, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const tryRun = (cmd: string, args: { [k: string]: ArgValue }) => commands.run([{ cmd, args }], { by: 'user' });
  const q = (id: Id, key: string) => derive.of(id)?.built.quantities.find(x => x.key === key)?.value;
  const text = () => format.write(store.project).split('\n').slice(1).join('\n');
  return { host, store, derive, commands, run, tryRun, q, text };
}
const pts = (m: ReturnType<typeof open>, id: string) => (m.store.element(id)!.shape as PathShape).pts;

describe('T61 E', () => {
  test('steps stay inside their limits and end where the line ends; landings stay where they were clicked', () => {
    const m = open(), id = m.run('stair.draw', { path: [[0, 0], [5000, 0]] }).created[0]!.id;
    expect(pts(m, id)[1]![0]).toBeCloseTo(5000, 1);
    expect(m.q(id, 'tread')).toBeGreaterThanOrEqual(250); expect(m.q(id, 'riser')).toBeLessThanOrEqual(180);
    // Too long for its limits: the usual steps, and the end comes to them.
    const long = m.run('stair.draw', { path: [[0, 5000], [9000, 5000]] }).created[0]!.id;
    expect(pts(m, long)[1]![0]).toBeCloseTo(5320, 1);
    // A landing on a straight line.
    const two = m.run('stair.draw', { path: [[0, 9000], [3000, 9000], [8000, 9000]] }).created[0]!.id;
    const land = m.derive.of(two)!.placed.offers.ledges!.find(l => l.part === 'landing.0')!, xs = land.pieces.map(p => p.a[0]);
    expect(Math.min(...xs)).toBeGreaterThan(2000); expect(Math.max(...xs)).toBeCloseTo(3500, 0);
    expect(m.derive.issues().filter(i => i.level !== 'note')).toEqual([]);
  });

  test('slope: two are given, the third follows, and too steep is said', () => {
    const m = open(), id = m.run('stair.draw', { path: [[0, 0], [4000, 0]], set: { surface: 'slope', height: 600, slope: 8 } }).created[0]!.id;
    expect(pts(m, id)[1]![0]).toBeCloseTo(7500, 1);
    m.run('edit.settings', { els: [id], set: { follows: 'slope', run: 5000 } });
    expect([m.q(id, 'slope'), pts(m, id)[1]![0]].map(x => Math.round(x! * 100) / 100)).toEqual([12, 5000]);
    expect(m.derive.issues().map(i => i.code)).toEqual(['stair:slope']);
    m.run('edit.settings', { els: [id], set: { follows: 'height', run: 0, slope: 5 } });
    expect(m.q(id, 'rise')).toBeCloseTo(250, 0);
    // 1000 wide, 150 thick square to the slope, less the wedges at its foot.
    expect(m.q(id, 'volume')).toBeGreaterThan(0.5); expect(m.q(id, 'volume')).toBeLessThan(0.76);
  });

  test('every way of being carried gives a body, steps and slope, straight and with turns', () => {
    const m = open();
    for (const surface of ['steps', 'slope']) for (const structure of ['concrete', 'side stringers', 'spine', 'cantilever']) for (const turn of ['landing', 'winders']) {
      const id = m.run('stair.draw', { path: [[0, 0], [3000, 0], [3000, 9000]], set: { surface, structure, turn, height: 1400, fit: 'keep tread', finish: 20 } }).created[0]!.id, all = m.derive.of(id)!.built.offers.volume!;
      expect(all.length).toBeGreaterThan(2);
      for (const s of all) if (s.solid === 'prism') { expect(s.z[1]).toBeGreaterThan(s.z[0]); expect(s.z[1]).toBeLessThan(1900); expect(s.z[0]).toBeGreaterThan(-0.01); }
      m.run('edit.delete', { els: [id] });
    }
  });

  test('one corner can have winders while the others keep a landing', () => {
    const m = open(), id = m.run('stair.draw', { path: [[0, 0], [2500, 0], [2500, 3000], [6000, 3000]] }).created[0]!.id;
    const lands = () => m.derive.of(id)!.placed.offers.ledges!.filter(l => l.level).length;
    expect(lands()).toBe(2);
    m.run('stair.turn', { els: [id], to: 'winders', corner: 1 });
    expect(lands()).toBe(1);
  });

  test('it starts on and arrives at a floor of any height, follows it, and a railing stands on its side', () => {
    const m = open(), stage = m.run('slab.draw', { path: [[2000, -2000], [8000, -2000], [8000, 2000], [2000, 2000]], set: { level: 900 } }).created[0]!.id;
    const id = m.run('stair.draw', { path: [[0, 0], [2000, 0]] }).created[0]!.id, el = () => m.store.element(id)!;
    expect([el().set!.height, el().links!.to]).toEqual([900, { el: stage, part: 'outline' }]);
    m.run('edit.settings', { els: [stage], set: { level: 1050 } });
    expect(el().set!.height).toBe(1050);
    const side = m.derive.of(id)!.placed.offers.ledges!.find(l => l.part === 'side.left')!;
    const rail = m.run('railing.draw', { path: [side.pieces[0]!.a, ...side.pieces.map(p => p.b)], heights: side.z as unknown as ArgValue, on: `${id}:side.left`, set: { sideOffset: 50 } }).created[0]!.id;
    m.run('edit.settings', { els: [stage], set: { level: 1200 } });
    expect(Math.max(...(m.store.element(rail)!.shape as PathShape).heights!)).toBe(1200);
    m.run('edit.settings', { els: [id], set: { height: 800 } });
    expect(el().links).toBeUndefined();
  });

  test('older files: steel and wood become side stringers', () => {
    const m = open(), old = m.host.modules.get('stair')!.migrations![0]!.run({ structure: 'wood' });
    expect(old).toEqual({ fit: 'keep tread', share: 'shared', structure: 'side stringers', beamMaterial: 'm-kayu' });
  });
});
