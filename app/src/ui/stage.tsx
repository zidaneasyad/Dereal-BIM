import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Box, Derived, Grip, Id, LayerRecord, MaterialRecord, ModelView, Pt, SceneApi, SceneLook, TrackerField, ViewState } from '../contracts';
import { modelBox, paperSize } from '../core/command/list';
import { band } from '../core/geo/band';
import { region } from '../core/geo/region';
import { outer } from '../core/group';
import { num } from '../core/num';
import { resolveTrace } from '../core/stories';
import { gripAt } from '../core/tool/grip';
import { createCanvas, type Canvas } from '../draw/canvas';
import { bands, sizes } from './docks';
import { context, library, settings, sheet, toLayout } from './later';
import { begin, clearWay, extras, under } from './palette';
import { panelShown } from './panel';
import { app, boxFrom, gear, human, inPlan, inSection, isOpen, layers, leave, live, onSheet, openSection, registerFit, rev, sections, session, setting, sheets, show, showDeg, size, toolId, viewName } from './state';
import { applyTo, itemOf, pickUp, focusWords, stop } from './tools';

const rad = (d: number) => d * Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TAN = Math.tan(rad(20)); // half of the 40 degree view of the 3D camera

// ───────────── screen and ground

/** Which way is right and which way is away on the ground, for the camera of this view. The plan looks straight down. */
function camera(v: ViewState) {
  const o = !onSheet.value && v.name === '3d' ? v.turn3d : !onSheet.value && v.name === 'iso' ? v.turnIso : { around: 270, up: 90 };
  const a = rad(o.around), u = rad(o.up);
  return { r: [-Math.sin(a), Math.cos(a)] as const, f: [-Math.cos(a), -Math.sin(a)] as const, s: Math.sin(u), c: Math.cos(u) };
}
/** The point on the ground under a pixel. Null on the sky. */
function ground(px: number, py: number, v = session.view.value): Pt | null {
  const [w, h] = size.value, m = v.mmPerPixel, dx = (px - w / 2) * m, dy = (h / 2 - py) * m, { r, f, s, c } = camera(v);
  let x = dx, y = dy / s;
  if (v.name === '3d' && !onSheet.value) {
    const far = h * m / (2 * TAN), low = far * s - dy * c;
    if (low < far * 0.02) return null;
    const t = far * s / low;
    x = dx * t;
    y = t * (far * c + dy * s) - far * c;
  }
  return [v.centre[0] + r[0] * x + f[0] * y, v.centre[1] + r[1] * x + f[1] * y];
}
export const pixel = (p: Pt): readonly [number, number] => {
  const v = session.view.value, [w, h] = size.value;
  return [w / 2 + (p[0] - v.centre[0]) / v.mmPerPixel, h / 2 - (p[1] - v.centre[1]) / v.mmPerPixel];
};
function zoomAt(px: number, py: number, k: number) {
  const v = session.view.value, m = clamp(v.mmPerPixel * k, onSheet.value ? 0.02 : 0.67, 1500);
  if (m === v.mmPerPixel) return;
  const a = ground(px, py, v), b = ground(px, py, { ...v, mmPerPixel: m });
  session.setView({ mmPerPixel: m, ...(a && b && { centre: [v.centre[0] + a[0] - b[0], v.centre[1] + a[1] - b[1]] }) });
}
export function pan(dx: number, dy: number) {
  const v = session.view.value, { r, f, s } = camera(v), x = -dx * v.mmPerPixel, y = dy * v.mmPerPixel / Math.max(0.25, s);
  session.setView({ centre: [v.centre[0] + r[0] * x + f[0] * y, v.centre[1] + r[1] * x + f[1] * y] });
}

