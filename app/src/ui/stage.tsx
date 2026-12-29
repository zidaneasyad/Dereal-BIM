import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Box, Derived, Grip, Id, LayerRecord, MaterialRecord, ModelView, Pt, SceneApi, SceneLook, TrackerField, ViewState } from '../contracts';
import { modelBox } from '../core/command/list';
import { band } from '../core/geo/band';
import { region } from '../core/geo/region';
import { outer } from '../core/group';
import { num } from '../core/num';
import { gripAt } from '../core/tool/grip';
import { createCanvas, type Canvas } from '../draw/canvas';
import { createSheetCanvas } from '../sheet/canvas';
import { paperSize } from '../sheet/paper';
import { bands, sizes } from './docks';
import { begin, clearWay, under } from './palette';
import { panelShown } from './panel';
import { app, boxFrom, gear, human, inPlan, layers, leave, live, onSheet, rev, session, setting, sheets, show, showDeg, size, toolId, viewName } from './state';
import { applyTo, itemOf, pickUp, focusWords } from './tools';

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
  else {
    const off = new Set(layers.value.filter((l) => l.hidden).map((l) => l.id));
    for (const r of app.store.project.records.values()) {
      if (!('shape' in r) || (chosen.length ? !chosen.includes(r.id) : off.has(r.layer ?? app.host.modules.get(r.k)?.defaultLayer ?? ''))) continue;
      const p = app.derive.of(r.id)?.placed;
      if (p && p.box.every(Number.isFinite)) boxes.push([p.box, p.z[0], p.z[1]]);
    }
  }
  if (!boxes.length) boxes.push([[0, 0, 12000, 9000], 0, 0]);
  const { r, f, s, c } = camera(v), xs: number[] = [], ys: number[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [b, z0, z1] of boxes) for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of v.name === 'plan' || sheet ? [0] : [z0 - 1200, z1 - 1200]) {
    const sx = r[0] * x + r[1] * y, sy = (f[0] * x + f[1] * y) * s + z * c;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  const [w, h] = size.value, strip = sizes.value.panel + 32, right = setting('workspace.panelSide') === 'right';
  const room = [right ? 24 : strip, bands.value.top + 8, right ? w - strip : w - 24, h - bands.value.bottom - 8] as const;
  const m = clamp(Math.max((x1 - x0) / (room[2] - room[0]), (y1 - y0) / (room[3] - room[1])) * (v.name === '3d' && !sheet ? 1.2 : 1.06), sheet ? 0.02 : chosen.length ? 2 : 0.67, 1500);
  const x = (x0 + x1) / 2 - ((room[0] + room[2]) / 2 - w / 2) * m, y = ((y0 + y1) / 2 - (h / 2 - (room[1] + room[3]) / 2) * m) / s;
  session.setView({ mmPerPixel: m, centre: [r[0] * x + f[0] * y, r[1] * x + f[1] * y] });
}

// ───────────── the drawing and 3D

let canvas: Canvas | null = null, sheetCanvas: ReturnType<typeof createSheetCanvas> | null = null;

