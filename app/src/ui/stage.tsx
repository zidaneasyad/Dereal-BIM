import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Box, Derived, Grip, Id, LayerRecord, MaterialRecord, ModelView, Orbit, Pt, SceneApi, SceneLook, TrackerField, ViewState } from '../contracts';
import { paperSize } from '../core/command/list';
import { band } from '../core/geo/band';
import { region } from '../core/geo/region';
import { outer } from '../core/group';
import { num } from '../core/num';
import type { RoomLabelHit } from '../core/section';
import { resolveTrace } from '../core/stories';
import { pieceAt } from '../core/edit/cut';
import { gripsAt } from '../core/tool/grip';
import { createCanvas, type Canvas } from '../draw/canvas';
import { masterHooks } from '../draw/hooks';
import { bands, sizes } from './docks';
import { compositeUi, context, isVersionError, library, measureUi, pictureUi, reportNewVersion, settings, sheet, toLayout } from './later';
import { begin, clearWay, extras } from './palette';
import { panelShown } from './panel';
import { Icon } from './icons';
import { activeTransfer, altMode, app, boxFrom, call, cutChosen, cutting, gear, human, inPlan, inSection, isOpen, layers, leave, live, masters, onMaster, onSheet, openSection, palette, registerFit, rev, run, say, sections, session, setting, sheets, show, showDeg, size, toolId, transferHover, lastTransferMode, transferMode, transferParts, viewName } from './state';
import { applyTo, drawWithPicked, itemOf, pickUp, previewTransfer, startTransfer, syringePreview, targetsForTransfer, transferChipInfo, focusWords, stop } from './tools';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ───────────── screen and ground

export type P3 = readonly [number, number, number];
const EYE = 1200;
const isFlatView = (v = session.view.value) => onSheet.value || v.name === 'plan' || v.name === 'section';

/** The point on the ground under a pixel. Null on the sky or horizon. */
const ground = (px: number, py: number, v = session.view.value): Pt | null => {
  if (isFlatView(v)) {
    const [w, h] = size.value;
    return [v.centre[0] + (px - w / 2) * v.mmPerPixel, v.centre[1] + (h / 2 - py) * v.mmPerPixel];
  }
  return space?.groundAt(v, px, py, size.value) ?? null;
};
export const pixel = (p: Pt): readonly [number, number] => {
  const v = session.view.value, [w, h] = size.value;
  return [w / 2 + (p[0] - v.centre[0]) / v.mmPerPixel, h / 2 - (p[1] - v.centre[1]) / v.mmPerPixel];
};
/** Millimetres per pixel, closest and farthest. Paper is small: a layout and a master go to a hair line, and never out of sight. */
const zoomRange = (): readonly [min: number, max: number] => onSheet.value || onMaster.value ? [0.02, 6] : isFlatView(session.view.value) ? [0.1, 3000] : [0.67, 6000];
/** How far away it may go: the model never gets smaller than a fifteenth of the window. */
function farthest(max: number): number {
  const v = session.view.value, [w, h] = size.value;
  if (onSheet.value || onMaster.value) return max;
  const b = inPlan.value || !inSection.value ? null : app.sections.now()?.box, side = inSection.value ? (b ? Math.max(b[2] - b[0], b[3] - b[1]) : 0) : inPlan.value ? planSide() : space?.extent()?.side ?? 0;
  return Math.max(v.mmPerPixel, Math.min(max, Math.max(200, side * 15 / Math.min(w, h))));
}
function zoomAt(px: number, py: number, k: number) {
  const [min, most] = zoomRange(), max = k > 1 ? farthest(most) : most;
  let v = session.view.value;
  // On the way back in, an empty place far before the model would make the steps tiny.
  if (k < 1 && v.name === '3d' && !onSheet.value && space) {
    const all = space.extent(), [x, y] = v.centre;
    if (all && (x < all.box[0] - all.side || x > all.box[2] + all.side || y < all.box[1] - all.side || y > all.box[3] + all.side)) v = space.reach(v, all.mid, size.value);
  }
  if (isFlatView(v)) {
    const m = clamp(v.mmPerPixel * k, min, max), [w, h] = size.value;
    if (m === v.mmPerPixel) return;
    const s = v.mmPerPixel - m;
    session.setView({ mmPerPixel: m, centre: [v.centre[0] + (px - w / 2) * s, v.centre[1] + (h / 2 - py) * s] });
    return;
  }
  const next = space?.zoomAt(v, px, py, k, size.value, min, max);
  if (next && next !== v) session.setView({ mmPerPixel: next.mmPerPixel, centre: next.centre, ...(next.centreZ !== v.centreZ && { centreZ: next.centreZ }) });
}
export function pan(dx: number, dy: number) {
  const v = session.view.value;
  if (isFlatView(v)) { session.setView({ centre: [v.centre[0] - dx * v.mmPerPixel, v.centre[1] + dy * v.mmPerPixel] }); return; }
  const next = space?.pan(v, dx, dy);
  if (next) session.setView({ centre: next.centre, ...(next.centreZ !== v.centreZ && { centreZ: next.centreZ }) });
}

