import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Box, Derived, ElementRecord, HitResult, Id, LayerRecord, MaterialRecord, ModelView, Pt, SceneApi, SceneLook, ToolInput, ToolSpec, TrackerField, ViewState } from '../contracts';
import { modelBox } from '../core/command/list';
import { band } from '../core/geo/band';
import { region } from '../core/geo/region';
import { outer } from '../core/group';
import { num } from '../core/num';
import { createCanvas, type Canvas } from '../draw/canvas';
import { createSheetCanvas } from '../sheet/canvas';
import { paperSize } from '../sheet/paper';
import { bands, sizes } from './docks';
import { Icon } from './icons';
import { panelShown } from './panel';
import { app, boxFrom, call, gear, group, has, human, inPlan, layers, leave, live, onSheet, palette, rev, run, session, setting, sheets, show, showDeg, size, toolId, viewName } from './state';
import { allItems, applyTo, itemOf, pickUp, focusWords, quickCommands, runQuick, stop, usable, use } from './tools';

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
const pixel = (p: Pt): readonly [number, number] => {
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
const mouse = { x: 0, y: 0, over: false, tab: 0 };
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
const tools = (first: (s: ToolSpec['steps'][number]) => boolean) => allItems().flatMap((i) => (i.draws || !usable(i) ? [] : i.specs.filter((s) => s.steps[0] && first(s.steps[0])).slice(0, 1).map((spec) => ({ item: i, spec }))));
/** Starts a change that already knows the place that was clicked. */
const withPart = (spec: ToolSpec, el: Id, part?: string): Partial<ToolInput> => ({ parts: { [spec.steps[0]!.key]: { el, ...(part && { part }) } } });

function choose(hit: HitResult | undefined, shift: boolean, at: Pt | null) {
  const now = session.selection.value;
  if (hit && gear.value) gear.value = false;
  if (shift) { if (hit) session.select([hit.id], 'toggle'); palette.value = null; return; }
  if (!now.length) { if (hit) session.select([hit.id], 'replace'); return; }
  // While something is selected everything else is locked: a click beside it only lets go.
  // With groups suspended I go from one member to the next, so that click selects.
  if (!hit || !now.includes(hit.id)) return session.select(hit && session.suspended.value ? [hit.id] : [], 'replace');
  session.point(hit.id);
  if (!at) return;
  if (hit.what === 'handle') {
    const t = tools(() => true).find((x) => x.item.id === 'edit.stretch');
    if (t) {
      use(t.item, t.spec, withPart(t.spec, hit.id, hit.part));
      palette.value = { id: hit.id, at, part: hit.part! };
      return;
    }
  }
  palette.value = { id: hit.id, at, ...(hit.part && { part: hit.part }) };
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

let swallow = false;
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
    const id = scene?.pick(e.clientX, e.clientY);
    return choose(id ? { id, what: 'body', dist: 0 } : undefined, e.shiftKey, null);
  }
  if (!p) return;
  const from = boxFrom.value;
  if (from) {
    // Left to right takes what is fully inside, right to left everything it touches.
    const ids = app.hit.box([Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.max(from[0], p[0]), Math.max(from[1], p[1])], p[0] < from[0], model());
    batch(() => { boxFrom.value = null; session.select(ids, e.shiftKey ? 'add' : 'replace'); });
    return;
  }
  const now = session.selection.value;
  if (e.altKey) { const h = hits(p)[0]; if (h) (e.ctrlKey ? applyTo : pickUp)(h.id); return; }
  const h = (now.length && !e.shiftKey && hits(p, now)[0]) || (!now.length || e.shiftKey || session.suspended.value ? hits(p)[0] : undefined);
  if (!h && (!now.length || e.shiftKey)) { boxFrom.value = p; return; }
  choose(h, e.shiftKey, p);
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
    if (palette.value && farFromPalette()) palette.value = null;
  } else if (boxFrom.value) drawBox();
  hover(e.shiftKey);
}
/** Shows what a click would take. Nothing while something is selected, because then the rest is locked. */
function hover(shift: boolean) {
  const free = inPlan.value && mouse.over && !toolId.value && !boxFrom.value && (shift || !session.selection.value.length), p = free && ground(mouse.x, mouse.y);
  canvas?.hover(p ? hits(p)[0]?.id ?? null : null);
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

/** Beside a point, on the other side when a dock, the panel or an edge is in the way. */
function seat(el: HTMLElement, w: number, h: number, x: number, y: number, dx: number, dy: number) {
  const [W, H] = size.value, side = panelShown.value || gear.value ? setting('workspace.panelSide') : null, strip = sizes.value.panel + 24;
  const l0 = side === 'left' ? strip : 8, r0 = (side === 'right' ? W - strip : W) - 8, t0 = bands.value.top, b0 = H - bands.value.bottom;
  let l = x + dx, t = y + dy;
  if (l + w > r0) l = x - Math.abs(dx) - w;
  if (t + h > b0) t = y - Math.abs(dy) - h;
  el.style.transform = `translate(${Math.round(clamp(l, l0, Math.max(l0, r0 - w)))}px,${Math.round(clamp(t, t0, Math.max(t0, b0 - h)))}px)`;
}
const track: { el: HTMLElement | null; w: number; h: number } = { el: null, w: 0, h: 0 };
const seatTracker = () => { if (track.el) seat(track.el, track.w, track.h, mouse.x, mouse.y, 18, 16); };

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

const QUICK: Record<string, readonly [string, string]> = { 'wall.reverse': ['Swap outside and inside', 'flip'], 'door.centre': ['Centre between the walls', 'onlines'], 'window.centre': ['Centre between the walls', 'onlines'], 'opening.centre': ['Centre between the walls', 'onlines'],
  'door.flip': ['Flip side', 'flip'], 'door.hinge': ['Swap hinge', 'mirror'], 'window.flip': ['Flip side', 'flip'], 'window.hinge': ['Swap hinge', 'mirror'],
  'slab.attach': ['Follow the walls of this room', 'lock'], 'slab.detach': ['Let go of the walls', 'unlock'] };
/** Join or leave apart, at an end that meets something. */
function jointHere(el: ElementRecord, part: string) {
  const i = part === 'end.start' ? 0 : 1, cmd = `${el.k}.jointOverride`;
  if (!has(cmd)) return [];
  const apart = (app.resolve(el).set.joint as readonly string[])[i] === 'apart', met = app.derive.of(el.id)?.joined?.slices.some((s) => s.ends[i].joint !== 'free');
  return apart || met ? [{ name: apart ? 'Join' : 'Leave apart', icon: apart ? 'corner' : 'split', run: () => { run(call(cmd, { el: el.id, end: i ? 'end' : 'start', do: apart ? 'auto' : 'apart' })); } }] : [];
}
/** Only what this spot allows, six at most. */
const spot = computed(() => {
  const p = palette.value, el = p && app.store.element(p.id);
  if (!p || !el) return [];
  const kind = p.part && app.derive.of(p.id)?.built.handles.find((h) => h.name === p.part)?.kind;
  const what = kind === 'end' || kind === 'corner' ? kind : p.part ? 'edge' : null;
  const changes = tools((s) => (!s.only?.base || s.only.base.includes(el.shape.base)) && (s.ask === 'part' || s.ask === 'element') && (s.only?.part ? s.only.part === what || (s.only.part === 'end' && what === 'corner') : s.ask === 'element' && what !== 'end' && what !== 'corner'));
  return [
    ...(kind === 'end' ? jointHere(el, p.part!) : []),
    ...quickCommands(el.k).filter((c) => c.name !== (app.resolve(el).set.followWalls === 'off' ? 'slab.detach' : 'slab.attach')).slice(0, 3).map((c) => ({ name: QUICK[c.name]?.[0] ?? human(c.name.replace(/^.*\./, '')), icon: QUICK[c.name]?.[1] ?? 'flip', run: () => runQuick(c.name, [el.id]) })),
    // What its own tool can do to an element that is there, such as cutting a hole in this floor.
    ...allItems().flatMap((i) => (i.draws && i.id === el.k ? i.specs.filter((s) => s.steps[0]?.ask === 'element' && s.steps[0].only).map((spec) => ({ name: human(spec.mode ?? i.name), icon: 'opening', run: () => use(i, spec, withPart(spec, el.id)) })) : [])),
    ...changes.map(({ item, spec }) => ({ name: item.name, icon: item.icon, run: () => use(item, spec, withPart(spec, el.id, p.part)) })),
  ].slice(0, 6);
});
let palEl: { readonly current: HTMLElement | null } | null = null;
/** While stretching: the pointer has clearly left both the handle and the palette beside it. */
function farFromPalette(): boolean {
  const r = palEl?.current?.getBoundingClientRect(), [x, y] = pixel(palette.value!.at);
  return !!r && (mouse.x < Math.min(r.left, x) - 24 || mouse.x > Math.max(r.right, x) + 24 || mouse.y < Math.min(r.top, y) - 24 || mouse.y > Math.max(r.bottom, y) + 24);
}
export function Palette() {
  const ref = useRef<HTMLDivElement>(null), p = palette.value, list = spot.value;
  if (p) live(session.view).value;
  useLayoutEffect(() => { if (ref.current && p) { const [x, y] = pixel(p.at); seat(ref.current, list.length * 31 + 9, 40, x, y, 16, toolId.value ? -60 : -19); } });
  palEl = ref;
  if (!p || !list.length || !inPlan.value || (toolId.value && toolId.value !== 'edit.stretch')) return null;
  return <div ref={ref} id="pal" class="surface g2" role="toolbar" aria-label="Change here">
    {list.map((b) => <button key={b.name} class="btn g2" aria-label={b.name} data-tip={b.name} onClick={() => { palette.value = null; stop(); b.run(); }}><Icon name={b.icon} /></button>)}
  </div>;
}
/** Esc: a box that was started is dropped. */
export const dropBox = () => { const on = !!boxFrom.value; boxFrom.value = null; return on; };
