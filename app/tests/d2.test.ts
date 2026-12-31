import { expect, test } from 'vitest';
import { Box3, PerspectiveCamera } from 'three';
import type { Id } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { pullMany } from '../src/core/tool/heights';
import { emptyProject } from '../src/library/start';
import { occluded, project, rayAt, type P3 } from '../src/view3d/pointer';
import type { Body } from '../src/view3d/scene';

function makeQuadWall(x0: number, y: number, x1: number, z1: number): { bodies: Body[]; box: Box3 } {
  const pos = [
    x0, y, 0, x1, y, 0, x1, y, z1,
    x0, y, 0, x1, y, z1, x0, y, z1,
  ];
  const nor = [
    0, -1, 0, 0, -1, 0, 0, -1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0,
  ];
  const box = new Box3().setFromArray(new Float32Array(pos));
  return { bodies: [{ pos, nor, mat: 'm', uprights: [] }], box };
}

test('D2 repair 1: 3D datum bubbles behind walls are occluded; 40 bubbles + 300 walls < 16 ms', () => {
  const cam = new PerspectiveCamera(45, 16 / 9, 100, 100000);
  cam.position.set(5000, -12000, 3000);
  cam.up.set(0, 0, 1);
  cam.lookAt(5000, 0, 1200);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const lens = { camera: cam, at: { left: 0, top: 0, width: 1280, height: 720 } };

  const wall = makeQuadWall(0, 0, 10000, 3500);
  const behind: P3 = [5000, 4000, 5];
  const front: P3 = [5000, -4000, 5];
  const testPoint = (p: P3, shown: [Id, { bodies: Body[]; box: Box3 }][]) => {
    const s = project(lens, p)!;
    const aim = rayAt(lens, s[0], s[1]);
    const o = aim.ray.origin, d = aim.ray.direction;
    const maxT = (p[0] - o.x) * d.x + (p[1] - o.y) * d.y + (p[2] - o.z) * d.z;
    return occluded(aim, shown, maxT);
  };
  expect(testPoint(behind, [['w1', wall]])).toBe(true);
  expect(testPoint(front, [['w1', wall]])).toBe(false);

  // 40 bubbles + 300 walls timing
  const walls: [Id, { bodies: Body[]; box: Box3 }][] = Array.from({ length: 300 }, (_, i) => {
    const row = Math.floor(i / 20), col = i % 20;
    return [`w${i}`, makeQuadWall(col * 3000, row * 3000, col * 3000 + 2500, 3500)];
  });
  const bubbles: P3[] = Array.from({ length: 40 }, (_, i) => [(i % 20) * 3000 + 1250, i < 20 ? -2000 : 48000, 5]);
  const t0 = performance.now();
  for (const b of bubbles) testPoint(b, walls);
  const ms = performance.now() - t0;
  console.log(`D2 perf (40 bubbles, 300 walls): ${ms.toFixed(2)} ms`);
  expect(ms).toBeLessThan(16);
});

test('D2 repair 2: pullMany moves matching selected heights together in one undo step; single selection moves only one', () => {
  const host = createHost(findModules());
  const store = createStore(emptyProject('d2'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return r;
  };
  const w1 = run('wall.draw', { path: [[0, 0], [4000, 0]], set: { height: 3500 } }).created[0]!.id;
  const w2 = run('wall.draw', { path: [[0, 3000], [4000, 3000]], set: { height: 3500 } }).created[0]!.id;
  const w3 = run('wall.draw', { path: [[6000, 0], [10000, 0]], set: { height: 2500 } }).created[0]!.id;
  run('group.make', { els: [w1, w2] });

  // Group selected: both 3500 walls move to 4000 in one undo step; 2500 wall untouched.
  const multi = pullMany({ store, derive, host, commands }, store.element(w1)!, [w1, w2, w3], 'top')!;
  expect(multi.ids).toEqual([w1, w2]);
  const r1 = commands.run(multi.calls(4000), { by: 'user' });
  expect(r1.ok).toBe(true);
  expect(derive.of(w1)!.placed.z[1]).toBeCloseTo(4000, 1);
  expect(derive.of(w2)!.placed.z[1]).toBeCloseTo(4000, 1);
  expect(derive.of(w3)!.placed.z[1]).toBeCloseTo(2500, 1);

  // One undo restores both walls.
  store.undo();
  expect(derive.of(w1)!.placed.z[1]).toBeCloseTo(3500, 1);
  expect(derive.of(w2)!.placed.z[1]).toBeCloseTo(3500, 1);

  // Suspended group (only w1 selected): only w1 moves.
  const single = pullMany({ store, derive, host, commands }, store.element(w1)!, [w1], 'top')!;
  expect(single.ids).toEqual([w1]);
  expect(commands.run(single.calls(4200), { by: 'user' }).ok).toBe(true);
  expect(derive.of(w1)!.placed.z[1]).toBeCloseTo(4200, 1);
  expect(derive.of(w2)!.placed.z[1]).toBeCloseTo(3500, 1);
});
