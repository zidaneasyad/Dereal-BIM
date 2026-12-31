import { expect, test } from 'vitest';
import type { Id, PathShape, Pt, ToolInput } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore, isElement } from '../src/core/store';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';


function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools] });
  const to = (x: number, y: number, shift = false) => tools.move([x, y], { shift });
  const click = (x: number, y: number) => { to(x, y); tools.click(); };
  const type = (...keys: string[]) => keys.flatMap(k => k.length > 1 && !/^[\d+*/.-]+$/.test(k) ? [k] : [...k]).forEach(k => tools.key(k));
  const walls = () => [...store.project.records.values()].filter(isElement).map(e => (e.shape as PathShape).pts);
  return { store, derive, session, commands, tools, to, click, type, walls };
}

test('a chain drawn with clicks, typed lengths and a typed angle', () => {
  const { tools, to, click, type, walls, store } = open();
  tools.start('wall.chain');
  click(0, 0);
  // Mouse gives the direction, the keys give the length; sums are fine.
  to(900, 40);
  expect(tools.state.value.snap?.kind).toBe('horizontal');
  type('3000+1000');
  expect(tools.state.value.tracker[0]).toMatchObject({ field: 'length', value: 4000, typing: '3000+1000' });
  type('Enter');
  to(4030, 800);
  type('3000', 'Enter');
  // Length, Tab, angle.
  to(3000, 3300);
  type('4000', 'Tab', '180', 'Enter');
  expect(walls()).toEqual([[[0, 0], [4000, 0]], [[4000, 0], [4000, 3000]], [[4000, 3000], [0, 3000]]]);
  // Close to the first point: caught, the room closes, and the tool waits for the next wall.
  click(30, 40);
  expect(walls()[3]).toEqual([[0, 3000], [0, 0]]);
  expect(tools.state.value).toMatchObject({ tool: 'wall.chain', step: 0 });
  // Esc in the middle of a chain keeps what is drawn, a second one leaves the tool.
  click(8000, 0); click(9000, 0); to(9000, 900);
  type('Escape');
  expect([walls().length, tools.state.value.tool, tools.state.value.step]).toEqual([5, 'wall.chain', 0]);
  type('Escape');
  expect(tools.state.value.tool).toBeNull();
  for (let i = 0; i < 5; i++) store.undo();
  expect(walls()).toEqual([]);
});

test('one wall, a rectangle and a curve; preview is what comes out', () => {
  const { tools, to, click, type, walls, derive, store } = open();
  const shapes = (d: typeof derive) => ['w2', 'w3', 'w4', 'w5'].map(id => d.of(id)?.placed.strip?.axis);
  tools.start('wall.rectangle');
  click(0, 0); to(700, -500); type('4000', 'Tab', '3000');
  const seen = shapes(tools.state.value.preview!);
  type('Enter');
  expect(shapes(derive)).toEqual(seen);
  expect(walls()).toEqual([[[0, -3000], [0, 0]], [[0, 0], [4000, 0]], [[4000, 0], [4000, -3000]], [[4000, -3000], [0, -3000]]]);
  tools.start('wall.curved');
  click(6000, 0); click(8000, 0); to(7000, 600); type('1000', 'Enter');
  expect(store.element('w6')!.shape).toEqual({ base: 'path', pts: [[6000, 0], [8000, 0]], turns: [-180] });
});

test('Shift locks the direction, a caught point holds, undo from outside steps the chain back', () => {
  const { tools, to, click, type, walls, store } = open();
  tools.start('wall.single');
  click(0, 0); click(2000, 0);
  tools.start('wall.chain');
  click(0, 3000);
  to(1500, 3000); to(2060, 40, true);
  expect(tools.state.value.snap).toMatchObject({ kind: 'locked', at: [2000, 3000] });
  to(2060, 40);
  expect(tools.state.value.snap).toMatchObject({ kind: 'end', at: [2000, 0] });
  to(2120, 60);
  expect(tools.state.value.snap).toMatchObject({ at: [2000, 0] });
  to(2160, 60);
  expect(tools.state.value.snap?.at).not.toEqual([2000, 0]);
  click(3000, 3000); click(3000, 5000);
  store.undo();
  to(5000, 3000); type('1000', 'Enter');
  expect(walls().at(-1)).toEqual([[3000, 3000], [4000, 3000]]);
});

