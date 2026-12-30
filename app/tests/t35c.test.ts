import { expect, test } from 'vitest';
import type { ElementRecord, MasterRecord, SheetRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { fieldsInMaster, masterCommands, masterElements, masterOps, missingFields } from '../src/sheet/master';
import type { Op } from '../src/sheet/paper';

function open(name = 'T35C') {
  const host = createHost(findModules()), store = createStore(emptyProject(name), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null, masterCommands());
  const must = (cmd: string, args: Record<string, any>) => {
    const r = commands.run([{ cmd, args }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd}: ${r.say}`);
    return r;
  };
  const runBatch = (calls: { cmd: string; args: Record<string, any> }[]) => {
    const r = commands.run(calls, { by: 'user' });
    if (!r.ok) throw new Error(r.say);
    return r;
  };
  return { store, must, runBatch };
}

test('built-in + custom fields expand across sheets, empty fields stay blank & flagged, graphic fields render', () => {
  const { store, must } = open('Studio');
  must('master.new', { name: 'Academic' });
  const m = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  const addText = (x: number, y: number, text: string) => must('text.place', { at: [x, y], story: m.id, text, set: { size: 3 } });
  addText(30, 20, '{address}');
  addText(30, 30, '{architect}');
  addText(30, 40, '{checked}');
  addText(30, 50, '{revision}');
  addText(30, 60, '{Konsultan}');
  addText(30, 70, '{sheetOf}');
  addText(350, 250, '{north}');
  addText(350, 230, '{scaleBar}');

  must('sheet.new', { name: 'Plan', master: m.id });
  must('sheet.new', { name: 'Section', master: m.id });
  must('sheet.new', { name: 'Elevation', master: m.id });
  const sheets = [...store.project.records.values()].filter((r): r is SheetRecord => r.k === 'sheet').sort((a, b) => a.order - b.order);

  // Before filling: empty fields are flagged and NOT rendered as raw tokens
  expect(fieldsInMaster(store.project, m)).toEqual(expect.arrayContaining(['address', 'architect', 'checked', 'revision', 'Konsultan', 'sheetOf']));
  expect(missingFields(store.project, m, sheets[0]!, '1:100')).toEqual(expect.arrayContaining(['address', 'architect', 'checked', 'revision', 'Konsultan']));
  const beforeOps = masterOps(store.project, m, sheets[0]!, '1:100');
  expect(beforeOps.some(o => o.t === 'text' && o.text.includes('{Konsultan}'))).toBe(false);
  expect(beforeOps.some(o => o.t === 'text' && o.text === '1 of 3')).toBe(true);
  expect(beforeOps.some(o => o.t === 'text' && o.text === 'N')).toBe(true);
  expect(beforeOps.some(o => o.t === 'text' && o.text === '0')).toBe(true);

  // Fill once via sheet.project -> all 3 sheets reflect every field + sheetOf
  must('sheet.project', { values: { address: 'Jl. Setiabudhi', architect: 'Ars. Ani', checked: 'Ars. Riko', revision: 'R1', Konsultan: 'Dr. Hendra' } });
  expect(missingFields(store.project, m, sheets[0]!, '1:100')).toEqual([]);
  sheets.forEach((s, i) => {
    const texts = masterOps(store.project, m, s, '1:100').filter((o): o is Extract<Op, { t: 'text' }> => o.t === 'text').map(o => o.text);
    expect(texts).toEqual(expect.arrayContaining(['Jl. Setiabudhi', 'Ars. Ani', 'Ars. Riko', 'R1', 'Dr. Hendra', `${i + 1} of 3`]));
  });
});

test('master numbering and single-undo renumber after reorder', () => {
  const { store, must, runBatch } = open();
  must('master.new', { name: 'Struktur', numbering: { prefix: 'S-', start: 101, step: 2, pad: 3 } });
  const m = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  must('sheet.new', { name: 'Foundation', master: m.id });
  must('sheet.new', { name: 'Beams', master: m.id });
  const sheets = () => [...store.project.records.values()].filter((r): r is SheetRecord => r.k === 'sheet').sort((a, b) => a.order - b.order);
  expect(sheets().map(s => s.number)).toEqual(['S-101', 'S-103']);

  // Reorder and batch renumber in one undo step (temp pass prevents swap collisions)
  must('sheet.order', { sheet: sheets()[1]!.id, order: 0 });
  const ordered = sheets();
  expect(ordered.map(s => s.name)).toEqual(['Beams', 'Foundation']);
  runBatch([
    ...ordered.map((s, i) => ({ cmd: 'sheet.rename', args: { sheet: s.id, number: `~${i}` } })),
    ...ordered.map((s, i) => ({ cmd: 'sheet.rename', args: { sheet: s.id, number: `S-${101 + i * 2}` } })),
  ]);
  expect(sheets().map(s => `${s.number} ${s.name}`)).toEqual(['S-101 Beams', 'S-103 Foundation']);
  store.undo();
  expect(sheets().map(s => `${s.number} ${s.name}`)).toEqual(['S-103 Beams', 'S-101 Foundation']);
});

test('master.import copies master and elements into a new project with new ids (1 undo)', () => {
  const p1 = open('Source');
  p1.must('master.new', { name: 'Office', numbering: { prefix: 'A-', start: 201, step: 1, pad: 3 } });
  const m1 = [...p1.store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  p1.must('text.place', { at: [40, 25], story: m1.id, text: '{Konsultan}', set: { size: 3 } });
  const els1 = masterElements(p1.store.project, m1);

  const p2 = open('Target');
  p2.must('wall.draw', { path: [[0, 0], [3000, 0]] });
  p2.must('master.import', { master: m1, elements: els1 });
  const m2 = [...p2.store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  expect(m2.name).toBe('Office');
  const els2 = masterElements(p2.store.project, m2);
  expect(els2.length).toBe(1);
  expect(els2[0]!.story).toBe(m2.id);
  expect(els2[0]!.id).not.toBe(els1[0]!.id);
  p2.store.undo();
  expect([...p2.store.project.records.values()].filter(r => r.k === 'master').length).toBe(0);
});
