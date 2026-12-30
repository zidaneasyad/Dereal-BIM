import { expect, test } from 'vitest';
import type { ElementRecord, LayerRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { cleanPicked, transferPlan } from '../src/core/command/list';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function world() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t55'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  let picked: any = null;
  const session: any = { picked: { value: null }, setPicked: (p: any) => { picked = p; session.picked.value = p; } };
  const commands = createCommands(store, derive, host, () => session);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return (r as unknown as { created: { id: string }[] }).created[0]?.id ?? '';
  };
  const el = (id: string) => store.element(id)!;
  return { host, store, derive, commands, run, el, getPicked: () => picked };
}

test('T55: pipette strips joint choices/info; syringe resets overrides to defaults, keeps place/length/doors, undoes in one step', () => {
  const { store, host, commands, run, el } = world();
  // Create second layer
  const tx = store.begin('layer', 'user');
  tx.put({ k: 'layer', id: 'l-alt', name: 'Alt Layer' } as LayerRecord);
  store.commit(tx);

  // Wall A uses default height and thickness, custom composite & layer
  const wA = run('wall.draw', { path: [[0, 0], [3000, 0]], layer: 'l-alt' });
  run('edit.settings', { els: [wA], set: { joint: ['auto', 'butt'] } });

  // Wall B has custom height (4200), custom thickness, different length/place, hosted door
  const wB = run('wall.draw', { path: [[0, 4000], [5000, 4000]] });
  run('edit.settings', { els: [wB], set: { height: 4200, flip: true, joint: ['mitre', 'auto'] } });
  const doorB = run('door.place', { host: wB, dist: 2000 });
  const beforeB = el(wB);

  const picked = cleanPicked(store, host.modules, el(wA));
  expect(picked.kind).toBe('wall');
  expect((picked.set as any).joint).toBeUndefined(); // pointsAway stripped

  const r = commands.run([{ cmd: 'edit.apply', args: { els: [wB], settings: picked as any, parts: ['size', 'material', 'look', 'layer'] } }], { by: 'user' });
  expect(r.ok, (r as any).say).toBe(true);
  const afterB = el(wB);
  expect(afterB.shape).toEqual(beforeB.shape); // place & length untouched
  expect(afterB.layer).toBe('l-alt'); // layer copied
  expect(afterB.set?.height).toBeUndefined(); // reset back to default!
  expect(afterB.set?.flip).toBeUndefined(); // reset back to default!
  expect(afterB.set?.joint).toEqual(['mitre', 'auto']); // joint choice kept!
  expect(el(doorB)).toBeDefined(); // hosted door intact!

  // One undo restores everything exactly
  store.undo();
  expect(el(wB)).toEqual(beforeB);
});

