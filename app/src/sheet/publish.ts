/** Sheets to one PDF, one page each. 3D views are pictures of 200 dpi. */
import type { App } from '../app-types';
import type { Id, SheetRecord, ViewRecord } from '../contracts';
import { paperSize, type Op } from './paper';
import { pdf, type Page } from './pdf';
import { centreOf, scaleOf, sheetOps, shot } from './view';

export async function publish(app: App, sheetIds: readonly Id[]): Promise<Blob> {
  const pages: Page[] = [];
  for (const id of sheetIds) {
    const sheet = app.store.get(id) as SheetRecord | undefined;
    if (!sheet) continue;
    const pictures = new Map<string, Op>();
    for (const p of sheet.placed) {
      const v = app.store.get(p.view) as ViewRecord | undefined;
      if (!v || v.view === 'plan') continue;
      const k = Math.min(200 / 25.4, 6000 / Math.max(...p.size)), px = [Math.round(p.size[0] * k), Math.round(p.size[1] * k)] as const;
      const jpeg = await shot(app, v, centreOf(app, p, v), scaleOf(app, p), p.size, px);
      pictures.set(p.key, { t: 'image', at: p.at, size: p.size, px, jpeg: new Uint8Array(await jpeg.arrayBuffer()) });
    }
    pages.push({ size: paperSize(sheet), ops: sheetOps(app, sheet, p => pictures.get(p.key) ?? null) });
  }
  return pdf(pages);
}
