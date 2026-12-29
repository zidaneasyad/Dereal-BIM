import { describe, expect, test } from 'vitest';
import type { ArgValue, ElementRecord, Id, ModelView, PathShape, SheetRecord, StoryRecord, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { band } from '../src/core/geo/band';
import { region } from '../src/core/geo/region';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { num } from '../src/core/num';
import { pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { cutOfStory, resolveTrace, sortedStories, storyAbove, storyBelow, storyComboOf } from '../src/core/stories';
import { hit } from '../src/core/tool/hit';
import { snap } from '../src/core/tool/snap';
import { format } from '../src/file/format';
import { emptyProject, styles } from '../src/library/start';
import { pdf } from '../src/sheet/pdf';
import { sheetOps } from '../src/sheet/view';

function open(text?: string) {
  const host = createHost(findModules());
  const loaded = text ? format.read(text, host.modules) : null;
  if (loaded && !loaded.ok) throw new Error(loaded.reason);
  const store = createStore(loaded?.ok ? loaded.project : emptyProject('t'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue } = {}) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const tryRun = (cmd: string, args: { [k: string]: ArgValue } = {}) => commands.run([{ cmd, args }], { by: 'user' });
  const look = (extra: Partial<ModelView> = {}): ModelView => ({
    store, derive, modules: host.modules, geo: { ...band, ...region }, num, edit: {} as ModelView['edit'], ...extra,
  });
  const stories = () => sortedStories(store);
  const storyBy = (name: string) => stories().find(s => s.name === name)!;
  return { host, store, derive, commands, run, tryRun, look, stories, storyBy };
}

describe('old files and story.edit', () => {
  test('an old 1-storey project file opens unchanged and saves back cleanly', () => {
    const oldText = [
      '{"denah":1,"name":"Rumah lama","next":3,"modules":{"wall":1}}',
      '{"k":"story","id":"s1","name":"Lantai 1","level":0,"height":3500}',
      '{"k":"layer","id":"l-dinding","name":"Dinding"}',
      '{"k":"material","id":"m-ringan","name":"Bata ringan","priority":480,"hatch":"diagonal","colour":"#d9dde2"}',
      '{"k":"composite","id":"c-ringan-100","name":"Bata ringan 100","for":["wall"],"skins":[["m-ringan",100,"core"]]}',
      '{"k":"wall","id":"w1","story":"s1","label":"W-001","path":[[0,0],[4000,0]]}',
    ].join('\n');
    const { store, derive, stories, host } = open(oldText);
    expect(stories()).toHaveLength(1);
    expect(stories()[0]).toEqual({ k: 'story', id: 's1', name: 'Lantai 1', level: 0, height: 3500 });
    expect(cutOfStory(stories()[0]!)).toEqual({ z: 1100, mode: 'cut' });
    expect(derive.of('w1')!.placed.z).toEqual([0, 3500]);
    const saved = format.write(store.project);
    const reread = format.read(saved, host.modules);
    expect(reread.ok).toBe(true);
    if (reread.ok) expect(reread.project.records.get('w1')).toBeTruthy();
  });

  test('addAbove, addBelow (keeps ±0.00), insert between, rename, height/level shift, delete refuse + force + undo', () => {
    const { run, tryRun, store, stories, storyBy } = open();
    expect(tryRun('story.edit', { do: 'delete', story: 's1' }).ok).toBe(false);

    run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
    expect(storyBy('Lantai 2').level).toBe(3500);

    // Adding below the lowest storey defaults to Pondasi and keeps Lantai 1 at ±0.00.
    run('story.edit', { do: 'addBelow' });
    const pondasi = stories()[0]!;
    expect(pondasi.type).toBe('foundation');
    expect(pondasi.level).toBe(-1200);
    expect(storyBy('Lantai 1').level).toBe(0);
    expect(storyBy('Lantai 2').level).toBe(3500);

    // Inserting below Lantai 2 places a storey at 3500 and shifts Lantai 2 up.
    run('story.edit', { do: 'addBelow', story: storyBy('Lantai 2').id, name: 'Mezzanine', type: 'mezzanine', height: 2600 });
    expect(storyBy('Mezzanine').level).toBe(3500);
    expect(storyBy('Lantai 2').level).toBe(6100);

    // Rename & height shift propagate upward.
    run('story.edit', { do: 'rename', story: 's1', name: 'Lantai Dasar' });
    expect(storyBy('Lantai Dasar').level).toBe(0);
    run('story.edit', { do: 'edit', story: 's1', height: 3800 });
    expect(storyBy('Mezzanine').level).toBe(3800);
    expect(storyBy('Lantai 2').level).toBe(6400);

    // Deleting a storey with elements refuses with count, force removes all, undo restores.
    run('wall.draw', { path: [[0, 0], [3000, 0]], story: storyBy('Mezzanine').id });
    const refused = tryRun('story.edit', { do: 'delete', story: storyBy('Mezzanine').id });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.say).toContain('1 element');

    const mezId = storyBy('Mezzanine').id;
    run('story.edit', { do: 'delete', story: mezId, force: true });
    expect(store.get(mezId)).toBeUndefined();
    expect(storyBy('Lantai 2').level).toBe(3800);

    store.undo();
    expect(store.get(mezId)).toBeTruthy();
    expect(storyBy('Lantai 2').level).toBe(6400);
    expect([...store.project.records.values()].some(r => 'shape' in r && r.story === mezId)).toBe(true);
  });

  test('changing storey type preserves custom cut, trace, and combo', () => {
    const { run, store, storyBy } = open();
    run('story.edit', { do: 'addAbove', name: 'Lantai 2' });
    run('story.edit', { do: 'addAbove', name: 'Atap', type: 'roof' });
    const s2 = storyBy('Lantai 2');
    run('story.edit', { do: 'edit', story: s2.id, cut: 1450, trace: 'off', combo: 'b-presentasi' });

    run('story.edit', { do: 'edit', story: s2.id, type: 'roof' });
    expect(cutOfStory(store.get(s2.id) as StoryRecord).mode).toBe('top');
    expect(resolveTrace(store, s2.id)).toBeNull();

    run('story.edit', { do: 'edit', story: s2.id, type: 'foundation' });
    expect(cutOfStory(store.get(s2.id) as StoryRecord)).toEqual({ z: 3500 + 1450, mode: 'down' });
    expect(storyComboOf(store.get(s2.id) as StoryRecord, store)).toBe('b-presentasi');

    run('story.edit', { do: 'edit', story: s2.id, type: 'floor' });
    const back = store.get(s2.id) as StoryRecord;
    expect(back.cut).toBe(1450);
    expect(back.trace).toBe('off');
    expect(back.combo).toBe('b-presentasi');
  });
});

describe('linked heights, copy/move, cross-storey abilities, and all modules on L2', () => {
  test('copy room with door, group, and stair up in one undo step; height change updates linked elements only', () => {
    const { run, tryRun, store, derive, storyBy } = open();
    run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
    const s2 = storyBy('Lantai 2').id;

    // 6000 x 4000 room on L1
    const w1 = run('wall.draw', { path: [[0, 0], [6000, 0]], story: 's1' }).created[0]!.id;
    const w2 = run('wall.draw', { path: [[6000, 0], [6000, 4000]], story: 's1' }).created[0]!.id;
    const w3 = run('wall.draw', { path: [[6000, 4000], [0, 4000]], story: 's1' }).created[0]!.id;
    const w4 = run('wall.draw', { path: [[0, 4000], [0, 0]], story: 's1' }).created[0]!.id;
    const wFixed = run('wall.draw', { path: [[3000, 0], [3000, 2000]], story: 's1', set: { height: 2200 } }).created[0]!.id;
    const door = run('door.place', { host: w1, at: [1500, 0] }).created[0]!.id;
    const col = run('column.place', { at: [[0, 0]], story: 's1', set: { linkTop: true, topOffset: -100 } }).created[0]!.id;
    const stair = run('stair.draw', { path: [[500, 500], [4500, 500]], story: 's1' }).created[0]!.id;
    run('slab.draw', { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], story: s2 });
    const slab2 = [...store.project.records.values()].find(r => r.k === 'slab')!.id;

    // New wall auto-links when a storey above exists; explicit height stays unlinked.
    expect(store.element(w1)!.set?.linkTop).toBe(true);
    expect(store.element(wFixed)!.set?.linkTop).toBeUndefined();
    expect(derive.of(w1)!.placed.z).toEqual([0, 3500]);
    expect(derive.of(col)!.placed.z).toEqual([0, 3400]);

    // Cross-storey stair opens slab above on L2.
    const slabAreaFull = 6 * 4;
    const slabAreaOpen = derive.of(slab2)!.built.quantities.find(q => q.key === 'area')!.value;
    expect(slabAreaOpen).toBeLessThan(slabAreaFull - 1);

    // Door cannot be moved/copied alone without its host.
    expect(tryRun('edit.moveToStory', { els: [door], story: s2 }).ok).toBe(false);

    // Group walls on L1 and copy to L2 as ONE undo step.
    run('group.make', { els: [w1, w2, w3, w4] });
    const beforeCopy = [...store.project.records.values()].length;
    const copied = run('edit.copyToStories', { els: [w1, w2, w3, w4], stories: [s2] });
    expect(copied.created.length).toBe(5); // 4 walls + hosted door
    const l2Walls = [...store.project.records.values()].filter((r): r is ElementRecord => r.k === 'wall' && r.story === s2);
    const l2Door = [...store.project.records.values()].find((r): r is ElementRecord => r.k === 'door' && r.story === s2)!;
    expect(l2Walls).toHaveLength(4);
    expect(l2Walls.every(w => w.group && w.group !== store.element(w1)!.group)).toBe(true);
    expect((l2Door.shape as { host: Id }).host).not.toBe(w1);

    store.undo();
    expect([...store.project.records.values()].length).toBe(beforeCopy);
    store.redo();
    expect([...store.project.records.values()].filter(r => r.k === 'wall' && r.story === s2)).toHaveLength(4);

    // Change Lantai 1 height from 3500 to 3800: L2 moves to +3.80, linked elements grow by 300, fixed stays 2200.
    const stairRisersBefore = derive.of(stair)!.built.quantities.find(q => q.key === 'risers')!.value;
    run('story.edit', { do: 'edit', story: 's1', height: 3800 });
    expect(storyBy('Lantai 2').level).toBe(3800);
    expect(derive.of(w1)!.placed.z).toEqual([0, 3800]);
    expect(derive.of(col)!.placed.z).toEqual([0, 3700]);
    expect(derive.of(wFixed)!.placed.z).toEqual([0, 2200]);
    expect(derive.of(stair)!.built.quantities.find(q => q.key === 'risers')!.value).toBeGreaterThanOrEqual(stairRisersBefore);
    expect(derive.of(slab2)!.placed.z[1]).toBe(3800);
    // L2 wall plan coordinates did not shift when L1 height changed.
    expect((l2Walls[0]!.shape as PathShape).pts).toEqual((store.element(w1)!.shape as PathShape).pts);
  });

  test('roof on Atap trims wall below (underside) and renders as roof plan without a cut', () => {
    const { run, derive, storyBy } = open();
    run('story.edit', { do: 'addAbove', name: 'Atap', type: 'roof' });
    const top = storyBy('Atap').id;
    const w = run('wall.draw', { path: [[0, 0], [6000, 0]], story: 's1', set: { height: 5500, underRoof: true } }).created[0]!.id;
    const r = run('roof.draw', { path: [[-500, -2000], [6500, -2000], [6500, 2000], [-500, 2000]], story: top, set: { form: 'gable', pitch: 30 } }).created[0]!.id;

    // Wall top is trimmed under the roof plane rather than staying flat at 5500.
    const wallTops = derive.of(w)!.built.offers.volume!.filter(s => s.solid === 'prism' && !!s.top);
    expect(wallTops.length).toBeGreaterThan(0);

    // Roof on roof storey draws solid white fill + pitch arrows (roof plan), not dashed above.
    const roofPlan = derive.of(r)!.plans[0]!.items;
    expect(roofPlan.some(i => i.t === 'fill' && i.fill === 'white')).toBe(true);
    expect(roofPlan.some(i => i.t === 'text' && i.text.includes('°'))).toBe(true);
    // Projected onto L1 below, roof draws as dashed above lines.
    const roofOnL1 = derive.planOn!(r, 's1');
    expect(roofOnL1.length).toBeGreaterThan(0);
    expect(roofOnL1.every(i => i.t === 'line' && i.pen === 'above')).toBe(true);
  });

  test('all elements sit at upper storey level and planOn shows tall walls and edges above', () => {
    const { run, derive, storyBy } = open();
    run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
    const s2 = storyBy('Lantai 2').id;
    const bm = run('beam.draw', { path: [[0, 0], [4000, 0]], story: s2 }).created[0]!.id;
    const sl = run('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], story: s2 }).created[0]!.id;
    const rl = run('railing.draw', { path: [[0, 0], [3000, 0]], story: s2 }).created[0]!.id;
    const ob = run('object.place', { at: [[1000, 1000]], story: s2 }).created[0]!.id;
    const tall = run('wall.draw', { path: [[0, 5000], [4000, 5000]], story: 's1', set: { height: 6000 } }).created[0]!.id;

    expect(derive.of(bm)!.placed.z[1]).toBe(7000);
    expect(derive.of(sl)!.placed.z[1]).toBe(3500);
    expect(derive.of(rl)!.placed.z[0]).toBe(3500);
    expect(derive.of(ob)!.placed.z[0]).toBe(3500);
    expect(derive.planOn!(tall, s2).some(i => i.t === 'line' && i.pen === 'cut')).toBe(true);
    expect(derive.planOn!(sl, 's1').every(i => i.t === 'line' && i.pen === 'above')).toBe(true);
  });
});

describe('trace snap-without-select, views, layout, PDF, section, and performance', () => {
  test('trace storey can be snapped to but never selected by hit or box', () => {
    const { run, look, storyBy } = open();
    run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
    const s2 = storyBy('Lantai 2').id;
    const w2 = run('wall.draw', { path: [[0, 0], [4000, 0]], story: s2 }).created[0]!.id;

    const l1Look = look({ story: 's1', traceStory: s2 });
    expect(hit.at([2000, 0], 50, l1Look, 'all')).toEqual([]);
    expect(hit.box([-1000, -1000, 5000, 1000], true, l1Look)).toEqual([]);

    const snapped = snap.find([4020, 15], 100, null, l1Look, { on: true, lockDirection: null, skip: [], lastDirection: null });
    expect(snapped?.at).toEqual([4000, 0]);
    expect(snapped?.of).toBeUndefined();

    // Selecting on L2 finds it normally.
    expect(hit.at([2000, 0], 50, look({ story: s2 }), 'all').some(h => h.id === w2)).toBe(true);
  });

  test('saved views, sections, layouts, and PDF preserve each storey', async () => {
    const { run, store, derive, host, storyBy } = open();
    run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
    const s2 = storyBy('Lantai 2').id;
    run('wall.draw', { path: [[0, 0], [5000, 0]], story: 's1' });
    run('wall.draw', { path: [[0, 0], [5000, 0]], story: s2 });
    const sec = run('section.draw', { path: [[-1000, 2000], [6000, 2000]], toward: [2500, 0], story: 's1' }).created[0]!.id;

    const pic = pictureOf(store, derive, host, sec)!;
    expect(pic.items.some(i => i.t === 'text' && i.text === 'Lantai 2')).toBe(true);

    run('view.save', { name: 'Plan L1', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [2500, 0], mmPerPixel: 15 } });
    run('view.save', { name: 'Plan L2', state: { view: 'plan', story: s2, combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [2500, 0], mmPerPixel: 15 } });
    run('sheet.new', { name: 'Plans' });
    const sh = [...store.project.records.values()].find(r => r.k === 'sheet') as SheetRecord;
    const views = [...store.project.records.values()].filter(r => r.k === 'view') as ViewRecord[];
    run('sheet.place', { sheet: sh.id, view: views[0]!.id, at: [20, 40], size: [160, 120] });
    run('sheet.place', { sheet: sh.id, view: views[1]!.id, at: [200, 40], size: [160, 120] });
    const updatedSheet = store.get(sh.id) as SheetRecord;
    const appLike = { store, derive, host, style: { value: styles[0]! }, session: { settings: { get: () => true } } } as never;
    const ops = sheetOps(appLike, updatedSheet, () => null);
    expect(ops.length).toBeGreaterThan(0);
    const blob = await pdf([{ size: [420, 297], ops }]);
    expect(blob.size).toBeGreaterThan(500);
  });

  test('300 walls on each of 3 storeys: single edit stays under 16 ms', { timeout: 15000 }, () => {
    const { run, derive, store } = open();
    run('story.edit', { do: 'addAbove', name: 'Lantai 2', height: 3500 });
    run('story.edit', { do: 'addAbove', name: 'Lantai 3', height: 3500 });
    const ids = sortedStories(store).map(s => s.id);
    const sampleIds: Id[] = [];
    for (const sid of ids) {
      for (let i = 0; i < 300; i++) {
        const row = Math.floor(i / 20), col = i % 20, x = col * 3000, y = row * 3000;
        const id = run('wall.draw', { path: [[x, y], [x + 2500, y]], story: sid }).created[0]!.id;
        if (i === 150) sampleIds.push(id);
      }
    }
    // Warm derivation and JIT once.
    derive.of(sampleIds[0]!);
    run('edit.move', { els: [sampleIds[0]!], by: [10, 0] });
    derive.of(sampleIds[0]!);
    const times: number[] = [];
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      run('edit.move', { els: [sampleIds[0]!], by: [k % 2 ? -100 : 100, 0] });
      const tRun = performance.now() - t0;
      const tD = performance.now();
      derive.of(sampleIds[0]!);
      const tDerive = performance.now() - tD;
      times.push(tRun + tDerive);
      if (k === 0) console.log(`[T3 perf] first: run=${tRun.toFixed(2)}ms derive=${tDerive.toFixed(2)}ms`);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const editMs = sorted[2]!;

    // Warm storey switch: reading derived plans for all 300 walls on L2.
    const l2Ids = [...store.project.records.values()].filter(r => r.k === 'wall' && r.story === ids[1]).map(r => r.id);
    const t1 = performance.now();
    for (const id of l2Ids) derive.of(id);
    const switchMs = performance.now() - t1;

    console.log(`[T3 perf] 900 walls: median edit=${editMs.toFixed(2)}ms (all=${times.map(x => x.toFixed(1)).join(',')}), switch(300)=${switchMs.toFixed(2)}ms`);
    expect(editMs).toBeLessThan(16);
    expect(switchMs).toBeLessThan(16);
  });
});