export function turnView(base: ViewState, to: Orbit, stepIso?: boolean): Partial<ViewState> {
  const key = base.name === 'iso' ? 'turnIso' : 'turn3d';
  const next = stepIso !== undefined ? space?.nextCorner(base, 1, space.pivot3d(), stepIso) : space?.turnTo(base, to, space.pivot3d());
  return next ? { [key]: next[key], centre: next.centre, centreZ: next.centreZ } : { [key]: to };
}

const planBoxes = (chosen: readonly Id[]): Box[] => {
  const boxes: Box[] = [], off = new Set(layers.value.filter((l) => l.hidden).map((l) => l.id)), story = inSection.value ?? session.view.value.story;
  for (const r of app.store.project.records.values()) {
    if (!('shape' in r) || r.story !== story || (chosen.length ? !chosen.includes(r.id) : off.has(r.layer ?? app.host.modules.get(r.k)?.defaultLayer ?? ''))) continue;
    const b = app.derive.of(r.id)?.placed.box;
    if (b?.every(Number.isFinite)) boxes.push(b);
  }
  return boxes;
};
const around = (boxes: readonly Box[]): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) { if (b[0] < x0) x0 = b[0]; if (b[1] < y0) y0 = b[1]; if (b[2] > x1) x1 = b[2]; if (b[3] > y1) y1 = b[3]; }
  return [x0, y0, x1, y1];
};
const planSide = () => { const b = planBoxes([]), a = around(b); return b.length ? Math.max(a[2] - a[0], a[3] - a[1]) : 0; };

/** Shows `to`. When it is showing already and is only the selection, everything. */
function goTo(to: Partial<ViewState>, chosen: readonly Id[]) {
  const v = session.view.value, c = to.centre!, m = to.mmPerPixel!;
  if (chosen.length && Math.abs(m / v.mmPerPixel - 1) < 1e-3 && Math.hypot(c[0] - v.centre[0], c[1] - v.centre[1]) < m * 2) fit(true);
  else session.setView(to);
}
/** Fits everything, or the selection (again: everything), between the two docks and beside the panel's place, so nothing that appears can cover it. */
export function fit(all = false) {
  const v = session.view.value, sheet = sheets.value.find((s) => s.id === onSheet.value), chosen = all ? [] : session.selection.value;
  const [w, h] = size.value, openW = sizes.value.panel + 32, shutW = 40;
  const propW = isOpen('props') ? openW : shutW, navW = isOpen('nav') ? openW : shutW, right = setting('workspace.panelSide') === 'right';
  const room = [right ? navW : propW, bands.value.top + 8, w - (right ? propW : navW), h - bands.value.bottom - 8] as const;
  const min = sheet || onMaster.value ? 0.02 : chosen.length ? 2 : 0.67;
  if (!inPlan.value && !sheet) {
    const next = space?.fitView(room, min, chosen);
    if (next) goTo(next, chosen);
    return;
  }
  const boxes: Box[] = [];
  const master = masters.value.find((m) => m.id === onMaster.value);
  if (sheet) boxes.push([0, 0, ...paperSize(sheet)]);
  else if (master) {
    const [a, b] = master.paper === 'custom' && master.size ? master.size : paperSize({ paper: master.paper === 'custom' ? 'A3' : master.paper, portrait: master.portrait });
    boxes.push([0, 0, a, b]);
  }
  else if (inSection.value && !chosen.some((id) => app.store.element(id)?.story === inSection.value)) {
    const b = app.sections.now()?.box;
    if (b) boxes.push([b[0] - 1500 - 26 * v.scale, b[1] - 5 * v.scale, b[2] + 1500, b[3] + 5 * v.scale]);
  } else {
    boxes.push(...planBoxes(chosen));
  }
  if (!boxes.length) boxes.push([0, 0, 12000, 9000]);
  const [x0, y0, x1, y1] = around(boxes);
  const m = clamp(Math.max((x1 - x0) / (room[2] - room[0]), (y1 - y0) / (room[3] - room[1])) * 1.06, min, 1500);
  goTo({ mmPerPixel: m, centre: [(x0 + x1) / 2 - ((room[0] + room[2]) / 2 - w / 2) * m, (y0 + y1) / 2 - (h / 2 - (room[1] + room[3]) / 2) * m] }, chosen);
}

// ───────────── the drawing and 3D