/** Fits everything, or the selection, between the two docks and beside the panel's place, so nothing that appears can cover it. */
export function fit() {
  const v = session.view.value, sheet = sheets.value.find((s) => s.id === onSheet.value), chosen = session.selection.value;
  const boxes: (readonly [Box, number, number])[] = [];
  if (sheet) boxes.push([[0, 0, ...paperSize(sheet)], 0, 0]);
  else if (inSection.value && !chosen.some((id) => app.store.element(id)?.story === inSection.value)) {
    // With room for the level marks on the left.
    const b = app.sections.now()?.box;
    if (b) boxes.push([[b[0] - 1500 - 26 * v.scale, b[1] - 5 * v.scale, b[2] + 1500, b[3] + 5 * v.scale], 0, 0]);
  } else {
    const off = new Set(layers.value.filter((l) => l.hidden).map((l) => l.id));
    const curLevel = (app.store.get(v.story) as { level?: number } | undefined)?.level ?? 0;
    for (const r of app.store.project.records.values()) {
      if (!('shape' in r) || (chosen.length ? !chosen.includes(r.id) : off.has(r.layer ?? app.host.modules.get(r.k)?.defaultLayer ?? ''))) continue;
      if (inSection.value) { if ((app.store.element(r.story)?.id ?? null) !== inSection.value) continue; }
      else if (inPlan.value) { if (r.story !== v.story) continue; }
      else if (app.store.element(r.story) || (v.stories3d === 'up-to' && ((app.store.get(r.story) as { level?: number } | undefined)?.level ?? 0) > curLevel)) continue;
      const p = app.derive.of(r.id)?.placed;
      if (p && p.box.every(Number.isFinite)) boxes.push([p.box, p.z[0], p.z[1]]);
    }
  }
  if (!boxes.length) boxes.push([[0, 0, 12000, 9000], 0, 0]);
  const { r, f, s, c } = camera(v), xs: number[] = [], ys: number[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [b, z0, z1] of boxes) for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of inPlan.value || sheet ? [0] : [z0 - 1200, z1 - 1200]) {
    const sx = r[0] * x + r[1] * y, sy = (f[0] * x + f[1] * y) * s + z * c;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  const [w, h] = size.value, openW = sizes.value.panel + 32, shutW = 40;
  const propW = isOpen('props') ? openW : shutW, navW = isOpen('nav') ? openW : shutW, right = setting('workspace.panelSide') === 'right';
  const room = [right ? navW : propW, bands.value.top + 8, w - (right ? propW : navW), h - bands.value.bottom - 8] as const;
  const m = clamp(Math.max((x1 - x0) / (room[2] - room[0]), (y1 - y0) / (room[3] - room[1])) * (v.name === '3d' && !sheet ? 1.2 : 1.06), sheet ? 0.02 : chosen.length ? 2 : 0.67, 1500);
  const x = (x0 + x1) / 2 - ((room[0] + room[2]) / 2 - w / 2) * m, y = ((y0 + y1) / 2 - (h / 2 - (room[1] + room[3]) / 2) * m) / s;
  session.setView({ mmPerPixel: m, centre: [r[0] * x + f[0] * y, r[1] * x + f[1] * y] });
}

// ───────────── the drawing and 3D

let canvas: Canvas | null = null, sheetCanvas: ReturnType<typeof import('./sheet').createSheetCanvas> | null = null;

/** The 3D part, once it is there. */
let space: typeof import('./space') | null = null, loading: Promise<void> | null = null;
function load3d(el: HTMLCanvasElement, top: HTMLCanvasElement) {
  return loading ??= (async () => {
    const s = await import('./space');
    await s.open(el, top);
    space = s;
  })().catch((e) => { loading = null; console.error(e); });
}
/** Hands the pointer to the running tool. False when it points at nothing, such as the sky. */
function follow(shift: boolean): boolean {
  const p = inPlan.value && ground(mouse.x, mouse.y), a = p ? { p } : space?.aim(mouse.x, mouse.y);
  if (a) app.tools.move(a.p, { shift, ...('value' in a && { value: a.value }) });
  return !!a;
}

// ───────────── what is under the pointer

const geo = { ...band, ...region };
export const model = (): ModelView => {
  const v = session.view.value, within = app.sections.within();
  const traceStory = v.name === 'plan' && v.traceOn ? resolveTrace(app.store, v.story, v.traceStory) : null;
  return { store: app.store, derive: app.derive, modules: app.host.modules, geo, num, within, ...(v.name === 'plan' && { story: v.story, traceStory }) } as unknown as ModelView;
};
export const mouse = { x: 0, y: 0, over: false, tab: 0 };
/** Handles show only on what is selected, so for anything else they come last: a click takes what is seen under it. */
const hits = (p: Pt, among: 'all' | readonly Id[] = 'all') => {
  const list = app.hit.at(p, 8 * session.view.value.mmPerPixel, model(), among);
  return among === 'all' ? [...list.filter((h) => h.what !== 'handle'), ...list.filter((h) => h.what === 'handle')] : list;
};

export const pointAt = (px: number, py: number): Pt | null => ground(px, py);
export const hitsAt = (p: Pt) => hits(p);
export const highlight = (id: Id | null) => { canvas?.hover(id); };
export const over3d = (x: number, y: number) => space?.over(x, y, false) ?? null;

