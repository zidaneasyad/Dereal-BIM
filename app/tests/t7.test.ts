import { expect, test } from 'vitest';
import type { DataRecord, Id, ModelView, SheetRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { band } from '../src/core/geo/band';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject, styles } from '../src/library/start';
import { pdf } from '../src/sheet/pdf';
import { applyTableConfig, tableOps } from '../src/sheet/table';
import { sheetOps } from '../src/sheet/view';
import doorSchedule from '../src/studies/door-schedule';
import windowSchedule from '../src/studies/window-schedule';
import roomSchedule from '../src/studies/room-schedule';

function world() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t7'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return r;
  };
  const look = (): ModelView => ({
    store, derive, modules: host.modules,
    geo: { ...band, ...region },
    num: { round: (n: number) => Math.round(n) } as never,
    edit: {} as never,
    story: 's1',
  });
  return { host, store, derive, commands, run, look };
}

test('T7: door schedule groups by type/size, keeps marks stable on resize, edits inline with one undo', () => {
  const { store, run, look } = world();
  const w = run('wall.draw', { path: [[0, 0], [12000, 0]] }).created[0]!.id;
  const d1 = run('door.place', { host: w, at: [1500, 0], set: { width: 900, height: 2100 } }).created[0]!.id;
  run('door.place', { host: w, at: [3500, 0], set: { width: 900, height: 2100 } });
  run('door.place', { host: w, at: [5500, 0], set: { width: 900, height: 2100 } });
  run('door.place', { host: w, at: [7500, 0], set: { width: 800, height: 2100 } });

  const t1 = doorSchedule.run(look(), {}).tables[0]!;
  expect(t1.rows.map(r => r.cells.count)).toEqual([3, 1]);
  expect(t1.rows[0]!.cells.mark).toBe('D1');
  expect(t1.rows[0]!.cells.width).toBe(900);
  expect(t1.rows[0]!.preview?.length).toBeGreaterThan(0);

  // Widen one 900 door to 1000 -> three rows (2, 1, 1), and D1 stays 900.
  run('edit.settings', { els: [d1], set: { width: 1000 } });
  const t2 = doorSchedule.run(look(), {}).tables[0]!;
  expect(t2.rows.map(r => r.cells.count).sort()).toEqual([1, 1, 2]);
  expect(t2.rows.find(r => r.cells.mark === 'D1')?.cells.width).toBe(900);

  // Edit width in a row (all els), undo once restores.
  const r900 = t2.rows.find(r => r.cells.width === 900)!;
  run('edit.settings', { els: [...r900.els], set: { width: 950 } });
  expect(doorSchedule.run(look(), {}).tables[0]!.rows.some(r => r.cells.width === 950 && r.cells.count === 2)).toBe(true);
  store.undo();
  expect(doorSchedule.run(look(), {}).tables[0]!.rows.some(r => r.cells.width === 900 && r.cells.count === 2)).toBe(true);
});

test('T7: window schedule, live room schedule (12.00 m² -> wall move), and saved schedule.config', () => {
  const { store, run, look } = world();
  // Room enclosed by 4 walls with 4000 x 3000 interior clear space (130 mm wall, centerline offset 65 mm outward).
  const wS = run('wall.draw', { path: [[-65, -65], [4065, -65]], set: { refLine: 'centre' } }).created[0]!.id;
  run('wall.draw', { path: [[4065, -65], [4065, 3065]], set: { refLine: 'centre' } });
  const wN = run('wall.draw', { path: [[4065, 3065], [-65, 3065]], set: { refLine: 'centre' } }).created[0]!.id;
  run('wall.draw', { path: [[-65, 3065], [-65, -65]], set: { refLine: 'centre' } });
  run('zone.place', { at: [2000, 1500], set: { name: 'Living', number: '101', finish: 'Tile' } });
  run('window.place', { host: wS, at: [2000, -65], set: { width: 1200, height: 1400, sill: 900 } });

  const wt = windowSchedule.run(look(), {}).tables[0]!;
  expect(wt.rows).toHaveLength(1);
  expect(wt.rows[0]!.cells.sill).toBe(900);
  expect(wt.rows[0]!.preview?.length).toBeGreaterThan(0);

  const rt1 = roomSchedule.run(look(), {}).tables[0]!;
  expect(rt1.rows).toHaveLength(1);
  expect(Number(rt1.rows[0]!.cells.area)).toBeCloseTo(12.0, 1);
  expect(Number(rt1.rows[0]!.cells.perimeter) / 1000).toBeCloseTo(14.0, 1);

  // Stretch north wall +500 outward (with attached corners following) -> room grows by 2.00 m² to ~14.00 m².
  run('edit.stretch', { part: `${wN}:ref`, to: [2000, 3565], attached: true });
  const rt2 = roomSchedule.run(look(), {}).tables[0]!;
  expect(Number(rt2.rows[0]!.cells.area)).toBeCloseTo(14.0, 1);

  // schedule.config persists hidden columns and sort.
  run('schedule.config', { id: 'room-schedule', hidden: ['finish'], sortKey: 'name', sortDir: 'desc' });
  const cfg = (store.get('sch-room-schedule') as DataRecord).set;
  const filtered = applyTableConfig(rt2, cfg);
  expect(filtered.columns.some(c => c.key === 'finish')).toBe(false);
});

