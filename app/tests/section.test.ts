import { expect, test } from 'vitest';
import type { ElementRecord, PlanItem, Prism } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { draw, pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function world() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), (k) => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); expect(r).toMatchObject({ ok: true }); return (r as unknown as { created: { id: string }[] }).created[0]?.id ?? ''; };
  return { host, store, commands, run, picture: (id: string) => pictureOf(store, derive, host, id)! };
}
const cuts = (items: readonly PlanItem[], when = 'fine') => items.flatMap((i) => (i.t === 'fill' && i.when === when ? [{ mat: i.mat, box: region.box(i.region).map(Math.round) }] : []));
const size = (r: readonly number[]) => [r[2]! - r[0]!, r[3]! - r[1]!];
const near = { priority: () => 500, stories: [], ground: -300 };
const block = (x: number, y: number, w: number, d: number, h: number, more: Partial<Prism> = {}) => {
  const p = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]] as const;
  return { solid: 'prism' as const, region: [p.map((a, i) => ({ a, b: p[(i + 1) % 4]!, turn: 0 }))], z: [0, h] as const, mat: 'm', ...more };
};
const edges = (items: readonly PlanItem[]) => items.flatMap((i) => (i.t === 'line' && i.pen === 'edge' && !i.when ? i.pieces : []));

test('a wall cut across shows its layers, and a door leaves a hole with the wall above it', () => {
  const { run, picture } = world();
  const wall = run('wall.draw', { path: [[0, 0], [4000, 0]], type: 'c-ringan-100' });
  const cut = run('section.draw', { path: [[1000, -2000], [1000, 2000]], toward: [3000, 0] });
  expect(cuts(picture(cut).items).map((c) => [c.mat, ...size(c.box)])).toEqual([['m-ringan', 100, 3500], ['m-plester', 15, 3500], ['m-plester', 15, 3500]]);
  run('door.place', { host: wall, at: [1000, 0] });
  const brick = cuts(picture(cut).items).filter((c) => c.mat === 'm-ringan');
  expect(brick).toHaveLength(1);
  expect(brick[0]!.box[1]).toBeGreaterThan(1900);
});

test('a sloped top is cut along its slope', () => {
  const p = draw([{ id: 'a', solids: [block(0, 0, 1000, 4000, 3000, { top: { at: [0, 0], z: 3000, rise: [0, -0.25] } })] }], { line: { a: [500, -1000], b: [500, 5000], turn: 0 }, depth: 0 }, near);
  const cut = p.items.find((i) => i.t === 'fill' && i.fill === 'cut') as Extract<PlanItem, { t: 'fill' }>;
  expect(region.area(cut.region)).toBeCloseTo(4000 * 2500, -1);
});

test('what is near covers what is far, and flush faces have no line between them', () => {
  const line = { a: [0, -1000], b: [6000, -1000], turn: 0 } as const, far = { id: 'far', solids: [block(1000, 3000, 1000, 100, 2000)] };
  expect(edges(draw([far], { line, depth: 0 }, near).items)).toHaveLength(4);
  const both = draw([far, { id: 'l', solids: [block(0, 0, 1500, 100, 3000)] }, { id: 'r', solids: [block(1500, 0, 1500, 100, 3000)] }], { line, depth: 0 }, near);
  expect(edges(both.items).some((p) => Math.abs(p.a[0] - 1500) < 1 && Math.abs(p.b[0] - 1500) < 1)).toBe(false);
  expect(both.of('far')).toHaveLength(0);
  expect(both.at([1200, 1000])).toBe('l');
});

test('it follows the building, and drawings in it go when it goes', () => {
  const { run, picture, store } = world();
  const wall = run('wall.draw', { path: [[0, 0], [4000, 0]] }), cut = run('section.draw', { path: [[1000, -2000], [1000, 2000]] }), before = picture(cut);
  const note = run('line.draw', { path: [[0, 0], [1000, 0]], story: cut });
  expect(picture(cut)).toBe(before);
  run('edit.settings', { els: [wall], set: { height: 5000 } });
  expect(picture(cut).box[3]).toBe(5000);
  run('edit.delete', { els: [cut] });
  expect(store.element(note) as ElementRecord | undefined).toBeUndefined();
});