test('every modify tool, by clicks', () => {
  const { tools, to, click, type, walls, session, store } = open();
  tools.start('wall.single'); click(0, 0); click(4000, 0); click(4000, 0); click(4000, 3000); type('Escape');
  const use = (id: string, select: readonly Id[], go: () => void, preset?: Partial<ToolInput>) => {
    const before = store.rev;
    session.select(select, 'replace');
    tools.start(id, preset);
    go();
    expect([id, tools.state.value.refusal?.say, store.rev > before]).toEqual([id, undefined, true]);
    const now = walls();
    while (tools.state.value.tool) tools.key('Escape');
    store.undo();
    return now;
  };
  const part = (p: string) => ({ parts: { part: { el: 'w2', part: p } } });
  expect(use('edit.move', ['w2'], () => { click(0, 0); to(0, 900); type('1000', 'Enter'); })[0]).toEqual([[0, 1000], [4000, 1000]]);
  expect(use('edit.rotate', ['w2'], () => { click(0, 0); click(1000, 0); to(500, 500); type('90', 'Enter'); })[0]).toEqual([[0, 0], [0, 4000]]);
  session.setPicked({ set: { keep: true } });
  expect(use('edit.mirror', ['w2'], () => { click(0, 2000); click(1000, 2000); })[2]).toEqual([[4000, 4000], [0, 4000]]);
  session.setPicked(null);
  expect(use('edit.multiply.row', ['w2'], () => { click(0, 0); to(0, 900); type('500', 'Enter', '4', 'Enter'); }).slice(2).map(p => p[0])).toEqual([[0, 500], [0, 1000], [0, 1500]]);
  expect(use('edit.stretch', ['w2'], () => { to(4900, 20); type('1000', 'Enter'); }, part('end.end'))).toEqual([[[0, 0], [5000, 0]], [[4000, 0], [4000, 3000]]]);
  expect(use('edit.split.at-a-point', ['w2'], () => click(1500, 30))[2]![1]).toEqual([4000, 0]);
  expect(use('edit.offset', ['w2'], () => { to(2000, 900); type('1000', 'Enter'); expect(walls()).toHaveLength(3); }, part('ref'))[2]).toEqual([[0, 1000], [4000, 1000]]);
  expect(use('edit.addCorner', ['w2'], () => click(2000, 1000), part('ref'))[0]).toEqual([[0, 0], [2000, 1000]]);
  // Neighbours follow stretch and corner rounding when in one working group.
  const grp = open();
  grp.tools.start('wall.single'); grp.click(0, 0); grp.click(4000, 0); grp.click(4000, 0); grp.click(4000, 3000); grp.type('Escape');
  grp.commands.run([{ cmd: 'group.make', args: { els: ['w2', 'w3'] } }], { by: 'user' });
  const useGrp = (id: string, go: () => void, preset?: Partial<ToolInput>) => {
    const before = grp.store.rev;
    grp.session.select(['w2'], 'replace');
    grp.tools.start(id, preset);
    go();
    expect([id, grp.tools.state.value.refusal?.say, grp.store.rev > before]).toEqual([id, undefined, true]);
    const now = grp.walls();
    while (grp.tools.state.value.tool) grp.tools.key('Escape');
    grp.store.undo();
    return now;
  };
  expect(useGrp('edit.stretch', () => { grp.to(4900, 20); grp.type('1000', 'Enter'); }, part('end.end'))).toEqual([[[0, 0], [5000, 0]], [[5000, 0], [4000, 3000]]]);
  expect(useGrp('edit.roundCorner', () => grp.type('700', 'Enter'), part('end.end'))[0]).toEqual([[0, 0], [3300, 0]]);
  expect(use('edit.curveEdge.curve', ['w2'], () => { to(2000, 500); type('2500', 'Enter'); }, part('ref'))).toHaveLength(2);
  use('edit.heightChange.slope', ['w2'], () => type('3500', 'Enter', '2800', 'Enter'), part('face.out'));
  tools.start('wall.single'); click(1000, -3000); click(1000, -1000); type('Escape');
  expect(use('edit.trim.one-end', [], () => { click(1040, -1100); click(3000, -60); }).at(-1)).toEqual([[1000, -3000], [1000, 0]]);
});

