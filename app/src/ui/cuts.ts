/** The cut planes of the 3D view as things to take hold of: switch on, light up, select, move, turn, copy. Comes with the 3D part. */
import { signal } from '@preact/signals';
import type { CutPlane, Mm, Pt, View3dCut } from '../contracts';
import { behind, cutsOf, inSpace, isOpen, patchesOf, planeOf, planesOf, turned, type P3, type Plane } from '../core/slice';
import { marker, node, plusBadge } from '../draw/canvas';
import { palettes } from '../draw/style';
import { onFace, onPlane, pickAt, toScreen } from '../view3d/index';
import { angles, axes } from '../view3d/orbit';
import { mouse } from './stage';
import { app, cutChosen, cutting, rev, say, session, show, size } from './state';
import { elements, visible, visibleBoxes } from './space';

type Colours = (typeof palettes)['light'];

/** edge, face: what a click takes or picks up. turn: the round handles at its sides. */
export interface CutGrip { readonly i: number; readonly part: 'edge' | 'face' | 'turn' }

const list = () => cutsOf(session.view.value.cut3d);
const put = (cuts: readonly CutPlane[], off = false) => session.setView({ cut3d: cuts.length ? { kind: 'many', cuts, ...(off && { off: true as const }) } : { kind: 'off' } });
const planeAt = (i: number): Plane | null => { const c = list()[i]; return c ? planeOf(app.store, app.host, c) : null; };
const chosen = () => { const i = cutChosen.value; return i !== null && isOpen(session.view.value.cut3d) && list()[i] ? i : null; };

// ───────────── the frame: the plane as far as the model goes

interface Weighed { readonly low: P3; readonly high: P3; readonly w: number }
/** Walls count more than books, and a wide ground no more than a wall. */
const weighed = (): Weighed[] => visibleBoxes().map(([b, z0, z1]) => ({ low: [b[0], b[1], z0], high: [b[2], b[3], z1], w: Math.min(8000, Math.hypot(b[2] - b[0], b[3] - b[1], z1 - z0)) ** 2 }));
/** The value that this part of everything lies below. */
function at(list: readonly Weighed[], part: number, of: (b: Weighed) => number): number {
  const goal = list.reduce((n, b) => n + b.w, 0) * part, sorted = [...list].sort((a, b) => of(a) - of(b));
  let n = 0;
  return of(sorted.find((b) => (n += b.w) >= goal) ?? sorted.at(-1)!);
}
let extent: { readonly of: string; readonly box: readonly [P3, P3] | null } | null = null;
function reach(): readonly [P3, P3] | null {
  const v = session.view.value, of = [rev.peek(), v.stories3d, v.story].join();
  if (extent?.of === of) return extent.box;
  // As far as the building goes: single things around it and a wide ground would make it far too large to take hold of.
  const boxes = weighed(), low = [0, 1, 2].map((k) => at(boxes, 0.02, (b) => b.low[k]!)), high = [0, 1, 2].map((k) => at(boxes, 0.98, (b) => b.high[k]!));
  extent = { of, box: boxes.length ? [low as unknown as P3, high as unknown as P3] : null };
  return extent.box;
}
/** In millimetres of the plane: left, bottom, right, top. */
function frameOf(p: Plane): readonly [number, number, number, number] {
  const box = reach() ?? [[-3000, -3000, 0], [3000, 3000, 3000]] as const, out = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const q = [0, 1, 2].map((a) => box[k >> a & 1]![a]! - p.at[a]!), x = q[0]! * p.u[0] + q[1]! * p.u[1] + q[2]! * p.u[2], y = q[0]! * p.v[0] + q[1]! * p.v[1] + q[2]! * p.v[2];
    out[0] = Math.min(out[0]!, x); out[1] = Math.min(out[1]!, y); out[2] = Math.max(out[2]!, x); out[3] = Math.max(out[3]!, y);
  }
  const by = 400 + 0.02 * Math.max(out[2]! - out[0]!, out[3]! - out[1]!);
  return [out[0]! - by, out[1]! - by, out[2]! + by, out[3]! + by];
}
type Spot = readonly [number, number];
/** The frame on screen, in short steps, so what lies behind the camera only leaves a gap. */
function outline(p: Plane): (Spot | null)[] {
  const [x0, y0, x1, y1] = frameOf(p), corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] as const, n = 16;
  return [0, 1, 2, 3].flatMap((k) => Array.from({ length: n }, (_, i) => { const [ax, ay] = corners[k]!, [bx, by] = corners[k + 1]!; return toScreen(inSpace(p, ax + (bx - ax) * i / n, ay + (by - ay) * i / n)); }));
}
/** An upright plane is turned at its two sides. */
function turners(p: Plane): P3[] {
  const [x0, y0, x1, y1] = frameOf(p);
  return p.normal[2] ? [] : [x0, x1].map((x) => inSpace(p, x, (y0 + y1) / 2));
}
const middleOf = (p: Plane): P3 => { const [x0, y0, x1, y1] = frameOf(p); return inSpace(p, (x0 + x1) / 2, (y0 + y1) / 2); };

