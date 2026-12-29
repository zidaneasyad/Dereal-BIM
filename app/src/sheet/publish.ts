/** Sheets to PDF, one page each. 3D views are pictures of 200 dpi. */
import type { App } from '../app-types';
import type { Id, Project, PublisherRecord, SheetRecord, ViewRecord } from '../contracts';
import { paperSize, type Op } from './paper';
import { pdf, type Page } from './pdf';
import { centreOf, centreZOf, isFlat, scaleOf, sheetOps, shot } from './view';

/** The grey with the same lightness. */
export const grey = (colour: string): string => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16)) as [number, number, number];
  return '#' + Math.round(0.299 * r + 0.587 * g + 0.114 * b).toString(16).padStart(2, '0').repeat(3);
};
export const greyOps = (ops: readonly Op[]): Op[] => ops.map(op =>
  op.t === 'clip' ? { ...op, ops: greyOps(op.ops) } : op.t === 'image' ? op : { ...op, colour: grey(op.colour) });

async function greyPicture(jpeg: Blob, [w, h]: readonly [number, number]): Promise<Blob> {
  const canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d', { willReadFrequently: true })!;
  const bitmap = await createImageBitmap(jpeg);
  g.drawImage(bitmap, 0, 0);
  bitmap.close();
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
  g.putImageData(img, 0, 0);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
}

export async function publish(app: App, sheetIds: readonly Id[], colour: PublisherRecord['colour'] = 'style'): Promise<Blob> {
  const pages: Page[] = [];
  for (const id of sheetIds) {
    const sheet = app.store.get(id) as SheetRecord | undefined;
    if (!sheet) continue;
    const pictures = new Map<string, Op>();
    for (const p of sheet.placed) {
      const v = app.store.get(p.view) as ViewRecord | undefined;
      if (!v || isFlat(v)) continue;
      const k = Math.min(200 / 25.4, 6000 / Math.max(...p.size)), px = [Math.round(p.size[0] * k), Math.round(p.size[1] * k)] as const;
      let jpeg = await shot(app, v, centreOf(app, p, v), scaleOf(app, p), p.size, px, centreZOf(app, p, v));
      if (colour === 'grey') jpeg = await greyPicture(jpeg, px);
      pictures.set(p.key, { t: 'image', at: p.at, size: p.size, px, jpeg: new Uint8Array(await jpeg.arrayBuffer()) });
    }
    const ops = sheetOps(app, sheet, p => pictures.get(p.key) ?? null);
    pages.push({ size: paperSize(sheet), ops: colour === 'grey' ? greyOps(ops) : ops });
  }
  return pdf(pages);
}

/** The pattern filled in and made safe for a file. sheet: only when the file holds one sheet. */
export function fileName(pattern: string, project: Project, sheet: SheetRecord | null, now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const words: Record<string, string> = {
    project: project.header.name, number: sheet?.number ?? '', name: sheet?.name ?? '',
    date: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
  };
  const name = pattern.replace(/\{(project|number|name|date)\}/g, (_, k: string) => words[k]!)
    .replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
  return `${name || 'Layouts'}.pdf`;
}

export function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** The sheets of a set, in the order of the View Map. */
export const sheetsOf = (set: Pick<PublisherRecord, 'sheets'>, all: readonly SheetRecord[]): SheetRecord[] =>
  [...all].sort((a, b) => a.order - b.order).filter(s => set.sheets === 'all' || set.sheets.includes(s.id));

export async function publishSet(app: App, set: Omit<PublisherRecord, 'k' | 'id'>): Promise<void> {
  const sheets = sheetsOf(set, [...app.store.project.records.values()].filter((r): r is SheetRecord => r.k === 'sheet'));
  if (!sheets.length) return;
  const files = set.files === 'each' ? sheets.map(s => [s]) : [sheets], used = new Set<string>();
  for (const list of files) {
    let name = fileName(set.fileName, app.store.project, list.length === 1 ? list[0]! : null);
    for (let n = 2, plain = name; used.has(name); n++) name = plain.replace(/\.pdf$/, ` ${n}.pdf`);
    used.add(name);
    download(await publish(app, list.map(s => s.id), set.colour), name);
    // A short breath, or the browser drops some of several downloads.
    if (files.length > 1) await new Promise(done => setTimeout(done, 400));
  }
}
