/** Measuring tape overlay, 3D corner/edge Z tracking, and Enter-to-linked-dimensions conversion. Never modifies the store while measuring. */
import type { Pt } from '../contracts';
import { measure3d, measureSummary, type Pt3 } from '../core/tool/measure';
import { setMeasurePainter } from '../draw/canvas';
import { app, call, inPlan, inSection, onMaster, onSheet, run, say, session, show, showDeg, storyId } from './state';
import { promptOpenPlan, stop } from './tools';

/** Recorded Z coordinates per clicked mark when measuring in 3D/Iso. */
const zMarks: number[] = [];
let hoverZ = 0;

export const setHoverZ = (z: number) => { hoverZ = z; };
export const pushZ = (z: number) => { zMarks.push(z); };
export const popZ = () => { zMarks.pop(); };
export const clearZ = () => { zMarks.length = 0; };
export const points3d = (pts: readonly Pt[], cursor: Pt | null): Pt3[] => {
  const out = pts.map((p, i): Pt3 => [p[0], p[1], zMarks[i] ?? 0]);
  if (cursor) out.push([cursor[0], cursor[1], hoverZ]);
  return out;
};

/** Pill label on Canvas2D at (x, y) in CSS px. */
function tag(ctx: CanvasRenderingContext2D, p: { readonly accent: string; readonly handle: string; readonly floor: string }, x: number, y: number, text: string, muted = false) {
  ctx.save();
  ctx.font = muted ? '11px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif' : '600 11.5px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 10, h = muted ? 17 : 19;
  ctx.fillStyle = p.floor;
  ctx.globalAlpha = muted ? 0.85 : 0.94;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 4);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = muted ? 'rgb(120 120 128 / 0.35)' : p.accent;
  ctx.lineWidth = muted ? 0.75 : 1;
  ctx.stroke();
  ctx.fillStyle = muted ? '#6e6e73' : p.accent;
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