let canvas: Canvas | null = null, sheetCanvas: ReturnType<typeof import('./sheet').createSheetCanvas> | null = null, movingRoomLabel: { readonly sec: Id; readonly label: RoomLabelHit } | null = null;

/** The 3D part, once it is there. */
let space: typeof import('./space') | null = null, loading: Promise<void> | null = null;
function load3d(el: HTMLCanvasElement, top: HTMLCanvasElement) {
  return loading ??= (async () => {
    const s = await import('./space');
    await s.open(el, top);
    space = s;
  })().catch((e) => { loading = null; console.error(e); if (isVersionError(e)) void reportNewVersion(); });
}
/** Hands the pointer to the running tool. False when it points at nothing, such as the sky. */
function follow(shift: boolean): boolean {
  if (inSection.value && toolId.value === 'edit.height') {
    const p = ground(mouse.x, mouse.y);
    if (!p) return false;
    const h = space?.aimSectionHeight(p, 8 * session.view.value.mmPerPixel, model());
    app.tools.move(p, { shift, ...(h && { value: h.value }) });
    return true;
  }
  const p = inPlan.value && ground(mouse.x, mouse.y), a = p ? { p } : space?.aim(mouse.x, mouse.y);
  if (a) app.tools.move(a.p, { shift, ...('value' in a && { value: a.value }), ...('caught' in a && { caught: a.caught }), ...('z' in a && { z: a.z }), ...('up' in a && { up: a.up }), ...('upright' in a && { upright: a.upright }) });
  return !!a;
}

// ───────────── what is under the pointer

const geo = { ...band, ...region };
export const model = (): ModelView => {
  const v = session.view.value, mid = onMaster.value;
  if (mid) {
    const m = masters.value.find((x) => x.id === mid);
    return { store: app.store, derive: app.derive, modules: app.host.modules, geo, num, within: m ? masterHooks.within?.(m) ?? null : null, story: mid } as unknown as ModelView;
  }
  const within = app.sections.within();
  const traceStory = v.name === 'plan' && v.traceOn ? resolveTrace(app.store, v.story, v.traceStory) : null;
  return { store: app.store, derive: app.derive, modules: app.host.modules, geo, num, within, ...(v.name === 'plan' && { story: v.story, traceStory }) } as unknown as ModelView;
};
export const mouse = { x: 0, y: 0, over: false, tab: 0 };
/** Where a body and its own line lie on each other, Tab takes the other one until the pointer goes elsewhere. */
let swap: { readonly x: number; readonly y: number } | null = null, both = false;
/** What a click takes here, said only where it could be either. */
const holds = signal('');
function either<T extends { readonly grip?: Grip; readonly next?: Grip }>(at: T): T {
  if (swap && Math.hypot(mouse.x - swap.x, mouse.y - swap.y) > 8) swap = null;
  both = !!at.next;
  return swap && at.next ? { ...at, grip: at.next, next: at.grip } : at;
}
/** Handles show only on what is selected, so for anything else they come last: a click takes what is seen under it. */
const hits = (p: Pt, among: 'all' | readonly Id[] = 'all') => {
  const list = app.hit.at(p, 8 * session.view.value.mmPerPixel, model(), among);
  return among === 'all' ? [...list.filter((h) => h.what !== 'handle'), ...list.filter((h) => h.what === 'handle')] : list;
};

export const pointAt = (px: number, py: number): Pt | null => ground(px, py);
export const hitsAt = (p: Pt) => hits(p);
export const highlight = (id: Id | null) => { canvas?.hover(id); };
/** The cuts of the 3D view, once it is there. */
export const cut3d = () => space;
export const over3d = (x: number, y: number) => space?.over(x, y, false) ?? null;

/** Tab: the next element under the pointer. False when there is nothing to choose between. */
export function nextUnder(): boolean {
  if (mouse.over && both) { swap = swap ? null : { x: mouse.x, y: mouse.y }; hover(false); return true; }
  const p = mouse.over && inPlan.value && ground(mouse.x, mouse.y);
  if (!p) return false;
  // Members of one group count as one.
  const ids = [...new Map(hits(p).map((h) => [(!session.suspended.value && outer(app.store, h.id)) || h.id, h.id])).values()];
  if (ids.length < 2) return false;
  session.select([ids[++mouse.tab % ids.length]!], 'replace');
  return true;
}
/** What a click here does: something with what is selected, or another element that it takes. */
function aimAt(p: Pt, shift: boolean): { readonly grip?: Grip; readonly next?: Grip; readonly other?: Id } {
  const now = session.selection.value, free = shift || !now.length, [grip, next] = free ? [] : gripsAt(p, 8 * session.view.value.mmPerPixel, model(), now);
  // While something is selected everything else is locked. Suspending groups is for one member after another, so there the next one is one click away.
  const top = free || (session.suspended.value && (!grip || grip.what === 'body')) ? hits(p)[0]?.id : undefined;
  return top && (free || !now.includes(top)) ? { other: top } : grip ? either({ grip, ...(next && { next }) }) : {};
}

