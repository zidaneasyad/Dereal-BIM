/** Small plan thumbnails kept in the browser for the home page, made with draw/svg.ts on save. */
import { createStore as idbStore, del, entries, get, set } from 'idb-keyval';
import type { Box, DeriveApi, HatchRecord, Id, LayerRecord, MaterialRecord, ModuleHost, PlanItem, Store } from '../contracts';
import { sortedStories } from '../core/stories';
import { createSvg } from '../draw/svg';
import { styles } from '../library/start';

const db = idbStore('bim-studio-thumbs', 'thumbs');
const RATIO = 1.6;

/** Renders the ground-floor plan as an SVG string, or null when the project has no elements. */
export function makeThumbSvg(store: Store, derive: DeriveApi, host: ModuleHost): string | null {
  const els = [...store.project.records.values()].filter((r) => 'shape' in r);
  if (!els.length) return null;
  const stories = sortedStories(store);
  const byStory = (sid: Id) => els.filter((e) => {
    if (e.story !== sid) return false;
    const lid = e.layer ?? host.modules.get(e.k)?.defaultLayer;
    return !(lid && (store.get(lid) as LayerRecord | undefined)?.hidden);
  });
  const chosen = stories.filter((s) => s.level >= 0).concat(stories.filter((s) => s.level < 0)).find((s) => byStory(s.id).length) ?? stories[0];
  if (!chosen) return null;
  const list = byStory(chosen.id);
  if (!list.length) return null;

  const items = new Map<Id, readonly PlanItem[]>();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of list) {
    const d = derive.of(e.id);
    if (!d) continue;
    const flat = d.plans.flatMap((p) => p.items);
    if (flat.length) items.set(e.id, flat);
    const b = d.placed.box;
    if (b.every(Number.isFinite)) {
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]);
      x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
  }
  if (!items.size || !Number.isFinite(x0)) return null;

  const rawW = Math.max(x1 - x0, 1000), rawH = Math.max(y1 - y0, 1000);
  const pad = Math.max(rawW, rawH) * 0.14;
  let w = rawW + pad * 2, h = rawH + pad * 2;
  if (w / h > RATIO) h = w / RATIO; else w = h * RATIO;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const box: Box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];

  const hatchOf = (mat: Id) => {
    const id = (store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
    return { id, record: id.startsWith('h-') ? store.get(id) as HatchRecord | undefined : undefined };
  };
  return createSvg(hatchOf).picture(items, box, styles[0]!, { scale: 100, ids: false, widthPx: 320 });
}

export async function saveThumb(path: string, svg: string | null): Promise<void> {
  try {
    if (svg) await set(path, svg, db);
    else await del(path, db);
  } catch { /* browser storage unavailable */ }
}

export async function moveThumb(oldPath: string, newPath: string): Promise<void> {
  try {
    const svg = await get<string>(oldPath, db);
    if (svg) { await set(newPath, svg, db); await del(oldPath, db); }
  } catch { /* browser storage unavailable */ }
}

export async function loadThumbs(): Promise<ReadonlyMap<string, string>> {
  try {
    const all = await entries<string, string>(db);
    return new Map(all);
  } catch { return new Map(); }
}