/** The cut under the pointer. taken: an element lies there, or is selected, so only the edge of the plane counts. */
export function overCut(x: number, y: number, taken: boolean): CutGrip | null {
  if (!isOpen(session.view.value.cut3d)) return null;
  const now = chosen(), cuts = list(), mine = now !== null ? planeAt(now) : null;
  if (mine) for (const q of turners(mine)) { const s = toScreen(q); if (s && Math.hypot(s[0] - x, s[1] - y) <= 11) return { i: now!, part: 'turn' }; }
  let best: CutGrip | null = null, far = 9;
  cuts.forEach((_, i) => {
    const p = planeAt(i), path = p ? outline(p) : [];
    path.forEach((a, k) => {
      const b = path[(k + 1) % path.length];
      if (!a || !b) return;
      const vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1))), d = Math.hypot(a[0] + t * vx - x, a[1] + t * vy - y);
      if (d < far) { far = d; best = { i, part: 'edge' }; }
    });
  });
  if (best) return best;
  // Where nothing stands in the way, and once it is selected on its cut faces too, the whole plane can be taken.
  if (taken) {
    const h = mine && pickAt(x, y);
    return h && h.cut && Math.abs(behind(mine, h.at)) < 1 ? { i: now!, part: 'face' } : null;
  }
  const inside = (i: number) => {
    const p = cuts[i]!.off ? null : planeAt(i), q = p && onFace(x, y, p.at, p.normal);
    if (!p || !q) return false;
    const [x0, y0, x1, y1] = frameOf(p), d = [0, 1, 2].map((k) => q[k]! - p.at[k]!), a = d[0]! * p.u[0] + d[1]! * p.u[1] + d[2]! * p.u[2], b = d[0]! * p.v[0] + d[1]! * p.v[1] + d[2]! * p.v[2];
    return a > x0 && a < x1 && b > y0 && b < y1;
  };
  const i = now !== null && inside(now) ? now : cuts.findIndex((_, k) => inside(k));
  return i < 0 ? null : { i, part: 'face' };
}
let lit: CutGrip | null = null;
/** True when something else lights up now. */
export function lightCut(g: CutGrip | null): boolean {
  const same = lit?.i === g?.i && lit?.part === g?.part;
  lit = g;
  return !same;
}
/** The first click selects, the next one picks up. */
export function takeCut(g: CutGrip) {
  if (g.part === 'turn') return startCut('turn', g.i);
  if (chosen() === g.i) return startCut('move', g.i);
  session.select([], 'replace');
  cutChosen.value = g.i;
}

// ───────────── what is done with a cut

