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

const GAP = 10;
const CAPTION = 7;
const BOTTOM_PAD = 3;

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

/** Ideal paper size for a flat or isometric view at a given scale. */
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

/** Paper size and internal framing scale for a 3D perspective view (no true architectural scale). */
function size3d(app: App, v: ViewRecord, maxW: Mm, maxH: Mm): { readonly w: Mm; readonly h: Mm; readonly scale: number; readonly centre: Pt } {
  const e = extent(app, v, v.scale);
  const ar = e.w > 0 && e.h > 0 ? Math.max(0.55, Math.min(2.2, e.w / e.h)) : 4 / 3;
  let w = maxW, h = w / ar;
  if (h > maxH) { h = maxH; w = h * ar; }
  w = Math.max(24, Math.min(Math.floor(maxW), Math.round(w)));
  h = Math.max(24, Math.min(Math.floor(maxH), Math.round(h)));
  const scale = e.w > 0 && e.h > 0
    ? Math.max(1, Math.round(Math.max(e.w / Math.max(10, w - 6), e.h / Math.max(10, h - 6))))
    : v.scale;
  return { w, h, scale, centre: e.centre };
}

/** Places one view in the largest free space inside margins & clear of the title block and other views. */
export function placeSmart(app: App, sheet: SheetRecord, v: ViewRecord, extraTaken: readonly Rect[] = []): Placement {
  const rawArea = drawingArea(sheet);
  const area: Rect = [rawArea[0], rawArea[1] + BOTTOM_PAD, rawArea[2], Math.max(24, rawArea[3] - BOTTOM_PAD)];
  const taken: Rect[] = [...sheet.placed.map((p): Rect => [p.at[0], p.at[1], p.size[0], p.size[1]]), ...extraTaken];
  const free = freeRects(area, taken.map(pad));
  const candidates = free.length ? free : [area];
  const empty = taken.length === 0;

  if (v.view === '3d') {
    const share = empty ? 0.6 : 0.48;
    const capW = Math.round(area[2] * share), capH = Math.round(area[3] * share);
    const ideal = size3d(app, v, capW, capH);
    const fit = candidates
      .filter((r) => r[2] >= ideal.w - 0.5 && r[3] >= ideal.h - 0.5)
      .sort((a, b) => (b[1] + b[3]) - (a[1] + a[3]) || a[0] - b[0] || b[2] * b[3] - a[2] * a[3])[0];
    const rect = fit ?? candidates[0]!;
    const box = fit ? ideal : size3d(app, v, Math.min(rect[2], capW), Math.min(rect[3], capH));
    const x = rect[0] + (rect[2] - box.w) / 2;
    const y = empty ? rect[1] + (rect[3] - box.h) / 2 : rect[1] + rect[3] - box.h;
    return {
      at: [Math.round(x * 10) / 10, Math.round(y * 10) / 10],
      size: [box.w, box.h],
      scale: box.scale,
      shrunk: false,
      centre: box.centre,
    };
  }

  const scales: number[] = [v.scale, ...USUAL_SCALES.filter((s) => s > v.scale)];

  let chosenScale = v.scale;
  let chosenRect = candidates[0]!;
  let size: [Mm, Mm] = [Math.min(chosenRect[2], 120), Math.min(chosenRect[3], 90)];
  let centre = v.centre;
  let matched = false;

  for (const s of scales) {
    const need = idealSize(app, v, s, area);
    const fit = candidates
      .filter((r) => r[2] >= need.w - 0.5 && r[3] >= need.h - 0.5)
      .sort((a, b) => (b[1] + b[3]) - (a[1] + a[3]) || a[0] - b[0] || b[2] * b[3] - a[2] * a[3])[0];
    if (fit) {
      chosenScale = s;
      chosenRect = fit;
      size = [Math.min(fit[2], need.w), Math.min(fit[3], need.h)];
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

  const x = chosenRect[0] + (chosenRect[2] - size[0]) / 2;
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

interface PackEntry {
  readonly v: ViewRecord;
  readonly reqScale: number;
}

/** Splits n items into `rows` balanced row counts (both top-heavy and bottom-heavy when uneven). */
function rowSplits(n: number, rows: number): number[][] {
  if (rows === 1) return [[n]];
  if (rows >= n) return [Array.from({ length: n }, () => 1)];
  const base = Math.floor(n / rows), rem = n % rows;
  const topHeavy = Array.from({ length: rows }, (_, i) => base + (i < rem ? 1 : 0));
  if (rem === 0) return [topHeavy];
  const bottomHeavy = Array.from({ length: rows }, (_, i) => base + (i >= rows - rem ? 1 : 0));
  return [topHeavy, bottomHeavy];
}

/** Fits one entry into a cell of [cellW, cellH] mm. */
function fitInCell(app: App, sheet: SheetRecord, entry: PackEntry, cellW: Mm, cellH: Mm, area: Rect): Placement {
  const { v, reqScale } = entry;
  if (v.view === '3d') {
    const capW = Math.min(cellW, Math.round(area[2] * 0.52));
    const capH = Math.min(cellH, Math.round(area[3] * 0.54));
    const box = size3d(app, v, Math.max(24, capW), Math.max(24, capH));
    return { at: [0, 0], size: [box.w, box.h], scale: box.scale, shrunk: false, centre: box.centre };
  }
  const scales: number[] = [reqScale, ...USUAL_SCALES.filter((s) => s > reqScale)];
  let chosenScale = scales.at(-1)!;
  let size: [Mm, Mm] = [Math.max(24, Math.round(cellW)), Math.max(24, Math.round(cellH))];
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
  const shrunk = chosenScale !== reqScale;
  return {
    at: [0, 0],
    size,
    scale: chosenScale,
    shrunk,
    centre,
    ...(shrunk && { note: `Placed at 1:${chosenScale} so it fits on ${sheet.paper}.` }),
  };
}

/** Packs entries into tidy non-overlapping rows inside `host`, choosing the row split with least shrinkage and best proportions. */
function packIntoRect(app: App, sheet: SheetRecord, host: Rect, entries: readonly PackEntry[], area: Rect): {
  readonly placements: Placement[];
  readonly shrinkCount: number;
  readonly shrinkRatio: number;
  readonly drawnArea: number;
} {
  const n = entries.length;
  const maxRows = Math.min(n, 4);
  // Natural sizes at requested scale for proportional row/column budgeting.
  const nat = entries.map((e) => e.v.view === '3d'
    ? size3d(app, e.v, Math.round(area[2] * 0.45), Math.round(area[3] * 0.45))
    : idealSize(app, e.v, e.reqScale, area));

  let best: { placements: Placement[]; shrinkCount: number; shrinkRatio: number; drawnArea: number } | null = null;

  for (let rCount = 1; rCount <= maxRows; rCount++) {
    for (const counts of rowSplits(n, rCount)) {
      const rows: number[][] = [];
      let cursor = 0;
      for (const c of counts) { rows.push(Array.from({ length: c }, (_, i) => cursor + i)); cursor += c; }

      const availH = Math.max(24 * rCount, host[3] - (GAP + CAPTION) * (rCount - 1));
      const rowNatH = rows.map((row) => Math.max(...row.map((i) => nat[i]!.h)));
      const sumNatH = rowNatH.reduce((a, b) => a + b, 0) || 1;
      const rowBudgetsH = rowNatH.map((h) => Math.max(28, availH * (h / sumNatH)));
      // Clamp total row budgets to availH.
      const totalBH = rowBudgetsH.reduce((a, b) => a + b, 0);
      const scaleH = totalBH > availH ? availH / totalBH : 1;

      const placedByIdx: Placement[] = new Array(n);
      const rowHeights: number[] = [];
      const rowWidths: number[] = [];

      rows.forEach((row, r) => {
        const cellH = Math.max(24, rowBudgetsH[r]! * scaleH);
        const availW = Math.max(24 * row.length, host[2] - GAP * (row.length - 1));
        const sumNatW = row.reduce((a, i) => a + nat[i]!.w, 0) || 1;
        const budgetsW = row.map((i) => Math.max(28, availW * (nat[i]!.w / sumNatW)));
        const totalBW = budgetsW.reduce((a, b) => a + b, 0);
        const scaleW = totalBW > availW ? availW / totalBW : 1;

        let rw = 0, rh = 0;
        row.forEach((idx, c) => {
          const cellW = Math.max(24, budgetsW[c]! * scaleW);
          const pl = fitInCell(app, sheet, entries[idx]!, cellW, cellH, area);
          placedByIdx[idx] = pl;
          rw += pl.size[0] + (c > 0 ? GAP : 0);
          rh = Math.max(rh, pl.size[1]);
        });
        rowWidths.push(rw);
        rowHeights.push(rh);
      });

      // Lay out rows vertically centered inside host, each row horizontally centered and bottom-aligned.
      const totalUsedH = rowHeights.reduce((a, b) => a + b, 0) + (GAP + CAPTION) * (rCount - 1);
      let topY = host[1] + host[3] - Math.max(0, (host[3] - totalUsedH) / 2);
      rows.forEach((row, r) => {
        const rh = rowHeights[r]!, rw = rowWidths[r]!;
        const rowY = Math.max(host[1], topY - rh);
        let x = host[0] + Math.max(0, (host[2] - rw) / 2);
        for (const idx of row) {
          const pl = placedByIdx[idx]!;
          placedByIdx[idx] = {
            ...pl,
            at: [Math.round(x * 10) / 10, Math.round(rowY * 10) / 10],
          };
          x += pl.size[0] + GAP;
        }
        topY = rowY - (GAP + CAPTION);
      });

      const shrinkCount = placedByIdx.filter((p) => p.shrunk).length;
      const shrinkRatio = placedByIdx.reduce((acc, p, i) => acc + (entries[i]!.v.view === '3d' ? 0 : p.scale / entries[i]!.reqScale - 1), 0);
      const drawnArea = placedByIdx.reduce((acc, p) => acc + p.size[0] * p.size[1], 0);
      const better = !best
        || shrinkCount < best.shrinkCount
        || (shrinkCount === best.shrinkCount && shrinkRatio < best.shrinkRatio - 0.01)
        || (shrinkCount === best.shrinkCount && Math.abs(shrinkRatio - best.shrinkRatio) <= 0.01 && drawnArea > best.drawnArea);
      if (better) best = { placements: placedByIdx, shrinkCount, shrinkRatio, drawnArea };
    }
  }
  return best!;
}

/** Places several views at once in tidy non-overlapping rows inside the available space. */
export function placeManySmart(app: App, sheet: SheetRecord, views: readonly ViewRecord[]): readonly Placement[] {
  if (views.length <= 1) return views.map((v) => placeSmart(app, sheet, v));
  const rawArea = drawingArea(sheet);
  const area: Rect = [rawArea[0], rawArea[1] + BOTTOM_PAD, rawArea[2], Math.max(24, rawArea[3] - BOTTOM_PAD)];
  const taken: Rect[] = sheet.placed.map((p): Rect => [p.at[0], p.at[1], p.size[0], p.size[1]]);
  const host = bestFreeRect(area, taken);
  return packIntoRect(app, sheet, host, views.map((v) => ({ v, reqScale: v.scale })), area).placements;
}

export interface ReflowMove {
  readonly key: string;
  readonly at: Pt;
  readonly size: readonly [Mm, Mm];
  readonly scale: number;
  readonly centre: Pt;
}

export interface SheetPlan {
  readonly moves: readonly ReflowMove[];
  readonly placed: readonly Placement[];
}

/** Plans placement of new views onto a sheet, reflowing auto-placed views into tidy rows while leaving hand-placed views untouched. */
export function planSheetLayout(app: App, sheet: SheetRecord, newViews: readonly ViewRecord[]): SheetPlan {
  if (!newViews.length) return { moves: [], placed: [] };
  const rawArea = drawingArea(sheet);
  const area: Rect = [rawArea[0], rawArea[1] + BOTTOM_PAD, rawArea[2], Math.max(24, rawArea[3] - BOTTOM_PAD)];
  const fixed = sheet.placed.filter((p) => !p.auto);
  const movable = sheet.placed.filter((p) => p.auto);

  if (!movable.length) {
    return {
      moves: [],
      placed: newViews.length === 1 ? [placeSmart(app, sheet, newViews[0]!)] : placeManySmart(app, sheet, newViews),
    };
  }

  const fixedRects: Rect[] = fixed.map((p) => [p.at[0], p.at[1], p.size[0], p.size[1]]);
  const host = bestFreeRect(area, fixedRects);

  const movableEntries: { p: PlacedView; entry: PackEntry }[] = [];
  for (const p of movable) {
    const v = app.store.get(p.view) as ViewRecord | undefined;
    if (!v || v.k !== 'view') continue;
    movableEntries.push({ p, entry: { v, reqScale: p.scale ?? v.scale } });
  }
  const allEntries: PackEntry[] = [
    ...movableEntries.map((m) => m.entry),
    ...newViews.map((v) => ({ v, reqScale: v.scale })),
  ];
  const packed = packIntoRect(app, sheet, host, allEntries, area);

  // If adding a single view without moving anything already fits well AND there are fixed views, keep existing positions.
  if (newViews.length === 1 && fixed.length > 0) {
    const direct = placeSmart(app, sheet, newViews[0]!);
    const v0 = newViews[0]!;
    const ideal3d = v0.view === '3d' ? size3d(app, v0, Math.round(area[2] * 0.45), Math.round(area[3] * 0.45)) : null;
    const directFitsWell = v0.view === '3d'
      ? direct.size[0] >= ideal3d!.w * 0.85 && direct.size[1] >= ideal3d!.h * 0.85
      : !direct.shrunk;
    if (directFitsWell) return { moves: [], placed: [direct] };
  }

  // Only reflow when packing does not leave the new view worse off than placing directly.
  if (newViews.length === 1) {
    const direct = placeSmart(app, sheet, newViews[0]!);
    const newPacked = packed.placements.at(-1)!;
    const directBetter = newViews[0]!.view !== '3d' && !direct.shrunk && newPacked.shrunk;
    if (directBetter) return { moves: [], placed: [direct] };
  }

  const moves: ReflowMove[] = movableEntries.map((m, i) => {
    const pl = packed.placements[i]!;
    return { key: m.p.key, at: pl.at, size: pl.size, scale: pl.scale, centre: pl.centre };
  });
  const placed = packed.placements.slice(movableEntries.length);
  return { moves, placed };
}

const sameOrbit = (a?: Orbit, b?: Orbit) => (!a && !b) || (!!a && !!b && Math.abs(a.around - b.around) < 1 && Math.abs(a.up - b.up) < 1);

/** Reuses an existing saved view when it already captures the same view, storey/section, scale, layers, style and camera. */
export function findMatchingView(store: Store, s: ViewSnapshot): ViewRecord | null {
  for (const r of store.project.records.values()) {
    if (r.k !== 'view' || 'shape' in r) continue;
    const v = r as ViewRecord;
    if (v.view !== s.view || v.story !== s.story || (v.section ?? undefined) !== (s.section ?? undefined)) continue;
    if (v.view !== '3d' && v.scale !== s.scale) continue;
    if (v.style !== s.style) continue;
    if (s.combo && v.combo !== s.combo) continue;
    if ((v.stories3d ?? 'all') !== (s.stories3d ?? 'all')) continue;
    if ((v.showAbove !== false) !== (s.showAbove !== false)) continue;
    if (!isFlat(v) && !sameOrbit(v.orbit, s.orbit)) continue;
    return v;
  }
  return null;
}

/** Clear, architectural name for a view without repeating its scale (e.g. "Denah Lantai 1", "Potongan A-A", "Perspektif 1"). */
export function autoViewName(store: Store, host: ModuleHost, s: Pick<ViewSnapshot, 'view' | 'story' | 'section' | 'scale'>): string {
  if (s.view === 'section' && s.section) {
    return allLooks(store, host).find((l) => l.id === s.section)?.looks.title ?? 'Potongan';
  }
  if (s.view === 'plan') {
    const story = (store.get(s.story) as StoryRecord | undefined)?.name ?? 'Lantai 1';
    return /^denah\b/i.test(story) ? story : `Denah ${story}`;
  }
  return s.view === '3d' ? 'Perspektif 1' : 'Isometrik 1';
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
  else if (edge === 'bottom') y = ay + BOTTOM_PAD;
  else if (edge === 'middle') y = ay + (ah - h) / 2;
  else if (edge === 'top') y = ay + ah - h;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

/** Fits a placed view's frame snugly around its drawing, staying inside the drawing area. */
export function fitPlaced(app: App, sheet: SheetRecord, p: PlacedView, v: ViewRecord): { readonly at: Pt; readonly size: readonly [Mm, Mm]; readonly centre: Pt; readonly scale?: number } {
  const [ax, rawAy, aw, rawAh] = drawingArea(sheet);
  const ay = rawAy + BOTTOM_PAD, ah = Math.max(24, rawAh - BOTTOM_PAD);
  const midX = p.at[0] + p.size[0] / 2, midY = p.at[1] + p.size[1] / 2;
  if (v.view === '3d') {
    const box = size3d(app, v, Math.min(aw, Math.max(p.size[0], Math.round(aw * 0.48))), Math.min(ah, Math.max(p.size[1], Math.round(ah * 0.48))));
    const x = Math.max(ax, Math.min(ax + aw - box.w, midX - box.w / 2));
    const y = Math.max(ay, Math.min(ay + ah - box.h, midY - box.h / 2));
    return { at: [Math.round(x * 10) / 10, Math.round(y * 10) / 10], size: [box.w, box.h], centre: box.centre, scale: box.scale };
  }
  const sc = scaleOf(app, p);
  const need = idealSize(app, v, sc, [ax, ay, aw, ah]);
  const w = Math.max(24, Math.min(aw, need.w));
  const h = Math.max(24, Math.min(ah, need.h));
  const x = Math.max(ax, Math.min(ax + aw - w, midX - w / 2));
  const y = Math.max(ay, Math.min(ay + ah - h, midY - h / 2));
  return { at: [Math.round(x * 10) / 10, Math.round(y * 10) / 10], size: [Math.round(w), Math.round(h)], centre: need.centre };
}