/** Ctrl alone, with nothing running: trim. */
let trimming = false;
const trimKeys = (e: MouseEvent | KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
/** The piece of a wall or line under the pointer that a click would take out. What is selected is still taken as before. */
function trimAt(p: Pt) {
  if (onMaster.value || (session.selection.value.length && aimAt(p, false).grip)) return null;
  const id = hits(p).find((h) => app.store.element(h.id)?.shape.base === 'path')?.id, found = id ? pieceAt(model(), id, p) : null;
  const layers = id ? app.derive.of(id)?.placed.strip?.layers : undefined;
  return found && { id: id!, lines: found.lines, width: layers ? layers.at(-1)!.t1 - layers[0]!.t0 : 0 };
}

// ───────────── mouse

/** While the middle button is down, Shift decides at every moment: with it turn, without it pan. */
const turns = (e: MouseEvent | KeyboardEvent) => e.shiftKey && !inPlan.value && !onSheet.value;
/** Turns the camera around a 3D point, which keeps its place on screen and its distance. */
function orbit(dx: number, dy: number, p: P3): void {
  const v = session.view.value, key = v.name === 'iso' ? 'turnIso' : 'turn3d', next = space?.orbit(v, dx, dy, p);
  if (next) session.setView({ [key]: next[key], centre: next.centre, centreZ: next.centreZ });
}

let stage: HTMLElement | null = null, swallow = false;
/** A click on the drawing that only closed a list does nothing else. */
export const swallowNext = () => { swallow = true; };
let middle = 0, held: { x: number; y: number; pivot: P3 | null } | null = null, rightDown: { x: number; y: number } | null = null, last = { t: 0, x: 0, y: 0 };

function press(e: PointerEvent) {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = true;
  if (e.button === 2) {
    rightDown = { x: e.clientX, y: e.clientY };
    return;
  }
  if (e.button === 1) {
    e.preventDefault();
    if (e.timeStamp - middle < 380) { middle = 0; leave(); fit(); return; }
    middle = e.timeStamp;
    const pivot = !inPlan.value && !onSheet.value ? space?.pivot3d(space.hitPoint(e.clientX, e.clientY)) ?? null : null;
    held = { x: e.clientX, y: e.clientY, pivot };
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    el.classList.add('drag');
    el.classList.toggle('turn', turns(e));
    return;
  }
  if (e.button || swallow) { swallow = false; return; }
  if (cutting.value) { space?.endCut(true); return; }
  // What was typed in the panel counts for this click too.
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  const p = ground(e.clientX, e.clientY), twice = e.timeStamp - last.t < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6;
  last = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  if (onSheet.value) { if (p) sheetCanvas?.press(p, twice); return; }
  if (onMaster.value && !toolId.value && p) {
    const m = masters.value.find((x) => x.id === onMaster.value);
    if (m && masterHooks.press?.(m, p, 7 * session.view.value.mmPerPixel)) return;
    if (m && m.id === 'm-default' && !app.store.get('m-default')) return;
  }
  if (twice && viewName.value === 'plan' && openLine()) return;
  if (toolId.value) { if (follow(e.shiftKey)) { app.tools.click({ ctrl: e.ctrlKey }); space?.settle(); focusWords(); } return; }
  const tMode = activeTransfer.value ?? (e.altKey ? (e.ctrlKey || e.metaKey ? 'apply' : 'pick') : null);
  if (tMode) {
    const id = inPlan.value ? (p ? hits(p)[0]?.id ?? null : null) : (space?.over(e.clientX, e.clientY, true)?.other ?? null);
    if (!id) return;
    if (tMode === 'pick') {
      pickUp(id);
      if (transferMode.value === 'pick' && lastTransferMode.value === 'apply') startTransfer('apply');
      else if (!transferMode.value || transferMode.value === 'pick') { stop(); drawWithPicked(); }
      else if (transferMode.value === 'apply') { altMode.value = null; previewTransfer(id); }
    } else {
      applyTo(id);
      canvas?.carry(null);
      previewTransfer(id);
    }
    return;
  }
  if (inSection.value && p) {
    if (movingRoomLabel) {
      run(call('section.roomLabel', { section: movingRoomLabel.sec, room: movingRoomLabel.label.id, at: p }));
      dropLabel();
      return;
    }
    const rl = roomLabelAt(p);
    if (rl) {
      movingRoomLabel = { sec: inSection.value, label: rl };
      canvas?.carry(rl.drawn(p));
      say.value = 'Click where the room label goes. Esc cancels.';
      return;
    }
  }
  const cut = p && inPlan.value && trimKeys(e) ? trimAt(p) : null;
  if (cut) { run(call('edit.cutPiece', { el: cut.id, at: [...p!] })); return; }
  if (!inPlan.value) {
    const at = space && either(space.over(e.clientX, e.clientY, e.shiftKey));
    const cut = at && !at.grip ? cutUnder(at) : null;
    if (cut) space!.takeCut(cut);
    else if (at) { cutChosen.value = null; take(at, e.shiftKey); }
    return;
  }
  if (!p) return;
  const from = boxFrom.value;
  if (from) {
    // Left to right takes what is fully inside, right to left everything it touches.
    const ids = app.hit.box([Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.max(from[0], p[0]), Math.max(from[1], p[1])], p[0] < from[0], model());
    batch(() => { boxFrom.value = null; session.select(ids, e.shiftKey ? 'add' : 'replace'); });
    return;
  }
  if (!take(aimAt(p, e.shiftKey), e.shiftKey)) boxFrom.value = p;
}
/** The second click on a section or elevation line opens it. */
function openLine(): boolean {
  const [id, more] = session.selection.value;
  if (!id || more || !sections.value.some((s) => s.id === id)) return false;
  stop();
  openSection(id, fit);
  return true;
}
/** False when there was nothing to take and nothing to let go. */
function take({ grip, other }: ReturnType<typeof aimAt>, shift: boolean): boolean {
  if (gear.value && (grip || other)) gear.value = false;
  if (grip) { session.point(grip.id); begin(grip); }
  else if (other) session.select([other], shift ? 'toggle' : 'replace');
  else if (session.selection.value.length && !shift) session.select([], 'replace');
  else return false;
  return true;
}
function move(e: PointerEvent) {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = true;
  trimming = trimKeys(e);
  if (held) {
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    held.x = e.clientX; held.y = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) middle = 0;
    if (turns(e)) { const v = session.view.value; orbit(dx, dy, held.pivot ?? [v.centre[0], v.centre[1], v.centreZ ?? EYE]); } else pan(dx, dy);
    return;
  }
  if (cutting.value) { space?.moveCut(e.clientX, e.clientY, e.ctrlKey); return; }
  if (onSheet.value) {
    const p = ground(e.clientX, e.clientY);
    if (p) sheetCanvas?.move(p);
    return;
  }
  if (onMaster.value && !toolId.value) {
    const p = ground(e.clientX, e.clientY);
    const m = masters.value.find((x) => x.id === onMaster.value);
    if (m && p) masterHooks.move?.(m, p, () => canvas?.repaintLive());
  }
  if (toolId.value) {
    follow(e.shiftKey);
    seatTracker();
    clearWay();
  } else if (boxFrom.value) drawBox();
  else if (movingRoomLabel) { const p = ground(e.clientX, e.clientY); if (p) canvas?.carry(movingRoomLabel.label.drawn(p)); }
  hover(e.shiftKey);
  if (activeTransfer.value) seatTracker();
}
/** What is selected comes first, then the edge of a cut, then what stands there. */
const cutUnder = (at: { readonly other?: Id }, x = mouse.x, y = mouse.y) => space!.overCut(x, y, !!at.other || session.selection.value.length > 0);
/** Shows what a click would do: which element it takes, or which node, side or body of the selection it acts on. */
function hover(shift: boolean) {
  both = false;
  const flat = inPlan.value, free = mouse.over && !toolId.value && !boxFrom.value && !onSheet.value && !held && !cutting.value, p = free && flat && ground(mouse.x, mouse.y);
  const tMode = free ? activeTransfer.value : null;
  const trim = trimming && p && !tMode ? trimAt(p) : null;
  canvas?.light(trim);
  if (trim) {
    canvas?.hover(null);
    canvas?.grip(null);
    holds.value = '';
    if (stage) stage.dataset.grip = 'trim';
    return;
  }
  if (tMode) {
    const id = flat ? (p ? hits(p)[0]?.id ?? null : null) : (space?.over(mouse.x, mouse.y, true)?.other ?? null);
    canvas?.hover(flat ? id : null);
    canvas?.grip(null);
    if (!flat) space?.hover(null, id, null);
    previewTransfer(id);
    if (flat && tMode === 'apply' && id && syringePreview.value) {
      const items = targetsForTransfer(id).flatMap((tid) => syringePreview.value!.of(tid)?.plans.flatMap((pl) => pl.items) ?? []);
      canvas?.carry(items.length ? items : null);
    } else if (flat && !movingRoomLabel) {
      canvas?.carry(null);
    }
    if (stage) stage.dataset.grip = '';
    return;
  }
  if (!movingRoomLabel && transferHover.value !== null) { transferHover.value = null; syringePreview.value = null; canvas?.carry(null); }
  const label = !!movingRoomLabel || !!(p && roomLabelAt(p));
  const at = (p ? (label ? null : aimAt(p, shift)) : free && !flat && space && either(space.over(mouse.x, mouse.y, shift))) || {}, cut = free && !flat && space && !at.grip ? cutUnder(at) : null, { grip = null } = at, other = cut ? null : at.other ?? null;
  canvas?.hover(flat ? other : null);
  canvas?.grip(flat ? grip : null);
  holds.value = both && grip ? (grip.blue || grip.what === 'body' ? 'Body: move, rotate' : 'Own line: change') : '';
  if (holds.value) seatTracker();
  if (!flat) space?.hover(grip, other, cut);
  if (stage) stage.dataset.grip = label ? 'body' : cut ? (cut.part === 'turn' ? 'turn' : cutChosen.value === cut.i ? 'body' : 'cut') : grip ? grip.what === 'top' || grip.what === 'base' ? 'ns' : grip.blue ? 'body' : grip.z !== undefined && grip.what === 'side' ? 'node' : grip.line ? across(grip) : grip.what : '';
}
/** After the picture has changed under a resting mouse. */
export const hoverAgain = () => hover(false);
/** The arrow that points the way a side can go. */
function across({ line }: Grip): string {
  const { a, b } = line!, d = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 360) % 180;
  return ['ns', 'nwse', 'ew', 'nesw'][Math.round(d / 45) % 4]!;
}
function release(e: PointerEvent) {
  if (e.button === 2 && rightDown) {
    const moved = Math.hypot(e.clientX - rightDown.x, e.clientY - rightDown.y);
    rightDown = null;
    if (moved <= 4) context.call((m) => m.openStageContext(e.clientX, e.clientY));
    return;
  }
  rightDown = null;
  held = null;
  (e.currentTarget as HTMLElement).classList.remove('drag', 'turn');
}
/** Even steps, always toward the pointer. Shift moves sideways. */
function wheel(e: WheelEvent) {
  e.preventDefault();
  const u = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return pan(-(e.deltaX || e.deltaY) * u, 0);
  zoomAt(e.clientX, e.clientY, Math.exp(clamp(e.deltaY * u, -240, 240) * (e.ctrlKey ? 0.008 : 0.0016)));
}