let scene: SceneApi | null = null, loading: Promise<void> | null = null, asked = 0, shown = false, seen = new Map<Id, Derived | null>(), dirty = true;
const ready = signal(false);
function load3d(el: HTMLCanvasElement) {
  return loading ??= (async () => {
    const s = (await import('../view3d/index')).scene;
    await s.prepare(el);
    scene = s;
    ready.value = true;
  })().catch((e) => { loading = null; console.error(e); });
}
const visible = (id: Id): Derived | null => {
  const e = app.store.element(id), l = e && app.store.get(e.layer ?? app.host.modules.get(e.k)?.defaultLayer ?? '') as LayerRecord | undefined;
  return e && !l?.hidden ? app.derive.of(id) : null;
};
/** Puts only the elements whose result changed on the scene's list. Neighbours at a joint are found this way too. */
function refresh3d() {
  const next = new Map<Id, Derived | null>(), stale: Id[] = [];
  for (const r of app.store.project.records.values()) if ('shape' in r) next.set(r.id, visible(r.id));
  for (const [id, d] of next) if (seen.get(id) !== d) stale.push(id);
  for (const id of seen.keys()) if (!next.has(id)) stale.push(id);
  seen = next;
  if (stale.length) scene!.stale(stale);
}
function paint3d() {
  asked = 0;
  const v = session.view.value;
  if (!scene || v.name === 'plan' || onSheet.value) return;
  const ids = session.selection.value;
  if (shown && !dirty) return scene.repaint(v, ids);
  refresh3d();
  const g = session.settings.get.bind(session.settings);
  const how: SceneLook = {
    sky: g('scene.sky'), skyColour: g('scene.skyColour'), ground: g('scene.ground'), groundColour: g('scene.groundColour'), groundLevel: g('scene.groundLevel'), shadows: g('scene.shadows'),
    colourOf: (mat) => (app.store.get(mat) as MaterialRecord | undefined)?.colour ?? '#dddddd',
  };
  scene.show(v, ids, (id) => { const d = seen.get(id); return d ? { id, solids: d.built.offers.volume ?? [] } : null; }, how);
  shown = true;
  dirty = false;
}
function watch3d() {
  effect(() => {
    rev.value;
    for (const k of ['scene.sky', 'scene.skyColour', 'scene.ground', 'scene.groundColour', 'scene.groundLevel', 'scene.shadows', 'theme'] as const) setting(k);
    dirty = true;
  });
  app.store.onCommit((c) => { if ([...c.changes.values()].some((x) => (x.after ?? x.before)?.k === 'material')) seen = new Map(); });
  effect(() => {
    live(session.view).value; live(session.selection).value; rev.value; size.value; setting('theme'); setting('scene.sky'); setting('scene.skyColour'); setting('scene.ground');
    setting('scene.groundColour'); setting('scene.groundLevel'); setting('scene.shadows');
    if (!ready.value) return;
    if (viewName.value === 'plan' || onSheet.value) { if (shown) { scene!.hide(); shown = false; } }
    else if (!asked) asked = requestAnimationFrame(paint3d);
  });
}

// ───────────── what is under the pointer

const geo = { ...band, ...region };
const model = (): ModelView => ({ store: app.store, derive: app.derive, modules: app.host.modules, geo, num } as unknown as ModelView);
export const mouse = { x: 0, y: 0, over: false, tab: 0 };
/** Handles show only on what is selected, so for anything else they come last: a click takes what is seen under it. */
const hits = (p: Pt, among: 'all' | readonly Id[] = 'all') => {
  const list = app.hit.at(p, 8 * session.view.value.mmPerPixel, model(), among);
  return among === 'all' ? [...list.filter((h) => h.what !== 'handle'), ...list.filter((h) => h.what === 'handle')] : list;
};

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
const turns = (e: MouseEvent | KeyboardEvent) => e.shiftKey && viewName.value !== 'plan' && !onSheet.value;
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
let middle = 0, held: { x: number; y: number; pivot: Pt | null } | null = null, last = { t: 0, x: 0, y: 0 };