/** An upright cut through the middle, opened from the side I look from, or square to the one that is there. */
export function freshCut(kind: 'free' | 'z' = 'free'): CutPlane {
  const v = session.view.value, boxes = weighed(), m = boxes.length ? [0, 1, 2].map((k) => at(boxes, 0.5, (b) => (b.low[k]! + b.high[k]!) / 2)) as unknown as P3 : [v.centre[0], v.centre[1], 1200];
  if (kind === 'z') return { kind, z: Math.round(m[2]) };
  const from = angles(v).around, square = ((Math.round(from / 90) * 90) % 360 + 360) % 360, used = list().some((c) => c.kind === 'free' && !c.off && (c.around - square) % 180 === 0);
  return { kind, at: [Math.round(m[0]), Math.round(m[1])], around: used ? (square + (from > square ? 90 : 270)) % 360 : square };
}
export function toggleCut() {
  const now = session.view.value.cut3d, cuts = list();
  if (cutting.value) endCut(false);
  if (isOpen(now) && cuts.some((c) => !c.off)) { put(cuts, true); cutChosen.value = null; return; }
  if (cuts.length) { put(cuts.every((c) => c.off) ? cuts.map(({ off: _, ...c }) => c as CutPlane) : cuts); return; }
  put([freshCut()]);
  session.select([], 'replace');
  cutChosen.value = 0;
}
export function addCut(kind: 'free' | 'z') {
  put([...list(), freshCut(kind)]);
  session.select([], 'replace');
  cutChosen.value = list().length - 1;
}
export function turnCut(i: number) { put(list().map((c, k) => (k === i ? turned(c) : c))); }
export function hideCut(i: number) { put(list().map((c, k) => { if (k !== i) return c; const { off, ...rest } = c; return off ? rest as CutPlane : { ...c, off: true }; })); }
export function removeCut(i: number) { put(list().filter((_, k) => k !== i)); cutChosen.value = null; lit = null; }
export const cutAt = (i: number) => list()[i];

/** Looks straight at an upright cut, in one-point perspective with the cut itself to scale; at a level one from above or below. */
export function squareCut(which?: number) {
  const v = session.view.value, all = planesOf(app.store, app.host, v.cut3d), plane = planeAt(which ?? chosen() ?? list().findIndex((c) => !c.off));
  if (!plane) return;
  const parts = elements().flatMap((e) => { const solids = visible(e.id)?.built.offers.volume; return solids ? [{ id: e.id, solids }] : []; });
  const found = patchesOf(parts, plane, all.filter((p) => JSON.stringify(p) !== JSON.stringify(plane))).map((c) => c.box);
  const box = found.length ? [Math.min(...found.map((b) => b[0])), Math.min(...found.map((b) => b[1])), Math.max(...found.map((b) => b[2])), Math.max(...found.map((b) => b[3]))] as const : [0, 0, 12000, 6000] as const;
  const [x, y, z] = inSpace(plane, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2), [nx, ny, nz] = plane.normal, [w, h] = size.value;
  session.setView({ [v.name === 'iso' ? 'turnIso' : 'turn3d']: nz ? { around: 270, up: nz < 0 ? 88 : -88 } : { around: (Math.atan2(-ny, -nx) * 180 / Math.PI + 360) % 360, up: 0 }, centre: [x, y], centreZ: z,
    mmPerPixel: Math.max((box[2] - box[0]) / (w * 0.5), (box[3] - box[1]) / (h * 0.66), 1) });
}

// ───────────── in the hand