test('T7: schedule placed on A3 layout renders vector ops, breaks into columns, and exports PDF', async () => {
  const { host, store, derive, run, look } = world();
  const w = run('wall.draw', { path: [[0, 0], [30000, 0]] }).created[0]!.id;
  for (let i = 0; i < 6; i++) {
    run('door.place', { host: w, at: [2000 + i * 3500, 0], set: { width: 700 + i * 100, height: 2100 } });
  }
  run('sheet.new', { name: 'Doors A3', paper: 'A3' });
  const sheet = [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;
  run('sheet.place', { sheet: sheet.id, study: 'door-schedule', at: [20, 20], size: [260, 60] });
  const updated = store.get(sheet.id) as SheetRecord;
  expect(updated.placed[0]?.study).toBe('door-schedule');

  const st = styles[0]!;
  const tbl = doorSchedule.run(look(), {}).tables[0]!;
  const dummyLook = { scale: 1, style: st, hatchOf: () => ({ id: 'diagonal' as const }), surfaceOf: () => null };
  const tOps = tableOps(tbl, [20, 20, 260, 60], st, dummyLook);
  // 6 rows at 16mm rowH in 60mm tall frame -> breaks into multiple column blocks (header repeated!).
  const markHeaders = tOps.filter(op => op.t === 'text' && op.text === 'Mark');
  expect(markHeaders.length).toBeGreaterThan(1);

  const ops = sheetOps({ store, derive, host, style: { value: st }, num: { round: (n: number) => Math.round(n) } } as never, updated, () => null, undefined, undefined, () => tOps);
  const blob = await pdf([{ size: [420, 297], ops }]);
  expect(blob.size).toBeGreaterThan(500);
});

test('T7: mezzanine cut-out cuts high wall on same storey and upper storey; screenOnly omitted on print; move/hole/delete/undo', () => {
  const { store, derive, run } = world();
  const addStory = (from: Id) => {
    const before = new Set(store.project.records.keys());
    run('story.edit', { do: 'addAbove', story: from });
    return [...store.project.records.keys()].find(id => !before.has(id) && store.get(id)?.k === 'story')!;
  };
  const s2 = addStory('s1');
  // Mezzanine wall sitting at baseOffset 2800 (above default 1100 cut) on s1, spanning x=0..8000.
  const wHigh = run('wall.draw', { path: [[0, 0], [8000, 0]], set: { baseOffset: 2800, height: 2000 } }).created[0]!.id;
  // Wall on storey 2 spanning x=0..8000.
  const wUpper = run('wall.draw', { story: s2, path: [[0, 2000], [8000, 2000]], set: { height: 2500 } }).created[0]!.id;

  const hasCutFill = (items: readonly { t: string; fill?: string }[]) => items.some(i => i.t === 'fill' && i.fill === 'cut');
  expect(hasCutFill(derive.of(wHigh)!.plans[0]!.items)).toBe(false);

  // Draw cut-out over x=2000..6000 at cutHeight=3800 (cuts wHigh at 3800, and cuts wUpper at 3800 on s1 via planOn).
  const co = run('cutout.draw', { path: [[2000, -1000], [6000, -1000], [6000, 3000], [2000, 3000]], set: { cutHeight: 3800 } }).created[0]!.id;
  expect(derive.of(co)!.plans[0]!.items.every(i => i.t === 'line' && i.screenOnly)).toBe(true);
  expect(hasCutFill(derive.of(wHigh)!.plans[0]!.items)).toBe(true);
  expect(hasCutFill(derive.planOn!(wUpper, 's1'))).toBe(true);

  // Move cut-out away -> wHigh is no longer cut; undo restores cut.
  run('edit.move', { els: [co], by: [10000, 0] });
  expect(hasCutFill(derive.of(wHigh)!.plans[0]!.items)).toBe(false);
  store.undo();
  expect(hasCutFill(derive.of(wHigh)!.plans[0]!.items)).toBe(true);

  // Printable switch removes screenOnly.
  run('edit.settings', { els: [co], set: { printable: true } });
  expect(derive.of(co)!.plans[0]!.items.some(i => i.t === 'line' && i.screenOnly)).toBe(false);

  // Delete cut-out and undo.
  run('edit.delete', { els: [co] });
  expect(hasCutFill(derive.of(wHigh)!.plans[0]!.items)).toBe(false);
  store.undo();
  expect(hasCutFill(derive.of(wHigh)!.plans[0]!.items)).toBe(true);
});

test('T7 perf: 200 doors door schedule opens under 100 ms', () => {
  const { run, look } = world();
  const w = run('wall.draw', { path: [[0, 0], [400000, 0]] }).created[0]!.id;
  for (let i = 0; i < 200; i++) {
    run('door.place', { host: w, at: [1000 + i * 1800, 0], set: { width: 800 + (i % 5) * 100, height: 2100 } });
  }
  const t0 = performance.now();
  const res = doorSchedule.run(look(), {});
  const ms = performance.now() - t0;
  console.log(`T7 perf (200 doors): ${ms.toFixed(2)} ms, rows=${res.tables[0]!.rows.length}`);
  expect(res.tables[0]!.rows.reduce((n, r) => n + Number(r.cells.count), 0)).toBe(200);
  expect(ms).toBeLessThan(100);
}, 20000);