export function paintMeasure2D(
  ctx: CanvasRenderingContext2D,
  marks: readonly Pt[],
  cursor: Pt | null,
  p: { readonly accent: string; readonly handle: string; readonly floor: string },
  X: (x: number) => number,
  Y: (y: number) => number,
): void {
  const closed = marks.length > 3 && Math.hypot(marks[0]![0] - marks.at(-1)![0], marks[0]![1] - marks.at(-1)![1]) < 1;
  const pts = closed ? marks.slice(0, -1) : cursor && marks.length ? [...marks, cursor] : [...marks];
  if (!pts.length) return;
  const sum = measureSummary(pts, closed);
  ctx.save();
  if (sum.closed) {
    ctx.fillStyle = p.accent;
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    pts.forEach((pt, i) => (i ? ctx.lineTo(X(pt[0]), Y(pt[1])) : ctx.moveTo(X(pt[0]), Y(pt[1]))));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  sum.segments.forEach(({ a, b }) => { ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(b[0]), Y(b[1])); });
  ctx.stroke();
  ctx.setLineDash([]);

  // Horizontal & vertical legs + angle for the active (last) segment
  const active = !sum.closed && sum.segments.at(-1);
  if (active && Math.abs(sum.dx) > 1 && Math.abs(sum.dy) > 1) {
    const corner: Pt = [active.b[0], active.a[1]];
    ctx.strokeStyle = 'rgb(120 120 128 / 0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(X(active.a[0]), Y(active.a[1]));
    ctx.lineTo(X(corner[0]), Y(corner[1]));
    ctx.lineTo(X(active.b[0]), Y(active.b[1]));
    ctx.stroke();
    ctx.setLineDash([]);
    tag(ctx, p, X((active.a[0] + corner[0]) / 2), Y(corner[1]) + (sum.dy >= 0 ? 12 : -12), show(Math.abs(sum.dx)), true);
    tag(ctx, p, X(corner[0]) + (sum.dx >= 0 ? 28 : -28), Y((active.a[1] + active.b[1]) / 2), show(Math.abs(sum.dy)), true);
    tag(ctx, p, X(active.a[0]) + (sum.dx >= 0 ? 24 : -24), Y(active.a[1]) + (sum.dy >= 0 ? -12 : 12), `${showDeg(Math.round(Math.abs(sum.angle) * 10) / 10)}°`, true);
  }

  for (const s of sum.segments) {
    tag(ctx, p, X((s.a[0] + s.b[0]) / 2), Y((s.a[1] + s.b[1]) / 2), show(s.len));
  }
  for (const pt of pts) {
    ctx.fillStyle = p.handle; ctx.strokeStyle = p.accent; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(X(pt[0]), Y(pt[1]), 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (sum.segments.length > 1) {
    const label = sum.closed
      ? `Perimeter ${show(sum.total)} · Area ${sum.area.toFixed(2)} m²`
      : `Total ${show(sum.total)}`;
    const cx = pts.reduce((n, q) => n + q[0], 0) / pts.length;
    const cy = pts.reduce((n, q) => n + q[1], 0) / pts.length;
    tag(ctx, p, X(cx), Y(cy) + (sum.closed ? 0 : -26), label);
  }
  ctx.restore();
}

export function paintMeasure3D(
  ctx: CanvasRenderingContext2D,
  marks: readonly Pt[],
  cursor: Pt | null,
  p: { readonly accent: string; readonly handle: string; readonly floor: string },
  toScreen: (q: Pt3) => readonly [number, number] | null,
): void {
  const closed = marks.length > 3 && Math.hypot(marks[0]![0] - marks.at(-1)![0], marks[0]![1] - marks.at(-1)![1]) < 1;
  const pts = closed ? points3d(marks.slice(0, -1), null) : points3d(marks, cursor);
  if (pts.length < 1) return;
  const segCount = closed ? pts.length : pts.length - 1;
  ctx.save();
  for (let i = 0; i < segCount; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const sa = toScreen(a), sb = toScreen(b);
    if (!sa || !sb) continue;
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(sa[0], sa[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke();
    ctx.setLineDash([]);
    const m = measure3d(a, b);
    const label = m.height > 1 ? `${show(m.trueLen)} (flat ${show(m.flat)} · Δz ${show(m.height)})` : show(m.trueLen);
    tag(ctx, p, (sa[0] + sb[0]) / 2, (sa[1] + sb[1]) / 2, label);
    // Flat & vertical helper legs when height differs
    if (m.height > 1) {
      const corner: Pt3 = [b[0], b[1], a[2]], sc = toScreen(corner);
      if (sc) {
        ctx.strokeStyle = 'rgb(120 120 128 / 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(sa[0], sa[1]); ctx.lineTo(sc[0], sc[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  for (const pt of pts) {
    const s = toScreen(pt);
    if (!s) continue;
    ctx.fillStyle = p.handle; ctx.strokeStyle = p.accent; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(s[0], s[1], 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

/** Converts the current measuring chain into real linked dimensions in ONE undo step. */
export function commitMeasureAsDimensions(): boolean {
  const marks = app.tools.state.value.marks ?? [];
  if (!inPlan.value || onMaster.value) {
    say.value = 'Switch to a plan, section, or elevation to turn a measurement into linked dimensions.';
    return false;
  }
  const closed = marks.length > 3 && Math.hypot(marks[0]![0] - marks.at(-1)![0], marks[0]![1] - marks.at(-1)![1]) < 1;
  const pts = closed ? marks.slice(0, -1) : marks;
  if (pts.length < 2) {
    say.value = 'Click at least two points to make dimensions.';
    return false;
  }
  const story = inSection.value ?? storyId.value;
  const calls = [];
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const nx = -dy / len, ny = dx / len;
    const mid: Pt = [(a[0] + b[0]) / 2 + nx * 350, (a[1] + b[1]) / 2 + ny * 350];
    calls.push(call('dimension.draw', { points: [a, b], line: mid, along: 'aligned', story }));
  }
  if (!calls.length) return false;
  const res = run(...calls);
  if (res?.ok) { clearZ(); stop(); return true; }
  return false;
}

setMeasurePainter(paintMeasure2D);
export const startMeasure = () => {
  if (onSheet.value) return promptOpenPlan();
  clearZ();
  session.select([], 'replace');
  app.tools.start('measure');
};