/** Drawn over the model without being in it. */
export const carry = (items: readonly import('../contracts').PlanItem[] | null) => canvas?.carry(items);
export function Stage() {
  const base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), solid = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    stage = box.current!;
    registerFit(() => fit());
    canvas = createCanvas(app);
    canvas.attach(base.current!, top.current!);
    fit();
    box.current!.addEventListener('wheel', wheel, { passive: false });
    // 3D, the settings, layouts, menus and the library are fetched after the plan has painted, so the first switch is quick.
    const soon = () => { load3d(solid.current!, top.current!).then(measureUi.fetch).then(compositeUi.fetch).then(pictureUi.fetch).then(settings.fetch).then(sheet.fetch).then(toLayout.fetch).then(context.fetch).then(library.fetch); };
    requestAnimationFrame(() => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(soon, { timeout: 4000 }) : soon()), 200));
    // A label in the hand belongs to the section it was taken from.
    effect(() => { toolId.value; inSection.value; dropLabel(); });
    effect(() => { if (viewName.value === '3d' || viewName.value === 'iso' || inSection.value) load3d(solid.current!, top.current!); });
    // Shift alone, with the mouse at rest, already shows what the next movement does. Alt / Ctrl+Alt previews Pipette / Syringe.
    const syncAlt = (e: KeyboardEvent) => {
      if (onSheet.value || toolId.value || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) { altMode.value = null; return; }
      altMode.value = e.altKey ? (e.ctrlKey || e.metaKey ? 'apply' : 'pick') : null;
    };
    for (const k of ['keydown', 'keyup'] as const) addEventListener(k, (e) => {
      syncAlt(e);
      const trims = !toolId.value && trimKeys(e);
      if (trims !== trimming && mouse.over) { trimming = trims; hover(e.shiftKey); }
      if (held && e.key === 'Shift') box.current!.classList.toggle('turn', turns(e));
      else if (toolId.value && !onSheet.value && mouse.over && e.key === 'Shift') follow(e.shiftKey);
      else if (activeTransfer.value && mouse.over) hover(e.shiftKey);
    });
    addEventListener('blur', () => { altMode.value = null; if (trimming) { trimming = false; hover(false); } });
    // A tool that starts, or a view that moves under a resting mouse, aims at where the mouse is now.
    effect(() => { live(session.view).value; if (toolId.value && !onSheet.value && mouse.over && !held) untracked(() => follow(false)); });
    // When an action ends, or the selection changes, the resting mouse shows what the next click does.
    effect(() => { toolId.value; live(session.selection).value; live(session.suspended).value; rev.value; untracked(() => hover(false)); });
    effect(() => { if (onSheet.value && sheet.value) untracked(() => { sheetCanvas ??= sheet.value!.createSheetCanvas(app, base.current!, top.current!); }); });
    // A layout or master opens fitted and refits when its paper size or orientation changes.
    let paperKey = '';
    effect(() => {
      const sid = onSheet.value, mid = onMaster.value;
      if (!sid && !mid) { paperKey = ''; return; }
      const s = sid ? sheets.value.find((x) => x.id === sid) : null;
      const m = mid ? masters.value.find((x) => x.id === mid) : null;
      const dims = s ? paperSize(s) : m ? (m.paper === 'custom' && m.size ? m.size : paperSize({ paper: m.paper === 'custom' ? 'A3' : m.paper, portrait: m.portrait })) : null;
      const key = `${sid ?? mid}:${dims ? `${dims[0]}x${dims[1]}` : ''}`;
      if (key !== paperKey) { paperKey = key; queueMicrotask(fit); }
    });
  }, []);
  return <div ref={box} id="stage" class={toolId.value ? 'drawing' : ''} data-transfer={activeTransfer.value ?? ''}
    onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onPointerLeave={() => { mouse.over = false; hover(false); }} onContextMenu={(e) => e.preventDefault()}>
    <canvas ref={base} role="img" aria-label="Drawing" /><canvas ref={top} aria-hidden="true" /><canvas ref={solid} id="c3" role="img" aria-label="3D view" />
  </div>;
}

