/** Pure smart layout placement, view deduplication, alignment, and hit-testing on paper sheets. */
import type { App } from '../app-types';
import type { Id, Mm, ModuleHost, Orbit, PlacedView, Pt, SheetRecord, Store, StoryRecord, ViewName, ViewRecord } from '../contracts';
import { allLooks } from '../core/looks';
import { drawingArea, type Rect } from './paper';
import { extent, isFlat, scaleOf } from './view';

export const USUAL_SCALES = [20, 50, 100, 200, 500] as const;

export interface ViewSnapshot {
  readonly view: ViewName;
  readonly story: Id;
  readonly section?: Id;
  readonly combo: Id;
  readonly style: Id;
  readonly scale: number;
  readonly centre: Pt;
  readonly mmPerPixel: number;
  readonly orbit?: Orbit;
  readonly stories3d?: 'all' | 'up-to';
  readonly showAbove?: boolean;
}

export interface Placement {
  readonly at: Pt;
  readonly size: readonly [Mm, Mm];
  readonly scale: number;
  readonly shrunk: boolean;
  readonly centre: Pt;
  readonly note?: string;
}

const GAP = 8;
const CAPTION = 7;

const pad = ([x, y, w, h]: Rect): Rect => [x - GAP / 2, y - CAPTION - GAP / 2, w + GAP, h + CAPTION + GAP];
const overlaps = (a: Rect, b: Rect): boolean =>
  a[0] < b[0] + b[2] - 0.1 && a[0] + a[2] > b[0] + 0.1 && a[1] < b[1] + b[3] - 0.1 && a[1] + a[3] > b[1] + 0.1;
const contains = (outer: Rect, inner: Rect): boolean =>
  inner[0] >= outer[0] - 0.1 && inner[1] >= outer[1] - 0.1
  && inner[0] + inner[2] <= outer[0] + outer[2] + 0.1
  && inner[1] + inner[3] <= outer[1] + outer[3] + 0.1;

/** All maximal empty axis-aligned rectangles inside `area` that avoid `obstacles`. */
export function freeRects(area: Rect, obstacles: readonly Rect[]): Rect[] {
  let rects: Rect[] = [area];
  for (const ob of obstacles) {
    const next: Rect[] = [];
    for (const r of rects) {
      if (!overlaps(r, ob)) { next.push(r); continue; }
      const [rx, ry, rw, rh] = r, [ox, oy, ow, oh] = ob;
      if (ox > rx + 1) next.push([rx, ry, ox - rx, rh]);
      if (ox + ow < rx + rw - 1) next.push([ox + ow, ry, rx + rw - (ox + ow), rh]);
      if (oy > ry + 1) next.push([rx, ry, rw, oy - ry]);
      if (oy + oh < ry + rh - 1) next.push([rx, oy + oh, rw, ry + rh - (oy + oh)]);
    }
    // Remove rectangles contained inside another free rectangle.
    rects = next.filter((a, i) => a[2] >= 12 && a[3] >= 12 && !next.some((b, j) => i !== j && contains(b, a)));
  }
  return rects.sort((a, b) => b[2] * b[3] - a[2] * a[3]);
}

/** Picks the best free rectangle for a desired width and height (top-left preference when several fit; largest otherwise). */
export function bestFreeRect(area: Rect, taken: readonly Rect[], wantW = 0, wantH = 0): Rect {
  const free = freeRects(area, taken.map(pad));
  if (!free.length) return area;
  if (wantW > 0 && wantH > 0) {
    const fits = free.filter((r) => r[2] >= wantW - 0.5 && r[3] >= wantH - 0.5);
    if (fits.length) {
      // Prefer top-left on the sheet (highest y, lowest x), breaking ties by larger area.
      fits.sort((a, b) => (b[1] + b[3]) - (a[1] + a[3]) || a[0] - b[0] || b[2] * b[3] - a[2] * a[3]);
      return fits[0]!;
    }
  }
  return free[0]!;
}

/** Ideal paper size for a view at a given scale. */
function idealSize(app: App, v: ViewRecord, scale: number, area: Rect): { readonly w: Mm; readonly h: Mm; readonly centre: Pt } {
  const e = extent(app, v, scale);
  const flat = isFlat(v);
  if (!e.w || !e.h) {
    return { w: Math.min(area[2], flat ? 120 : Math.round(area[2] * 0.45)), h: Math.min(area[3], flat ? 90 : Math.round(area[3] * 0.45)), centre: e.centre };
  }
  const margin = v.crop ? 0 : 10;
  return {
    w: Math.max(30, Math.round(e.w / scale + margin)),
    h: Math.max(30, Math.round(e.h / scale + margin)),
    centre: e.centre,
  };
}

