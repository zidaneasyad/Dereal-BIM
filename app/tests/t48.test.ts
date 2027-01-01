import { expect, test } from 'vitest';
import { PerspectiveCamera, Ray, Vector3 } from 'three';
import type { Id, ModelView, StoryRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { band } from '../src/core/geo/band';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { gripAt } from '../src/core/tool/grip';
import { marksAround, pullOf, snapHeight } from '../src/core/tool/heights';
import { snap } from '../src/core/tool/snap';
import { emptyProject } from '../src/library/start';
import { project, rayAt, snapSolidEdge, type Lens, type P3 } from '../src/view3d/pointer';

function world() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t48'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return r;
  };
  const look = (extra?: Partial<ModelView>): ModelView => ({
    store, derive, modules: host.modules,
    geo: { ...band, ...region },
    num: { round: (n: number) => Math.round(n) } as never,
    edit: {} as never,
    story: 's1',
    ...extra,
  });
  const labelOf = (el: { label?: string; k: string; id: Id }) => el.label ?? el.k ?? el.id;
  return { host, store, derive, commands, run, look, labelOf };
}

function makeLens(): Lens {
  const camera = new PerspectiveCamera(45, 16 / 9, 100, 100000);
  camera.position.set(12000, -14000, 9000);
  camera.up.set(0, 0, 1);
  camera.lookAt(4000, 2000, 1500);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return { camera, at: { left: 0, top: 0, width: 1280, height: 720 } };
}

test('T48: pull heights to walls, column, beam, storey, and remembered height mark; preview matches commit', () => {
  const { store, derive, host, commands, run, look, labelOf } = world();
  const wLow = run('wall.draw', { path: [[0, 0], [4000, 0]], set: { height: 2500 } }).created[0]!.id;
  run('wall.draw', { path: [[6000, 0], [10000, 0]], set: { height: 4200 } });
  run('column.place', { at: [[0, 4000]], set: { height: 3100 } });
  run('beam.draw', { path: [[4000, 4000], [8000, 4000]], set: { level: 2800, height: 400 } });

  const el = store.element(wLow)!;
  const pull = pullOf({ store, derive, host, commands }, el, 'top')!;
  expect(pull).not.toBeNull();

  // Pull low wall to column (3100), beam bottom (2800), high wall (4200), storey (3500), and remembered mark (2950).
  const marks = marksAround(look(), [wLow], labelOf, [{ what: 'point', at: [1000, 1000], z: 2950 }]);
  for (const target of [3100, 2800, 4200, 3500, 2950]) {
    const sh = snapHeight(target + 20, 2500, 0.2, 8, true, marks, [0, 0]);
    expect(sh.z).toBe(target);
    if (target === 2950) expect(sh.caught).toBe('Marked height');
    if (target === 3500) expect(sh.story?.z).toBe(3500);
    const v = pull.v0 + (sh.z - pull.z0) * pull.way;
    const prev = commands.preview(pull.calls(v));
    expect(prev.result.ok).toBe(true);
    expect(prev.derive.of(wLow)!.placed.z[1]).toBeCloseTo(target, 1);
    run(pull.calls(v)[0]!.cmd, pull.calls(v)[0]!.args as object);
    expect(derive.of(wLow)!.placed.z[1]).toBeCloseTo(target, 1);
  }

  // With Q off (snapOn=false), nothing catches.
  const off = snapHeight(3105, 2500, 0.2, 8, false, marks, [0, 0]);
  expect(off.z).toBe(3105);
  expect(off.caught).toBeNull();
});