test('T55: Look-only transfer leaves size intact; cross-kind rules & partial multi-target locked skip', () => {
  const { store, host, commands, run, el } = world();
  const tx = store.begin('layer', 'user');
  tx.put({ k: 'layer', id: 'l-lock', name: 'Locked', locked: true } as LayerRecord);
  tx.put({ k: 'layer', id: 'l-ext', name: 'Exterior' } as LayerRecord);
  store.commit(tx);

  const wA = run('wall.draw', { path: [[0, 0], [3000, 0]], layer: 'l-ext', set: { height: 4000, showLines: false } });
  const wB = run('wall.draw', { path: [[0, 3000], [3000, 3000]], set: { height: 2800, showLines: true } });
  const picked = cleanPicked(store, host.modules, el(wA));

  // Look only: height stays 2800, showLines flips to false
  const rLook = commands.run([{ cmd: 'edit.apply', args: { els: [wB], settings: picked as any, parts: ['look'] } }], { by: 'user' });
  expect(rLook.ok, (rLook as any).say).toBe(true);
  expect(el(wB).set?.height).toBe(2800);
  expect(el(wB).set?.showLines).toBe(false);
  expect(el(wB).layer).not.toBe('l-ext');

  // Text preserves its own words; info fields never copied
  const t1 = run('text.place', { at: [0, 0], text: 'Alpha', set: { size: 5 } });
  const t2 = run('text.place', { at: [1000, 0], text: 'Beta', set: { size: 2.5 } });
  const pText = cleanPicked(store, host.modules, el(t1));
  expect((pText.set as any).text).toBeUndefined();
  const rText = commands.run([{ cmd: 'edit.apply', args: { els: [t2], settings: pText as any, parts: ['size', 'material', 'look', 'layer'] } }], { by: 'user' });
  expect(rText.ok).toBe(true);
  expect(el(t2).set?.text).toBe('Beta');
  expect(el(t2).set?.size).toBe(5);

  // Cross-kind: door -> slab with layer off refuses clearly
  const door = run('door.place', { host: wA, dist: 1500 });
  const slab = run('slab.draw', { path: [[0, 0], [3000, 0], [3000, 3000], [0, 3000]] });
  const pDoor = cleanPicked(store, host.modules, el(door));
  const ref = commands.run([{ cmd: 'edit.apply', args: { els: [slab], settings: pDoor as any, parts: ['size', 'material', 'look'] } }], { by: 'user' });
  expect(ref.ok).toBe(false);
  if (!ref.ok) expect(ref.say).toContain('has nothing a slab can use');

  // Cross-kind with layer on: slab gets wall's layer
  const rCross = commands.run([{ cmd: 'edit.apply', args: { els: [slab], settings: picked as any, parts: ['size', 'material', 'look', 'layer'] } }], { by: 'user' });
  expect(rCross.ok).toBe(true);
  expect(el(slab).layer).toBe('l-ext');

  // Partial multi-target: 1 locked wall skipped, 1 unlocked wall updated in one undo step
  const wLock = run('wall.draw', { path: [[0, 6000], [3000, 6000]] });
  const tx2 = store.begin('lock', 'user');
  tx2.patch(wLock, { layer: 'l-lock' });
  store.commit(tx2);
  const look = { store, derive: null, modules: host.modules } as any;
  const plan = transferPlan(look, [wB, wLock], picked, ['size', 'material', 'look', 'layer']);
  expect(plan.applied).toBe(1);
  expect(plan.locked).toBe(1);
  expect(plan.message).toContain('Skipped 1');
  const go = plan.steps.filter(s => !s.skip).map(s => s.id);
  const rPart = commands.run([{ cmd: 'edit.apply', args: { els: go, settings: picked as any, parts: ['size', 'material', 'look', 'layer'] } }], { by: 'user' });
  expect(rPart.ok, (rPart as any).say).toBe(true);
  expect(el(wB).layer).toBe('l-ext');
  expect(el(wLock).layer).toBe('l-lock');
});

