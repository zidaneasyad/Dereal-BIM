import { expect, test } from 'vitest';
import type { Id, PathShape, Pt, SnapMark } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { markAt, snap } from '../src/core/tool/snap';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open(dwellMs = 20) {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const specs = [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools];
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs, dwellMs });
  const run = (cmd: string, args: Record<string, any>) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const look = () => ({ store, derive, modules: host.modules, story: 's1' }) as any;
  const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
  const shape = (id: Id) => store.element(id)!.shape as PathShape;
  return { store, derive, commands, session, tools, run, look, wait, shape };
}

test('node mark aligns level, upright, in line, and square; line mark extends, parallels, and squares', () => {
  const { run, look } = open();
  run('line.draw', { path: [[0, 0], [3000, 3000]] });
  const nm = markAt([3000, 3000], 100, look(), [])!;
  expect(nm.what).toBe('point');
  // Level from marked node
  const lvl = snap.find([6000, 3040], 100, null, look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [nm] });
  expect(lvl?.at).toEqual([6000, 3000]);
  expect(lvl?.kind).toBe('horizontal');
  // In line extension along 45 deg
  const ext = snap.find([5000, 5030], 100, null, look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [nm] });
  expect(ext?.at[0]).toBeCloseTo(5015, 0);
  expect(ext?.at[1]).toBeCloseTo(5015, 0);
  expect(ext?.label).toBe('in line');
  // Square to slanted side from node
  const sq = snap.find([2000, 4030], 100, null, look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [nm] });
  expect(sq?.label).toBe('square');

  // Line mark: parallel and square through `from` (away from midpoint 1500,1500)
  const lm = markAt([1000, 1000], 100, look(), [])!;
  expect(lm.what).toBe('line');
  const par = snap.find([3000, 1020], 100, [2000, 0], look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [lm] });
  expect(par?.label).toBe('parallel');
  const psq = snap.find([1020, 1000], 100, [2000, 0], look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [lm] });
  expect(psq?.label).toBe('square');
});

test('two marks cross, real point wins over alignment line, and hysteresis keeps caught line', () => {
  const { run, look } = open();
  run('line.draw', { path: [[0, 3000], [1000, 3000]] });
  run('line.draw', { path: [[4000, 0], [4000, 1000]] });
  const m1: SnapMark = { what: 'point', at: [1000, 3000] };
  const m2: SnapMark = { what: 'point', at: [4000, 1000] };
  const cr = snap.find([4030, 3020], 100, null, look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [m1, m2] });
  expect(cr?.kind).toBe('crossing');
  expect(cr?.at).toEqual([4000, 3000]);
  expect(cr?.guides?.length).toBe(2);

  // Real point beats alignment line
  run('line.draw', { path: [[4020, 3010], [5000, 3010]] });
  const real = snap.find([4020, 3010], 100, null, look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [m1, m2] });
  expect(real?.kind).toBe('end');
  expect(real?.at).toEqual([4020, 3010]);

  // Hysteresis: equally near candidates keep `prefer`
  const h = snap.find([2000, 3040], 100, [2000, 2960], look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [m1] });
  const kept = snap.find([2000, 3040], 100, [2000, 2960], look(), { on: true, lockDirection: null, skip: [], lastDirection: null, marks: [m1], prefer: h });
  expect(kept?.kind).toBe(h?.kind);
});

