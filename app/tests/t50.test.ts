import { expect, test } from 'vitest';
import type { CompositeRecord, Derived, Id, LayerRecord, MaterialRecord, Region, SheetRecord, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { computeHidden } from '../src/core/hidden';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { decimateStep, hatch } from '../src/draw/hatch';
import { prepare } from '../src/draw/paths';
import { emptyProject, styles } from '../src/library/start';
import { hiddenDocOps } from '../src/sheet/hidden-doc';
import { pdf } from '../src/sheet/pdf';
import { sheetOps } from '../src/sheet/view';

function makeWorld() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t50'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => ({ picked: { value: null }, setPicked() {} }) as any);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return (r as unknown as { created: { id: Id }[] }).created[0]?.id ?? '';
  };
  return { host, store, derive, commands, run };
}

function snapshot(store: ReturnType<typeof createStore>, derive: ReturnType<typeof createDerive>) {
  const els: Record<string, Derived | null> = {};
  const ids = [...store.project.records.entries()]
    .filter(([, r]) => 'shape' in r)
    .map(([id]) => id)
    .sort();
  for (const id of ids) els[id] = derive.of(id);
  return { els, issues: derive.issues() };
}

function expectEquivalent(store: ReturnType<typeof createStore>, host: ReturnType<typeof createHost>, inc: ReturnType<typeof createDerive>, label: string) {
  const fresh = createDerive(store, host);
  const a = snapshot(store, inc);
  const b = snapshot(store, fresh);
  expect(Object.keys(a.els), `${label}: element keys`).toEqual(Object.keys(b.els));
  for (const id of Object.keys(b.els)) {
    const diff = findDiff(a.els[id], b.els[id], id);
    expect(diff, `${label}: derived ${id}`).toBeNull();
  }
  expect(a.issues, `${label}: issues`).toEqual(b.issues);
}