/** Places one view in the largest free space inside margins & clear of the title block and other views. */
export function placeSmart(app: App, sheet: SheetRecord, v: ViewRecord, extraTaken: readonly Rect[] = []): Placement {
  const area = drawingArea(sheet);
  const taken: Rect[] = [...sheet.placed.map((p): Rect => [p.at[0], p.at[1], p.size[0], p.size[1]]), ...extraTaken];
  const free = freeRects(area, taken.map(pad));
  const candidates = free.length ? free : [area];
  const flat = isFlat(v);
  const scales: number[] = [v.scale, ...USUAL_SCALES.filter((s) => s > v.scale)];

  let chosenScale = v.scale;
  let chosenRect = candidates[0]!;
  let size: [Mm, Mm] = [Math.min(chosenRect[2], 120), Math.min(chosenRect[3], 90)];
  let centre = v.centre;
  let matched = false;

  for (const s of scales) {
    const need = idealSize(app, v, s, area);
    const maxW = flat ? need.w : Math.min(need.w, Math.round(area[2] * 0.48));
    const maxH = flat ? need.h : Math.min(need.h, Math.round(area[3] * 0.48));
    const wantW = flat ? need.w : Math.max(40, Math.min(need.w, maxW));
    const wantH = flat ? need.h : Math.max(35, Math.min(need.h, maxH));
    const fit = candidates
      .filter((r) => r[2] >= wantW - 0.5 && r[3] >= wantH - 0.5)
      .sort((a, b) => (b[1] + b[3]) - (a[1] + a[3]) || a[0] - b[0] || b[2] * b[3] - a[2] * a[3])[0];
    if (fit) {
      chosenScale = s;
      chosenRect = fit;
      size = [Math.min(fit[2], wantW), Math.min(fit[3], wantH)];
      centre = need.centre;
      matched = true;
      break;
    }
  }

  if (!matched) {
    chosenScale = scales.at(-1)!;
    chosenRect = candidates[0]!;
    const need = idealSize(app, v, chosenScale, area);
    size = [Math.max(24, Math.round(Math.min(chosenRect[2], need.w))), Math.max(24, Math.round(Math.min(chosenRect[3], need.h)))];
    centre = need.centre;
  }

  // Centre on an empty sheet; align top-left inside a shared free rect so additional views line up cleanly.
  const empty = taken.length === 0;
  const x = empty ? chosenRect[0] + (chosenRect[2] - size[0]) / 2 : chosenRect[0] + (chosenRect[2] - size[0]) / 2;
  const y = empty ? chosenRect[1] + (chosenRect[3] - size[1]) / 2 : chosenRect[1] + chosenRect[3] - size[1];
  const at: Pt = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  const shrunk = chosenScale !== v.scale;
  return {
    at,
    size,
    scale: chosenScale,
    shrunk,
    centre,
    ...(shrunk && { note: `Placed at 1:${chosenScale} so it fits on ${sheet.paper}.` }),
  };
}

/** Places several views at once in tidy non-overlapping rows inside the available space. */
export function placeManySmart(app: App, sheet: SheetRecord, views: readonly ViewRecord[]): readonly Placement[] {
  if (views.length <= 1) return views.map((v) => placeSmart(app, sheet, v));
  const area = drawingArea(sheet);
  const taken: Rect[] = sheet.placed.map((p): Rect => [p.at[0], p.at[1], p.size[0], p.size[1]]);
  const host = bestFreeRect(area, taken);
  const n = views.length;
  const cols = Math.min(n, Math.ceil(Math.sqrt(n * (host[2] / Math.max(1, host[3])))));
  const rows = Math.ceil(n / cols);
  const cellW = Math.max(24, (host[2] - GAP * (cols - 1)) / cols);
  const cellH = Math.max(24, (host[3] - (GAP + CAPTION) * (rows - 1)) / rows);

  return views.map((v, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const cx = host[0] + col * (cellW + GAP);
    const cy = host[1] + host[3] - (row + 1) * cellH - row * (GAP + CAPTION);
    const scales: number[] = [v.scale, ...USUAL_SCALES.filter((s) => s > v.scale)];
    let chosenScale = scales.at(-1)!;
    let size: [Mm, Mm] = [Math.round(cellW), Math.round(cellH)];
    let centre = v.centre;
    for (const s of scales) {
      const need = idealSize(app, v, s, area);
      if (need.w <= cellW + 0.5 && need.h <= cellH + 0.5) {
        chosenScale = s;
        size = [Math.min(Math.round(cellW), need.w), Math.min(Math.round(cellH), need.h)];
        centre = need.centre;
        break;
      }
      if (s === scales.at(-1)) {
        size = [Math.max(24, Math.round(Math.min(cellW, need.w))), Math.max(24, Math.round(Math.min(cellH, need.h)))];
        centre = need.centre;
      }
    }
    const at: Pt = [
      Math.round((cx + (cellW - size[0]) / 2) * 10) / 10,
      Math.round((cy + (cellH - size[1]) / 2) * 10) / 10,
    ];
    const shrunk = chosenScale !== v.scale;
    return {
      at,
      size,
      scale: chosenScale,
      shrunk,
      centre,
      ...(shrunk && { note: `Placed at 1:${chosenScale} so it fits on ${sheet.paper}.` }),
    };
  });
}