/** Tab: the next element under the pointer. False when there is nothing to choose between. */
export function nextUnder(): boolean {
  const p = mouse.over && inPlan.value && ground(mouse.x, mouse.y);
  if (!p) return false;
  // Members of one group count as one.
  const ids = [...new Map(hits(p).map((h) => [(!session.suspended.value && outer(app.store, h.id)) || h.id, h.id])).values()];
  if (ids.length < 2) return false;
  session.select([ids[++mouse.tab % ids.length]!], 'replace');
  return true;
}
/** What a click here does: something with what is selected, or another element that it takes. */
function aimAt(p: Pt, shift: boolean): { readonly grip?: Grip; readonly other?: Id } {
  const now = session.selection.value, free = shift || !now.length, grip = free ? null : gripAt(p, 8 * session.view.value.mmPerPixel, model(), now);
  // While something is selected everything else is locked. Suspending groups is for one member after another, so there the next one is one click away.
  const top = free || (session.suspended.value && (!grip || grip.what === 'body')) ? hits(p)[0]?.id : undefined;
  return top && (free || !now.includes(top)) ? { other: top } : grip ? { grip } : {};
}

// ───────────── mouse

/** While the middle button is down, Shift decides at every moment: with it turn, without it pan. */
const turns = (e: MouseEvent | KeyboardEvent) => e.shiftKey && !inPlan.value && !onSheet.value;
/** Turns the camera around a point, which keeps its place on screen and its distance. */
function orbit(dx: number, dy: number, p: Pt): void {
  const v = session.view.value, iso = v.name === 'iso', key = iso ? 'turnIso' : 'turn3d', o = v[key];
  const to = { around: (o.around - dx * 0.35 + 360) % 360, up: clamp(o.up + dy * 0.3, 4, 88) }, a = camera(v), b = camera({ ...v, [key]: to });
  const u = p[0] - v.centre[0], w = p[1] - v.centre[1], x = u * a.r[0] + w * a.r[1], y = u * a.f[0] + w * a.f[1], y2 = y * a.s / b.s;
  // The middle of the screen lies nearer or further on the ground now, so in perspective its scale changes along.
  const mmPerPixel = v.mmPerPixel + (iso ? 0 : (y * a.c - y2 * b.c) * 2 * TAN / size.value[1]);
  // The camera would go under the ground: turn only.
  if (dy && (mmPerPixel < 0.67 || mmPerPixel > 1500)) return orbit(dx, 0, p);
  session.setView({ [key]: to, mmPerPixel, centre: [p[0] - b.r[0] * x - b.f[0] * y2, p[1] - b.r[1] * x - b.f[1] * y2] });
}