// ───────────── what floats by the pointer

export const screenOf = (g: Grip) => (g.z !== undefined && extras.at?.(g)) || pixel(g.at);
/** Beside a point, on the other side when a dock, the panel or an edge is in the way. */
export function seat(el: HTMLElement, w: number, h: number, x: number, y: number, dx: number, dy: number) {
  const [W, H] = size.value, strip = sizes.value.panel + 24, pSide = setting('workspace.panelSide');
  const pOn = isOpen('props') && (panelShown.value || gear.value), nOn = isOpen('nav');
  const l0 = (pSide === 'left' ? pOn : nOn) ? strip : 8, r0 = ((pSide === 'right' ? pOn : nOn) ? W - strip : W) - 8, t0 = bands.value.top, b0 = H - bands.value.bottom;
  let l = x + dx, t = y + dy;
  if (l + w > r0) l = x - Math.abs(dx) - w;
  if (t + h > b0) t = y - Math.abs(dy) - h;
  else if (t < t0 && dy < 0) t = y - dy - h;
  el.style.transform = `translate(${Math.round(clamp(l, l0, Math.max(l0, r0 - w)))}px,${Math.round(clamp(t, t0, Math.max(t0, b0 - h)))}px)`;
}
const track: { el: HTMLElement | null; w: number; h: number } = { el: null, w: 0, h: 0 };
export function seatTracker() {
  if (!track.el) return;
  const [W, H] = size.value, strip = sizes.value.panel + 24, pSide = setting('workspace.panelSide');
  const pOn = isOpen('props') && (panelShown.value || gear.value), nOn = isOpen('nav');
  const l0 = (pSide === 'left' ? pOn : nOn) ? strip : 8, r0 = ((pSide === 'right' ? pOn : nOn) ? W - strip : W) - 8, t0 = bands.value.top, b0 = H - bands.value.bottom;
  const { w, h } = track;
  const clampPos = (x: number, y: number): [number, number] => [Math.round(clamp(x, l0, Math.max(l0, r0 - w))), Math.round(clamp(y, t0, Math.max(t0, b0 - h)))];
  let [l, t] = clampPos(mouse.x + 18 + w > r0 ? mouse.x - 18 - w : mouse.x + 18, mouse.y + 16 + h > b0 ? mouse.y - 16 - h : mouse.y + 16);
  const pal = document.getElementById('pal'), r = pal?.isConnected ? pal.getBoundingClientRect() : null;
  const hits = (x: number, y: number) => !!r && r.width > 0 && x < r.right + 8 && x + w > r.left - 8 && y < r.bottom + 8 && y + h > r.top - 8;
  if (r && hits(l, t)) {
    for (const [tx, ty] of [[l, r.bottom + 8], [l, r.top - 8 - h], [r.right + 8, t], [r.left - 8 - w, t]] as const) {
      const [cx, cy] = clampPos(tx, ty);
      if (!hits(cx, cy)) { l = cx; t = cy; break; }
    }
  }
  track.el.style.transform = `translate(${l}px,${t}px)`;
}