test('Shift lock over node ends level; over slanted line intersects exactly at (4500, 0)', () => {
  const { run, look } = open();
  run('wall.draw', { path: [[4000, -1000], [5000, 1000]] });
  run('line.draw', { path: [[2500, 2000], [2500, 3000]] });

  // Over slanted wall line from (0,0) locked horizontal -> exact (4500, 0)
  const hitLine = snap.find([4100, -800], 200, [0, 0], look(), { on: true, lockDirection: [1, 0], skip: [], lastDirection: null });
  expect(hitLine?.kind).toBe('locked');
  expect(hitLine?.at[0]).toBeCloseTo(4500, 3);
  expect(hitLine?.at[1]).toBeCloseTo(0, 3);
  expect(hitLine?.lookAt).toBeDefined();
  expect(hitLine?.guides?.length).toBe(2);

  // Over node at (2500, 2000) locked horizontal -> (2500, 0)
  const hitNode = snap.find([2500, 2000], 100, [0, 0], look(), { on: true, lockDirection: [1, 0], skip: [], lastDirection: null });
  expect(hitNode?.at).toEqual([2500, 0]);
  expect(hitNode?.lookAt).toEqual([2500, 2000]);

  // Magnet off ignores element under pointer
  const off = snap.find([4100, -800], 200, [0, 0], look(), { on: false, lockDirection: [1, 0], skip: [], lastDirection: null });
  expect(off?.at).toEqual([4100, 0]);
  expect(off?.lookAt).toBeUndefined();
});

test('runner dwell places marks (max 3, re-hover removes), Esc clears marks first, typed number wins, door aligns to opposite window', async () => {
  const { run, tools, session, wait, shape, store, derive } = open(15);
  run('line.draw', { path: [[0, 0], [0, 2000]] });
  run('line.draw', { path: [[1000, 0], [1000, 2000]] });
  run('line.draw', { path: [[2000, 0], [2000, 2000]] });
  run('line.draw', { path: [[3000, 0], [3000, 2000]] });

  tools.start('line.single');
  for (const x of [0, 1000, 2000, 3000]) {
    tools.move([x, 2000], { shift: false });
    await wait(35);
  }
  // Max 3: oldest (0, 2000) evicted
  const marks = tools.state.value.hoverMarks ?? [];
  expect(marks.length).toBe(3);
  expect(marks.map(m => m.what === 'point' ? m.at[0] : -1)).toEqual([1000, 2000, 3000]);

  // Re-hover removes mark
  tools.move([2000, 2000], { shift: false });
  await wait(35);
  expect((tools.state.value.hoverMarks ?? []).length).toBe(2);

  // Esc clears marks BEFORE stopping tool
  tools.key('Escape');
  expect(tools.state.value.hoverMarks).toBeUndefined();
  expect(tools.state.value.tool).toBe('line.single');

  // Magnet switches marks off
  tools.move([1000, 2000], { shift: false });
  await wait(35);
  expect((tools.state.value.hoverMarks ?? []).length).toBe(1);
  session.setSnap(false);
  expect(tools.state.value.hoverMarks).toBeUndefined();
  session.setSnap(true);

  // Typed number wins along caught direction
  const before = new Set([...store.project.records.keys()]);
  tools.move([500, 500], { shift: false });
  tools.click();
  tools.move([2500, 510], { shift: false });
  for (const ch of '1200') tools.key(ch);
  tools.key('Enter');
  const newId = [...store.project.records.keys()].find(k => !before.has(k))!;
  const created = shape(newId);
  expect(created.pts[0]).toEqual([500, 500]);
  expect(created.pts[1]![0]).toBeCloseTo(1700, 1);

  // Door along wall aligns level with opposite window (off the wall midpoint 6000)
  const [wLeft] = run('wall.draw', { path: [[0, 4000], [0, 8000]] }).created.map(c => c.id) as [Id];
  run('wall.draw', { path: [[4000, 4000], [4000, 8000]] });
  const [win] = run('window.place', { host: wLeft, dist: 1000 }).created.map(c => c.id) as [Id];
  const wb = derive.of(win)!.placed.box;
  const wy = (wb[1] + wb[3]) / 2;
  tools.start('door.place');
  tools.move([0, wy], { shift: false });
  await wait(35);
  expect((tools.state.value.hoverMarks ?? []).length).toBe(1);
  tools.move([4000, wy + 20], { shift: false });
  expect(tools.state.value.snap?.kind).toBe('crossing');
  expect(tools.state.value.snap?.at[1]).toBeCloseTo(wy, 0);
});