test('the preview stays within a frame with 300 walls', () => {
  const { tools, to, commands, session } = open();
  const calls = Array.from({ length: 75 }, (_, i) => { const x = (i % 10) * 6000, y = Math.floor(i / 10) * 5000; return { cmd: 'wall.draw', args: { path: [[x, y], [x, y + 3000], [x + 4000, y + 3000], [x + 4000, y]] as Pt[], close: true } }; });
  expect(commands.run(calls, { by: 'user' }).ok).toBe(true);
  session.select(['w20'], 'replace');
  tools.start('edit.stretch', { parts: { part: { el: 'w20', part: 'middle' } } });
  to(25000, 3100);
  const times: number[] = [];
  for (let i = 0; i < 60; i++) { const t = performance.now(); to(25000, 3200 + i * 13); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  console.log(`preview with 300 walls: middle ${times[30]!.toFixed(1)} ms, slowest ${times[59]!.toFixed(1)} ms`);
  expect(times[30]).toBeLessThan(16);
});

test('a dimension takes all points first, then the place of its line', () => {
  const { tools, commands, derive, click, type, store } = open();
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r; };
  run('wall.draw', { path: [[0, 0], [0, 4000]] });
  run('wall.draw', { path: [[5000, 0], [5000, 4000]] });
  const dims = () => [...store.project.records.values()].filter(r => r.k === 'dimension');
  const words = (id: string) => derive.of(id)!.plans[0]!.items.flatMap(i => i.t === 'text' ? [Number(i.text)] : []);
  tools.start('dimension.chain');
  // On the body of each wall; then beside everything.
  click(50, 2000); click(5050, 2000);
  expect([dims().length, tools.state.value.step, tools.state.value.marks?.length]).toEqual([0, 0, 2]);
  click(2500, 7000);
  expect([dims().length, tools.state.value.step]).toEqual([0, 1]);
  click(2500, 6000);
  // Both walls run across the line, so each gives its two faces.
  expect(words(dims()[0]!.id)).toEqual([130, 4870, 130]);
  expect(tools.state.value).toMatchObject({ tool: 'dimension.chain', step: 0 });
  // The points of the first one aren't in the way of a second one at the same places.
  click(50, 2000); click(5050, 2000); click(2500, 7000); click(2500, 6500);
  expect(words(dims()[1]!.id)).toEqual([130, 4870, 130]);
  // Beside one wall: its length. A second click on the last point goes straight to the place of the line.
  click(50, 1000); click(50, 1000); click(-900, 2000);
  expect(words(dims()[2]!.id)).toEqual([4000]);
  tools.start('dimension.points', { parts: { el: { el: dims()[0]!.id } } });
  click(5000, 6000);
  expect(words(dims()[0]!.id)).toHaveLength(2);
  type('Escape');
});

test('a floor in a room follows its walls, until it is changed by hand', () => {
  const { commands, store } = open();
  const run = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as never }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r; };
  const at = [[0, 0], [5000, 0], [5000, 4000], [0, 4000]] as Pt[];
  // Drawn line outside, 100 thick: clockwise, so the walls stand inside it or outside it.
  const walls = at.map((p, i) => run('wall.draw', { path: [p, at[(i + 1) % 4]!] }).created[0]!.id);
  const box = (id: string) => { const { pts } = (store.element(id)!.shape as unknown as { outline: { pts: Pt[] } }).outline, x = pts.map(p => p[0]), y = pts.map(p => p[1]); return [pts.length, Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  const follows = (id: string) => store.element(id)!.set?.followWalls ?? 'off';
  const slab = run('slab.room', { at: [2500, 2000] }).created[0]!.id, before = box(slab);
  run('slab.hole', { el: slab, path: [[1000, 1000], [2000, 1000], [2000, 2000], [1000, 2000]] });
  run('edit.stretch', { part: `${walls[1]}:edge.0`, to: [6000, 2000] });
  expect(box(slab)).toEqual([4, before[1], before[2], before[3]! + 1000, before[4]]);
  expect((store.element(slab)!.shape as { holes?: unknown[] }).holes).toHaveLength(1);
  store.undo();
  expect(box(slab)).toEqual(before);
  run('edit.settings', { els: [slab], set: { followWalls: 'outer face' } });
  const outer = box(slab);
  expect([outer[3]! - outer[1]!, before[3]! - before[1]!].sort()).toEqual([before[3]! - before[1]!, before[3]! - before[1]! + 260]);
  // Moving everything keeps the tie; pushing one edge ends it.
  run('edit.move', { els: [...walls, slab], by: [300, 0] });
  expect(follows(slab)).toBe('outer face');
  run('edit.stretch', { part: `${slab}:edge.1`, to: [4000, 2000] });
  expect(follows(slab)).toBe('off');
  const now = box(slab);
  run('edit.stretch', { part: `${walls[1]}:edge.0`, to: [7000, 2000] });
  expect(box(slab)).toEqual(now);
  run('slab.attach', { els: [slab] });
  expect(follows(slab)).toBe('inner face');
});

