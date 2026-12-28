import { expect, test } from 'vitest';
import type { PlanItem } from '../src/contracts';
import { prepare } from '../src/draw/paths';
import { styles } from '../src/library/start';
import { paperSize } from '../src/sheet/paper';
import { pdf } from '../src/sheet/pdf';
import { fileName, greyOps } from '../src/sheet/publish';
import { planOps } from '../src/sheet/view';
import { emptyProject } from '../src/library/start';

/** One character per byte, so positions in the text are byte offsets. */
const latin = (b: Uint8Array) => Array.from(b, c => String.fromCharCode(c)).join('');

test('pages, cross-reference table, true scale and streams', async () => {
  const style = styles[0]!, scale = 50;
  const line: PlanItem = { t: 'line', pieces: [{ a: [0, 0], b: [1000, 0], turn: 0 }], pen: 'edge' };
  const ops = planOps([prepare([line], { scale, style, hatchOf: () => ({ id: 'none' }) })], style, scale, [500, 0], [100, 100]);
  const size = paperSize({ paper: 'A3' });
  const blob = await pdf([{ size, ops }, { size: paperSize({ paper: 'A4', portrait: true }), ops: [{ t: 'text', at: [10, 10], text: 'm² é', size: 3, colour: '#000000', align: 'right' }] }]);
  const file = new Uint8Array(await blob.arrayBuffer()), text = latin(file);

  expect(text.startsWith('%PDF-1.')).toBe(true);
  expect(text).toContain('/Count 2');
  const boxes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => [Number(m[1]), Number(m[2])]);
  expect(boxes).toHaveLength(2);
  expect(boxes[0]![0]).toBeCloseTo(420 * 72 / 25.4, 2);
  expect(boxes[0]![1]).toBeCloseTo(297 * 72 / 25.4, 2);
  expect(boxes[1]![0]).toBeCloseTo(210 * 72 / 25.4, 2);

  const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
  expect(text.slice(xref, xref + 4)).toBe('xref');
  const entries = [...text.slice(xref).matchAll(/(\d{10}) 00000 n /g)];
  expect(entries.length).toBeGreaterThan(5);
  entries.forEach((m, i) => expect(text.startsWith(`${i + 1} 0 obj`, Number(m[1]))).toBe(true));

  const streams = await Promise.all([...text.matchAll(/\/FlateDecode \/Length (\d+) >>\nstream\n/g)].map(async m => {
    const from = m.index + m[0].length, packed = new Blob([file.slice(from, from + Number(m[1]))]);
    return latin(new Uint8Array(await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));
  }));
  expect(streams).toHaveLength(2);
  const drawn = /([\d.]+) ([\d.]+) m\n([\d.]+) ([\d.]+) l/.exec(streams[0]!)!;
  expect(Number(drawn[3]) - Number(drawn[1])).toBe(20);
  expect(streams[0]).toContain('2.834645669 0 0 2.834645669 0 0 cm');
  expect(streams[1]).toContain('<6db220e9> Tj');
});

test('file names and grey values', () => {
  const sheet = { k: 'sheet', id: 'p1', number: 'A-101', name: 'Denah: lt/1', order: 0, paper: 'A3', placed: [] } as const;
  const now = new Date(2026, 11, 28), project = emptyProject('Rumah');
  expect(fileName('{project} {number} {name} {date}', project, sheet, now)).toBe('Rumah A-101 Denah- lt-1 2026-12-28.pdf');
  expect(fileName('{project} {number} {date}', project, null, now)).toBe('Rumah 2026-12-28.pdf');
  expect(fileName('{number}.pdf', project, null, now)).toBe('Layouts.pdf');
  expect(greyOps([{ t: 'clip', cmds: [], ops: [{ t: 'fill', cmds: [], colour: '#ff0000' }, { t: 'fill', cmds: [], colour: '#ffffff' }] }]))
    .toMatchObject([{ ops: [{ colour: '#4c4c4c' }, { colour: '#ffffff' }] }]);
});