const number = (f: TrackerField, v: number) => (f === 'angle' ? `${showDeg(Math.round(v * 10) / 10)}°` : f === 'count' ? String(Math.round(v)) : show(v));
/** Shows what the runner knows. Digits reach the runner from anywhere, so nothing has to be clicked here, and it never catches a click. */
export function Tracker() {
  const ref = useRef<HTMLDivElement>(null), s = live(app.tools.state).value, fields = s.tracker;
  const tMode = activeTransfer.value, chip = tMode === 'apply' ? transferChipInfo(transferHover.value) : null;
  const plain = itemOf(s.tool)?.draws && !s.marks?.length && app.toolSpecs.find((t) => t.id === s.tool)?.steps[0]?.ask === 'point';
  const which = s.tool ? '' : holds.value, words = (which && `${which} · Tab`) || (s.refusal?.say ?? (s.says || (fields.length || plain ? '' : s.prompt)));
  const on = !onSheet.value && ((!!s.tool && (fields.length > 0 || !!words || !!s.copying)) || !!chip || !!which);
  useLayoutEffect(() => {
    track.el = on ? ref.current : null;
    if (track.el) { track.w = track.el.offsetWidth; track.h = track.el.offsetHeight; seatTracker(); }
  }, [on, words, s.copying, s.copyCount, palette.value, fields.map((f) => f.field).join(), chip?.label, chip?.warn, transferParts.value.join()]);
  if (!on) return null;
  if (chip && !s.tool) {
    const icons: readonly [import('../contracts').TransferPart, string][] = [['size', 'tSize'], ['material', 'tMat'], ['look', 'tLook'], ['layer', 'tLayer']];
    return <div ref={ref} id="track" class="surface g2 tchip">
      <Icon name={chip.icon} small /><span>{chip.label}</span>
      {chip.compat && <span class="tp">{icons.map(([p, ic]) => <span key={p} class={!chip.compat![p] || !transferParts.value.includes(p) ? 'pale' : ''}><Icon name={ic} small /></span>)}</span>}
      {chip.warn && <p class="warn">{chip.warn}</p>}
    </div>;
  }
  const typing = fields.findIndex((f) => f.typing !== null), active = typing < 0 ? fields.findIndex((f) => !f.fixed) : typing;
  return <div ref={ref} id="track" class="surface g2">
    {(fields.length > 0 || s.copying) && <div>
      {s.copying && <span class="tf g2 fixed">Copy{s.copyCount ? ` (${s.copyCount})` : ''}</span>}
      {fields.map((f, i) => <span key={f.field} class={`tf g2 ${i === active ? 'on' : ''} ${f.fixed ? 'fixed' : ''}`}>{human(f.field)}
        <b class={f.field === 'angle' || f.field === 'count' ? 'short' : ''}>{f.typing ?? number(f.field, f.value)}{f.typing !== null && <i />}</b></span>)}
    </div>}
    {words && <p class={s.refusal ? 'warn' : ''}>{words}</p>}
  </div>;
}