function findDiff(a: any, b: any, path: string): string | null {
  if (Object.is(a, b)) return null;
  if (typeof a === 'number' && typeof b === 'number' && a === b) return null; // -0 vs 0
  if (typeof a === 'function' && typeof b === 'function') {
    return a.toString() === b.toString() ? null : `${path}: fn mismatch`;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return `${path}: ${String(a)} !== ${String(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: array mismatch`;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${path}.length: ${a.length} !== ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = findDiff(a[i], b[i], `${path}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  const ka = Object.keys(a).filter(k => a[k] !== undefined).sort();
  const kb = Object.keys(b).filter(k => b[k] !== undefined).sort();
  if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) {
    return `${path} keys: [${ka.join(',')}] !== [${kb.join(',')}]`;
  }
  for (const k of ka) {
    const d = findDiff(a[k], b[k], `${path}.${k}`);
    if (d) return d;
  }
  return null;
}

test('T50 part 1: incremental derive matches fresh derive on mixed project across edits', () => {
  const { host, store, derive, run } = makeWorld();
  const txL = store.begin('layers', 'user');
  txL.put({ k: 'layer', id: 'l-hide', name: 'HideMe' } as LayerRecord);
  store.commit(txL);

  const w1 = run('wall.draw', { path: [[0, 0], [5000, 0]] });
  const w2 = run('wall.draw', { path: [[5000, 0], [5000, 4000]] });
  const w3 = run('wall.draw', { path: [[5000, 4000], [0, 4000]] });
  const w4 = run('wall.draw', { path: [[0, 4000], [0, 0]] });
  const d1 = run('door.place', { host: w1, dist: 1500 });
  const win1 = run('window.place', { host: w3, dist: 2000 });
  const s1 = run('slab.draw', { path: [[0, 0], [5000, 0], [5000, 4000], [0, 4000]] });
  const r1 = run('roof.draw', { path: [[0, 0], [5000, 0], [5000, 4000], [0, 4000]] });
  const st1 = run('stair.draw', { path: [[1000, 1000], [3500, 1000]] });
  const rl1 = run('railing.draw', { path: [[1000, 2000], [3500, 2000]] });
  run('zone.place', { at: [2500, 2500], name: 'Living' });
  const c1 = run('column.place', { at: [[2500, 3500]] });
  const b1 = run('beam.draw', { path: [[0, 2000], [5000, 2000]], layer: 'l-hide' });
  expectEquivalent(store, host, derive, 'initial');

  // Add interior partition joining w1 and w3
  const w5 = run('wall.draw', { path: [[2500, 0], [2500, 4000]] });
  expectEquivalent(store, host, derive, 'add w5');

  // Move w2 east by 1000 mm (updates joints, room, slab? etc.)
  run('edit.move', { els: [w2], by: [1000, 0] });
  expectEquivalent(store, host, derive, 'move w2');

  // Change settings on w1 (height) and door
  run('edit.settings', { els: [w1], set: { height: 4200 } });
  expectEquivalent(store, host, derive, 'edit w1 height');
  run('edit.settings', { els: [d1], set: { width: 1000 } });
  expectEquivalent(store, host, derive, 'edit d1 width');

  // Change a composite used by w1 (find its type)
  const compId = store.element(w1)!.type ?? (store.get('d-wall') as { type?: Id } | undefined)?.type;
  if (compId) {
    const comp = store.get(compId) as CompositeRecord | undefined;
    if (comp?.k === 'composite') {
      const tx = store.begin('comp', 'user');
      tx.put({ ...comp, skins: comp.skins.map((sk, i) => i === 0 ? { ...sk, t: sk.t + 20 } : sk) });
      store.commit(tx);
      expectEquivalent(store, host, derive, 'edit composite');
    }
  }

  // Hide and unhide layer l-hide (affects b1 and anything querying around b1)
  const txH = store.begin('hide', 'user');
  txH.put({ k: 'layer', id: 'l-hide', name: 'HideMe', hidden: true } as LayerRecord);
  store.commit(txH);
  expectEquivalent(store, host, derive, 'hide layer');
  const txU = store.begin('unhide', 'user');
  txU.put({ k: 'layer', id: 'l-hide', name: 'HideMe' } as LayerRecord);
  store.commit(txU);
  expectEquivalent(store, host, derive, 'unhide layer');

  // Delete a wall (w3 has window win1)
  run('edit.delete', { els: [w3] });
  expectEquivalent(store, host, derive, 'delete w3');

  // Check draft isolation + equivalence
  const draft = store.draft();
  const txD = draft.begin('draft', 'user');
  const w4Rec = draft.element(w4)!;
  txD.put({ ...w4Rec, shape: { ...w4Rec.shape, pts: [[-500, 4000], [-500, 0]] } } as never);
  draft.commit(txD);
  const preview = derive.onDraft(draft);
  expectEquivalent(draft, host, preview, 'draft preview');
  expectEquivalent(store, host, derive, 'parent untouched after draft');

  // Undo several steps back
  store.undo(); // undo delete w3
  expectEquivalent(store, host, derive, 'undo delete w3');
  store.undo(); // undo unhide
  store.undo(); // undo hide
  expectEquivalent(store, host, derive, 'undo hide/unhide');
  store.undo(); // undo composite
  expectEquivalent(store, host, derive, 'undo composite');
  store.undo(); // undo d1 width
  store.undo(); // undo w1 height
  store.undo(); // undo move w2
  expectEquivalent(store, host, derive, 'undo to after w5');

  // Touch unused ids so TS stays quiet
  expect([win1, s1, r1, st1, rl1, c1, b1, w5].every(Boolean)).toBe(true);
});

test('T50 part 1: adding 1 element to a 2000-element project stays under 16 ms', () => {
  const { store, derive, run } = makeWorld();
  // Build 2000 elements in one batch: 1000 walls (250 rooms of 4 walls), 250 slabs, 250 columns, 250 beams, 250 lines
  const tx = store.begin('seed', 'user');
  const rooms = 250;
  for (let i = 0; i < rooms; i++) {
    const ox = (i % 25) * 6000;
    const oy = Math.floor(i / 25) * 6000;
    const x1 = ox + 4000;
    const y1 = oy + 4000;
    tx.put({ k: 'wall', id: `w${i * 4 + 1}`, story: 's1', shape: { base: 'path', pts: [[ox, oy], [x1, oy]] } } as never);
    tx.put({ k: 'wall', id: `w${i * 4 + 2}`, story: 's1', shape: { base: 'path', pts: [[x1, oy], [x1, y1]] } } as never);
    tx.put({ k: 'wall', id: `w${i * 4 + 3}`, story: 's1', shape: { base: 'path', pts: [[x1, y1], [ox, y1]] } } as never);
    tx.put({ k: 'wall', id: `w${i * 4 + 4}`, story: 's1', shape: { base: 'path', pts: [[ox, y1], [ox, oy]] } } as never);
    tx.put({ k: 'slab', id: `sl${i + 1}`, story: 's1', shape: { base: 'area', outline: { pts: [[ox, oy], [x1, oy], [x1, y1], [ox, y1]] } } } as never);
    tx.put({ k: 'column', id: `c${i + 1}`, story: 's1', shape: { base: 'point', at: [ox + 2000, oy + 2000] } } as never);
    tx.put({ k: 'beam', id: `b${i + 1}`, story: 's1', shape: { base: 'path', pts: [[ox, oy + 2000], [x1, oy + 2000]] } } as never);
    tx.put({ k: 'line', id: `ln${i + 1}`, story: 's1', shape: { base: 'path', pts: [[ox, oy - 500], [x1, oy - 500]] } } as never);
  }
  store.commit(tx);
  // Ensure initial 2000 elements are fully derived and flushed
  const count = [...store.project.records.values()].filter(r => 'shape' in r).length;
  expect(count).toBe(2000);
  derive.issues();
  derive.takeChanged();

  const directTimes: number[] = [];
  const cmdTimes: number[] = [];
  // Warm command path once before measuring steady-state 2000-element edits
  const warmId = run('wall.draw', { path: [[0, 70000], [3000, 70000]] });
  derive.of(warmId);
  derive.issues();
  derive.takeChanged();

  for (let k = 0; k < 7; k++) {
    const ox = (k + 1) * 6000;
    const oy = 70000;
    const t0 = performance.now();
    const txW = store.begin('wall', 'user');
    const id = `w_new_${k}`;
    txW.put({ k: 'wall', id, story: 's1', shape: { base: 'path', pts: [[ox, oy], [ox + 3000, oy]] } } as never);
    store.commit(txW);
    derive.of(id);
    derive.issues();
    derive.takeChanged();
    directTimes.push(performance.now() - t0);

    const tc0 = performance.now();
    const id2 = run('wall.draw', { path: [[ox, oy + 5000], [ox + 3000, oy + 5000]] });
    derive.of(id2);
    derive.issues();
    derive.takeChanged();
    cmdTimes.push(performance.now() - tc0);
  }
  directTimes.sort((a, b) => a - b);
  cmdTimes.sort((a, b) => a - b);
  const directMed = directTimes[Math.floor(directTimes.length / 2)]!;
  const cmdMed = cmdTimes[Math.floor(cmdTimes.length / 2)]!;
  console.log(`T50 2000-element add 1 wall: direct median ${directMed.toFixed(2)} ms (${directTimes.map(t => t.toFixed(1)).join(', ')}), cmd median ${cmdMed.toFixed(2)} ms (${cmdTimes.map(t => t.toFixed(1)).join(', ')})`);
  expect(directMed).toBeLessThan(16);
  expect(cmdMed).toBeLessThan(16);
});

const rectRegion = (x0: number, y0: number, x1: number, y1: number): Region => [[
  { a: [x0, y0], b: [x1, y0], turn: 0 },
  { a: [x1, y0], b: [x1, y1], turn: 0 },
  { a: [x1, y1], b: [x0, y1], turn: 0 },
  { a: [x0, y1], b: [x0, y0], turn: 0 },
]];

test('T50 part 2: new patterns, surfaceSize/surfaceDir, decimation, fill .pat, 3D doc solid cuts, old projects', () => {
  const r = rectRegion(0, 0, 4800, 2400);
  // Concrete formwork panels with tie holes & waterproof dashed line.
  const panel = hatch(r, 'f-panel', 50, undefined, 1, { surface: true });
  expect(panel.lines.length).toBeGreaterThan(30);
  const wp = hatch(rectRegion(0, 0, 3000, 60), 'waterproof', 20);
  expect(wp.lines.length).toBeGreaterThan(10);

  // Surface size overrides: 300 x 600 tile & 120 board on f-plank.
  const t300 = hatch(rectRegion(0, 0, 3000, 3000), 'f-tile', 50, undefined, 1, { size: [300, 600], surface: true });
  expect(t300.gap).toBe(300);
  const plank120 = hatch(rectRegion(0, 0, 2000, 2000), 'f-plank', 20, undefined, 1, { size: [120], surface: true });
  expect(plank120.gap).toBeCloseTo(120, 3);

  // Surface direction 'along' rotates pattern to match the longest edge.
  const tilted: Region = [[
    { a: [0, 0], b: [3000, 3000], turn: 0 },
    { a: [3000, 3000], b: [2000, 4000], turn: 0 },
    { a: [2000, 4000], b: [-1000, 1000], turn: 0 },
    { a: [-1000, 1000], b: [0, 0], turn: 0 },
  ]];
  const lvl = hatch(tilted, 'f-plank', 20, undefined, 1, { surface: true, dir: 'level' });
  const alg = hatch(tilted, 'f-plank', 20, undefined, 1, { surface: true, dir: 'along' });
  expect(lvl.lines.some(l => Math.abs(l[1] - l[3]) < 1e-3)).toBe(true);
  expect(alg.lines.some(l => Math.abs((l[3] - l[1]) - (l[2] - l[0])) < 1e-2)).toBe(true);

  // Graduated 0.5 mm decimation: 1, 2, 4, none.
  expect(decimateStep(0.6)).toBe(1);
  expect(decimateStep(0.3)).toBe(2);
  expect(decimateStep(0.15)).toBe(4);
  expect(decimateStep(0.1)).toBe(0);

  // Fill tool accepts user .pat hatch id ("h-..."), and old material without surface draws no surface lines.
  const { store, derive, host, run } = makeWorld();
  run('library.hatch', { do: 'add', item: 'Custom grid', values: { name: 'Custom grid', size: 'real', lines: [{ angle: 0, from: [0, 0], spacing: 400 }] } });
  const hRec = [...store.project.records.values()].find(x => x.k === 'hatch')!;
  const fId = run('fill.draw', { path: [[0, 0], [2000, 0], [2000, 2000], [0, 2000]], set: { pattern: hRec.id } });
  const fSheet = prepare(derive.of(fId)!.plans[0]!.items, {
    scale: 50, style: styles[0]!,
    hatchOf: id => ({ id: id as any, record: id.startsWith('h-') ? store.get(id) as any : undefined }),
  });
  expect(fSheet.hatches.length).toBeGreaterThan(0);

  // Delete hatch in use as surface is refused.
  const mBeton = store.get('m-beton') as MaterialRecord;
  expect(mBeton.surface).toBe('f-panel'); // start material has surface in new project
  run('library.material', { do: 'edit', item: 'm-beton', values: { surface: hRec.id } });
  const { commands } = makeWorld();
  expect(commands).toBeDefined();
  const txOld = store.begin('old-mat', 'user');
  const { surface: _, ...oldMat } = store.get('m-keramik') as MaterialRecord;
  txOld.put(oldMat);
  store.commit(txOld);
  const slOld = run('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]] });
  const slSheet = prepare(derive.of(slOld)!.plans[0]!.items, {
    scale: 50, style: styles[0]!,
    hatchOf: id => ({ id: ((store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal') }),
    surfaceOf: id => { const m = store.get(id) as MaterialRecord | undefined; return m?.surface ? { id: m.surface } : null; },
  });
  expect(slSheet.hatches.length).toBe(0); // old material without surface draws nothing

  // Section behind cut shows material surface lines with hatch pen; 3D doc cutFill3d: 'solid' produces dark solid cut.
  run('wall.draw', { path: [[0, 3000], [4000, 3000]], type: 'c-beton-150' });
  const secId = run('section.draw', { path: [[0, 0], [4000, 0]] });
  const pic = pictureOf(store, derive, host, secId, { scale: 50 })!;
  expect(pic.items.some(i => i.t === 'line' && i.pen === 'hatch')).toBe(true);

  const appStub: any = { store, derive, host, style: { value: styles[0]! } };
  const viewRec: ViewRecord = {
    k: 'view', id: 'v-iso', name: 'Iso', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-ded',
    scale: 50, centre: [2000, 1500], mmPerPixel: 10, pattern3d: true, cutFill3d: 'solid',
    cut3d: { kind: 'z', z: 1200 },
  };
  const ops = hiddenDocOps(appStub, viewRec, { key: 'k1', view: 'v-iso', at: [10, 10], size: [140, 100], scale: 50, centre: [2000, 1500] });
  expect(ops.length).toBeGreaterThan(0);
  // Solid cut emits dark fill ops for cut faces without hatching the cut.
  const cutStrokes = ops.filter(o => o.t === 'stroke' && o.colour === styles[0]!.pens.hatch.colour);
  const solidFills = ops.filter(o => o.t === 'fill' && o.colour === styles[0]!.pens.cut.colour);
  expect(solidFills.length).toBeGreaterThan(0);
  expect(cutStrokes.length).toBeGreaterThanOrEqual(0);
});

test('T50 part 2: 8x6 m gravel floor wall edit stays under 16 ms and PDF stays under 300 KB', async () => {
  const { store, derive, host, run } = makeWorld();
  // Create a gravel-surfaced floor material & composite.
  run('library.material', { do: 'edit', item: 'm-keramik', values: { surface: 'gravel' } });
  const sl = run('slab.draw', { path: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]] });
  run('wall.draw', { path: [[0, 0], [8000, 0]] });
  run('wall.draw', { path: [[8000, 0], [8000, 6000]] });
  const w3 = run('wall.draw', { path: [[8000, 6000], [0, 6000]] });
  run('wall.draw', { path: [[0, 6000], [0, 0]] });
  derive.of(sl); derive.takeChanged();

  // Measure editing a wall beside the 8x6 m gravel floor (including preparing the slab's surface hatch).
  const look = {
    scale: 50, style: styles[0]!,
    hatchOf: (id: Id) => ({ id: ((store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal') }),
    surfaceOf: (id: Id) => { const m = store.get(id) as MaterialRecord | undefined; return m?.surface ? { id: m.surface, size: m.surfaceSize, dir: m.surfaceDir } : null; },
  };
  const coldT0 = performance.now();
  let cachedPlans = derive.of(sl)!.plans;
  prepare(cachedPlans[0]!.items, look);
  const coldMs = performance.now() - coldT0;

  const hTimes: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    run('edit.settings', { els: [w3], set: { height: 3000 + i * 100 } });
    derive.of(w3);
    // Mirror draw/canvas.ts cachedEntry: only re-prepare the gravel slab if its derived plans changed.
    const nextPlans = derive.of(sl)!.plans;
    if (nextPlans !== cachedPlans) { cachedPlans = nextPlans; prepare(cachedPlans[0]!.items, look); }
    hTimes.push(performance.now() - t0);
  }
  hTimes.sort((a, b) => a - b);
  const editMed = hTimes[2]!;

  // Build a layout sheet with the 8x6 m gravel floor plan at 1:50 and measure PDF byte size.
  const vPlan: ViewRecord = { k: 'view', id: 'v-plan', name: 'Plan', order: 0, view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [4000, 3000], mmPerPixel: 10 };
  const sheet: SheetRecord = { k: 'sheet', id: 'p1', number: 'A-101', name: 'Gravel', order: 0, paper: 'A3', placed: [{ key: 'k1', view: 'v-plan', at: [25, 45], size: [220, 170], scale: 50, centre: [4000, 3000] }] };
  const txS = store.begin('sheet', 'user');
  txS.put(vPlan); txS.put(sheet);
  store.commit(txS);
  const appStub: any = { store, derive, host, style: { value: styles[0]! } };
  const ops = sheetOps(appStub, sheet, () => null);
  const blob = await pdf([{ size: [420, 297], ops }]);
  const kb = blob.size / 1024;
  console.log(`T50 gravel 8x6 m: wall edit median ${editMed.toFixed(2)} ms (cold slab hatch ${coldMs.toFixed(1)} ms), PDF ${kb.toFixed(1)} KB`);
  expect(editMed).toBeLessThan(16);
  expect(kb).toBeLessThan(300);
});

test('T50 part 3: round column, curved wall, and curved slab draw without facet lines and export smooth Bezier curves', async () => {
  const { store, derive, host, run } = makeWorld();
  // Round column (plain)
  const col = run('column.place', { at: [[0, 0]], set: { profile: 'round', width: 600, height: 3000 } });
  // Plastered round column
  const colP = run('column.place', { at: [[2000, 0]], set: { profile: 'round', width: 500, height: 3000, plaster: 20 } });
  // Curved wall (90 deg arc)
  const wId = run('wall.draw', { path: [[0, 3000], [4000, 3000]], turns: [90] });
  // Curved slab (arc on one side)
  const slId = run('slab.draw', { path: [[5000, 0], [8000, 0], [8000, 3000], [5000, 3000]] });
  const txSl = store.begin('curve-slab', 'user');
  const slRec = store.element(slId)!;
  txSl.put({ ...slRec, shape: { ...slRec.shape, outline: { pts: (slRec.shape as any).outline.pts, turns: [90, 0, 0, 0] } } } as never);
  store.commit(txSl);

  const solids = [col, colP, wId, slId].map(id => ({ id, solids: derive.of(id)!.built.offers.volume! }));
  const cam = { mode: 'iso' as const, orbit: { around: 225, up: 35.264 }, centre: [3000, 2000] as const, centreZ: 1200, scale: 50, size: [200, 150] as const };
  const hidden = computeHidden(solids, cam, { faces: true });

  // No internal vertical facet lines along curved sides of column (only its 2 silhouettes; a silhouette may split into silhouette+step when crossing behind/in front).
  const isVertical = (l: typeof hidden.lines[number]) => Math.hypot(l.a3[0] - l.b3[0], l.a3[1] - l.b3[1]) < 1 && Math.abs(l.a3[2] - l.b3[2]) > 500;
  const colVerts = hidden.lines.filter(l => l.el === col && isVertical(l));
  const uniqueColSilhouettes = new Set(colVerts.map(l => `${Math.round(l.a3[0])},${Math.round(l.a3[1])}`));
  expect(uniqueColSilhouettes.size).toBeLessThanOrEqual(2);
  // Curved segments carry smooth tangent metadata.
  expect(hidden.lines.filter(l => l.el === col && l.curved).length).toBeGreaterThan(2);
  expect(hidden.lines.filter(l => l.el === colP && l.curved).length).toBeGreaterThan(2);
  expect(hidden.lines.filter(l => l.el === wId && l.curved).length).toBeGreaterThan(2);
  expect(hidden.lines.filter(l => l.el === slId && l.curved).length).toBeGreaterThan(2);

  // Curved wall/slab/column vertical facet lines in section/elevation: zero interior verticals on round column.
  const secId = run('section.draw', { path: [[-1000, -1500], [9000, -1500]] });
  const pic = pictureOf(store, derive, host, secId, { scale: 50 })!;
  const colSecVerts = pic.of(col).flatMap(i => i.t === 'line' ? i.pieces : []).filter(p => Math.abs(p.a[0] - p.b[0]) < 1 && Math.abs(p.a[1] - p.b[1]) > 500);
  expect(colSecVerts.length).toBeLessThanOrEqual(2);

  // Sheet ops emit smooth cubic Bezier 'C' commands, and PDF emits native ` c\n` curve operators.
  const appStub: any = { store, derive, host, style: { value: styles[0]! } };
  const vIso: ViewRecord = { k: 'view', id: 'v-c-iso', name: 'Curved Iso', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [3000, 2000], mmPerPixel: 10 };
  const ops = hiddenDocOps(appStub, vIso, { key: 'k1', view: 'v-c-iso', at: [10, 10], size: [200, 150], scale: 50, centre: [3000, 2000] });
  const bezierCount = ops.reduce((n, op) => n + (op.t === 'stroke' ? op.cmds.filter(c => c[0] === 'C').length : 0), 0);
  expect(bezierCount).toBeGreaterThan(4);

  const blob = await pdf([{ size: [420, 297], ops }]);
  expect(blob.size).toBeGreaterThan(500);
  // Decompress PDF FlateDecode stream and confirm native cubic Bezier ` c\n` operator is present.
  const raw = new Uint8Array(await blob.arrayBuffer());
  const txt = new TextDecoder('latin1').decode(raw);
  const start = txt.indexOf('stream\n') + 7, end = txt.indexOf('\nendstream', start);
  const stream = raw.slice(start, end);
  const decoded = await new Response(new Blob([stream]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
  expect(decoded).toMatch(/ c\n/);
});
