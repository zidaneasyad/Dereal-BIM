import { masterDrawingArea, masterFrameRect, resolveMaster } from './master';

/** Paper sizes, margins, frame and title block. All in paper mm, y up from the lower left corner of the sheet. */
import type { DataRecord, Mm, Project, Pt, SheetRecord } from '../contracts';
import { toPath2D, type Cmd } from '../draw/paths';

/** What a sheet is made of. The screen and the PDF paint the same list. */
export type Op =
  | { readonly t: 'fill'; readonly cmds: readonly Cmd[]; readonly colour: string }
  /** cap: 0 butt, 1 round, 2 square. gap: hatch spacing, so the screen can leave out what would turn grey. */
  | { readonly t: 'stroke'; readonly cmds: readonly Cmd[]; readonly colour: string; readonly width: Mm; readonly dash?: readonly Mm[]; readonly cap?: 0 | 1 | 2; readonly gap?: Mm }
  | { readonly t: 'clip'; readonly cmds: readonly Cmd[]; readonly ops: readonly Op[] }
  | { readonly t: 'text'; readonly at: Pt; readonly text: string; readonly size: Mm; readonly colour: string; readonly align?: 'left' | 'centre' | 'right'; readonly angle?: number; readonly bold?: boolean }
  | { readonly t: 'image'; readonly at: Pt; readonly size: readonly [Mm, Mm]; readonly jpeg?: Uint8Array; readonly px?: readonly [number, number]; readonly bitmap?: ImageBitmap | HTMLImageElement };

const opPaths = new WeakMap<object, Path2D>();
const opPath = (cmds: readonly Cmd[]) => { let p = opPaths.get(cmds); if (!p) opPaths.set(cmds, p = toPath2D(cmds)); return p; };

/** Paints sheet/master ops onto a Canvas2D context in paper mm (shared by layout and master screen). */
export function paintOps(ctx: CanvasRenderingContext2D, ops: readonly Op[], mmpp: number): void {
  for (const op of ops) {
    if (op.t === 'fill') { ctx.fillStyle = op.colour; ctx.fill(opPath(op.cmds)); }
    else if (op.t === 'stroke') {
      if (op.gap !== undefined && op.gap / mmpp < 2.5) continue;
      ctx.strokeStyle = op.colour;
      ctx.lineWidth = Math.max(op.width, 0.6 * mmpp);
      ctx.lineCap = (['butt', 'round', 'square'] as const)[op.cap ?? 0];
      ctx.setLineDash(op.dash ? [...op.dash] : []);
      ctx.stroke(opPath(op.cmds));
      ctx.setLineDash([]);
    } else if (op.t === 'clip') {
      ctx.save();
      ctx.clip(opPath(op.cmds));
      paintOps(ctx, op.ops, mmpp);
      ctx.restore();
    } else if (op.t === 'text' ? op.size / mmpp >= 3 : op.bitmap && (!(op.bitmap instanceof HTMLImageElement) || (op.bitmap.complete && op.bitmap.naturalWidth > 0))) {
      ctx.save();
      ctx.translate(op.at[0], op.at[1] + (op.t === 'image' ? op.size[1] : 0));
      ctx.scale(1, -1);
      if (op.t === 'image') ctx.drawImage(op.bitmap!, 0, 0, op.size[0], op.size[1]);
      else {
        ctx.rotate(-(op.angle ?? 0) * Math.PI / 180);
        ctx.fillStyle = op.colour;
        ctx.font = `${op.bold ? 'bold ' : ''}${op.size}px Helvetica, Arial, sans-serif`;
        ctx.textAlign = op.align === 'centre' ? 'center' : op.align ?? 'left';
        ctx.fillText(op.text, 0, 0);
      }
      ctx.restore();
    }
  }
}

/** x, y of the lower left corner, width, height. */
export type Rect = readonly [x: Mm, y: Mm, w: Mm, h: Mm];
export const rectCmds = ([x, y, w, h]: Rect): Cmd[] => [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];

export const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const;
export const paperSize = (s: Pick<SheetRecord, 'paper' | 'portrait'>): readonly [Mm, Mm] => { const [a, b] = PAPER[s.paper]; return s.portrait ? [b, a] : [a, b]; };

export const frameRect = (s: SheetRecord, project?: Project): Rect => masterFrameRect(resolveMaster(project, s), paperSize(s));
/** Where views belong: inside the frame, clear of the title block. */
export const drawingArea = (s: SheetRecord, project?: Project): Rect => masterDrawingArea(resolveMaster(project, s), paperSize(s));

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
