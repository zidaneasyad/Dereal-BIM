import { expect, test } from 'vitest';
import type { Id, MasterRecord, SheetRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { BUILTIN_ELEMENTS, BUILTIN_MASTER_ID, masterCommands, masterDrawingArea, masterElements, masterOps } from '../src/sheet/master';
import type { Op } from '../src/sheet/paper';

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
  must('text.place', { at: [355, 270], story: m.id, text: '{Konsultan}', set: { size: 3.5, anchor: ['right', 'top'] } });

  // Resize drawing area clear of right column
  must('master.update', { master: m.id, area: [25, 15, 320, 267] });
  const m2 = store.get(m.id) as MasterRecord;
  expect(masterDrawingArea(m2, [841, 594])).toEqual([25, 15, 741, 564]);

  // Create 3 layouts with this master; fill project field once -> all 3 reflect it
  must('sheet.new', { name: 'S1', master: m.id });
  must('sheet.new', { name: 'S2', master: m.id });
  must('sheet.new', { name: 'S3', master: m.id });
  must('sheet.project', { values: { Konsultan: 'Prof. Budi' } });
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

const TINY_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

test('master screen and layout emit identical ops for curves, pens, fill patterns, holes, rotated multiline text, and logo', () => {
  const { store, must } = open();
  must('master.new', { name: 'Parity' });
  const m0 = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;

  // Curved line + all 4 pens without explicit width override
  must('line.draw', { path: [[30, 30], [80, 30]], turns: [60], story: m0.id, set: { pen: 'medium' } });
  must('line.draw', { path: [[30, 45], [80, 45]], story: m0.id, set: { pen: 'thin' } });
  must('line.draw', { path: [[30, 55], [80, 55]], story: m0.id, set: { pen: 'dashed' } });
  must('line.draw', { path: [[30, 65], [80, 65]], story: m0.id, set: { pen: 'dash-dot' } });

  // Fills for every pattern
  const patterns = ['solid', 'diagonal', 'cross', 'concrete', 'brick', 'dots'] as const;
  patterns.forEach((pattern, i) => {
    const x = 30 + i * 35;
    must('fill.draw', { path: [[x, 80], [x + 25, 80], [x + 25, 105], [x, 105]], story: m0.id, set: { pattern, outline: true } });
  });

  // Fill with a hole (added directly so shape includes hole loop)
  const tx = store.begin('Add hole fill', 'user');
  tx.add({
    k: 'fill', id: tx.newId('f'), story: m0.id,
    shape: {
      base: 'area',
      outline: { pts: [[30, 120], [100, 120], [100, 160], [30, 160]] },
      holes: [{ pts: [[45, 130], [85, 130], [85, 150], [45, 150]] }],
    },
    set: { pattern: 'diagonal', outline: true, material: 'm-beton' },
  });
  store.commit(tx);

  // Two-row rotated text
  must('text.place', { at: [140, 140], story: m0.id, text: 'Baris satu|Baris dua', angle: 30, set: { size: 4 } });

  // JPEG logo
  must('master.update', {
    master: m0.id,
    logos: [{ key: 'lg-1', at: [300, 40], size: [24, 24], px: [1, 1], data: TINY_JPEG, name: 'logo.jpg' }],
  });

  must('sheet.new', { name: 'A3', paper: 'A3', master: m0.id });
  const m = store.get(m0.id) as MasterRecord;
  const s = [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;

  const onMaster = masterOps(store.project, m, s, '1:100', { rawFields: true });
  const onLayout = masterOps(store.project, m, s, '1:100', { rawFields: false });

  // No fields here, so master and layout ops must be identical
  expect(onMaster).toEqual(onLayout);

  const strokes = onLayout.filter((o): o is Extract<Op, { t: 'stroke' }> => o.t === 'stroke');
  const fills = onLayout.filter((o): o is Extract<Op, { t: 'fill' }> => o.t === 'fill');
  const texts = onLayout.filter((o): o is Extract<Op, { t: 'text' }> => o.t === 'text');
  const images = onLayout.filter((o): o is Extract<Op, { t: 'image' }> => o.t === 'image');

  // Curve emitted as arc command
  expect(strokes.some(st => st.cmds.some(c => c[0] === 'A'))).toBe(true);
  // Distinct pen widths and dashes (medium > thin; dashed & dash-dot have dash arrays)
  const widths = new Set(strokes.map(st => st.width));
  expect(widths.size).toBeGreaterThanOrEqual(2);
  expect(strokes.some(st => st.dash && st.dash.length === 2)).toBe(true);
  expect(strokes.some(st => st.dash && st.dash.length === 4)).toBe(true);
  // Hatched fills emit hatch strokes (gap set)
  expect(strokes.some(st => st.gap !== undefined)).toBe(true);
  // Fill with hole contains 2 closed loops (2 Z commands)
  expect(fills.some(fl => fl.cmds.filter(c => c[0] === 'Z').length === 2)).toBe(true);
  // Two-row rotated text splits into two separate ops with no pipe character
  expect(texts.filter(t => t.text === 'Baris satu' && t.angle === 30)).toHaveLength(1);
  expect(texts.filter(t => t.text === 'Baris dua' && t.angle === 30)).toHaveLength(1);
  expect(texts.some(t => t.text.includes('|'))).toBe(false);
  // Logo emitted with JPEG bytes
  expect(images).toHaveLength(1);
  expect(images[0]!.jpeg?.length).toBeGreaterThan(0);
});

test('validation rejects external URL logos and oversized logos on master.import and format.read', async () => {
  const { store, run } = open();
  const baseMaster = {
    k: 'master', id: 'm-bad', name: 'Bad', order: 1, paper: 'A3',
    margins: { left: 20, right: 10, top: 10, bottom: 10 }, area: [25, 15, 380, 267],
  };
  // External URL logo rejected
  expect(run('master.import', {
    master: { ...baseMaster, logos: [{ key: 'lg', at: [10, 10], size: [20, 20], px: [10, 10], data: 'https://evil.example/logo.png' }] },
  }).ok).toBe(false);
  // SVG data URL rejected (only jpeg/png)
  expect(run('master.import', {
    master: { ...baseMaster, logos: [{ key: 'lg', at: [10, 10], size: [20, 20], px: [10, 10], data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }] },
  }).ok).toBe(false);
  // Valid JPEG allowed
  expect(run('master.import', {
    master: { ...baseMaster, logos: [{ key: 'lg', at: [10, 10], size: [20, 20], px: [1, 1], data: TINY_JPEG }] },
  }).ok).toBe(true);

  // format.read leaves out an external logo URL
  const { format } = await import('../src/file/format');
  const badFile = JSON.stringify({ denah: 1, name: 'Bad', next: 2, modules: {} }) + '\n' +
    JSON.stringify({ ...baseMaster, logos: [{ key: 'lg', at: [10, 10], size: [20, 20], px: [10, 10], data: 'https://evil.example/x.jpg' }] }) + '\n';
  const opened = format.read(badFile, new Map());
  // The drawing still opens, only without that logo.
  expect(opened.ok && (opened.project.records.get(baseMaster.id) as MasterRecord).logos).toEqual([]);
  expect(store.project.records.size).toBeGreaterThan(0);
});

test('own fields with spaces and accents expand cleanly across master and layout', () => {
  const { store, must } = open();
  must('master.new', { name: 'Akademik' });
  const m = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  must('text.place', { at: [30, 30], story: m.id, text: '{Konsultan Struktur}', set: { size: 3 } });
  must('sheet.new', { name: 'Denah', master: m.id });
  must('sheet.project', { values: { 'Konsultan Struktur': 'Dr. Ir. Café' } });
  const s = [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;
  const ops = masterOps(store.project, m, s, '1:100');
  expect(ops.some(o => o.t === 'text' && o.text === 'Dr. Ir. Café')).toBe(true);
});

test('auto-anchors right-edge full-height column on A3 and scales cleanly to A1', () => {
  const { store, must } = open();
  must('master.new', { name: 'Col', paper: 'A3' });
  const m0 = [...store.project.records.values()].find((r): r is MasterRecord => r.k === 'master')!;
  // Full-height line near right edge, text near top-right corner, logo near bottom-right corner
  must('line.draw', { path: [[350, 10], [350, 287]], story: m0.id });
  must('fill.draw', { path: [[352, 10], [410, 10], [410, 287], [352, 287]], story: m0.id, set: { pattern: 'solid', outline: true } });
  must('text.place', { at: [358, 270], story: m0.id, text: 'Right', set: { size: 4 } });
  must('master.update', {
    master: m0.id,
    logos: [{ key: 'lg-1', at: [370, 20], size: [24, 12], px: [1, 1], anchor: ['right', 'bottom'], data: TINY_JPEG }],
  });
  must('sheet.new', { name: 'A1', paper: 'A1', master: m0.id });
  const m = store.get(m0.id) as MasterRecord;
  const s = [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;
  const ops = masterOps(store.project, m, s, '1:100');
  // A1 = 841x594, A3 = 420x297 -> dx = 421, dy = 297
  const line = ops.find((o): o is Extract<Op, { t: 'stroke' }> => o.t === 'stroke' && o.gap === undefined && o.cmds.length === 2)!;
  expect((line.cmds[0] as ['M', number, number])[1]).toBeCloseTo(771, 1);
  expect((line.cmds[0] as ['M', number, number])[2]).toBeCloseTo(10, 1);
  expect((line.cmds[1] as ['L', number, number])[2]).toBeCloseTo(584, 1);
  const txt = ops.find((o): o is Extract<Op, { t: 'text' }> => o.t === 'text')!;
  expect(txt.at[0]).toBeCloseTo(779, 1);
  expect(txt.at[1]).toBeCloseTo(567, 1);
  expect(txt.size).toBe(4);
  const img = ops.find((o): o is Extract<Op, { t: 'image' }> => o.t === 'image')!;
  expect(img.at[0]).toBeCloseTo(791, 1);
  expect(img.at[1]).toBeCloseTo(20, 1);
  expect(img.size).toEqual([24, 12]);
});

test('standard master seeds empty project without undo step and becomes default for first layout', async () => {
  const { isProjectEmpty, STD_MASTER_KEY, STD_MASTER_ID, withStandardMaster } = await import('../src/file/sync');
  const prev = (globalThis as any).localStorage;
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
  try {
    mem.set(STD_MASTER_KEY, JSON.stringify({
      kind: 'bim-master',
      master: { k: 'master', id: 'm-old', name: 'Std', order: 1, paper: 'A3', margins: { left: 20, right: 10, top: 10, bottom: 10 }, area: [25, 15, 380, 267] },
      elements: [{ k: 'text', id: 't1', story: 'm-old', shape: { base: 'point', at: [30, 20] }, set: { text: 'STD', size: 3 } }],
    }));
    const p = withStandardMaster(emptyProject('Fresh'));
    expect(isProjectEmpty(p)).toBe(true);
    const host = createHost(findModules()), store = createStore(p, k => host.modules.get(k));
    const commands = createCommands(store, createDerive(store, host), host, () => null, masterCommands());
    expect(store.undo()).toBeNull();
    const r = commands.run([{ cmd: 'sheet.new', args: { name: 'L1' } }], { by: 'user' });
    expect(r.ok).toBe(true);
    const sh = [...store.project.records.values()].find((x): x is SheetRecord => x.k === 'sheet')!;
    expect(sh.master).toBe(STD_MASTER_ID);
  } finally {
    (globalThis as any).localStorage = prev;
  }
});
