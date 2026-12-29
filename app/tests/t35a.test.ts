import { expect, test } from 'vitest';
import type { ElementRecord, MasterRecord, Mm, SheetRecord } from '../src/contracts';
import type { Cmd } from '../src/draw/paths';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { BUILTIN_MASTER, masterDrawingArea, masterFrameRect, masterOps, resolveMaster } from '../src/sheet/master';
import { drawingArea, frameRect, paperSize, rectCmds, textWidth, titleFields, type Op, type TitleKey } from '../src/sheet/paper';
import { pdf } from '../src/sheet/pdf';

const latin = (b: Uint8Array) => Array.from(b, c => String.fromCharCode(c)).join('');

/** Reference copy of the pre-T35 built-in titleBlock for exact parity verification. */
function oldTitleBlock(sheet: SheetRecord, f: Record<TitleKey, string>): Op[] {
  const LEFT = 20, EDGE = 10, STRIP = 20, INK = '#161617', GREY = '#77777d';
  const [W, H] = paperSize(sheet);
  const frame: [Mm, Mm, Mm, Mm] = [LEFT, EDGE, W - LEFT - EDGE, H - 2 * EDGE];
  const [x, y, w] = frame;
  const ops: Op[] = [{ t: 'stroke', cmds: rectCmds(frame), colour: INK, width: 0.5 }];
  const rules: Cmd[] = [['M', x, y + STRIP], ['L', x + w, y + STRIP]];
  const cell = (at: Mm, bottom: Mm, width: Mm, height: Mm, label: string, value: string, size: Mm, bold = false) => {
    ops.push({ t: 'text', at: [at + 2, bottom + height - 3.2], text: label, size: 1.8, colour: GREY });
    if (!value) return;
    const fit = Math.min(size, size * (width - 4) / textWidth(value, size, bold));
    ops.push({ t: 'text', at: [at + 2, bottom + 3], text: value, size: fit, bold, colour: INK });
  };
  const logo = 18, last = 34, rest = w - logo - last;
  let at = x + logo;
  const next = (part: number, draw: (at: Mm, width: Mm) => void) => {
    rules.push(['M', at, y], ['L', at, y + STRIP]);
    draw(at, rest * part);
    at += rest * part;
  };
  next(0.27, (a, c) => cell(a, y, c, STRIP, 'PROJECT', f.project, 4));
  next(0.31, (a, c) => cell(a, y, c, STRIP, 'DRAWING', f.drawing, 4.2, true));
  next(0.17, (a, c) => cell(a, y, c, STRIP, 'CLIENT', f.client, 3.2));
  next(0.12, (a, c) => cell(a, y, c, STRIP, 'DRAWN BY', f.drawnBy, 3.2));
  next(0.13, (a, c) => {
    rules.push(['M', a, y + STRIP / 2], ['L', a + c, y + STRIP / 2]);
    cell(a, y + STRIP / 2, c, STRIP / 2, 'SCALE', f.scale, 2.8);
    cell(a, y, c, STRIP / 2, 'DATE', f.date, 2.8);
  });
  next(0, a => cell(a, y, last, STRIP, 'SHEET', f.number, 8, true));
  ops.push({ t: 'stroke', cmds: rules, colour: INK, width: 0.18 });
  return ops;
}

const byKey = (ops: readonly Op[]) => ({
  strokes: ops.filter((o): o is Extract<Op, { t: 'stroke' }> => o.t === 'stroke').map(s => ({ width: s.width, colour: s.colour, cmds: s.cmds })),
  texts: ops.filter((o): o is Extract<Op, { t: 'text' }> => o.t === 'text').map(t => ({ text: t.text, at: t.at, size: t.size, colour: t.colour, bold: !!t.bold })).sort((a, b) => a.text.localeCompare(b.text) || a.at[0] - b.at[0]),
});