test('measuring tape: 3-4-5 triangle, 3D diagonal, zero store edits, Backspace/Esc, and linked dimensions', async () => {
  const { measure3d, measureSummary, measureTool } = await import('../src/core/tool/measure');
  const tri = measureSummary([[0, 0], [3000, 0], [3000, 4000]], true);
  expect(tri.segments.map((x) => Math.round(x.len))).toEqual([3000, 4000, 5000]);
  expect(Math.round(tri.total)).toBe(12000);
  expect(tri.area).toBeCloseTo(6.0, 5);
  const d3 = measure3d([0, 0, 0], [4000, 3000, 2800]);
  expect(d3.trueLen).toBeCloseTo(5730.62, 1);
  expect(d3.flat).toBeCloseTo(5000, 3);
  expect(d3.height).toBeCloseTo(2800, 3);

  const { store, commands, derive, tools } = open();
  const rev0 = store.rev;
  const r2 = createRunner({ store, derive, host: createHost(findModules()), commands, session: () => null, specs: [measureTool] });
  r2.start('measure');
  r2.move([0, 0], { shift: false }); r2.click();
  r2.move([3000, 0], { shift: false }); r2.click();
  r2.move([3000, 4000], { shift: false }); r2.click();
  expect(r2.state.value.marks).toHaveLength(3);
  expect(store.rev).toBe(rev0);
  r2.key('Backspace');
  expect(r2.state.value.marks).toHaveLength(2);
  r2.key('Escape');
  expect(r2.state.value.tool).toBe('measure');
  expect(r2.state.value.marks).toHaveLength(0);
  r2.key('Escape');
  expect(r2.state.value.tool).toBeNull();
  expect(store.rev).toBe(rev0);

  // Linked dimension follows moved wall and undoes cleanly
  const w = commands.run([{ cmd: 'wall.draw', args: { path: [[0, 0], [4000, 0]] } }], { by: 'user' });
  if (!w.ok) throw new Error(w.say);
  const wallId = w.created[0]!.id;
  const dm = commands.run([{ cmd: 'dimension.draw', args: { points: [[0, 0], [4000, 0]], line: [2000, 500], along: 'aligned', story: 's1' } }], { by: 'user' });
  if (!dm.ok) throw new Error(dm.say);
  const dimId = dm.created[0]!.id;
  expect(store.element(dimId)?.links?.['to.0']?.el).toBe(wallId);
  commands.run([{ cmd: 'edit.move', args: { els: [wallId], by: [1000, 0] } }], { by: 'user' });
  const txt = derive.of(dimId)?.plans.flatMap((p) => p.items).find((i) => i.t === 'text');
  expect(txt?.t === 'text' && txt.at[0]).toBeCloseTo(3000, 1);
  store.undo(); store.undo();
  expect(store.element(dimId)).toBeUndefined();
  void tools;
});

