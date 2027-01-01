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

const closeTo = (a: number | undefined, b: number, by = 1) => expect(Math.abs((a ?? NaN) - b)).toBeLessThan(by);

describe('T61 D', () => {
  test('two railings that meet share one post and go on around the corner', () => {
    const { run, q, derive } = open();
    const a = run('railing.draw', { path: [[0, 0], [2000, 0]] }).created[0]!.id;
    expect(q(a, 'posts')).toBe(3);
    const b = run('railing.draw', { path: [[2000, 0], [2000, 2000]] }).created[0]!.id;
    expect(q(a, 'posts')! + q(b, 'posts')!).toBe(5);
    // The rail runs to the outer corner of the mitre.
    const far = Math.max(...derive.of(a)!.built.offers.volume!.flatMap(s => (s.solid === 'prism' && s.z[1] === 1000 ? s.region.flat().map(p => p.a[0]) : [])));
    closeTo(far, 2025);
  });

  test('a railing stands on the edge of a floor, goes along with it, and lets go when pulled away', () => {
    const { run, store, text, derive, host } = open();
    const slab = run('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]] }).created[0]!.id;
    const l = derive.of(slab)!.placed.offers.ledges!.find(x => x.part === 'outline')!;
    const id = run('railing.draw', { path: [l.pieces[0]!.a, ...l.pieces.map(p => p.b)], heights: l.z as unknown as ArgValue, on: `${slab}:outline`, set: { sideOffset: 50 } }).created[0]!.id;
    run('edit.stretch', { part: `${slab}:corner.2`, to: [5000, 3000], attached: true });
    expect((store.element(id)!.shape as PathShape).pts.some(p => p[0] === 5000)).toBe(true);
    const was = text();
    expect(format.write((format.read(format.write(store.project), host.modules) as unknown as { project: typeof store.project }).project).split('\n').slice(1).join('\n')).toBe(was);
    run('edit.move', { els: [id], by: [0, 500] });
    expect(store.element(id)!.links?.on).toBeUndefined();
  });

  test('a curtain wall divides itself, joins walls, and takes my changes', () => {
    const { run, q, derive, store, text } = open();
    const id = run('curtainwall.draw', { path: [[0, 0], [6000, 0]], set: { height: 3500 } }).created[0]!.id;
    // Five columns of 1200, rows at 2100, 2800.
    expect(q(id, 'panels')).toBe(15);
    run('curtainwall.part', { el: id, along: 600, up: 1000, do: 'solid' });
    run('curtainwall.part', { el: id, along: 600, up: 2100, do: 'remove' });
    expect(q(id, 'panels')).toBe(14);
    closeTo(q(id, 'solidArea'), 2.6, 0.5);
    run('curtainwall.part', { el: id, along: 600, up: 1000, do: 'divide' });
    run('curtainwall.part', { el: id, along: 1200, up: 1000, do: 'move', mm: 1500 });
    expect(q(id, 'panels')).toBe(15);
    const was = text();
    run('wall.draw', { path: [[6000, 0], [6000, 4000]] });
    const d = derive.of(id)!;
    expect(d.built.issues).toEqual([]);
    expect(Math.max(...d.built.offers.faces!.map(f => f.line.b[0]))).not.toBe(6000);
    store.undo();
    expect(text()).toBe(was);
  });

  test('a door takes the place of a panel, and the room behind is closed', () => {
    const { run, q, derive } = open();
    const [cw] = run('curtainwall.draw', { path: [[0, 0], [6000, 0]], set: { height: 3500 } }).created.map(c => c.id);
    const before = q(cw!, 'panels')!;
    const door = run('door.place', { host: cw!, at: [1900, 0] }).created[0]!.id, d = derive.of(door)!;
    closeTo(d.placed.hole!.s![0], 1225); closeTo(d.placed.hole!.s![1], 2375); closeTo(d.placed.z[1], 2075);
    expect(d.placed.hole!.fits).toBe(true);
    expect(q(cw!, 'panels')).toBe(before - 1);
    run('wall.draw', { path: [[0, 0], [0, 4000], [6000, 4000], [6000, 0]] });
    const z = run('zone.place', { at: [3000, 2000] }).created[0]!.id;
    expect(q(z, 'area')).toBeGreaterThan(20);
  });

  test('staggered, diagonal, wavy and hand-drawn grids leave no gap and no overlap', () => {
    const { run, q } = open();
    for (const set of [{ stagger: true }, { diagonal: true }, { colRule: 'wave', colCount: 6 }, { through: 'rows' }, { own: { lines: [[[0, 0], [6000, 3500]]] } }]) {
      const id = run('curtainwall.draw', { path: [[0, 0], [6000, 0]], set: { height: 3500, frameWidth: 10, ...set } as unknown as ArgValue }).created[0]!.id;
      const glass = q(id, 'glassArea')!;
      expect(glass).toBeGreaterThan(20.1); expect(glass).toBeLessThan(21);
    }
  });
});