const sameOrbit = (a?: Orbit, b?: Orbit) => (!a && !b) || (!!a && !!b && Math.abs(a.around - b.around) < 1 && Math.abs(a.up - b.up) < 1);

/** Reuses an existing saved view when it already captures the same view, storey/section, scale, layers, style and camera. */
export function findMatchingView(store: Store, s: ViewSnapshot): ViewRecord | null {
  for (const r of store.project.records.values()) {
    if (r.k !== 'view' || 'shape' in r) continue;
    const v = r as ViewRecord;
    if (v.view !== s.view || v.story !== s.story || (v.section ?? undefined) !== (s.section ?? undefined)) continue;
    if (v.scale !== s.scale || v.style !== s.style) continue;
    if (s.combo && v.combo !== s.combo) continue;
    if ((v.stories3d ?? 'all') !== (s.stories3d ?? 'all')) continue;
    if ((v.showAbove !== false) !== (s.showAbove !== false)) continue;
    if (!isFlat(v) && !sameOrbit(v.orbit, s.orbit)) continue;
    return v;
  }
  return null;
}

/** Clear, architectural name for an automatically saved view, such as "Lantai 1, 1:100". */
export function autoViewName(store: Store, host: ModuleHost, s: Pick<ViewSnapshot, 'view' | 'story' | 'section' | 'scale'>): string {
  if (s.view === 'section' && s.section) {
    const title = allLooks(store, host).find((l) => l.id === s.section)?.looks.title ?? 'Section';
    return `${title}, 1:${s.scale}`;
  }
  if (s.view === 'plan') {
    const story = (store.get(s.story) as StoryRecord | undefined)?.name ?? 'Plan';
    return `${story}, 1:${s.scale}`;
  }
  return s.view === '3d' ? '3D' : 'Isometric';
}

/** Next free sheet number matching the project's numbering ("A-101", "A-102", ...). */
export function nextSheetNumber(list: readonly SheetRecord[]): string {
  const used = list.map((s) => s.number);
  const m = /^(.*?)(\d+)$/.exec(used.at(-1) ?? 'A-100') ?? ['', 'A-', '100'];
  let n = Number(m[2]), t: string;
  do t = m[1] + String(++n).padStart(m[2]!.length, '0'); while (used.includes(t));
  return t;
}

/** Topmost placed view under a paper point. */
export function placedAt(sheet: SheetRecord, pt: Pt): PlacedView | null {
  return sheet.placed.findLast((p) => pt[0] >= p.at[0] && pt[1] >= p.at[1] && pt[0] <= p.at[0] + p.size[0] && pt[1] <= p.at[1] + p.size[1]) ?? null;
}

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/** Aligns one placed view inside the sheet's drawing area. */
export function alignPlaced(sheet: SheetRecord, key: string, edge: AlignEdge): Pt | null {
  const p = sheet.placed.find((x) => x.key === key);
  if (!p) return null;
  const [ax, ay, aw, ah] = drawingArea(sheet);
  const [w, h] = p.size;
  let [x, y] = p.at;
  if (edge === 'left') x = ax;
  else if (edge === 'center') x = ax + (aw - w) / 2;
  else if (edge === 'right') x = ax + aw - w;
  else if (edge === 'bottom') y = ay;
  else if (edge === 'middle') y = ay + (ah - h) / 2;
  else if (edge === 'top') y = ay + ah - h;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

/** Fits a placed view's frame snugly around its drawing at its current scale, staying inside the drawing area. */
export function fitPlaced(app: App, sheet: SheetRecord, p: PlacedView, v: ViewRecord): { readonly at: Pt; readonly size: readonly [Mm, Mm]; readonly centre: Pt } {
  const [ax, ay, aw, ah] = drawingArea(sheet);
  const sc = scaleOf(app, p);
  const need = idealSize(app, v, sc, [ax, ay, aw, ah]);
  const w = Math.max(24, Math.min(aw, need.w));
  const h = Math.max(24, Math.min(ah, need.h));
  const midX = p.at[0] + p.size[0] / 2, midY = p.at[1] + p.size[1] / 2;
  const x = Math.max(ax, Math.min(ax + aw - w, midX - w / 2));
  const y = Math.max(ay, Math.min(ay + ah - h, midY - h / 2));
  return { at: [Math.round(x * 10) / 10, Math.round(y * 10) / 10], size: [Math.round(w), Math.round(h)], centre: need.centre };
}
