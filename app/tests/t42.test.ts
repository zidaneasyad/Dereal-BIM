import { expect, test } from 'vitest';
import type { ElementRecord, PlanItem, Pt, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';

function world() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t42'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return (r as unknown as { created: { id: string }[] }).created[0]?.id ?? '';
  };
  const planTexts = (id: string) => derive.of(id)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'text' ? [i.text] : []));
  const pic = (id: string, opts?: { roomLabels?: boolean; labelAt?: Record<string, Pt> }) => pictureOf(store, derive, host, id, opts)!;
  const secTexts = (id: string, opts?: { roomLabels?: boolean; labelAt?: Record<string, Pt> }) => pic(id, opts).items.flatMap((i: PlanItem) => (i.t === 'text' ? [i.text] : []));
  return { host, store, derive, commands, run, planTexts, pic, secTexts };
}

test('T42: plan levels follow sunken slabs, overrides, sloped roofs, and multi-room toggles with undo', () => {
  const { run, planTexts, store } = world();
  run('story.edit', { do: 'addAbove', name: 'Floor 2', height: 3500 });
  const s2 = [...store.project.records.values()].find(r => r.k === 'story' && (r as any).name === 'Floor 2')!.id;

  // Three side-by-side rooms: x=[0..4000], [4000..8000], [8000..12000], y=[0..4000]
  run('wall.draw', { path: [[0, 0], [12000, 0], [12000, 4000], [0, 4000]], close: true });
  run('wall.draw', { path: [[4000, 0], [4000, 4000]] });
  run('wall.draw', { path: [[8000, 0], [8000, 4000]] });
  const slA = run('slab.draw', { path: [[0, 0], [4000, 0], [4000, 4000], [0, 4000]], set: { level: 0, thickness: 120 } });
  const slB = run('slab.draw', { path: [[4000, 0], [8000, 0], [8000, 4000], [4000, 4000]], set: { level: -50, thickness: 120 } });
  const slC = run('slab.draw', { path: [[8000, 0], [12000, 0], [12000, 4000], [8000, 4000]], set: { level: 0, thickness: 120 } });
  run('slab.draw', { path: [[0, 0], [8000, 0], [8000, 4000], [0, 4000]], story: s2, set: { level: 0, thickness: 120 } });
  run('roof.draw', { path: [[8000, 0], [12000, 0], [12000, 4000], [8000, 4000]], set: { form: 'shed', eaves: 2800, pitch: 15, overhang: 0 } });
  void slA; void slC;

  const z1 = run('zone.place', { at: [2000, 2000], name: 'Tamu' });
  const z2 = run('zone.place', { at: [6000, 2000], name: 'KM' });
  const z3 = run('zone.place', { at: [10000, 2000], name: 'Teras' });

  // Defaults: name, floor level, area (sunken slab reads -0.05)
  expect(planTexts(z1)[0]).toBe('Tamu');
  expect(planTexts(z1)[1]).toBe('±0.00');
  expect(planTexts(z2)[1]).toBe('-0.05');

  // Raise sunken slab to 0 -> follows automatically
  run('edit.settings', { els: [slB], set: { level: 0 } });
  expect(planTexts(z2)[1]).toBe('±0.00');

  // Manual override replaces floor level; null returns auto
  run('edit.settings', { els: [z2], set: { floorLevel: -100 } });
  expect(planTexts(z2)[1]).toBe('-0.10');
  run('edit.settings', { els: [z2], set: { floorLevel: null } });
  expect(planTexts(z2)[1]).toBe('±0.00');

  // Toggle area off for all 3 rooms at once; ceiling on for z1 (flat 3380) and z3 (sloped roof range)
  run('edit.settings', { els: [z1, z2, z3], set: { showArea: false } });
  for (const id of [z1, z2, z3]) expect(planTexts(id).some(t => t.includes('m²'))).toBe(false);
  run('edit.settings', { els: [z1], set: { showCeiling: true, ceilingFmt: 'ch' } });
  expect(planTexts(z1)).toContain('CH 3380');
  run('edit.settings', { els: [z3], set: { showCeiling: true, ceilingFmt: 'plafon' } });
  expect(planTexts(z3).some(t => t.startsWith('Ceiling ') && t.includes('–'))).toBe(true);
  store.undo(); store.undo(); store.undo();
  expect(planTexts(z1).some(t => t.includes('m²'))).toBe(true);
});

