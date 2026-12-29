import { expect, test } from 'vitest';
import type { ProjectStore, SessionApi, SheetRecord, StoredFile, ViewRecord, WriteResult } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { createThumbScheduler, isProjectEmpty, prepareOpenProject, type BaseHashStore } from '../src/file/sync';
import { emptyProject } from '../src/library/start';
import { createSections } from '../src/sections';
import { autoViewName, placeSmart, planSheetLayout } from '../src/sheet/layout';
import { drawingArea, type Rect } from '../src/sheet/paper';
import { defaultFrame } from '../src/sheet/view';

function setup() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const stubSession = { view: { value: { name: 'plan', story: 's1', scale: 100, centre: [0, 0], mmPerPixel: 10 }, subscribe: () => () => {} } } as unknown as SessionApi;
  const sections = createSections(store, derive, host, stubSession);
  const commands = createCommands(store, derive, host, () => null);
  const run = (...calls: { cmd: string; args?: object }[]) =>
    commands.run(calls.map((c) => ({ cmd: c.cmd, args: (c.args ?? {}) as never })), { by: 'user' });
  const app = { store, derive, host, sections } as unknown as Parameters<typeof placeSmart>[0];
  return { host, store, derive, commands, run, app };
}

function overlaps(a: Rect, b: Rect, tol = 0.5): boolean {
  return a[0] + tol < b[0] + b[2] && a[0] + a[2] > b[0] + tol && a[1] + tol < b[1] + b[3] && a[1] + a[3] > b[1] + tol;
}

function memStore(initial: Record<string, Uint8Array> = {}, fail: { read?: boolean; write?: boolean; state?: ProjectStore['state'] } = {}): ProjectStore {
  const map = new Map<string, { bytes: Uint8Array; modified: number; hash: string }>();
  for (const [k, v] of Object.entries(initial)) map.set(k, { bytes: v, modified: 1000, hash: `h-${k}` });
  return {
    name: 'memory',
    state: fail.state ?? 'ready',
    async connect() { return true; },
    async list(): Promise<readonly StoredFile[]> {
      return [...map.entries()].map(([path, v]) => ({ path, stamp: { modified: v.modified, size: v.bytes.length, hash: v.hash } }));
    },
    async read(path: string) {
      if (fail.read) throw new Error('Drive offline');
      const v = map.get(path);
      if (!v) { const e = new Error('Missing'); e.name = 'NotFoundError'; throw e; }
      return { bytes: v.bytes, stamp: { modified: v.modified, size: v.bytes.length, hash: v.hash } };
    },
    async write(path: string, bytes: Uint8Array): Promise<WriteResult> {
      if (fail.write) return { ok: false, why: 'failed', detail: 'Quota exceeded' };
      const stamp = { modified: Date.now(), size: bytes.length, hash: `h-${bytes.length}` };
      map.set(path, { bytes, modified: stamp.modified, hash: stamp.hash });
      return { ok: true, stamp };
    },
    async drop(path: string) { map.delete(path); },
  };
}

function memBase(): BaseHashStore {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, remove: (k) => { m.delete(k); } };
}

test('drawing names omit scale and every module declares a display name', () => {
  const { store, host, run } = setup();
  expect(run({ cmd: 'section.draw', args: { path: [[0, 2000], [6000, 2000]], toward: [3000, 4000] } }).ok).toBe(true);
  const secId = [...store.project.records.values()].find((r) => 'shape' in r && r.k === 'section')!.id;

  expect(autoViewName(store, host, { view: 'plan', story: 's1', scale: 100 })).toBe('Denah Lantai 1');
  expect(autoViewName(store, host, { view: 'section', story: 's1', section: secId, scale: 50 })).toBe('Potongan A-A');
  expect(autoViewName(store, host, { view: '3d', story: 's1', scale: 200 })).toBe('Perspektif 1');
  expect(autoViewName(store, host, { view: 'iso', story: 's1', scale: 100 })).toBe('Isometrik 1');

  for (const mod of host.modules.values()) {
    expect(mod.name && mod.name.trim().length > 0, `module ${mod.kind} missing name`).toBe(true);
  }
});