let boxEl: HTMLElement | null = null;
function drawBox() {
  const from = boxFrom.value;
  if (!boxEl || !from) return;
  const [x, y] = pixel(from), left = mouse.x < x;
  boxEl.className = left ? 'touch' : '';
  boxEl.style.cssText = `left:${Math.min(x, mouse.x)}px;top:${Math.min(y, mouse.y)}px;width:${Math.abs(x - mouse.x)}px;height:${Math.abs(y - mouse.y)}px`;
}
export function SelectBox() {
  const from = boxFrom.value;
  if (from) session.view.value;
  useLayoutEffect(drawBox);
  return from && inPlan.value ? <div id="box" ref={(e) => { boxEl = e; }} /> : null;
}

/** The room label under the pointer: its words, as large as they are drawn. It lies on top of everything in a section. */
export function roomLabelAt(p: Pt): RoomLabelHit | undefined {
  const k = session.view.value.scale;
  return inSection.value ? app.sections.now()?.roomLabels?.find((h) => h.items.some((i) => {
    if (i.t !== 'text' || !i.paper) return false;
    const x = (p[0] - i.paper[0]) / k - (i.at[0] - i.paper[0]), y = (p[1] - i.paper[1]) / k - (i.at[1] - i.paper[1]), w = i.text.length * i.size * 0.6 + 1;
    return y > -i.size * 0.5 && y < i.size * 1.2 && (i.align === 'centre' ? Math.abs(x) < w / 2 : x > -i.size * 2 && x < w);
  })) : undefined;
}
/** A room label that was picked up stays where it was. */
function dropLabel(): boolean {
  if (!movingRoomLabel) return false;
  movingRoomLabel = null;
  canvas?.carry(null);
  return true;
}
/** Esc: a box that was started, or a label that was picked up, is dropped. */
export const dropBox = () => { if (cutting.value) { space?.endCut(false); return true; } if (cutChosen.value !== null) { cutChosen.value = null; return true; } const on = !!boxFrom.value; boxFrom.value = null; return dropLabel() || on; };