let stage: HTMLElement | null = null, swallow = false;
/** A click on the drawing that only closed a list does nothing else. */
export const swallowNext = () => { swallow = true; };
let middle = 0, held: { x: number; y: number; pivot: Pt | null } | null = null, rightDown: { x: number; y: number } | null = null, last = { t: 0, x: 0, y: 0 };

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
    const b = session.selection.value.length ? modelBox(model(), undefined, session.selection.value) : null;
    held = { x: e.clientX, y: e.clientY, pivot: b && [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] };
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    el.classList.add('drag');
    el.classList.toggle('turn', turns(e));
    return;
  }
  if (e.button || swallow) { swallow = false; return; }
  // What was typed in the panel counts for this click too.
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  const p = ground(e.clientX, e.clientY), twice = e.timeStamp - last.t < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6;
  last = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  if (onSheet.value) { if (p) sheetCanvas?.press(p, twice); return; }
  if (twice && viewName.value === 'plan' && openLine()) return;
  if (toolId.value) { if (follow(e.shiftKey)) { app.tools.click(); space?.settle(); focusWords(); } return; }
  if (!inPlan.value) {
    const at = space?.over(e.clientX, e.clientY, e.shiftKey || e.altKey);
    if (e.altKey) { if (at?.other) (e.ctrlKey ? applyTo : pickUp)(at.other); }
    else if (at) take(at, e.shiftKey);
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
  if (e.altKey) { const h = hits(p)[0]; if (h) (e.ctrlKey ? applyTo : pickUp)(h.id); return; }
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
  if (held) {
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    held.x = e.clientX; held.y = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) middle = 0;
    if (turns(e)) orbit(dx, dy, held.pivot ?? session.view.value.centre); else pan(dx, dy);
    return;
  }
  if (onSheet.value) {
    const p = ground(e.clientX, e.clientY);
    if (p) sheetCanvas?.move(p);
    return;
  }
  if (toolId.value) {
    follow(e.shiftKey);
    seatTracker();
    clearWay();
  } else if (boxFrom.value) drawBox();
  hover(e.shiftKey);
}
/** Shows what a click would do: which element it takes, or which node, side or body of the selection it acts on. */
function hover(shift: boolean) {
  const flat = inPlan.value, free = mouse.over && !toolId.value && !boxFrom.value && !onSheet.value && !held, p = free && flat && ground(mouse.x, mouse.y);
  const { grip = null, other = null } = (p ? aimAt(p, shift) : free && !flat && space?.over(mouse.x, mouse.y, shift)) || {};
  canvas?.hover(flat ? other : null);
  canvas?.grip(flat ? grip : null);
  if (!flat) space?.hover(grip, other);
  if (stage) stage.dataset.grip = grip ? grip.what === 'top' || grip.what === 'base' ? 'ns' : grip.z !== undefined && grip.what === 'side' ? 'node' : grip.line ? across(grip) : grip.what : '';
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

export function Stage() {
  const base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), solid = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    stage = box.current!;
    registerFit(fit);
    canvas = createCanvas(app);
    canvas.attach(base.current!, top.current!);
    fit();
    box.current!.addEventListener('wheel', wheel, { passive: false });
    // 3D, the settings, layouts, menus and the library are fetched after the plan has painted, so the first switch is quick.
    const soon = () => { load3d(solid.current!, top.current!).then(settings.fetch).then(sheet.fetch).then(toLayout.fetch).then(context.fetch).then(library.fetch); };
    requestAnimationFrame(() => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(soon, { timeout: 4000 }) : soon()), 200));
    effect(() => { if (viewName.value === '3d' || viewName.value === 'iso') load3d(solid.current!, top.current!); });
    // Shift alone, with the mouse at rest, already shows what the next movement does.
    for (const k of ['keydown', 'keyup'] as const) addEventListener(k, (e) => { if (held && e.key === 'Shift') box.current!.classList.toggle('turn', turns(e)); });
    // A tool that starts, or a view that moves under a resting mouse, aims at where the mouse is now.
    effect(() => { live(session.view).value; if (toolId.value && !onSheet.value && mouse.over && !held) untracked(() => follow(false)); });
    // When an action ends, or the selection changes, the resting mouse shows what the next click does.
    effect(() => { toolId.value; live(session.selection).value; live(session.suspended).value; rev.value; untracked(() => hover(false)); });
    effect(() => { if (onSheet.value && sheet.value) untracked(() => { sheetCanvas ??= sheet.value!.createSheetCanvas(app, base.current!, top.current!); }); });
    // A layout opens fitted.
    effect(() => { if (onSheet.value) queueMicrotask(fit); });
  }, []);
  return <div ref={box} id="stage" class={toolId.value ? 'drawing' : ''}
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
function seatTracker() {
  if (!track.el) return;
  const low = under(mouse.x + 18, mouse.y + 16, track.w, track.h);
  seat(track.el, track.w, track.h, mouse.x, mouse.y, 18, low === null ? 16 : low + 8 - mouse.y);
}

const number = (f: TrackerField, v: number) => (f === 'angle' ? `${showDeg(Math.round(v * 10) / 10)}°` : f === 'count' ? String(Math.round(v)) : show(v));
/** Shows what the runner knows. Digits reach the runner from anywhere, so nothing has to be clicked here, and it never catches a click. */
export function Tracker() {
  const ref = useRef<HTMLDivElement>(null), s = live(app.tools.state).value, fields = s.tracker;
  // Drawing explains itself; collecting points, or working on something that is there, needs a word.
  const plain = itemOf(s.tool)?.draws && !s.marks?.length && app.toolSpecs.find((t) => t.id === s.tool)?.steps[0]?.ask === 'point';
  const words = s.refusal?.say ?? (fields.length || plain ? '' : s.prompt), on = !onSheet.value && !!s.tool && (fields.length > 0 || !!words);
  useLayoutEffect(() => {
    track.el = on ? ref.current : null;
    if (track.el) { track.w = track.el.offsetWidth; track.h = track.el.offsetHeight; seatTracker(); }
  }, [on, words, fields.map((f) => f.field).join()]);
  if (!on) return null;
  const typing = fields.findIndex((f) => f.typing !== null), active = typing < 0 ? fields.findIndex((f) => !f.fixed) : typing;
  return <div ref={ref} id="track" class="surface g2">
    {fields.length > 0 && <div>{fields.map((f, i) => <span key={f.field} class={`tf g2 ${i === active ? 'on' : ''} ${f.fixed ? 'fixed' : ''}`}>{human(f.field)}
      <b class={f.field === 'angle' || f.field === 'count' ? 'short' : ''}>{f.typing ?? number(f.field, f.value)}{f.typing !== null && <i />}</b></span>)}</div>}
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

/** Esc: a box that was started is dropped. */
export const dropBox = () => { const on = !!boxFrom.value; boxFrom.value = null; return on; };
