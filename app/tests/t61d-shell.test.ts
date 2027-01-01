import { describe, expect, test } from 'vitest';
import type { ArgValue, CommandCall, Id, Mesh, Solid } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const all = (calls: readonly CommandCall[]) => {
    const r = commands.run(calls, { by: 'user' });
    if (!r.ok) throw new Error(`${calls[0]!.cmd}: ${r.say}`);
    return r;
  };
  const run = (cmd: string, args: { [k: string]: ArgValue }) => all([{ cmd, args }]);
  return { host, store, derive, commands, run, all };
}


/** Volume of a closed body; every side must have a neighbour. */
function body(s: Solid & Mesh): { volume: number; open: number } {
  const p = (i: number) => s.at.slice(i * 3, i * 3 + 3) as unknown as [number, number, number], edges = new Map<string, number>();
  let v = 0;
  for (const f of s.faces) {
    f.forEach((a, i) => { const b = f[(i + 1) % f.length]!, k = a < b ? `${a}/${b}` : `${b}/${a}`; edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1)); });
    for (let i = 1; i + 1 < f.length; i++) { const [a, b, c] = [p(f[0]!), p(f[i]!), p(f[i + 1]!)]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  }
  return { volume: v / 1e9, open: [...edges.values()].filter((n) => n).length };
}

describe('T61 D 13: shell', () => {
  const made = (m: ReturnType<typeof open>, path: number[][], set: Record<string, ArgValue>) => m.run('shell.draw', { path: path as never, set: set as never }).created.find((c) => m.store.element(c.id)?.k === 'shell')!.id;
  const solid = (m: ReturnType<typeof open>, id: Id) => body((m.derive.of(id)!.built.offers.volume as readonly (Solid & Mesh)[])[0]!);
  const q = (m: ReturnType<typeof open>, id: Id, key: string) => m.derive.of(id)!.built.quantities.find((x) => x.key === key)!.value;

  test('vault, dome and ruled are closed bodies with the right volume, turned outward', () => {
    const m = open();
    const v = made(m, [[0, 0], [10000, 0]], { form: 'vault', width: 6000, rise: 3000, thickness: 100 });
    expect(solid(m, v).open).toBe(0);
    expect(solid(m, v).volume / (Math.PI / 2 * (3.1 ** 2 - 9) * 10)).toBeCloseTo(1, 1);
    const d = made(m, [[30000, 0], [34000, 0]], { form: 'dome', rise: 4000, thickness: 100 });
    expect(solid(m, d).open).toBe(0);
    expect(solid(m, d).volume / (Math.PI * 2 / 3 * (4.1 ** 3 - 64))).toBeCloseTo(1, 1);
    const half = made(m, [[50000, 0], [54000, 0]], { form: 'dome', rise: 4000, thickness: 100, sweep: 180 });
    expect(solid(m, half).open).toBe(0);
    const r = made(m, [[0, 20000], [8000, 20000], [8000, 26000], [0, 26000]], { form: 'ruled', thickness: 100 });
    expect(solid(m, r).open).toBe(0);
    expect(solid(m, r).volume).toBeGreaterThan(4.8);
    // The same the other way round.
    expect(solid(m, made(m, [[0, 46000], [8000, 46000], [8000, 40000], [0, 40000]], { form: 'ruled', thickness: 100 })).volume).toBeGreaterThan(4.8);
  });

  test('an opening is a real hole, keeps its place when the vault grows, and can be closed', () => {
    const m = open(), v = made(m, [[0, 0], [10000, 0]], { form: 'vault', width: 6000, rise: 3000, thickness: 100 }), full = q(m, v, 'area');
    m.run('shell.opening', { a: [4000, -1000], b: [6000, 1000] });
    expect(solid(m, v).open).toBe(0);
    expect(full - q(m, v, 'area')).toBeGreaterThan(4);
    expect(full - q(m, v, 'area')).toBeLessThan(4.3);
    m.run('edit.settings', { els: [v], set: { width: 9000 } });
    expect(solid(m, v).open).toBe(0);
    m.run('edit.stretch', { part: `${v}:hole.1.1`, to: [8000, -1500] });
    expect(solid(m, v).open).toBe(0);
    m.run('shell.close', { els: [v], opening: '1' });
    m.run('edit.settings', { els: [v], set: { width: 6000 } });
    expect(q(m, v, 'area')).toBeCloseTo(full, 6);
    const d = made(m, [[30000, 0], [34000, 0]], { form: 'dome', rise: 4000 });
    m.run('shell.opening', { a: [31500, 800], b: [32600, 2200] });
    expect(solid(m, d).open).toBe(0);
  });

  test('a wall under a vault ends against it', () => {
    const m = open(), v = made(m, [[0, 0], [10000, 0]], { form: 'vault', width: 6000, rise: 3000, baseOffset: 2000 });
    const w = m.run('wall.draw', { path: [[0, 0], [10000, 0]] as never, set: { height: 9000 } }).created[0]!.id, across = m.run('wall.draw', { path: [[5000, -3000], [5000, 3000]] as never, set: { height: 9000 } }).created[0]!.id;
    m.run('shell.trimWalls', { els: [v] });
    expect(m.derive.of(w)!.placed.z[1]).toBeGreaterThan(4900);
    expect(m.derive.of(w)!.placed.z[1]).toBeLessThan(5010);
    expect(m.derive.of(across)!.placed.z[1]).toBeLessThan(5010);
  });
});
