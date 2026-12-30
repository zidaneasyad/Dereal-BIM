/** Pure geometry helpers for the measuring tape (never writes to the store). */
import type { Mm, Pt, ToolSpec } from '../../contracts';

export type Pt3 = readonly [Mm, Mm, Mm];

/** ToolSpec run by the standard tool runner: snaps, Shift lock, tracker, typed lengths, and Backspace all come for free. */
export const measureTool: ToolSpec = {
  id: 'measure',
  command: '',
  then: 'finish',
  steps: [{
    key: 'pts', ask: 'point', corners: true, fields: ['length', 'angle'],
    prompt: 'Click to measure. Enter links dimensions, Backspace undoes a point, Esc clears',
  }],
  calls: () => null,
};

export interface MeasureSummary {
  readonly segments: readonly { readonly a: Pt; readonly b: Pt; readonly len: Mm }[];
  readonly total: Mm;
  readonly closed: boolean;
  readonly area: number; // m2
  readonly dx: Mm;
  readonly dy: Mm;
  readonly angle: number; // deg
}

/** Computes segment lengths, total/perimeter, area (when closed), and active delta/angle. */
export function measureSummary(pts: readonly Pt[], closed: boolean): MeasureSummary {
  const segs: { a: Pt; b: Pt; len: Mm }[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len });
    total += len;
  }
  if (closed && pts.length > 2) {
    const a = pts.at(-1)!, b = pts[0]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len });
    total += len;
  }
  let area = 0;
  if (closed && pts.length > 2) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
      area += (p[0] * q[1] - q[0] * p[1]) / 2;
    }
    area = Math.abs(area) / 1e6;
  }
  const last = segs.at(-1);
  const dx = last ? last.b[0] - last.a[0] : 0;
  const dy = last ? last.b[1] - last.a[1] : 0;
  const angle = last ? Math.atan2(dy, dx) * 180 / Math.PI : 0;
  return { segments: segs, total, closed: closed && pts.length > 2, area, dx, dy, angle };
}

/** True 3D distance, horizontal (flat XY) distance, and vertical height difference. */
export function measure3d(a: Pt3, b: Pt3): { readonly trueLen: Mm; readonly flat: Mm; readonly height: Mm } {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const flat = Math.hypot(dx, dy);
  return { trueLen: Math.hypot(flat, dz), flat, height: Math.abs(dz) };
}

/** Keeps recorded Z values aligned with the tool's mark count across clicks, typed lengths, Backspace, and Esc. */
export function syncZMarks(zMarks: number[], count: number, hoverZ: number): void {
  if (count <= 0) { zMarks.length = 0; return; }
  if (zMarks.length > count) { zMarks.length = count; return; }
  while (zMarks.length < count) zMarks.push(hoverZ);
}

/** Computes outward-offset dimension line anchors for a measuring chain or closed polygon. */
export function measureDimLines(
  pts: readonly Pt[],
  closed: boolean,
  offset = 350,
): { readonly a: Pt; readonly b: Pt; readonly line: Pt }[] {
  let sign = 1;
  if (closed && pts.length > 2) {
    let signed = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
      signed += (p[0] * q[1] - q[0] * p[1]) / 2;
    }
    sign = signed > 0 ? -1 : 1;
  }
  const out: { a: Pt; b: Pt; line: Pt }[] = [];
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const nx = (-dy / len) * sign, ny = (dx / len) * sign;
    out.push({ a, b, line: [(a[0] + b[0]) / 2 + nx * offset, (a[1] + b[1]) / 2 + ny * offset] });
  }
  return out;
}
