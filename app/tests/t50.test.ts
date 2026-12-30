import { expect, test } from 'vitest';
import type { CompositeRecord, Derived, Id, LayerRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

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