test('P1 measure fixes: outward dims (CCW & CW), Z sync, 3D solid snap, and no 2D ref-line override', async () => {
  const { OrthographicCamera } = await import('three');
  const { measureDimLines, measureTool, syncZMarks } = await import('../src/core/tool/measure');
  const { project, rayAt, snapSolidEdge } = await import('../src/view3d/pointer');

  // Outward dimensions for both CCW and CW closed rectangles [0,0]-[4000,3000]
  const outside = (p: Pt) => p[0] < 0 || p[0] > 4000 || p[1] < 0 || p[1] > 3000;
  const ccw = measureDimLines([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], true, 350);
  const cw = measureDimLines([[0, 0], [0, 3000], [4000, 3000], [4000, 0]], true, 350);
  expect(ccw).toHaveLength(4);
  expect(cw).toHaveLength(4);
  for (const d of [...ccw, ...cw]) expect(outside(d.line)).toBe(true);

  // Z sync across clicks, typed length, Backspace, and clear
  const z: number[] = [];
  syncZMarks(z, 1, 3500); // click at 3500
  syncZMarks(z, 2, 3500); // typed length + Enter at active plane 3500
  syncZMarks(z, 3, 0); // click at 0
  expect(z).toEqual([3500, 3500, 0]);
  syncZMarks(z, 2, 999); // Backspace pops last without changing earlier heights
  expect(z).toEqual([3500, 3500]);
  syncZMarks(z, 0, 123); // Esc clears
  expect(z).toEqual([]);

  // 3D solid corner & edge snap: visible outer corner wins over occluded back corner
  const cam = new OrthographicCamera(-5000, 5000, 5000, -5000, 1, 20000);
  cam.position.set(2000, -4000, 2000);
  cam.lookAt(2000, 0, 1000);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const lens = { camera: cam, at: { left: 0, top: 0, width: 1000, height: 1000 } };
  const front: readonly [number, number, number, number, number, number] = [4260, -130, 0, 4260, -130, 3000];
  const back: readonly [number, number, number, number, number, number] = [4260, 130, 0, 4260, 130, 3000];
  const sf = project(lens, [4260, -130, 3000])!;
  const sb = project(lens, [4260, 130, 3000])!;
  const hitOnFront = { id: 'w1', at: [4260, -130, 2900] as const, normal: [0, -1, 0] as const, side: 'upright' as const };
  const nearFront = snapSolidEdge(rayAt(lens, sf[0] + 2, sf[1] + 2), lens, [back, front], sf[0] + 2, sf[1] + 2, hitOnFront);
  expect(nearFront).toEqual({ p: [4260, -130, 3000], kind: 'corner' });
  const occludedBack = snapSolidEdge(rayAt(lens, sb[0], sb[1]), lens, [back], sb[0], sb[1], hitOnFront);
  expect(occludedBack).toBeNull();
  const mid = project(lens, [4260, -130, 1500])!;
  const offMid = project(lens, [4260, -130, 900])!;
  const hitOnMid = { id: 'w1', at: [4260, -130, 1500] as const, normal: [0, -1, 0] as const, side: 'upright' as const };
  const hitOffMid = { id: 'w1', at: [4260, -130, 900] as const, normal: [0, -1, 0] as const, side: 'upright' as const };
  // The body it belongs to, and an edge far outside the picture is left alone.
  const named = snapSolidEdge(rayAt(lens, sf[0], sf[1]), lens, [[90000, 0, 0, 90000, 0, 3000], front], sf[0], sf[1], null, (s) => (s === front ? 'w1' : 'far'));
  expect(named).toEqual({ p: [4260, -130, 3000], kind: 'corner', id: 'w1' });
  expect(snapSolidEdge(rayAt(lens, mid[0] + 3, mid[1]), lens, [front], mid[0] + 3, mid[1], hitOnMid)?.kind).toBe('middle');
  const onEdge = snapSolidEdge(rayAt(lens, offMid[0] + 3, offMid[1]), lens, [front], offMid[0] + 3, offMid[1], hitOffMid);
  expect(onEdge?.kind).toBe('edge');
  expect(onEdge?.p[0]).toBeCloseTo(4260, 1);
  expect(onEdge?.p[1]).toBeCloseTo(-130, 1);

  // Runner in 3D view does not snap outer wall corner [4260, -130] back to wall reference end [4000, 0]
  const { store, derive, commands, session } = open();
  commands.run([{ cmd: 'wall.draw', args: { path: [[0, 0], [4000, 0]] } }], { by: 'user' });
  session.setView({ name: '3d', mmPerPixel: 20 });
  const r3 = createRunner({ store, derive, host: createHost(findModules()), commands, session: () => session, specs: [measureTool] });
  r3.start('measure');
  r3.move([4260, -130], { shift: false });
  expect(r3.state.value.snap).toBeNull();
  r3.click();
  expect(r3.state.value.marks?.[0]).toEqual([4260, -130]);
  r3.move([5260, -130], { shift: false });
  '2000'.split('').forEach((ch) => r3.key(ch));
  r3.key('Enter');
  expect(r3.state.value.marks).toEqual([[4260, -130], [6260, -130]]);
});

test('a corner seen in 3D holds while drawing, also when this storey has nothing there', () => {
  const { store, derive, commands, session } = open(), host = createHost(findModules());
  session.setView({ name: '3d', mmPerPixel: 20 });
  const r = createRunner({ store, derive, host, commands, session: () => session, specs: [...host.modules.values()].flatMap((m) => m.tools ?? []) });
  r.start('wall.chain');
  r.move([0, 0], { shift: false });
  r.click();
  // 23 mm off the straight line: without the corner it is pulled onto it.
  r.move([5000, 23], { shift: false });
  expect(r.state.value.snap?.at[1]).toBeCloseTo(0);
  r.move([5000, 23], { shift: false, caught: 'corner' });
  expect(r.state.value.snap).toMatchObject({ at: [5000, 23], kind: 'corner' });
  session.setSnap(false);
  expect(r.state.value.snap?.kind).not.toBe('corner');
});
