import { expect, test } from 'vitest';
import type { Id, PlanItem, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject, styles } from '../src/library/start';
import { hiddenDocOps } from '../src/sheet/hidden-doc';
import { pdf } from '../src/sheet/pdf';

function world() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t46'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return r;
  };
  return { host, store, derive, commands, run };
}

test('T46: axes on every storey, move once & undo, grid.showOn, section/elevation, dimension follow', () => {
  const { host, store, derive, run } = world();
  const addStory = (from: Id) => {
    const before = new Set(store.project.records.keys());
    run('story.edit', { do: 'addAbove', story: from });
    return [...store.project.records.keys()].find(id => !before.has(id) && store.get(id)?.k === 'story')!;
  };
  const s2 = addStory('s1');
  const g1 = run('grid.draw', { origin: [0, 0], across: '4000, 4000, 4000', up: '4000, 4000' }).created.map(c => c.id);
  expect(g1.length).toBe(7); // 1,2,3,4 + A,B,C

  // All 7 axes appear on Floor 2 via planOn.
  expect(g1.every(id => (derive.planOn?.(id, s2).length ?? 0) > 0)).toBe(true);

  // Move axis 2 by +500 x -> appears at 4500 on both storeys; 1 undo restores.
  const axis2 = [...store.project.records.values()].find(r => r.k === 'grid' && r.label === '2')!.id;
  const before = (store.element(axis2)!.shape as unknown as { pts: [number, number][] }).pts[0]![0];
  run('edit.move', { els: [axis2], by: [500, 0] });
  expect((store.element(axis2)!.shape as unknown as { pts: [number, number][] }).pts[0]![0]).toBeCloseTo(before + 500, 1);
  expect(derive.of(axis2)!.placed.offers.datum!.piece.a[0]).toBeCloseTo(4500, 1);

  // Section across 1-4 (looking north from y=4000): shows 1,2,3,4 at 0, 4500, 8000, 12000 (4500, 3500, 4000 apart).
  const secAcross = run('section.draw', { path: [[-2000, 4000], [14000, 4000]], toward: [0, 10000] }).created[0]!.id;
  const picAcross = pictureOf(store, derive, host, secAcross, { scale: 100 })!;
  const isTxt = (i: PlanItem): i is Extract<PlanItem, { t: 'text' }> => i.t === 'text';
  const labelsAcross = picAcross.items.filter(isTxt).filter(i => ['1', '2', '3', '4', 'A', 'B', 'C'].includes(i.text)).map(i => [i.text, Math.round(i.at[0])] as const);
  expect(labelsAcross.map(l => l[0])).toEqual(['1', '2', '3', '4']);
  const xs = labelsAcross.map(l => l[1]);
  expect(xs[1]! - xs[0]!).toBeCloseTo(4500, -1);
  expect(xs[2]! - xs[1]!).toBeCloseTo(3500, -1);
  expect(xs[3]! - xs[2]!).toBeCloseTo(4000, -1);

  // Section along 1-4 (looking west from x=2000): shows A, B, C only.
  const secAlong = run('section.draw', { path: [[2000, -2000], [2000, 10000]], toward: [-2000, 4000] }).created[0]!.id;
  const picAlong = pictureOf(store, derive, host, secAlong, { scale: 100 })!;
  const labelsAlong = picAlong.items.filter(isTxt).filter(i => ['1', '2', '3', '4', 'A', 'B', 'C'].includes(i.text)).map(i => i.text).sort();
  expect(labelsAlong).toEqual(['A', 'B', 'C']);

  // Dimension between axes 1 and 2 in section follows axis 2 move.
  const dimId = run('dimension.draw', { story: secAcross, points: [[2000, 1000], [6500, 1000]], line: [4000, 1500] }).created[0]!.id;
  const dimTxt = () => derive.of(dimId)!.plans[0]!.items.find(i => i.t === 'text')?.text;
  expect(dimTxt()).toBe('4500');
  run('edit.move', { els: [axis2], by: [200, 0] });
  expect(dimTxt()).toBe('4700');

  // Four elevations: south/north show 1,2,3,4 (mirrored order); east/west show A,B,C.
  run('wall.draw', { path: [[0, 0], [12000, 0]] });
  const elevIds = run('elevation.four', { story: 's1' }).created.map(c => c.id);
  const elevLabels = elevIds.map(eid =>
    pictureOf(store, derive, host, eid, { scale: 100 })!.items
      .filter(isTxt)
      .filter(i => ['1', '2', '3', '4', 'A', 'B', 'C'].includes(i.text))
      .sort((a, b) => a.at[0] - b.at[0])
      .map(i => i.text),
  );
  expect(elevLabels.some(l => l.join(',') === '1,2,3,4')).toBe(true);
  expect(elevLabels.some(l => l.join(',') === '4,3,2,1')).toBe(true);
  expect(elevLabels.some(l => l.length === 3 && l.includes('A') && l.includes('B') && l.includes('C'))).toBe(true);

  // grid.showOn switches axes to own or chosen storeys.
  run('grid.showOn', { els: [axis2], on: 'own' });
  expect(derive.planOn?.(axis2, s2)).toEqual([]);
  run('grid.showOn', { els: [axis2], on: 'chosen', stories: [s2] });
  expect(derive.planOn?.(axis2, s2).length).toBeGreaterThan(0);

  // Undo restores step cleanly.
  store.undo();
  expect(derive.planOn?.(axis2, s2)).toEqual([]);
});

