// Camera moves as plain functions: each takes a ViewState and returns a new one. No three.js in here.
import type { Pt, ViewState } from '../contracts';

export const FOV = 40; // degrees, top to bottom
export const EYE = 1200; // mm: the height the camera turns around
export type Size = readonly [width: number, height: number];

const rad = (d: number) => d * Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const angles = (v: ViewState) => v.name === '3d' ? v.turn3d : v.name === 'iso' ? v.turnIso : { around: 270, up: 90 };

/** Right and away on the ground, and how flat the camera looks. */
function axes(v: ViewState) {
  const o = angles(v), a = rad(o.around), u = rad(o.up);
  return { r: [-Math.sin(a), Math.cos(a)] as const, f: [-Math.cos(a), -Math.sin(a)] as const, s: Math.sin(u), c: Math.cos(u) };
}

/** The plan point under a pixel, on the level the camera turns around. Null on the sky. */
export function groundAt(v: ViewState, px: number, py: number, [w, h]: Size): Pt | null {
  const m = v.mmPerPixel, dx = (px - w / 2) * m, dy = (h / 2 - py) * m, { r, f, s, c } = axes(v);
  let x = dx, y = dy / s;
  if (v.name === '3d') {
    const far = h * m / (2 * Math.tan(rad(FOV / 2))), low = far * s - dy * c;
    if (low < far * 0.02) return null;
    const t = far * s / low;
    x = dx * t;
    y = t * (far * c + dy * s) - far * c;
  }
  return [v.centre[0] + r[0] * x + f[0] * y, v.centre[1] + r[1] * x + f[1] * y];
}

/** Middle-button drag by dx, dy pixels: the ground follows the hand. */
export function pan(v: ViewState, dx: number, dy: number): ViewState {
  const { r, f, s } = axes(v), x = -dx * v.mmPerPixel, y = dy * v.mmPerPixel / Math.max(0.25, s);
  return { ...v, centre: [v.centre[0] + r[0] * x + f[0] * y, v.centre[1] + r[1] * x + f[1] * y] };
}

/** factor above 1 goes away. The point under the pointer stays there. */
export function zoomAt(v: ViewState, px: number, py: number, factor: number, size: Size, min = 0.67, max = 1500): ViewState {
  const mmPerPixel = clamp(v.mmPerPixel * factor, min, max);
  if (mmPerPixel === v.mmPerPixel) return v;
  const next = { ...v, mmPerPixel }, a = groundAt(v, px, py, size), b = groundAt(next, px, py, size);
  return a && b ? { ...next, centre: [v.centre[0] + a[0] - b[0], v.centre[1] + a[1] - b[1]] } : next;
}

/** Turns the plan point `centre` with the camera, so that `pivot` stays where it is on screen. */
function about(centre: Pt, pivot: Pt | undefined, turned: number): Pt {
  if (!pivot) return centre;
  const c = Math.cos(rad(turned)), s = Math.sin(rad(turned)), x = centre[0] - pivot[0], y = centre[1] - pivot[1];
  return [pivot[0] + c * x - s * y, pivot[1] + s * x + c * y];
}

/** Shift + middle drag in 3D. pivot: the middle of the selection; left out = the middle of the screen. */
export function orbit(v: ViewState, dx: number, dy: number, pivot?: Pt): ViewState {
  const around = (v.turn3d.around - dx * 0.35 + 360) % 360, up = clamp(v.turn3d.up + dy * 0.3, 4, 88);
  return { ...v, centre: about(v.centre, pivot, -dx * 0.35), turn3d: { around, up } };
}

/** F4 again, or a sideways drag in isometric: the next corner (step -1 goes back). */
export function nextCorner(v: ViewState, step: 1 | -1 = 1, pivot?: Pt): ViewState {
  return { ...v, centre: about(v.centre, pivot, 90 * step), turnIso: { ...v.turnIso, around: (v.turnIso.around + 90 * step + 360) % 360 } };
}
