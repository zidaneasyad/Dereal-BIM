import { expect, test } from 'vitest';
import type { ElementRecord, SessionApi, SheetRecord, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { createSections } from '../src/sections';
import { alignPlaced, autoViewName, findMatchingView, fitPlaced, freeRects, nextSheetNumber, placeManySmart, placeSmart, placedAt } from '../src/sheet/layout';
import { drawingArea, type Rect } from '../src/sheet/paper';
import contextSrc from '../src/ui/context.tsx?raw';
import toLayoutSrc from '../src/ui/to-layout.tsx?raw';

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

test('Send to layout places a room clear of title block at a usual scale, and one undo removes everything', () => {
  const { store, run, app } = setup();
  // Draw a 6m x 4m room.
  expect(run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [6000, 0]] } },
    { cmd: 'wall.draw', args: { path: [[6000, 0], [6000, 4000]] } },
    { cmd: 'wall.draw', args: { path: [[6000, 4000], [0, 4000]] } },
    { cmd: 'wall.draw', args: { path: [[0, 4000], [0, 0]] } },
  ).ok).toBe(true);

  const snap = { view: 'plan' as const, story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [3000, 2000] as const, mmPerPixel: 10 };
  const viewName = autoViewName(store, app.host, snap);
  expect(viewName).toBe('Lantai 1, 1:100');

  const num = nextSheetNumber([]);
  expect(num).toBe('A-101');
  const vSheet: SheetRecord = { k: 'sheet', id: '__new__', number: num, name: 'Lantai 1', order: 0, paper: 'A3', placed: [] };
  const vRec: ViewRecord = { k: 'view', id: '__v__', name: viewName, order: 0, ...snap };
  const pl = placeSmart(app, vSheet, vRec);
  const area = drawingArea(vSheet);
  expect(pl.scale).toBe(100);
  expect(pl.at[0]).toBeGreaterThanOrEqual(area[0] - 0.1);
  expect(pl.at[1]).toBeGreaterThanOrEqual(area[1] - 0.1);
  expect(pl.at[0] + pl.size[0]).toBeLessThanOrEqual(area[0] + area[2] + 0.1);
  expect(pl.at[1] + pl.size[1]).toBeLessThanOrEqual(area[1] + area[3] + 0.1);

  // Execute view.save + sheet.new + sheet.place in ONE atomic command call.
  const res = run(
    { cmd: 'view.save', args: { name: viewName, state: snap } },
    { cmd: 'sheet.new', args: { paper: 'A3', number: num, name: 'Lantai 1' } },
    { cmd: 'sheet.place', args: { sheet: num, view: viewName, at: [...pl.at], size: [...pl.size], centre: [...pl.centre] } },
  );
  expect(res.ok).toBe(true);
  expect(findMatchingView(store, snap)?.name).toBe(viewName);
  const sheets = [...store.project.records.values()].filter((r): r is SheetRecord => r.k === 'sheet');
  expect(sheets).toHaveLength(1);
  expect(sheets[0]!.placed).toHaveLength(1);

  // One undo removes the placed view, the layout, AND the saved view.
  expect(store.undo()).toBeTruthy();
  expect([...store.project.records.values()].filter((r) => r.k === 'sheet')).toHaveLength(0);
  expect([...store.project.records.values()].filter((r) => r.k === 'view')).toHaveLength(0);
});

test('smart placement avoids overlap for sequential and multi-view batches and steps scale down when oversized', () => {
  const { run, app } = setup();
  // Oversized 40m x 30m building won't fit A4 at 1:100, should step down to 1:200 with a plain-language note.
  expect(run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [40000, 0]] } },
    { cmd: 'wall.draw', args: { path: [[40000, 0], [40000, 30000]] } },
  ).ok).toBe(true);

  const a4: SheetRecord = { k: 'sheet', id: 'p1', number: 'A-101', name: 'Denah', order: 0, paper: 'A4', placed: [] };
  const v1: ViewRecord = { k: 'view', id: 'v1', name: 'Lantai 1, 1:100', order: 0, view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [0, 0], mmPerPixel: 10 };
  const big = placeSmart(app, a4, v1);
  expect(big.scale).toBeGreaterThan(100);
  expect(big.note).toMatch(/Placed at 1:\d+/);

  // Batch placing three views onto A2 lays them out with zero overlap inside drawingArea.
  const a2: SheetRecord = { k: 'sheet', id: 'p2', number: 'A-102', name: 'Set', order: 1, paper: 'A2', placed: [] };
  const v2: ViewRecord = { ...v1, id: 'v2', name: '3D', view: '3d', scale: 200 };
  const v3: ViewRecord = { ...v1, id: 'v3', name: 'Iso', view: 'iso', scale: 200 };
  const batch = placeManySmart(app, a2, [v1, v2, v3]);
  expect(batch).toHaveLength(3);
  const rects: Rect[] = batch.map((b) => [b.at[0], b.at[1], b.size[0], b.size[1]]);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i]!, rects[j]!)).toBe(false);
  }
  expect(freeRects(drawingArea(a2), rects).length).toBeGreaterThan(0);
});