function press(e: PointerEvent) {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = true;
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
  if (toolId.value && p) { app.tools.move(p, { shift: e.shiftKey }); app.tools.click(); focusWords(); return; }
  if (viewName.value !== 'plan') {
    const id = scene?.pick(e.clientX, e.clientY), now = session.selection.value;
    if (gear.value) gear.value = false;
    return session.select(id && (!now.length || e.shiftKey || session.suspended.value) ? [id] : [], e.shiftKey ? id ? 'toggle' : 'add' : 'replace');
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
  const { grip, other } = aimAt(p, e.shiftKey);
  if (gear.value && (grip || other)) gear.value = false;
  if (grip) { session.point(grip.id); begin(grip); }
  else if (other) session.select([other], e.shiftKey ? 'toggle' : 'replace');
  else if (session.selection.value.length && !e.shiftKey) session.select([], 'replace');
  else boxFrom.value = p;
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
    const p = ground(e.clientX, e.clientY);
    if (p) app.tools.move(p, { shift: e.shiftKey });
    seatTracker();
    clearWay();
  } else if (boxFrom.value) drawBox();
  hover(e.shiftKey);
}
/** Shows what a click would do: which element it takes, or which node, side or body of the selection it acts on. */
function hover(shift: boolean) {
  const p = inPlan.value && mouse.over && !toolId.value && !boxFrom.value && ground(mouse.x, mouse.y), { grip = null, other = null } = p ? aimAt(p, shift) : {};
  canvas?.hover(other);
  canvas?.grip(grip);
  if (stage) stage.dataset.grip = grip ? grip.line ? across(grip) : grip.what : '';
}
/** The arrow that points the way a side can go. */
function across({ line }: Grip): string {
  const { a, b } = line!, d = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 360) % 180;
  return ['ns', 'nwse', 'ew', 'nesw'][Math.round(d / 45) % 4]!;
}
function release(e: PointerEvent) {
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
    canvas = createCanvas(app);
    canvas.attach(base.current!, top.current!);
    sheetCanvas = createSheetCanvas(app, base.current!, top.current!);
    fit();
    watch3d();
    box.current!.addEventListener('wheel', wheel, { passive: false });
    // 3D is fetched after the plan has painted, so the first switch is quick.
    const soon = () => { load3d(solid.current!); };
    requestAnimationFrame(() => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(soon, { timeout: 4000 }) : soon()), 200));
    effect(() => { if (viewName.value !== 'plan') load3d(solid.current!); });
    // Shift alone, with the mouse at rest, already shows what the next movement does.
    for (const k of ['keydown', 'keyup'] as const) addEventListener(k, (e) => { if (held && e.key === 'Shift') box.current!.classList.toggle('turn', turns(e)); });
    // A tool that starts, or a view that moves under a resting mouse, aims at where the mouse is now.
    effect(() => { live(session.view).value; if (toolId.value && inPlan.value && mouse.over && !held) { const p = ground(mouse.x, mouse.y); if (p) untracked(() => app.tools.move(p, { shift: false })); } });
    // When an action ends, or the selection changes, the resting mouse shows what the next click does.
    effect(() => { toolId.value; live(session.selection).value; live(session.suspended).value; rev.value; untracked(() => hover(false)); });
    // A layout opens fitted.
    effect(() => { if (onSheet.value) queueMicrotask(fit); });
  }, []);
  const flat = viewName.value === 'plan' || !!onSheet.value;
  return <div ref={box} id="stage" class={flat && toolId.value ? 'drawing' : ''}
    onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onPointerLeave={() => { mouse.over = false; hover(false); }} onContextMenu={(e) => e.preventDefault()}>
    <canvas ref={base} role="img" aria-label="Drawing" /><canvas ref={top} aria-hidden="true" /><canvas ref={solid} id="c3" role="img" aria-label="3D view" />
  </div>;
}

// ───────────── what floats by the pointer

export const screenOf = (g: Grip) => pixel(g.at);
/** Beside a point, on the other side when a dock, the panel or an edge is in the way. */
export function seat(el: HTMLElement, w: number, h: number, x: number, y: number, dx: number, dy: number) {
  const [W, H] = size.value, side = panelShown.value || gear.value ? setting('workspace.panelSide') : null, strip = sizes.value.panel + 24;
  const l0 = side === 'left' ? strip : 8, r0 = (side === 'right' ? W - strip : W) - 8, t0 = bands.value.top, b0 = H - bands.value.bottom;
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
  const words = s.refusal?.say ?? (fields.length || plain ? '' : s.prompt), on = inPlan.value && !!s.tool && (fields.length > 0 || !!words);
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