test('reflow packs plan, section and 3D onto one A3 cleanly in one undo, while hand-moved views stay put', () => {
  const { store, run, app } = setup();
  expect(run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [6000, 0]] } },
    { cmd: 'wall.draw', args: { path: [[6000, 0], [6000, 4000]] } },
    { cmd: 'wall.draw', args: { path: [[6000, 4000], [0, 4000]] } },
    { cmd: 'wall.draw', args: { path: [[0, 4000], [0, 0]] } },
    { cmd: 'section.draw', args: { path: [[-500, 2000], [6500, 2000]], toward: [3000, 4500] } },
  ).ok).toBe(true);
  const secId = [...store.project.records.values()].find((r) => 'shape' in r && r.k === 'section')!.id;

  expect(run(
    { cmd: 'view.save', args: { name: 'Denah Lantai 1', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [3000, 2000], mmPerPixel: 10 } } },
    { cmd: 'view.save', args: { name: 'Potongan A-A', state: { view: 'section', story: 's1', section: secId, combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [0, 0], mmPerPixel: 10 } } },
    { cmd: 'view.save', args: { name: 'Perspektif 1', state: { view: '3d', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [3000, 2000], mmPerPixel: 10, orbit: { around: 238, up: 32 } } } },
    { cmd: 'sheet.new', args: { number: 'A-101', name: 'Denah Lantai 1', paper: 'A3' } },
  ).ok).toBe(true);

  const views = [...store.project.records.values()].filter((r): r is ViewRecord => r.k === 'view');
  const vPlan = views.find((v) => v.view === 'plan')!;
  const vSec = views.find((v) => v.view === 'section')!;
  const v3d = views.find((v) => v.view === '3d')!;
  const getSheet = () => [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;

  // 1. Place plan alone (auto: true).
  const p1 = planSheetLayout(app, getSheet(), [vPlan]);
  expect(p1.moves).toHaveLength(0);
  expect(run({
    cmd: 'sheet.place',
    args: { sheet: getSheet().id, view: vPlan.id, at: [...p1.placed[0]!.at], size: [...p1.placed[0]!.size], centre: [...p1.placed[0]!.centre], auto: true },
  }).ok).toBe(true);
  const firstPos = getSheet().placed[0]!.at;

  // 2. Place section -> reflows auto-placed plan + section together in ONE undo step.
  const p2 = planSheetLayout(app, getSheet(), [vSec]);
  expect(p2.moves).toHaveLength(1);
  expect(run(
    ...p2.moves.map((m) => ({ cmd: 'sheet.setPlaced', args: { sheet: getSheet().id, key: m.key, at: [...m.at], size: [...m.size], scale: m.scale, centre: [...m.centre], auto: true } })),
    { cmd: 'sheet.place', args: { sheet: getSheet().id, view: vSec.id, at: [...p2.placed[0]!.at], size: [...p2.placed[0]!.size], centre: [...p2.placed[0]!.centre], auto: true } },
  ).ok).toBe(true);
  expect(getSheet().placed).toHaveLength(2);
  expect(getSheet().placed[0]!.auto).toBe(true);

  // One undo restores plan to its original position and removes section.
  expect(store.undo()).toBeTruthy();
  expect(getSheet().placed).toHaveLength(1);
  expect(getSheet().placed[0]!.at).toEqual(firstPos);

  // Redo, then add 3D perspective -> all 3 sit cleanly inside drawingArea with zero overlap and NO scale note.
  expect(store.redo()).toBeTruthy();
  const p3 = planSheetLayout(app, getSheet(), [v3d]);
  expect(p3.placed[0]!.note).toBeUndefined();
  expect(p3.placed[0]!.shrunk).toBe(false);
  expect(run(
    ...p3.moves.map((m) => ({ cmd: 'sheet.setPlaced', args: { sheet: getSheet().id, key: m.key, at: [...m.at], size: [...m.size], scale: m.scale, centre: [...m.centre], auto: true } })),
    { cmd: 'sheet.place', args: { sheet: getSheet().id, view: v3d.id, at: [...p3.placed[0]!.at], size: [...p3.placed[0]!.size], scale: p3.placed[0]!.scale, centre: [...p3.placed[0]!.centre], auto: true } },
  ).ok).toBe(true);

  const sh3 = getSheet();
  expect(sh3.placed).toHaveLength(3);
  const area = drawingArea(sh3);
  const rects: Rect[] = sh3.placed.map((p) => [p.at[0], p.at[1], p.size[0], p.size[1]]);
  for (const r of rects) {
    expect(r[0]).toBeGreaterThanOrEqual(area[0] - 0.1);
    expect(r[1]).toBeGreaterThanOrEqual(area[1] - 0.1);
    expect(r[0] + r[2]).toBeLessThanOrEqual(area[0] + area[2] + 0.1);
    expect(r[1] + r[3]).toBeLessThanOrEqual(area[1] + area[3] + 0.1);
  }
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i]!, rects[j]!)).toBe(false);
  }

  // Move the first view by hand -> clears `auto`, so later placements never move it.
  const handPos: [number, number] = [20, 45];
  expect(run({ cmd: 'sheet.setPlaced', args: { sheet: sh3.id, key: sh3.placed[0]!.key, at: handPos } }).ok).toBe(true);
  expect(getSheet().placed[0]!.auto).toBeUndefined();
  const p4 = planSheetLayout(app, getSheet(), [vSec]);
  expect(p4.moves.some((m) => m.key === sh3.placed[0]!.key)).toBe(false);
});

