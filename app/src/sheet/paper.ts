/** Paper sizes, margins, frame and title block. All in paper mm, y up from the lower left corner of the sheet. */
import type { DataRecord, Mm, Project, Pt, SheetRecord } from '../contracts';
import type { Cmd } from '../draw/paths';

/** What a sheet is made of. The screen and the PDF paint the same list. */
export type Op =
  | { readonly t: 'fill'; readonly cmds: readonly Cmd[]; readonly colour: string }
  /** cap: 0 butt, 1 round, 2 square. gap: hatch spacing, so the screen can leave out what would turn grey. */
  | { readonly t: 'stroke'; readonly cmds: readonly Cmd[]; readonly colour: string; readonly width: Mm; readonly dash?: readonly Mm[]; readonly cap?: 0 | 1 | 2; readonly gap?: Mm }
  | { readonly t: 'clip'; readonly cmds: readonly Cmd[]; readonly ops: readonly Op[] }
  | { readonly t: 'text'; readonly at: Pt; readonly text: string; readonly size: Mm; readonly colour: string; readonly align?: 'left' | 'centre' | 'right'; readonly angle?: number; readonly bold?: boolean }
  | { readonly t: 'image'; readonly at: Pt; readonly size: readonly [Mm, Mm]; readonly jpeg?: Uint8Array; readonly px?: readonly [number, number]; readonly bitmap?: ImageBitmap };

/** x, y of the lower left corner, width, height. */
export type Rect = readonly [x: Mm, y: Mm, w: Mm, h: Mm];
export const rectCmds = ([x, y, w, h]: Rect): Cmd[] => [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];

export const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const;
export const paperSize = (s: Pick<SheetRecord, 'paper' | 'portrait'>): readonly [Mm, Mm] => { const [a, b] = PAPER[s.paper]; return s.portrait ? [b, a] : [a, b]; };

const LEFT = 20, EDGE = 10, STRIP = 20;
export const frameRect = (s: SheetRecord): Rect => { const [w, h] = paperSize(s); return [LEFT, EDGE, w - LEFT - EDGE, h - 2 * EDGE]; };
/** Where views belong: inside the frame, above the title block, with room for a caption under the lowest one. */
export const drawingArea = (s: SheetRecord): Rect => { const [x, y, w, h] = frameRect(s); return [x + 5, y + STRIP + 9, w - 10, h - STRIP - 14]; };

// Advance widths of Helvetica and Helvetica-Bold for characters 32 to 126, per 1000.
const nums = (s: string) => s.split(' ').map(Number);
const digits = Array<number>(10).fill(556);
const REGULAR = [...nums('278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278'), ...digits,
  ...nums('278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584')];
const BOLD = [...nums('278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278'), ...digits,
  ...nums('333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584')];
const OTHER: Record<string, number> = { '²': 333, '³': 333, '°': 400, '×': 584, '—': 1000 };

export function textWidth(text: string, size: Mm, bold = false): Mm {
  const table = bold ? BOLD : REGULAR;
  let sum = 0;
  for (const c of text) sum += table[c.charCodeAt(0) - 32] ?? OTHER[c] ?? table[c.normalize('NFD').charCodeAt(0) - 32] ?? 556;
  return sum * size / 1000;
}

export type TitleKey = 'project' | 'drawing' | 'scale' | 'date' | 'number' | 'drawnBy' | 'client';
/** The title block words written for all sheets. */
export const projectFields = (project: Project): Record<string, unknown> =>
  Object.assign({}, ...[...project.records.values()].map(r => (r.k === 'data' && (r as DataRecord).for === 'sheet' ? (r as DataRecord).set : {})));
/** The title block's words: project data, then what this sheet says differently. The date is today's unless one is written. */
export function titleFields(project: Project, sheet: SheetRecord, scale: string): Record<TitleKey, string> {
  const set: Record<string, unknown> = { project: project.header.name, drawing: sheet.name, number: sheet.number, scale, date: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) };
  Object.assign(set, projectFields(project), sheet.title);
  return Object.fromEntries((['project', 'drawing', 'scale', 'date', 'number', 'drawnBy', 'client'] as const).map(k => [k, String(set[k] ?? '')])) as Record<TitleKey, string>;
}

const INK = '#161617', GREY = '#77777d';
/** The frame and one calm strip along the bottom. The first cell is kept free for a logo. */
export function titleBlock(sheet: SheetRecord, f: Record<TitleKey, string>): Op[] {
  const frame = frameRect(sheet), [x, y, w] = frame;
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