test('T46: 3D/iso PDF vector grid lines, saved view showGrid reload, v1 migration, and 20-axis performance', async () => {
  const { host, store, derive, run } = world();
  run('wall.draw', { path: [[0, 0], [4000, 0]] });
  run('grid.draw', { origin: [0, 0], across: '4000', up: '4000' });

  const vOn: ViewRecord = {
    k: 'view', id: 'v-g-on', name: 'Iso Grid On', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-ded',
    scale: 100, centre: [2000, 2000], mmPerPixel: 10, showGrid: true,
  };
  const vOff: ViewRecord = { ...vOn, id: 'v-g-off', name: 'Iso Grid Off', order: 1, showGrid: false };
  const tx = store.begin('Views', 'user');
  tx.put(vOn);
  tx.put(vOff);
  store.commit(tx);

  // Saved views keep independent showGrid across write/read.
  const reloaded = format.read(format.write(store.project), host.modules);
  expect(reloaded.ok).toBe(true);
  if (reloaded.ok) {
    expect((reloaded.project.records.get('v-g-on') as ViewRecord).showGrid).toBe(true);
    expect((reloaded.project.records.get('v-g-off') as ViewRecord).showGrid).toBe(false);
  }

  // hiddenDocOps + pdf: vector datum lines + bubbles when showGrid is true, none when false.
  const appStub: any = { store, derive, host, style: { value: styles[0]! } };
  const opsOn = hiddenDocOps(appStub, vOn, { key: 'k1', view: 'v-g-on', at: [10, 10], size: [140, 100], scale: 100, centre: [2000, 2000] });
  const opsOff = hiddenDocOps(appStub, vOff, { key: 'k2', view: 'v-g-off', at: [10, 10], size: [140, 100], scale: 100, centre: [2000, 2000] });
  expect(opsOn.length).toBeGreaterThan(opsOff.length);
  const blob = await pdf([{ size: [420, 297], ops: opsOn }]);
  expect(blob.size).toBeGreaterThan(300);

  // Old v1 project file migrates grid axes to showOn: 'own'.
  const v2Lines = format.write(store.project).trim().split('\n');
  const v1Lines = v2Lines.map((line, i) => {
    const obj = JSON.parse(line);
    if (i === 0) return JSON.stringify({ ...obj, modules: { ...obj.modules, grid: 1 } });
    if (obj.k === 'grid' && obj.set) { const { showOn: _, ...rest } = obj.set; return JSON.stringify({ ...obj, set: rest }); }
    return line;
  });
  const opened = format.read(v1Lines.join('\n') + '\n', host.modules);
  expect(opened.ok).toBe(true);
  if (opened.ok) {
    const migrated = [...opened.project.records.values()].find(r => r.k === 'grid') as { set: { showOn?: string } };
    expect(migrated.set.showOn).toBe('own');
  }

  // Performance: 20 axes on 3 storeys with 300 walls stays < 16 ms per step.
  const p = world();
  const addS = (from: Id) => {
    const before = new Set(p.store.project.records.keys());
    p.run('story.edit', { do: 'addAbove', story: from });
    return [...p.store.project.records.keys()].find(id => !before.has(id) && p.store.get(id)?.k === 'story')!;
  };
  const s2 = addS('s1');
  const s3 = addS(s2);
  const sp = Array(9).fill('3000').join(', ');
  p.run('grid.draw', { origin: [0, 0], across: sp, up: sp });
  const walls: Id[] = [];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) {
    for (const to of [[i * 3000 + 3000, j * 3000], [i * 3000, j * 3000 + 3000]]) {
      walls.push(p.run('wall.draw', { path: [[i * 3000, j * 3000], to] }).created[0]!.id);
    }
  }
  const g1 = [...p.store.project.records.values()].find(r => r.k === 'grid')!.id;
  p.derive.of(g1);
  p.derive.planOn?.(g1, s2);
  p.derive.planOn?.(g1, s3);
  const t0 = performance.now();
  p.run('edit.move', { els: [g1], by: [100, 0] });
  p.derive.of(g1);
  p.derive.planOn?.(g1, s2);
  const dt = performance.now() - t0;
  expect(walls.length).toBe(300);
  expect(dt).toBeLessThan(16);
});