interface Held {
  readonly how: 'move' | 'turn'; readonly was: View3dCut | undefined; readonly cuts: readonly CutPlane[]; readonly i: number; readonly plane: Plane; readonly pivot: P3;
  /** How far it went towards its open side, or how much it turned. */
  by: number; raw: number; from: number; x: number; y: number; copying: boolean; always: boolean; ctrl: number;
}
let hand: Held | null = null;
/** Counts up when the hand rests, so what was left out is drawn. */
export const resting = signal(0);
let pause = 0;
/** Whether a cut is moving right now. */
export const inHand = () => pause > 0;
const rest = () => { if (pause) { clearTimeout(pause); pause = 0; resting.value++; } };
export function startCut(how: 'move' | 'turn', i = chosen() ?? 0) {
  const plane = planeAt(i);
  if (!plane || (how === 'turn' && plane.normal[2])) return;
  hand = { how, was: session.view.value.cut3d, cuts: list(), i, plane, pivot: middleOf(plane), by: 0, raw: 0, from: NaN, x: NaN, y: NaN, copying: false, always: false, ctrl: 0 };
  session.select([], 'replace');
  cutChosen.value = i;
  cutting.value = true;
  say.value = how === 'move' ? 'Click where the cut goes. Ctrl copies it, Esc cancels.' : 'Click to set the direction. Ctrl copies it, Esc cancels.';
  if (mouse.over) moveCut(mouse.x, mouse.y);
}
/** The plane as it is held now. A storey or a section line stays where it is, so what moves away from it stands by itself. */
function held(h: Held): CutPlane {
  const { plane: { at, normal: [nx, ny, nz] }, by, pivot } = h, around = (Math.atan2(-ny, -nx) * 180 / Math.PI + 360) % 360;
  if (h.how === 'turn') return { kind: 'free', at: [Math.round(pivot[0]), Math.round(pivot[1])], around: ((around + by) % 360 + 360) % 360 };
  if (nz) return { kind: 'z', z: at[2] - nz * by, ...(nz > 0 && { turned: true as const }) };
  return { kind: 'free', at: [at[0] - nx * by, at[1] - ny * by], around };
}
function apply() {
  clearTimeout(pause);
  pause = window.setTimeout(rest, 120);
  const h = hand!, next = held(h), cuts = [...h.cuts];
  if (h.copying && h.by) {
    // Into what stays: both keep the slice between them. Out of it: the first one would hide the copy, so it is switched off.
    if (h.how === 'move' && h.by < 0) cuts.push(turned(next));
    else { if (h.how === 'move') cuts[h.i] = { ...cuts[h.i]!, off: true }; cuts.push(next); }
  } else if (h.by) cuts[h.i] = { ...next, ...(cuts[h.i]!.off && { off: true as const }) };
  put(cuts);
  cutChosen.value = cuts.length > h.cuts.length ? cuts.length - 1 : h.i;
}
export function moveCut(x: number, y: number, ctrl = false) {
  const h = hand;
  if (!h) return;
  h.copying = ctrl || h.always;
  const v = session.view.value, dx = x - h.x, dy = y - h.y, { plane: { normal: n }, pivot: c } = h;
  h.x = x; h.y = y;
  if (h.how === 'turn') {
    const q: Pt | null = onPlane(x, y, c[2]), low = Math.abs(angles(v).up) < 8, now = q && !low ? Math.atan2(q[1] - c[1], q[0] - c[0]) * 180 / Math.PI : NaN;
    // Seen from the side there is no angle to point at: then it goes with the way to the left and right.
    if (low) { if (Number.isFinite(dx)) h.raw += dx * 0.4; } else if (Number.isFinite(now)) { if (Number.isNaN(h.from)) h.from = now - h.raw; h.raw = ((now - h.from) % 360 + 540) % 360 - 180; }
    const start = Math.atan2(-n[1], -n[0]) * 180 / Math.PI, to = start + h.raw, near = Math.round(to / 15) * 15;
    h.by = Math.abs(h.raw) < 1 ? 0 : Math.round((Math.abs(to - near) < 3 ? near - start : Math.round(h.raw)) * 1e6) / 1e6;
    return apply();
  }
  // It begins where the pointer enters the drawing, so nothing jumps.
  if (!Number.isFinite(dx)) return;
  const a = toScreen(c), b = toScreen([c[0] - n[0] * 1000, c[1] - n[1] * 1000, c[2] - n[2] * 1000]), sx = a && b ? (b[0] - a[0]) / 1000 : 0, sy = a && b ? (b[1] - a[1]) / 1000 : 0, l2 = sx * sx + sy * sy;
  // Seen almost along its way, it goes back and forth with the pointer up and down.
  const { back } = axes(angles(v)), flat = Math.sqrt(l2) * v.mmPerPixel < 0.25;
  h.raw += flat ? dy * v.mmPerPixel * (back[0] * n[0] + back[1] * n[1] + back[2] * n[2] > 0 ? -1 : 1) : (dx * sx + dy * sy) / l2;
  const step: Mm = [1, 10, 50, 100].find((s) => s >= v.mmPerPixel) ?? 100;
  h.by = Math.round(h.raw / step) * step;
  apply();
}
export function endCut(keep: boolean) {
  if (hand && !keep) { session.setView({ cut3d: hand.was }); cutChosen.value = hand.i; }
  hand = null;
  rest();
  cutting.value = false;
  say.value = '';
}
// Ctrl held copies, as with elements; a short tap keeps it on or off.
for (const k of ['keydown', 'keyup'] as const) addEventListener(k, (e) => {
  if (!hand || e.key !== 'Control' || e.repeat) return;
  if (k === 'keydown') hand.ctrl = e.timeStamp;
  else if (e.timeStamp - hand.ctrl < 300) hand.always = !hand.always;
  moveCut(hand.x, hand.y, k === 'keydown');
});

