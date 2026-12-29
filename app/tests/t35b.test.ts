import { expect, test } from 'vitest';
import type { Id, MasterRecord, SheetRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { BUILTIN_ELEMENTS, BUILTIN_MASTER_ID, masterCommands, masterDrawingArea, masterElements, masterOps } from '../src/sheet/master';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('T35B'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null, masterCommands());
  const run = (cmd: string, args: Record<string, any>) => commands.run([{ cmd, args }], { by: 'user' });
  const must = (cmd: string, args: Record<string, any>) => {
    const r = run(cmd, args);
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  return { store, derive, commands, run, must };
}

test('duplicate built-in master, draw line/fill/text on it, resize drawing area, and update all layouts using it', () => {
  const { store, must } = open();
  must('master.new', { name: 'Right Col', from: BUILTIN_MASTER_ID, elements: BUILTIN_ELEMENTS });
  const m = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  expect(masterElements(store.project, m).length).toBe(BUILTIN_ELEMENTS.length);

  // Draw line, fill, and text directly on master in paper mm
  must('line.draw', { path: [[350, 10], [350, 287]], story: m.id, set: { width: 0.25, colour: '#161617', anchor: ['right', 'bottom'] } });
  must('fill.draw', { path: [[352, 12], [408, 12], [408, 285], [352, 285]], story: m.id, set: { colour: '#f2f2f5', outline: false, anchor: ['right', 'bottom'] } });
  must('text.place', { at: [355, 270], story: m.id, text: '{Dosen}', set: { size: 3.5, anchor: ['right', 'top'] } });

  // Resize drawing area clear of right column
  must('master.update', { master: m.id, area: [25, 15, 320, 267] });
  const m2 = store.get(m.id) as MasterRecord;
  expect(masterDrawingArea(m2, [841, 594])).toEqual([25, 15, 741, 564]);

  // Create 3 layouts with this master; fill project field once -> all 3 reflect it
  must('sheet.new', { name: 'S1', master: m.id });
  must('sheet.new', { name: 'S2', master: m.id });
  must('sheet.new', { name: 'S3', master: m.id });
  must('sheet.project', { values: { Dosen: 'Prof. Budi' } });
  const sheets = [...store.project.records.values()].filter((r): r is SheetRecord => r.k === 'sheet');
  expect(sheets.length).toBe(3);
  for (const s of sheets) {
    const ops = masterOps(store.project, m2, s, '1:100');
    expect(ops.some(o => o.t === 'text' && o.text === 'Prof. Budi')).toBe(true);
    expect(ops.some(o => o.t === 'fill' && o.colour === '#f2f2f5')).toBe(true);
  }
});

test('sheet.master clamps out-of-bounds views into new drawing area (1 undo); master.delete refuses when in use without replace', () => {
  const { store, run, must } = open();
  must('master.new', { name: 'Narrow', area: [25, 15, 150, 267] });
  const m = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  must('wall.draw', { path: [[0, 0], [4000, 0]] });
  must('view.save', { name: 'V1', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 100, centre: [0, 0], mmPerPixel: 10 } });
  must('sheet.new', { name: 'L1' });
  const sh = [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;
  const vw = [...store.project.records.values()].find(r => r.k === 'view')!;
  must('sheet.place', { sheet: sh.id, view: vw.id, at: [260, 100], size: [80, 60] });

  // Switch to Narrow master: view moves left into [25..175]
  must('sheet.master', { sheet: sh.id, master: m.id });
  const moved = (store.get(sh.id) as SheetRecord).placed[0]!;
  expect(moved.at[0] + moved.size[0]).toBeLessThanOrEqual(175.01);

  // One undo restores original position & master
  store.undo();
  const back = store.get(sh.id) as SheetRecord;
  expect(back.master).toBeUndefined();
  expect(back.placed[0]!.at[0]).toBe(260);

  // Switch again and try deleting in-use master
  must('sheet.master', { sheet: sh.id, master: m.id });
  expect(run('master.delete', { master: m.id }).ok).toBe(false);
  must('master.delete', { master: m.id, replace: BUILTIN_MASTER_ID });
  expect(store.get(m.id)).toBeUndefined();
  expect((store.get(sh.id) as SheetRecord).master).toBeUndefined();
});