test('edit.paste copies wall with hosted door onto another storey and falls back missing composites cleanly in one undo', () => {
  const { store, run } = setup();
  expect(run({ cmd: 'wall.draw', args: { path: [[0, 0], [4000, 0]] } }).ok).toBe(true);
  const wall = [...store.project.records.values()].find((r): r is ElementRecord => 'shape' in r && r.k === 'wall')!;
  expect(run({ cmd: 'door.place', args: { host: wall.id, at: [2000, 0] } }).ok).toBe(true);
  const door = [...store.project.records.values()].find((r): r is ElementRecord => 'shape' in r && r.k === 'door')!;
  expect(run({ cmd: 'story.edit', args: { do: 'addAbove' } }).ok).toBe(true);
  const s2 = [...store.project.records.values()].find((r) => r.k === 'story' && r.id !== 's1')!.id;

  // Simulate cross-project clip where composite & layer IDs don't exist in target project.
  const clip = [{ ...wall, type: 'c-missing', layer: 'l-missing' }, door];
  const pasteRes = run({ cmd: 'edit.paste', args: { items: clip, at: [5000, 5000], story: s2 } });
  expect(pasteRes.ok).toBe(true);

  const onS2 = [...store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r && r.story === s2);
  const newWall = onS2.find((e) => e.k === 'wall');
  const newDoor = onS2.find((e) => e.k === 'door');
  expect(newWall).toBeTruthy();
  expect(newDoor).toBeTruthy();
  expect(newWall!.type).toBe('c-ringan-100');
  expect(newDoor!.shape.base === 'hole' && newDoor!.shape.host).toBe(newWall!.id);

  // One undo removes both pasted elements.
  expect(store.undo()).toBeTruthy();
  expect([...store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r && r.story === s2)).toHaveLength(0);
});

test('sheet.bringToFront, placedAt, alignPlaced and fitPlaced work on placed views', () => {
  const { store, run, app } = setup();
  expect(run({ cmd: 'wall.draw', args: { path: [[0, 0], [5000, 0]] } }).ok).toBe(true);
  expect(run({ cmd: 'view.save', args: { name: 'V1', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [2500, 0], mmPerPixel: 10 } } }).ok).toBe(true);
  expect(run({ cmd: 'sheet.new', args: { name: 'S1', paper: 'A3' } }).ok).toBe(true);
  const shId = [...store.project.records.values()].find((r) => r.k === 'sheet')!.id;
  expect(run({ cmd: 'sheet.place', args: { sheet: shId, view: 'V1', at: [30, 50], size: [100, 80] } }).ok).toBe(true);
  expect(run({ cmd: 'sheet.place', args: { sheet: shId, view: 'V1', at: [60, 60], size: [100, 80] } }).ok).toBe(true);

  let sh = store.get(shId) as SheetRecord;
  const firstKey = sh.placed[0]!.key;
  const secondKey = sh.placed[1]!.key;
  // Overlap point hits topmost frame first.
  expect(placedAt(sh, [80, 90])?.key).toBe(secondKey);

  expect(run({ cmd: 'sheet.bringToFront', args: { sheet: shId, key: firstKey } }).ok).toBe(true);
  sh = store.get(shId) as SheetRecord;
  expect(sh.placed.at(-1)?.key).toBe(firstKey);
  expect(placedAt(sh, [80, 90])?.key).toBe(firstKey);

  const leftAligned = alignPlaced(sh, sh.placed.at(-1)!.key, 'left');
  expect(leftAligned?.[0]).toBeCloseTo(drawingArea(sh)[0], 2);

  const v = [...store.project.records.values()].find((r): r is ViewRecord => r.k === 'view')!;
  const fitted = fitPlaced(app, sh, sh.placed.at(-1)!, v);
  expect(fitted.size[0]).toBeGreaterThan(20);
  expect(fitted.size[1]).toBeGreaterThan(10);
});

test('ui/context.tsx and ui/to-layout.tsx never hardcode element kind names', () => {
  const forbidden = /\b(wall|door|window|slab|roof|zone|column|beam|stair|railing|curtainwall)\b/i;
  expect(contextSrc).not.toMatch(forbidden);
  expect(toLayoutSrc).not.toMatch(forbidden);
});
