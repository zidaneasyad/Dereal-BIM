/** Generic vector table renderer for layouts and PDF (real paper mm, repeating header, multi-column break). Zero element/schedule names. */
import type { DrawStyle, Settings, StudyTable } from '../contracts';
import { prepare, type Look } from '../draw/paths';
import { rectCmds, textWidth, type Op, type Rect } from './paper';
import { planOps } from './view';

export function formatCell(col: StudyTable['columns'][number], value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (col.format === 'm2') return `${Number(value).toFixed(2)} m²`;
  if (col.format === 'm') return `${(Number(value) / 1000).toFixed(2)} m`;
  if (typeof value === 'number') return String(Math.round(value));
  return String(value);
}

/** Filters hidden columns and sorts rows according to saved schedule config DataRecord.set. */
export function applyTableConfig(table: StudyTable, config?: Settings): StudyTable {
  const hidden = new Set(Array.isArray(config?.hidden) ? (config.hidden as string[]) : []);
  const columns = table.columns.filter(c => !hidden.has(c.key));
  const sortKey = typeof config?.sortKey === 'string' ? config.sortKey : '';
  const dir = config?.sortDir === 'desc' ? -1 : 1;
  const rows = [...table.rows];
  if (sortKey && table.columns.some(c => c.key === sortKey)) {
    rows.sort((a, b) => {
      const va = a.cells[sortKey], vb = b.cells[sortKey];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true }) * dir;
    });
  }
  return { ...table, columns, rows };
}

/** Lays out a StudyTable inside `frame` (paper mm), breaking into side-by-side column blocks when rows exceed height. */
export function tableOps(table: StudyTable, frame: Rect, style: DrawStyle, look: Look): Op[] {
  const [fx, fy, fw, fh] = frame;
  const cols = table.columns;
  if (!cols.length) return [];
  const headH = 6.5, gapCol = 6;
  const hasPreview = cols.some(c => c.kind === 'preview');
  const rowH = hasPreview ? 16 : 6;
  const headSize = 2.6, bodySize = 2.3;
  const colW = (c: StudyTable['columns'][number]) => {
    if (c.kind === 'preview') return 18;
    let w = textWidth(c.title, headSize, true) + 4;
    for (const r of table.rows) w = Math.max(w, textWidth(formatCell(c, r.cells[c.key]), bodySize) + 4);
    return Math.min(48, Math.max(12, w));
  };
  const widths = cols.map(colW);
  const blockW = widths.reduce((a, b) => a + b, 0);
  const maxRowsPerBlock = Math.max(1, Math.floor((fh - headH) / rowH));
  const ops: Op[] = [{ t: 'fill', cmds: rectCmds(frame), colour: '#ffffff' }];
  const rule = (x0: number, y: number, x1: number, width: number, colour: string): Op => ({
    t: 'stroke', cmds: [['M', x0, y], ['L', x1, y]], width, colour,
  });

  const blocks = Math.max(1, Math.ceil(table.rows.length / maxRowsPerBlock));
  for (let b = 0; b < blocks; b++) {
    const bx = fx + b * (blockW + gapCol);
    if (bx + 10 > fx + fw && b > 0) break;
    const topY = fy + fh;
    const yHeadBot = topY - headH;
    ops.push(rule(bx, topY, bx + blockW, 0.3, '#161617'));
    ops.push(rule(bx, yHeadBot, bx + blockW, 0.25, '#161617'));
    let cx = bx;
    cols.forEach((c, ci) => {
      ops.push({ t: 'text', at: [cx + 1.5, yHeadBot + 2.1], text: c.title, size: headSize, bold: true, colour: '#161617' });
      cx += widths[ci]!;
    });

    const slice = table.rows.slice(b * maxRowsPerBlock, (b + 1) * maxRowsPerBlock);
    slice.forEach((r, ri) => {
      const yTop = yHeadBot - ri * rowH;
      const yBot = yTop - rowH;
      ops.push(rule(bx, yBot, bx + blockW, 0.12, '#c8c8cc'));
      let rx = bx;
      cols.forEach((c, ci) => {
        const w = widths[ci]!;
        if (c.kind === 'preview' && r.preview?.length) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const it of r.preview) if (it.t === 'line') for (const p of it.pieces) {
            x0 = Math.min(x0, p.a[0], p.b[0]); y0 = Math.min(y0, p.a[1], p.b[1]);
            x1 = Math.max(x1, p.a[0], p.b[0]); y1 = Math.max(y1, p.a[1], p.b[1]);
          }
          if (Number.isFinite(x0)) {
            const pad = 1.6, tw = Math.max(1, x1 - x0), th = Math.max(1, y1 - y0);
            const scale = Math.max(tw / (w - 2 * pad), th / (rowH - 2 * pad));
            const cellRect: Rect = [rx + pad, yBot + pad, w - 2 * pad, rowH - 2 * pad];
            const sh = prepare(r.preview, { ...look, scale });
            ops.push(...planOps([sh], style, scale, [(x0 + x1) / 2, (y0 + y1) / 2], [rx + w / 2, yBot + rowH / 2], cellRect));
          }
        } else {
          const text = formatCell(c, r.cells[c.key]);
          if (text) ops.push({ t: 'text', at: [rx + 1.5, yBot + (rowH - bodySize) / 2 + 0.3], text, size: bodySize, colour: '#161617' });
        }
        rx += w;
      });
    });
  }
  return ops;
}