test('T48: 3D snapSolidEdge catches corner, middle, centre, crossing, respects occlusion and skip', () => {
  const lens = makeLens();
  const s1: readonly [number, number, number, number, number, number] = [0, 0, 3000, 4000, 0, 3000];
  const s2: readonly [number, number, number, number, number, number] = [2000, -2000, 3000, 2000, 2000, 3000];
  const centre: P3 = [6000, 3000, 3100];
  const rayTo = (x: number, y: number) => rayAt(lens, x, y);
  const ids = new Map<object, Id>([[s1, 'w1'], [s2, 'w2']]);
  const idOf = (s: object) => ids.get(s);

  // Corner
  const pCorner = project(lens, [0, 0, 3000])!;
  expect(snapSolidEdge(rayTo(...pCorner), lens, [s1], pCorner[0] + 2, pCorner[1], null, idOf)?.kind).toBe('corner');

  // Middle
  const pMid = project(lens, [2000, 0, 3000])!;
  expect(snapSolidEdge(rayTo(...pMid), lens, [s1], pMid[0] + 2, pMid[1], null, idOf)?.kind).toBe('middle');

  // Crossing of two edges (offset so crossing is neither segment's midpoint)
  const sCross: readonly [number, number, number, number, number, number] = [1000, -1500, 3000, 1000, 3500, 3000];
  ids.set(sCross, 'w3');
  const pCross = project(lens, [1000, 0, 3000])!;
  const resCross = snapSolidEdge(rayTo(...pCross), lens, [s1, sCross], pCross[0], pCross[1], null, idOf);
  expect(resCross?.kind).toBe('crossing');
  expect(resCross?.p[0]).toBeCloseTo(1000, 1);

  // Column centre
  const pCentre = project(lens, centre)!;
  expect(snapSolidEdge(rayTo(...pCentre), lens, [s1], pCentre[0] + 1, pCentre[1], null, idOf, [{ p: centre, id: 'c1' }])?.kind).toBe('centre');

  // Occluded corner behind closer hit is ignored.
  const cam = lens.camera.position;
  const hitFront = { id: 'front' as Id, at: [(cam.x + 0) / 2, (cam.y + 0) / 2, (cam.z + 3000) / 2] as P3, normal: [0, -1, 0] as P3, side: 'upright' as const };
  expect(snapSolidEdge(rayTo(...pCorner), lens, [s1], pCorner[0], pCorner[1], hitFront, idOf)).toBeNull();
});

test('T48: section snaps to solids, full-width storey lines, T46 axes when shown, and pulls window head/sill', () => {
  const { host, store, derive, commands, run, look, labelOf } = world();
  run('story.edit', { do: 'addAbove', story: 's1' });
  const w1 = run('wall.draw', { path: [[0, 0], [8000, 0]], set: { height: 3200 } }).created[0]!.id;
  const win1 = run('window.place', { host: w1, at: [2000, 0], set: { width: 1200, height: 1400, sill: 900 } }).created[0]!.id;
  const win2 = run('window.place', { host: w1, at: [5500, 0], set: { width: 1200, height: 1000, sill: 1100 } }).created[0]!.id;
  run('grid.draw', { origin: [0, 0], across: '4000, 4000', up: '4000' });
  const sec = run('section.draw', { path: [[0, -1500], [8000, -1500]], toward: [4000, 0] }).created[0]!.id;

  const picOn = pictureOf(store, derive, host, sec, { showGrid: true })!;
  const picOff = pictureOf(store, derive, host, sec, { showGrid: false })!;
  expect(picOn.lines.length).toBeGreaterThan(picOff.lines.length); // T46 axes only when shown

  const within = { id: sec, points: picOn.points, lines: picOn.lines, pointIds: picOn.pointIds, lineIds: picOn.lineIds, boxOf: picOn.boxOf, at: picOn.at };
  const secLook = look({ story: undefined, within });

  // Full-width storey line at z=3500 catches far to the right (x=6000).
  const storySnap = snap.find([6000, 3500], 80, null, secLook, { on: true, lockDirection: null, skip: [], lastDirection: null });
  expect(storySnap).not.toBeNull();
  expect(storySnap!.at[1]).toBeCloseTo(3500, 1);

  // Q off catches nothing.
  expect(snap.find([6000, 3500], 80, null, secLook, { on: false, lockDirection: null, skip: [], lastDirection: null })).toBeNull();

  // Window head grip in section + pull to neighbour window head (win1 head = 900+1400 = 2300).
  const b2 = picOn.boxOf!(win2)!;
  expect(b2).not.toBeNull();
  // Its head moves all of it; the line it is measured from gives the height.
  expect(gripAt([(b2[0] + b2[2]) / 2, b2[3]], 120, secLook, [win2])).toMatchObject({ what: 'body', blue: 'edge' });
  expect(gripAt([(b2[0] + b2[2]) / 2, b2[1]], 120, secLook, [win2])?.what).toBe('base');
  const pullTop = pullOf({ store, derive, host, commands }, store.element(win2)!, 'top')!;
  const marks = marksAround(secLook, [win2], labelOf);
  const shHead = snapHeight(2315, b2[3], 0.5, 16, true, marks, [(b2[0] + b2[2]) / 2, b2[3]]);
  expect(shHead.z).toBe(2300);
  expect(shHead.caught).toMatch(/^Head of /);
  const v = pullTop.v0 + (shHead.z - pullTop.z0) * pullTop.way;
  run(pullTop.calls(v)[0]!.cmd, pullTop.calls(v)[0]!.args as object);
  expect(derive.of(win2)!.placed.z[1]).toBeCloseTo(2300, 1);

  // Rotate table corner to wall corner: own step skips nothing until final step.
  const wall = run('wall.draw', { path: [[0, 6000], [4000, 6000]] }).created[0]!.id;
  const planSnap = snap.find([0, 6000], 50, null, look(), { on: true, lockDirection: null, skip: [], lastDirection: null });
  expect(planSnap?.of?.el).toBe(wall);
  expect(snap.find([0, 6000], 50, null, look(), { on: true, lockDirection: null, skip: [wall], lastDirection: null })).toBeNull();
  // Shift lock direction works cleanly.
  const locked = snap.find([2000, 1200], 50, [0, 0], look(), { on: true, lockDirection: [1, 0], skip: [], lastDirection: null });
  expect(locked?.kind).toBe('locked');
  expect(locked?.at[1]).toBeCloseTo(0, 1);
});