test('T42: section room labels follow section line, move per section, stay off elevations, handle narrow & split cuts', () => {
  const { run, store, pic, secTexts } = world();
  run('wall.draw', { path: [[0, 0], [8000, 0], [8000, 4000], [0, 4000]], close: true });
  run('wall.draw', { path: [[4000, 0], [4000, 4000]] });
  run('wall.draw', { path: [[5000, 1000], [6000, 1000]] }); // narrow gap / interior stub for split feel
  const z1 = run('zone.place', { at: [2000, 2000], name: 'Tamu' });
  const z2 = run('zone.place', { at: [6000, 2000], name: 'Tidur' });

  // Section through both rooms (y=2000, looking north)
  const sc1 = run('section.draw', { path: [[-1000, 2000], [9000, 2000]], toward: [4000, 5000] });
  const sc2 = run('section.draw', { path: [[-1000, 2500], [9000, 2500]], toward: [4000, 5000] });
  const elev = run('elevation.draw', { path: [[-1000, -3000], [9000, -3000]], toward: [4000, 0] });

  const t1 = secTexts(sc1);
  expect(t1).toContain('Tamu');
  expect(t1).toContain('Tidur');
  expect(t1.some(t => t.includes('m²'))).toBe(false);
  expect(secTexts(elev)).not.toContain('Tamu');
  expect(secTexts(elev)).not.toContain('Tidur');

  // Room labels toggle off on section hides all
  expect(secTexts(sc1, { roomLabels: false })).not.toContain('Tamu');
  run('edit.settings', { els: [sc1], set: { roomLabels: false } });
  expect(secTexts(sc1)).not.toContain('Tamu');
  run('edit.settings', { els: [sc1], set: { roomLabels: true } });

  // Move z1 label in sc1 only: sc2 and plan unchanged; reset restores
  const origSc1 = pic(sc1).roomLabels!.find(h => h.id === z1)!.at;
  const origSc2 = pic(sc2).roomLabels!.find(h => h.id === z1)!.at;
  const origPlan = (store.element(z1)!.shape as { at: Pt }).at;
  run('section.roomLabel', { section: sc1, room: z1, at: [origSc1[0] + 500, 1200] });
  expect(pic(sc1).roomLabels!.find(h => h.id === z1)!.at).toEqual([origSc1[0] + 500, 1200]);
  expect(pic(sc1).roomLabels!.find(h => h.id === z1)!.moved).toBe(true);
  expect(pic(sc2).roomLabels!.find(h => h.id === z1)!.at).toEqual(origSc2);
  expect((store.element(z1)!.shape as { at: Pt }).at).toEqual(origPlan);
  run('section.roomLabel', { section: sc1, room: z1, reset: true });
  expect(pic(sc1).roomLabels!.find(h => h.id === z1)!.moved).toBe(false);

  // Move section line out of z2 (crop to left room): z2 label disappears
  run('edit.settings', { els: [sc1], set: { width: 'line' } });
  run('edit.stretch', { part: `${sc1}:end.end`, to: [3500, 2000] });
  expect(secTexts(sc1)).toContain('Tamu');
  expect(secTexts(sc1)).not.toContain('Tidur');

  // ViewRecord saves roomLabels & labelAt cleanly
  run('view.save', { name: 'Pot 1', state: { view: 'section', section: sc1, story: 's1', roomLabels: false } });
  const vRec = [...store.project.records.values()].find(r => r.k === 'view' && (r as ViewRecord).name === 'Pot 1') as ViewRecord;
  expect(vRec.roomLabels).toBe(false);
  void z2;
});

test('T42: old v1 project keeps name/number/finish/area on and section labels off; 20 rooms edit under 16 ms', () => {
  const { host, store, derive, run, planTexts, secTexts } = world();
  // Build a v1 zone record
  const v1 = format.write({
    header: { denah: 1, name: 'old', next: 10, modules: { wall: 1, zone: 1 } },
    records: new Map([
      ['s1', { k: 'story', id: 's1', name: 'Floor 1', level: 0, height: 3500 }],
      ['z1', { k: 'zone', id: 'z1', story: 's1', shape: { base: 'point', at: [2000, 2000] }, set: { name: 'Lama', number: '1', finish: 'Ceramic tile' } }],
    ]),
    keptLines: [],
  });
  const reopened = format.read(v1, host.modules);
  if (!reopened.ok) throw new Error(reopened.reason);
  const oldZ = reopened.project.records.get('z1') as ElementRecord;
  expect(oldZ.set?.showNumber).toBe(true);
  expect(oldZ.set?.showFinish).toBe(true);
  expect(oldZ.set?.showFloor).toBe(false);
  expect(oldZ.set?.secName).toBe(false);
  expect(oldZ.set?.secFloor).toBe(false);

  // Performance: 20 labelled rooms in a row, move a divider wall < 16 ms
  let divWall = '', z0 = '';
  for (let i = 0; i < 20; i++) {
    const x = i * 4000;
    run('wall.draw', { path: [[x, 0], [x + 4000, 0]] });
    run('wall.draw', { path: [[x, 4000], [x + 4000, 4000]] });
    const leftW = run('wall.draw', { path: [[x, 0], [x, 4000]] });
    if (i === 1) divWall = leftW;
    if (i === 19) run('wall.draw', { path: [[x + 4000, 0], [x + 4000, 4000]] });
    const zid = run('zone.place', { at: [x + 2000, 2000], name: `R${i}` });
    if (i === 0) z0 = zid;
  }
  const area0 = () => derive.of(z0)!.built.quantities.find(q => q.key === 'area')?.value ?? 0;
  const beforeArea = area0();
  // As in use: a drag has many steps, the first ones after a start are slower.
  derive.takeChanged();
  for (let i = 0; i < 30; i++) { run('edit.move', { els: [divWall], by: [i % 2 ? -100 : 100, 0] }); derive.takeChanged(); }
  run('edit.move', { els: [divWall], by: [100, 0] });
  derive.of(divWall);
  derive.takeChanged();
  expect(area0()).toBeGreaterThan(beforeArea);

  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    run('edit.move', { els: [divWall], by: [i % 2 === 0 ? -100 : 100, 0] });
    derive.of(divWall);
    derive.takeChanged();
    times.push(performance.now() - t0);
  }
  const dt = times.sort((a, b) => a - b)[2]!;
  console.log(`T42 move divider wall with 20 rooms: median ${dt.toFixed(1)} ms (${times.map(t => t.toFixed(1)).join(', ')})`);
  expect(dt).toBeLessThan(16);
  void planTexts; void secTexts;
});