test('3D perspective has no scale note while isometric keeps true scale', () => {
  const { run, app } = setup();
  expect(run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [30000, 0]] } },
    { cmd: 'wall.draw', args: { path: [[30000, 0], [30000, 20000]] } },
  ).ok).toBe(true);
  const a4: SheetRecord = { k: 'sheet', id: 's', number: 'A-101', name: 'Set', order: 0, paper: 'A4', placed: [] };
  const v3d: ViewRecord = { k: 'view', id: 'v1', name: 'Perspektif 1', order: 0, view: '3d', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [0, 0], mmPerPixel: 10 };
  const vIso: ViewRecord = { ...v3d, id: 'v2', name: 'Isometrik 1', view: 'iso' };

  const pl3d = placeSmart(app, a4, v3d);
  expect(pl3d.shrunk).toBe(false);
  expect(pl3d.note).toBeUndefined();
  expect(defaultFrame(app, a4, v3d).size[0]).toBeGreaterThanOrEqual(30);

  const plIso = placeSmart(app, a4, vIso);
  expect(plIso.shrunk).toBe(true);
  expect(plIso.note).toMatch(/Placed at 1:\d+/);
});

test('thumbnail scheduler does not run on every save, flushes on leave/hide, and respects 1-minute idle gap', async () => {
  let now = 10_000, saves = 0;
  let idleFn: (() => void) | null = null;
  const sched = createThumbScheduler({
    save: () => { saves++; },
    now: () => now,
    minGapMs: 60_000,
    scheduleIdle: (fn) => { idleFn = fn; return () => { idleFn = null; }; },
  });

  // Rapid saves right after opening should NOT generate thumbnails synchronously.
  sched.markDirty();
  sched.markDirty();
  sched.markDirty();
  expect(saves).toBe(0);
  expect(idleFn).toBeNull();

  // Leaving/hiding flushes once; a second flush without edits does nothing.
  await sched.flush();
  expect(saves).toBe(1);
  await sched.flush();
  expect(saves).toBe(1);

  // After 60 s, marking dirty schedules idle generation once.
  now += 61_000;
  sched.markDirty();
  expect(saves).toBe(1);
  expect(idleFn).not.toBeNull();
  idleFn!();
  expect(saves).toBe(2);
  sched.dispose();
});

test('failed Drive read or failed browser write never creates an empty project file', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const base = memBase();

  // 1. Drive read throws -> fails with clear message, browser stays empty.
  const b1 = memStore();
  const f1 = memStore({ 'Villa.dbim': bytes }, { read: true });
  const r1 = await prepareOpenProject('Villa.dbim', b1, f1, base);
  expect(r1.ok).toBe(false);
  if (!r1.ok) expect(r1.say).toContain('Villa');
  expect(await b1.list()).toHaveLength(0);

  // 2. Drive not connected -> fails with clear message, browser stays empty.
  const b2 = memStore();
  const r2 = await prepareOpenProject('Villa.dbim', b2, null, base);
  expect(r2.ok).toBe(false);
  expect(await b2.list()).toHaveLength(0);

  // 3. Browser write fails -> fails with clear message, browser stays empty.
  const b3 = memStore({}, { write: true });
  const f3 = memStore({ 'Villa.dbim': bytes });
  const r3 = await prepareOpenProject('Villa.dbim', b3, f3, base);
  expect(r3.ok).toBe(false);
  expect(await b3.list()).toHaveLength(0);

  // 4. Readable Drive file -> copied to browser and succeeds.
  const b4 = memStore();
  const f4 = memStore({ 'Villa.dbim': bytes });
  const r4 = await prepareOpenProject('Villa.dbim', b4, f4, base);
  expect(r4.ok).toBe(true);
  expect((await b4.read('Villa.dbim')).bytes).toEqual(bytes);
});

test('isProjectEmpty treats layouts, views, and custom composites as non-empty', () => {
  expect(isProjectEmpty(emptyProject('Untitled'))).toBe(true);

  const sLayout = setup();
  expect(sLayout.run({ cmd: 'sheet.new', args: { name: 'Denah', paper: 'A3' } }).ok).toBe(true);
  expect(isProjectEmpty(sLayout.store.project)).toBe(false);

  const sComp = setup();
  const tx = sComp.store.begin('Add custom composite', 'user');
  tx.put({ k: 'composite', id: 'c-custom', name: 'Dinding batu', for: ['wall'], skins: [{ mat: 'm-beton', t: 150, role: 'core' }] });
  sComp.store.commit(tx);
  expect(isProjectEmpty(sComp.store.project)).toBe(false);

  const sStory = setup();
  expect(sStory.run({ cmd: 'story.edit', args: { do: 'addAbove' } }).ok).toBe(true);
  expect(isProjectEmpty(sStory.store.project)).toBe(false);
});