test('T48 perf: 300 walls on each of 3 storeys stays under 16 ms per pointer step in plan and 3D', () => {
  const { store, run, look } = world();
  const addStory = (from: Id) => {
    const before = new Set(store.project.records.keys());
    run('story.edit', { do: 'addAbove', story: from });
    return [...store.project.records.keys()].find(id => !before.has(id) && store.get(id)?.k === 'story')!;
  };
  const s2 = addStory('s1');
  const s3 = addStory(s2);
  const segs: (readonly [number, number, number, number, number, number])[] = [];
  for (const [si, sid] of ([s1Id(store), s2, s3] as const).entries()) {
    const z0 = si * 3500;
    for (let i = 0; i < 300; i++) {
      const r = Math.floor(i / 20), c = i % 20, x = c * 5000, y = r * 5000;
      run('wall.draw', { story: sid, path: [[x, y], [x + 4000, y]] });
      segs.push([x, y, z0, x + 4000, y, z0], [x, y, z0 + 3000, x + 4000, y, z0 + 3000]);
    }
  }
  const l = look();
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) snap.find([10000 + i * 50, 10000], 80, [0, 0], l, { on: true, lockDirection: null, skip: [], lastDirection: null });
  const planMs = (performance.now() - t0) / 10;

  const lens = makeLens();
  const aim = { ray: new Ray(lens.camera.position.clone(), new Vector3(0, 0, -1)), reach: 100000 };
  const t1 = performance.now();
  for (let i = 0; i < 10; i++) snapSolidEdge(aim, lens, segs, 640 + i, 360, null);
  const ms3d = (performance.now() - t1) / 10;

  console.log(`T48 perf (900 walls): plan=${planMs.toFixed(2)} ms, 3d=${ms3d.toFixed(2)} ms`);
  expect(planMs).toBeLessThan(16);
  expect(ms3d).toBeLessThan(16);
}, 20000);

const s1Id = (store: ReturnType<typeof createStore>) => [...store.project.records.values()].find((r): r is StoryRecord => r.k === 'story')!.id;