test('old project without master renders and prints identically across A4 portrait, A3, and A1', async () => {
  const project = emptyProject('Rumah Tinggal Sangat Panjang Sekali Untuk Uji Pemendekan Judul');
  const sheets: SheetRecord[] = [
    { k: 'sheet', id: 'p1', number: 'A-101', name: 'Denah Lantai Dasar & Lantai Satu Lengkap', order: 0, paper: 'A4', portrait: true, placed: [], title: { client: 'PT Contoh Arsitektur Nusantara', drawnBy: 'Zidane', date: '29 Desember 2026' } },
    { k: 'sheet', id: 'p2', number: 'A-102', name: 'Potongan A-A', order: 1, paper: 'A3', placed: [], title: { date: '29 Desember 2026' } },
    { k: 'sheet', id: 'p3', number: 'A-103', name: 'Tampak Depan', order: 2, paper: 'A1', placed: [], title: { date: '29 Desember 2026' } },
  ];
  for (const s of sheets) {
    const [W, H] = paperSize(s);
    expect(frameRect(s, project)).toEqual([20, 10, W - 30, H - 20]);
    expect(drawingArea(s, project)).toEqual([25, 39, W - 40, H - 54]);
    const ref = byKey(oldTitleBlock(s, titleFields(project, s, '1:100')));
    const now = byKey(masterOps(project, resolveMaster(project, s), s, '1:100'));
    expect(now.strokes.length).toBe(ref.strokes.length);
    for (let i = 0; i < ref.strokes.length; i++) {
      expect(now.strokes[i]!.width).toBeCloseTo(ref.strokes[i]!.width, 4);
      expect(now.strokes[i]!.colour).toBe(ref.strokes[i]!.colour);
      expect(now.strokes[i]!.cmds.length).toBe(ref.strokes[i]!.cmds.length);
      for (let j = 0; j < ref.strokes[i]!.cmds.length; j++) {
        const a = ref.strokes[i]!.cmds[j]!, b = now.strokes[i]!.cmds[j]!;
        expect(b[0]).toBe(a[0]);
        if (a[0] !== 'Z' && b[0] !== 'Z') {
          expect(b[1]).toBeCloseTo(a[1], 3);
          expect(b[2]).toBeCloseTo(a[2], 3);
        }
      }
    }
    expect(now.texts.length).toBe(ref.texts.length);
    for (let i = 0; i < ref.texts.length; i++) {
      expect(now.texts[i]!.text).toBe(ref.texts[i]!.text);
      expect(now.texts[i]!.at[0]).toBeCloseTo(ref.texts[i]!.at[0], 3);
      expect(now.texts[i]!.at[1]).toBeCloseTo(ref.texts[i]!.at[1], 3);
      expect(now.texts[i]!.size).toBeCloseTo(ref.texts[i]!.size, 3);
      expect(now.texts[i]!.colour).toBe(ref.texts[i]!.colour);
      expect(now.texts[i]!.bold).toBe(ref.texts[i]!.bold);
    }

    // PDF stays vector text with identical MediaBox
    const blob = await pdf([{ size: [W, H], ops: masterOps(project, BUILTIN_MASTER, s, '1:100') }]);
    const file = new Uint8Array(await blob.arrayBuffer()), text = latin(file);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text)!;
    expect(Number(box[1])).toBeCloseTo(W * 72 / 25.4, 2);
    expect(Number(box[2])).toBeCloseTo(H * 72 / 25.4, 2);
    const streamMatch = /\/FlateDecode \/Length (\d+) >>\nstream\n/.exec(text)!;
    const from = streamMatch.index + streamMatch[0].length;
    const unpacked = latin(new Uint8Array(await new Response(new Blob([file.slice(from, from + Number(streamMatch[1]))]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));
    expect(unpacked).toContain('Tj');
  }
});

test('right-edge custom master on A3 scales to A1 keeping column width and text size', () => {
  const project = emptyProject('Kantor');
  const m: MasterRecord = {
    k: 'master', id: 'm1', name: 'Right column', order: 1, paper: 'A3',
    margins: { left: 20, right: 10, top: 10, bottom: 10 },
    area: [25, 15, 320, 267],
  };
  const colLine: ElementRecord = {
    k: 'line', id: 'ml1', story: 'm1', shape: { base: 'path', pts: [[350, 10], [350, 287]] },
    set: { pen: 'thin', width: 0.25, colour: '#161617', anchors: [['right', 'bottom'], ['right', 'top']] as any },
  };
  const label: ElementRecord = {
    k: 'text', id: 'mt1', story: 'm1', shape: { base: 'point', at: [355, 270] },
    set: { text: 'Kantor', size: 4, colour: '#161617', anchor: ['right', 'top'] as any },
  };
  const recs = new Map(project.records);
  recs.set(m.id, m);
  recs.set(colLine.id, colLine);
  recs.set(label.id, label);
  const p = { ...project, records: recs };

  const a1Sheet: SheetRecord = { k: 'sheet', id: 'p1', number: 'A-101', name: 'Denah', order: 0, paper: 'A1', master: 'm1', placed: [] };
  const ops = masterOps(p, m, a1Sheet, '1:100');
  const stroke = ops.find((o): o is Extract<Op, { t: 'stroke' }> => o.t === 'stroke')!;
  const txt = ops.find((o): o is Extract<Op, { t: 'text' }> => o.t === 'text')!;
  // A1 width = 841, A3 width = 420 -> delta = +421; right edge column stays 60 mm from right (841 - 70 = 771)
  expect((stroke.cmds[0] as ['M', number, number])[1]).toBeCloseTo(771, 2);
  expect((stroke.cmds[1] as ['L', number, number])[2]).toBeCloseTo(584, 2);
  expect(txt.at[0]).toBeCloseTo(776, 2);
  expect(txt.size).toBe(4);
  expect(masterDrawingArea(m, [841, 594])).toEqual([25, 15, 741, 564]);
  expect(masterFrameRect(m, [841, 594])).toEqual([20, 10, 811, 574]);
});

test('.denah save/load round-trips MasterRecord and SheetRecord.master', async () => {
  const project = emptyProject('RoundTrip');
  const m: MasterRecord = {
    k: 'master', id: 'm1', name: 'Custom', order: 1, paper: 'A3',
    margins: { left: 25, right: 10, top: 10, bottom: 10 },
    area: [30, 40, 375, 242],
    numbering: { prefix: 'S-', start: 101, step: 1, pad: 3 },
  };
  const s: SheetRecord = { k: 'sheet', id: 'p1', number: 'S-101', name: 'Struktur', order: 0, paper: 'A3', master: 'm1', placed: [] };
  const recs = new Map(project.records);
  recs.set(m.id, m);
  recs.set(s.id, s);
  const bytes = await format.write({ ...project, records: recs });
  const opened = await format.read(bytes, new Map());
  expect(opened.ok).toBe(true);
  if (!opened.ok) return;
  expect(opened.project.records.get('m1')).toEqual(m);
  expect((opened.project.records.get('p1') as SheetRecord).master).toBe('m1');
});