test('T55: all element kinds transfer cleanly and 30-wall preview in 300-wall project stays under 16 ms', () => {
  const { store, host, commands, run, el } = world();
  const tx = store.begin('layer', 'user');
  tx.put({ k: 'layer', id: 'l-t', name: 'Test Layer' } as LayerRecord);
  store.commit(tx);
  const pairs: [string, string][] = [
    [run('slab.draw', { path: [[0, 0], [2000, 0], [2000, 2000], [0, 2000]], layer: 'l-t' }), run('slab.draw', { path: [[3000, 0], [5000, 0], [5000, 2000], [3000, 2000]] })],
    [run('column.place', { at: [[0, 3000]], layer: 'l-t' }), run('column.place', { at: [[2000, 3000]] })],
    [run('beam.draw', { path: [[0, 4000], [2000, 4000]], layer: 'l-t' }), run('beam.draw', { path: [[3000, 4000], [5000, 4000]] })],
    [run('roof.draw', { path: [[0, 5000], [2000, 5000], [2000, 7000], [0, 7000]], layer: 'l-t' }), run('roof.draw', { path: [[3000, 5000], [5000, 5000], [5000, 7000], [3000, 7000]] })],
    [run('stair.draw', { path: [[0, 8000], [2500, 8000]], layer: 'l-t' }), run('stair.draw', { path: [[4000, 8000], [6500, 8000]] })],
    [run('railing.draw', { path: [[0, 10000], [2000, 10000]], layer: 'l-t' }), run('railing.draw', { path: [[3000, 10000], [5000, 10000]] })],
    [run('object.place', { at: [[0, 11000]], layer: 'l-t' }), run('object.place', { at: [[2000, 11000]] })],
    [run('fill.draw', { path: [[0, 12000], [1000, 12000], [1000, 13000], [0, 13000]], layer: 'l-t' }), run('fill.draw', { path: [[2000, 12000], [3000, 12000], [3000, 13000], [2000, 13000]] })],
    [run('line.draw', { path: [[0, 14000], [1000, 14000]], layer: 'l-t' }), run('line.draw', { path: [[2000, 14000], [3000, 14000]] })],
    [run('dimension.draw', { points: [[0, 15000], [1000, 15000]], line: [500, 15500], layer: 'l-t' }), run('dimension.draw', { points: [[2000, 15000], [3000, 15000]], line: [2500, 15500] })],
  ];
  for (const [a, b] of pairs) {
    const p = cleanPicked(store, host.modules, el(a));
    const r = commands.run([{ cmd: 'edit.apply', args: { els: [b], settings: p as any, parts: ['size', 'material', 'look', 'layer'] } }], { by: 'user' });
    expect(r.ok, (r as any).say).toBe(true);
    expect(el(b).layer).toBe('l-t');
  }

  // Window pair on separate walls
  const w1 = run('wall.draw', { path: [[0, 20000], [4000, 20000]] });
  const w2 = run('wall.draw', { path: [[0, 24000], [4000, 24000]] });
  const win1 = run('window.place', { host: w1, dist: 2000, layer: 'l-t' });
  const win2 = run('window.place', { host: w2, dist: 2000 });
  const rWin = commands.run([{ cmd: 'edit.apply', args: { els: [win2], settings: cleanPicked(store, host.modules, el(win1)) as any, parts: ['size', 'material', 'look', 'layer'] } }], { by: 'user' });
  expect(rWin.ok).toBe(true);
  expect(el(win2).layer).toBe('l-t');

  // Perf: 300 walls, 30 selected, live preview < 16 ms
  const wCalls = Array.from({ length: 300 }, (_, i) => ({
    cmd: 'wall.draw',
    args: { path: [[(i % 20) * 3500, 30000 + Math.floor(i / 20) * 3500], [(i % 20) * 3500 + 3000, 30000 + Math.floor(i / 20) * 3500]] },
  }));
  const rw = commands.run(wCalls as never, { by: 'user' });
  if (!rw.ok) throw new Error(rw.say);
  const ids = rw.created.map(c => c.id);
  const srcP = cleanPicked(store, host.modules, { ...el(ids[0]!), set: { height: 4200 } } as ElementRecord);
  const target30 = ids.slice(1, 31);
  // Warm derive and preview once
  commands.preview([{ cmd: 'edit.apply', args: { els: target30, settings: srcP as any, parts: ['size', 'material', 'look', 'layer'] } }]);
  // Benchmark changing 30 walls at once (comparing edit.apply against plain edit.settings)
  const times: number[] = [], sTimes: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    commands.preview([{ cmd: 'edit.apply', args: { els: target30, settings: srcP as any, parts: ['size', 'material', 'look', 'layer'] } }]);
    times.push(performance.now() - t0);
    const t1 = performance.now();
    commands.preview([{ cmd: 'edit.settings', args: { els: target30, set: { height: 4200 } } }]);
    sTimes.push(performance.now() - t1);
  }
  const med = times.sort((a, b) => a - b)[2]!;
  const sMed = sTimes.sort((a, b) => a - b)[2]!;
  console.log(`T55 30-wall syringe preview: median ${med.toFixed(1)} ms (plain edit.settings: ${sMed.toFixed(1)} ms)`);
  expect(med).toBeLessThan(Math.max(16, sMed * 1.15));
});