test('300 walls stay quick', () => {
  const { store, host, commands, run } = world(), calls = [];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) for (const to of [[i * 3000 + 3000, j * 3000], [i * 3000, j * 3000 + 3000]]) calls.push({ cmd: 'wall.draw', args: { path: [[i * 3000, j * 3000], to] } });
  expect(commands.run(calls as never, { by: 'user' }).ok).toBe(true);
  const cut = run('section.draw', { path: [[-1000, 4000], [46000, 4000]], toward: [0, 9000] }), wall = [...store.project.records.values()].find((r) => r.k === 'wall')!.id, derive = createDerive(store, host);
  let best = Infinity;
  for (let i = 0; i < 6; i++) {
    run('edit.settings', { els: [wall], set: { height: 3600 + i } });
    derive.of(cut);
    const t = performance.now();
    pictureOf(store, derive, host, cut);
    best = Math.min(best, performance.now() - t);
  }
  console.log('section of 300 walls', best.toFixed(1), 'ms');
  // Under 60 ms on its own; this leaves room for a busy computer.
  expect(best).toBeLessThan(150);
});

test('T4 part A: section dimensions follow storeys, doors, slabs, section moves, and stay fast', async () => {
  const { format } = await import('../src/file/format');
  const { createStore } = await import('../src/core/store');
  const { createDerive } = await import('../src/core/derive');
  const { createCommands } = await import('../src/core/command/run');
  const { store, host, commands, run } = world();
  const derive = createDerive(store, host);
  const cmd = createCommands(store, derive, host, () => null);
  const doRun = (c: string, args: object) => {
    const r = cmd.run([{ cmd: c, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${c} failed: ${r.say}`);
    return (r as unknown as { created: { id: string }[] }).created[0]?.id ?? '';
  };
  const dimText = (id: string) => derive.of(id)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'text' ? [i.text] : []));
  const dimTextY = (id: string) => derive.of(id)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'text' ? [i.at[1]] : []));
  const dimPens = (id: string) => derive.of(id)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'line' ? [i.pen] : []));
  const dimIssues = (id: string) => derive.issues().filter(i => i.els.includes(id));

  // Room 6000 x 4000, two storeys 3500, slabs 120, door 2100 on south wall, section cutting through door
  doRun('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
  const s2 = [...store.project.records.values()].find(r => r.k === 'story' && (r as any).name === 'Lantai 2')!.id;
  const walls = doRun('wall.draw', { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], close: true });
  const southWall = [...store.project.records.values()].find(r => r.k === 'wall' && (r as any).shape.pts[0][1] === 0 && (r as any).shape.pts[1][1] === 0)!.id;
  void walls;
  const door = doRun('door.place', { host: southWall, at: [2000, 0] });
  const slab1 = doRun('slab.draw', { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], story: 's1', set: { thickness: 120 } });
  const slab2 = doRun('slab.draw', { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], story: s2, set: { thickness: 120 } });
  // Section line at x=2000 looking west (-x): y runs along +x_sec, so y=0 (south wall & door) is x_sec=2000, y=4000 is x_sec=6000
  const cut = doRun('section.draw', { path: [[2000, -2000], [2000, 5000]], toward: [0, 0] });

  // Verify clear height: 0 to underside of upper slab (3380)
  const dClear = doRun('dimension.draw', { points: [[3000, 0], [3000, 3380]], line: [5000, 1500], along: 'vertical', story: cut });
  expect(dimText(dClear)).toEqual(['3380']);
  // Floor to floor: 0 to 3500 (at storey level mark outside building)
  const dFloor = doRun('dimension.draw', { points: [[-3000, 0], [-3000, 3500]], line: [-4000, 1500], along: 'vertical', story: cut });
  expect(dimText(dFloor)).toEqual(['3500']);
  // Floor to top of door: 0 to 2100 at door face (x_sec = 2000)
  const dDoor = doRun('dimension.draw', { points: [[2000, 0], [2000, 2100]], line: [6500, 1000], along: 'vertical', story: cut });
  expect(dimText(dDoor)).toEqual(['2100']);
  expect(store.element(dDoor)?.links?.['to.1']?.el).toBe(door);

  // Raise first storey height by 200 (3500 -> 3700): clear height becomes 3580 and text Y rises 100
  const yBefore = dimTextY(dClear)[0]!;
  doRun('story.edit', { do: 'edit', story: 's1', height: 3700 });
  expect(dimText(dClear)).toEqual(['3580']);
  expect(dimTextY(dClear)[0]!).toBeCloseTo(yBefore + 100, 1);

  // Raise first storey to 3800 and door height to 2400: 3800 and 2400 without touching the section
  doRun('story.edit', { do: 'edit', story: 's1', height: 3800 });
  doRun('edit.settings', { els: [door], set: { height: 2400 } });
  expect(dimText(dFloor)).toEqual(['3800']);
  expect(dimText(dDoor)).toEqual(['2400']);
  expect(dimIssues(dFloor)).toHaveLength(0);
  expect(dimIssues(dDoor)).toHaveLength(0);

  // Horizontal width dimension on south wall cut? And an old unlinked dimension opens unchanged
  const dOld = doRun('dimension.draw', { points: [[8000, 500], [8000, 1500]], line: [8500, 1000], along: 'vertical', story: cut });
  expect(store.element(dOld)?.links).toBeUndefined();
  expect(dimText(dOld)).toEqual(['1000']);

  // Move section line 1000 sideways (x=2000 -> x=3000), past the door: 3800 stays, door dimension keeps place, turns dashed, emits reference-lost
  doRun('edit.move', { els: [cut], by: [1000, 0] });
  expect(dimText(dFloor)).toEqual(['3800']);
  expect(dimIssues(dFloor)).toHaveLength(0);
  expect(dimIssues(dDoor).map(i => i.code)).toContain('reference-lost');
  expect(dimPens(dDoor)).toContain('above');
  // Undo brings it back
  store.undo();
  expect(dimText(dDoor)).toEqual(['2400']);
  expect(dimIssues(dDoor)).toHaveLength(0);

  // Copy storey, delete dimensioned slab, save and reopen: no crash, floor & door still work
  doRun('edit.copyToStories', { els: [southWall, slab1], stories: [s2] });
  doRun('edit.delete', { els: [slab2] });
  expect(dimText(dFloor)).toEqual(['3800']);
  expect(dimText(dDoor)).toEqual(['2400']);
  const saved = format.write(store.project);
  const reopened = format.read(saved, host.modules);
  if (!reopened.ok) throw new Error(reopened.reason);
  const s2Store = createStore(reopened.project, k => host.modules.get(k));
  const d2 = createDerive(s2Store, host);
  expect(d2.of(dFloor)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'text' ? [i.text] : []))).toEqual(['3800']);
  expect(d2.of(dDoor)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'text' ? [i.text] : []))).toEqual(['2400']);

  // Performance: 10 dimensioned sections across 100 walls; editing one wall in plan stays under 16 ms
  const wCalls = [];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) {
    wCalls.push({ cmd: 'wall.draw', args: { path: [[i * 4000, j * 4000], [i * 4000 + 3000, j * 4000]] } });
    wCalls.push({ cmd: 'wall.draw', args: { path: [[i * 4000, j * 4000], [i * 4000, j * 4000 + 3000]] } });
  }
  expect(cmd.run(wCalls as never, { by: 'user' }).ok).toBe(true);
  for (let i = 0; i < 10; i++) {
    const sc = doRun('section.draw', { path: [[i * 4000 + 1000, -1000], [i * 4000 + 1000, 18000]], toward: [i * 4000 + 2000, 0] });
    doRun('dimension.draw', { points: [[-3000, 0], [-3000, 3800]], line: [-4000, 1500], along: 'vertical', story: sc });
  }
  const t0 = performance.now();
  doRun('edit.settings', { els: [southWall], set: { height: 3900 } });
  derive.of(southWall);
  derive.takeChanged();
  const dt = performance.now() - t0;
  expect(dt).toBeLessThan(16);
  void run; void commands;
});

test('T4 part B: four elevations at once and storey-linked section text and lines', async () => {
  const { format } = await import('../src/file/format');
  const { store, host, commands, run, picture } = world();

  // Nothing drawn yet: plain refusal
  const empty = commands.run([{ cmd: 'elevation.four', args: {} }], { by: 'user' });
  expect(empty.ok).toBe(false);

  // Room 6000 x 4000 with a door only on the south wall
  run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
  const s2 = [...store.project.records.values()].find(r => r.k === 'story' && (r as any).name === 'Lantai 2')!.id;
  run('wall.draw', { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], close: true });
  const southWall = [...store.project.records.values()].find(r => r.k === 'wall' && (r as any).shape.pts[0][1] === 0 && (r as any).shape.pts[1][1] === 0)!.id;
  const door = run('door.place', { host: southWall, at: [3000, 0] });

  // Place four elevations in one undo step
  const r4 = commands.run([{ cmd: 'elevation.four', args: {} }], { by: 'user' });
  expect(r4.ok).toBe(true);
  const elevs = [...store.project.records.values()].filter(r => r.k === 'section' && (r as ElementRecord).set?.marker === 'elevation') as ElementRecord[];
  expect(elevs.map(e => e.set?.name)).toEqual(['Depan', 'Samping Kanan', 'Belakang', 'Samping Kiri']);
  const byName = new Map(elevs.map(e => [String(e.set?.name), e]));
  const depanShape = byName.get('Depan')!.shape;
  expect(depanShape.base === 'path' && depanShape.pts[0]![1]).toBeLessThan(-2500);
  // Door is seen only in Depan
  expect(picture(byName.get('Depan')!.id).of(door).length).toBeGreaterThan(0);
  for (const n of ['Samping Kanan', 'Belakang', 'Samping Kiri']) expect(picture(byName.get(n)!.id).of(door)).toHaveLength(0);

  // Duplicate names get numbered suffixes; one undo removes the second set
  const r4b = commands.run([{ cmd: 'elevation.four', args: {} }], { by: 'user' });
  expect(r4b.ok).toBe(true);
  const elevs2 = [...store.project.records.values()].filter(r => r.k === 'section' && (r as ElementRecord).set?.marker === 'elevation') as ElementRecord[];
  expect(elevs2).toHaveLength(8);
  expect(elevs2.map(e => e.set?.name)).toContain('Depan 2');
  store.undo();
  expect([...store.project.records.values()].filter(r => r.k === 'section')).toHaveLength(4);

  // Storey-linked text and line in a section
  const derive = createDerive(store, host);
  const depanId = byName.get('Depan')!.id;
  const txt = run('text.place', { at: [1000, 3500], text: 'Roof edge', story: depanId });
  const ln = run('line.draw', { path: [[0, 3500], [6000, 3500]], story: depanId });
  expect(commands.run([{ cmd: 'edit.settings', args: { els: [txt, ln], set: { followStory: s2 } } }], { by: 'user' }).ok).toBe(true);
  expect(derive.of(txt)!.built.handles[0]!.at[1]).toBeCloseTo(3500, 1);
  // Raise storey 1 by 300 -> s2 moves 3500 -> 3800, both text and line follow
  run('story.edit', { do: 'edit', story: 's1', height: 3800 });
  expect(derive.of(txt)!.built.handles[0]!.at[1]).toBeCloseTo(3800, 1);
  expect(derive.of(ln)!.built.handles[0]!.at[1]).toBeCloseTo(3800, 1);
  // Turning followStory off keeps them at 3800 without jumping
  expect(commands.run([{ cmd: 'edit.settings', args: { els: [txt, ln], set: { followStory: null } } }], { by: 'user' }).ok).toBe(true);
  expect(derive.of(txt)!.built.handles[0]!.at[1]).toBeCloseTo(3800, 1);
  expect(derive.of(ln)!.built.handles[0]!.at[1]).toBeCloseTo(3800, 1);
  // Re-attach, save and reopen keeps followStory
  commands.run([{ cmd: 'edit.settings', args: { els: [txt], set: { followStory: s2 } } }], { by: 'user' });
  const saved = format.write(store.project), reopened = format.read(saved, host.modules);
  if (!reopened.ok) throw new Error(reopened.reason);
  expect((reopened.project.records.get(txt) as ElementRecord).set?.followStory).toBe(s2);
  // Deleting followed story does not crash
  run('story.edit', { do: 'delete', story: s2, force: true });
  expect(derive.of(txt)!.built.handles[0]!.at[1]).toBeCloseTo(3800, 1);
});