// ───────────── over the picture

export function paintFrames(ctx: CanvasRenderingContext2D, p: Colours) {
  if (!isOpen(session.view.value.cut3d)) return;
  const now = chosen();
  list().forEach((cut, i) => {
    const plane = planeAt(i);
    if (!plane) return;
    const path = outline(plane), on = now === i, light = on || lit?.i === i, whole = path.every(Boolean);
    ctx.beginPath();
    let go = false;
    for (const s of whole ? [...path, path[0]!] : path) { if (s) { if (go) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); } go = !!s; }
    ctx.strokeStyle = light ? p.accent : p.fine;
    ctx.lineWidth = light ? 2 : 1;
    ctx.setLineDash(cut.off ? [4, 5] : []);
    if (light && !cut.off && !hand) { ctx.globalAlpha = lit?.i === i ? 0.12 : 0.05; ctx.fillStyle = p.accent; ctx.fill(); }
    ctx.globalAlpha = light ? 1 : 0.55;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    if (!on) return;
    for (const q of turners(plane)) { const s = toScreen(q), hot = lit?.i === i && lit.part === 'turn'; if (s) node(ctx, p, s[0], s[1], hot ? 7.5 : 5.5, hot, true); }
    // The way it looks: from its middle into what stays.
    const m = middleOf(plane), far = 34 * session.view.value.mmPerPixel, a = toScreen(m), b = toScreen([m[0] + plane.normal[0] * far, m[1] + plane.normal[1] * far, m[2] + plane.normal[2] * far]);
    const l = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
    if (a && b && l > 6) {
      const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.moveTo(b[0] - ux * 7 - uy * 4.5, b[1] - uy * 7 + ux * 4.5); ctx.lineTo(b[0], b[1]); ctx.lineTo(b[0] - ux * 7 + uy * 4.5, b[1] - uy * 7 - ux * 4.5);
      ctx.stroke();
    }
    if (hand && a) {
      marker(ctx, p, a[0], a[1], hand.how === 'turn' ? `${Math.round(hand.by * 10) / 10}°` : show(Math.abs(hand.by)), false);
      if (hand.copying && Number.isFinite(hand.x)) { const r = ctx.canvas.getBoundingClientRect(); plusBadge(ctx, p, hand.x - r.left + 14, hand.y - r.top + 14); }
    }
  });
}
