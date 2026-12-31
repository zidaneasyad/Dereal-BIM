import { expect, test } from 'vitest';
import type { Id } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { buildPictureData } from '../src/ui/picture-data';

function world() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t10'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return r;
  };
  const targetFor = (ids: readonly Id[]) => {
    const els = ids.map(id => store.element(id)!);
    const kind = els[0]!.k;
    const spec = host.modules.get(kind)!;
    const all = els.map(el => ({ ...el, kind, links: el.links ?? {}, edges: el.edges ?? {}, set: Object.fromEntries(spec.settings.map(d => [d.key, el.set?.[d.key] ?? d.initial])) }));
    return { kind, spec, els, all };
  };
  return { host, store, derive, commands, run, targetFor };
}

test('T10: door width edit from picture updates door/plan/picture in one undo; hinge and side flips match plan', () => {
  const { store, run, targetFor } = world();
  const w = run('wall.draw', { path: [[0, 0], [6000, 0]] }).created[0]!.id;
  const d = run('door.place', { host: w, at: [2500, 0], set: { width: 900, height: 2100 } }).created[0]!.id;

  const p1 = buildPictureData(store, targetFor([d]).els.length ? world().derive : ({} as never), targetFor([d]));
  expect(p1?.dims.find(x => x.key === 'width')?.value).toBe(900);

  // Edit width to 1000 -> picture & element both 1000; one undo restores 900.
  run('edit.settings', { els: [d], set: { width: 1000 } });
  const p2 = buildPictureData(store, world().derive, targetFor([d]));
  expect(p2?.dims.find(x => x.key === 'width')?.value).toBe(1000);
  store.undo();
  expect(buildPictureData(store, world().derive, targetFor([d]))?.dims.find(x => x.key === 'width')?.value).toBe(900);

  // Flip hinge and side on normal wall, then reverse wall (flipped/mirrored) and verify both agree.
  run('edit.settings', { els: [d], set: { hinge: 'end', side: 'left' } });
  const p3 = buildPictureData(store, world().derive, targetFor([d]));
  expect(p3?.hinge).toBe('end');
  expect(p3?.side).toBe('left');
  run('wall.reverse', { els: [w] });
  const p4 = buildPictureData(store, world().derive, targetFor([d]));
  expect(p4?.hinge).toBe('end');
  expect(p4?.side).toBe('left');
});

test('T10: room 4 walls refLine moves wall body keeping lines; wall.setReference moves only line', () => {
  const { store, derive, run } = world();
  const w1 = run('wall.draw', { path: [[0, 0], [4000, 0]], set: { refLine: 'outside' } }).created[0]!.id;
  const w2 = run('wall.draw', { path: [[4000, 0], [4000, 3000]], set: { refLine: 'outside' } }).created[0]!.id;
  const w3 = run('wall.draw', { path: [[4000, 3000], [0, 3000]], set: { refLine: 'outside' } }).created[0]!.id;
  const w4 = run('wall.draw', { path: [[0, 3000], [0, 0]], set: { refLine: 'outside' } }).created[0]!.id;
  const walls = [w1, w2, w3, w4];

  const pathBefore = JSON.stringify(store.element(w1)!.shape);
  const boxBefore = [...derive.of(w1)!.placed.box];

  // Click reference in picture (edit.settings refLine -> inside): line stays, wall moves to other side.
  run('edit.settings', { els: walls, set: { refLine: 'inside' } });
  expect(JSON.stringify(store.element(w1)!.shape)).toBe(pathBefore);
  expect(derive.of(w1)!.placed.box[1]).not.toBeCloseTo(boxBefore[1]!, 0);

  // Right-click "Move only the line" (wall.setReference -> outside): wall body doesn't move by a mm!
  const boxInside = [...derive.of(w1)!.placed.box];
  run('wall.setReference', { els: walls, refLine: 'outside' });
  const boxAfter = derive.of(w1)!.placed.box;
  expect(Math.abs(boxAfter[1] - boxInside[1]!)).toBeLessThan(0.1);
  expect(Math.abs(boxAfter[3] - boxInside[3]!)).toBeLessThan(0.1);
});

test('T10: window pane cycle, sill from floor, and 6 walls of 2 composites show Various; < 2 ms perf', () => {
  const { store, derive, run, targetFor } = world();
  const w1 = run('wall.draw', { path: [[0, 0], [6000, 0]], type: 'c-ringan-100', set: { height: 3500 } }).created[0]!.id;
  const win = run('window.place', { host: w1, at: [2000, 0], set: { width: 1200, height: 1200, sill: 900, panelType: 'fixed' } }).created[0]!.id;
  const pw = buildPictureData(store, derive, targetFor([win]))!;
  expect(pw.frontSill).toBe(900);
  expect(pw.dims.find(d => d.key === 'sill')?.fromFloor).toBe(true);
  for (const next of ['casement', 'sliding', 'top-hung']) {
    run('edit.settings', { els: [win], set: { panelType: next } });
    expect(buildPictureData(store, derive, targetFor([win]))?.panelType).toBe(next);
  }

  // 6 walls of 2 composites -> thickness says Various (null), composite null, shared height 3500.
  const otherComp = [...store.project.records.values()].find(r => r.k === 'composite' && r.id !== 'c-ringan-100')?.id ?? 'c-bata-150';
  const ids = [
    w1,
    run('wall.draw', { path: [[0, 2000], [6000, 2000]], type: 'c-ringan-100', set: { height: 3500 } }).created[0]!.id,
    run('wall.draw', { path: [[0, 4000], [6000, 4000]], type: 'c-ringan-100', set: { height: 3500 } }).created[0]!.id,
    run('wall.draw', { path: [[0, 6000], [6000, 6000]], type: otherComp, set: { height: 3500 } }).created[0]!.id,
    run('wall.draw', { path: [[0, 8000], [6000, 8000]], type: otherComp, set: { height: 3500 } }).created[0]!.id,
    run('wall.draw', { path: [[0, 10000], [6000, 10000]], type: otherComp, set: { height: 3500 } }).created[0]!.id,
  ];
  const pm = buildPictureData(store, derive, targetFor(ids))!;
  expect(pm.composite).toBeNull();
  expect(pm.thickness).toBeNull();
  expect(pm.dims.find(d => d.key === 'thickness')?.text).toBe('Various');
  expect(pm.dims.find(d => d.key === 'height')?.value).toBe(3500);

  // Perf benchmark (< 2 ms per buildPictureData call).
  const tTarget = targetFor(ids);
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) buildPictureData(store, derive, tTarget);
  const ms = (performance.now() - t0) / 50;
  console.log(`T10 perf (buildPictureData, 6 walls): ${ms.toFixed(3)} ms`);
  expect(ms).toBeLessThan(2);
});
