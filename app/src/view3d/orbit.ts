// Camera moves as plain functions: each takes a ViewState and returns a new one. No three.js in here.
import type { Orbit, Pt, ViewState } from '../contracts';

export const FOV = 40; // degrees, top to bottom
export const EYE = 1200; // mm: default height the camera turns around
export const MIN_UP = -88;
export const MAX_UP = 88;
export type Size = readonly [width: number, height: number];
export type P3 = readonly [number, number, number];

const rad = (d: number) => d * Math.PI / 180;
const TAN_HALF = Math.tan(rad(FOV / 2));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const angles = (v: ViewState): Orbit => v.name === '3d' ? v.turn3d : v.name === 'iso' ? v.turnIso : { around: 270, up: 90 };
export const targetOf = (v: Pick<ViewState, 'centre' | 'centreZ'>): P3 => [v.centre[0], v.centre[1], v.centreZ ?? EYE];

/** Camera basis in world mm: right is always horizontal, up keeps the building upright, back points from target to eye. */
export function axes(o: Orbit): { readonly r: P3; readonly up: P3; readonly back: P3 } {
  const a = rad(o.around), u = rad(o.up), ca = Math.cos(a), sa = Math.sin(a), cu = Math.cos(u), su = Math.sin(u);
  return {
    r: [-sa, ca, 0],
    up: [-su * ca, -su * sa, cu],
    back: [cu * ca, cu * sa, su],
  };
}

/** The plan point under a pixel, on the level plane at z (defaults to the camera's turning height). Null on sky/horizon. */
export function groundAt(v: ViewState, px: number, py: number, [w, h]: Size, z = v.centreZ ?? EYE): Pt | null {
  const m = v.mmPerPixel, dx = (px - w / 2) * m, dy = (h / 2 - py) * m;
  if (v.name === 'plan' || v.name === 'section') return [v.centre[0] + dx, v.centre[1] + dy];
  const { r, up, back } = axes(angles(v)), c = targetOf(v);
  if (v.name === 'iso') {
    if (Math.abs(back[2]) < 0.02) return null;
    const t = (c[2] + dy * up[2] - z) / back[2];
    if (Math.abs(t) > Math.max(w, h) * m * 25) return null;
    return [c[0] + dx * r[0] + dy * up[0] - t * back[0], c[1] + dx * r[1] + dy * up[1] - t * back[1]];
  }
  const far = h * m / (2 * TAN_HALF);
  const ez = c[2] + far * back[2], dz = dy * up[2] - far * back[2];
  if (Math.abs(dz) < 1e-9) return null;
  const t = (z - ez) / dz;
  if (!(t > 0.02 && t <= 20)) return null;
  return [
    c[0] + far * back[0] + t * (dx * r[0] + dy * up[0] - far * back[0]),
    c[1] + far * back[1] + t * (dx * r[1] + dy * up[1] - far * back[1]),
  ];
}

/** Middle-button drag by dx, dy pixels: the picture follows the hand 1:1 at every angle, above and below ground. */
export function pan(v: ViewState, dx: number, dy: number): ViewState {
  const m = v.mmPerPixel;
  if (v.name === 'plan' || v.name === 'section') return { ...v, centre: [v.centre[0] - dx * m, v.centre[1] + dy * m] };
  const { r, up } = axes(angles(v)), c = targetOf(v), x = -dx * m, y = dy * m;
  return {
    ...v,
    centre: [c[0] + r[0] * x + up[0] * y, c[1] + r[1] * x + up[1] * y],
    centreZ: c[2] + up[2] * y,
  };
}

/**
 * Moves the turning point to the depth of `mid` without moving the camera: the picture stays exactly the same.
 * For when the camera turns around an empty place in front of the model; a step of the zoom is as large as the way to the turning point.
 */
export function reach(v: ViewState, mid: P3, [, h]: Size): ViewState {
  const { back } = axes(v.turn3d), c = targetOf(v), far = h * v.mmPerPixel / (2 * TAN_HALF);
  const go = (c[0] - mid[0]) * back[0] + (c[1] - mid[1]) * back[1] + (c[2] - mid[2]) * back[2];
  if (v.name !== '3d' || go <= far * 0.5) return v;
  return { ...v, mmPerPixel: (far + go) * 2 * TAN_HALF / h, centre: [c[0] - back[0] * go, c[1] - back[1] * go], centreZ: c[2] - back[2] * go };
}

/** factor above 1 goes away. The point under the pointer stays there (falling back to turning-point distance on sky/horizon). */
export function zoomAt(v: ViewState, px: number, py: number, factor: number, size: Size, min = 0.67, max = 1500): ViewState {
  const mmPerPixel = clamp(v.mmPerPixel * factor, min, max);
  if (mmPerPixel === v.mmPerPixel) {
    if (v.name !== '3d' || factor >= 1) return v;
    // As near to the turning point as it gets: walk on ahead, so nothing stops in front of a wall.
    const { back } = axes(angles(v)), c = targetOf(v), go = Math.min(1, -Math.log(factor)) * 1500;
    return { ...v, centre: [c[0] - back[0] * go, c[1] - back[1] * go], centreZ: c[2] - back[2] * go };
  }
  const next = { ...v, mmPerPixel }, a = groundAt(v, px, py, size), b = groundAt(next, px, py, size);
  if (a && b) return { ...next, centre: [v.centre[0] + a[0] - b[0], v.centre[1] + a[1] - b[1]] };
  const { r, up } = axes(angles(v)), c = targetOf(v), s = v.mmPerPixel - mmPerPixel;
  const x = (px - size[0] / 2) * s, y = (size[1] / 2 - py) * s;
  return {
    ...next,
    centre: [c[0] + r[0] * x + up[0] * y, c[1] + r[1] * x + up[1] * y],
    ...(v.name === '3d' || v.name === 'iso' ? { centreZ: c[2] + up[2] * y } : {}),
  };
}

/** Turns a 3D or isometric camera to `to`, keeping `pivot` (2D or 3D) at the exact same pixel and depth. */
export function turnTo(v: ViewState, to: Orbit, pivot?: Pt | P3): ViewState {
  const key = v.name === 'iso' ? 'turnIso' : 'turn3d';
  const clamped: Orbit = { around: ((to.around % 360) + 360) % 360, up: clamp(to.up, MIN_UP, MAX_UP) };
  if (!pivot) return { ...v, [key]: clamped };
  const c = targetOf(v), p: P3 = pivot.length === 3 ? pivot : [pivot[0], pivot[1], c[2]];
  const A = axes(v[key]), B = axes(clamped);
  const dx = p[0] - c[0], dy = p[1] - c[1], dz = p[2] - c[2];
  const u = dx * A.r[0] + dy * A.r[1] + dz * A.r[2];
  const w = dx * A.up[0] + dy * A.up[1] + dz * A.up[2];
  const d = dx * A.back[0] + dy * A.back[1] + dz * A.back[2];
  return {
    ...v,
    centre: [p[0] - u * B.r[0] - w * B.up[0] - d * B.back[0], p[1] - u * B.r[1] - w * B.up[1] - d * B.back[1]],
    centreZ: p[2] - u * B.r[2] - w * B.up[2] - d * B.back[2],
    [key]: clamped,
  };
}

/** Shift + middle drag in 3D or isometric. pivot: 3D turning point; left out = the camera's current turning point. */
export function orbit(v: ViewState, dx: number, dy: number, pivot?: Pt | P3): ViewState {
  const cur = v.name === 'iso' ? v.turnIso : v.turn3d;
  return turnTo(v, { around: cur.around - dx * 0.35, up: cur.up + dy * 0.3 }, pivot);
}

/** F4 / Shift+F4: the next true corner (step -1 goes back), from above (+35.264°) or below (-35.264°). */
export function nextCorner(v: ViewState, step: 1 | -1 = 1, pivot?: Pt | P3, below = false): ViewState {
  const cur = v.turnIso, up = below ? -35.264 : 35.264;
  const sameSide = (cur.up < 0) === below;
  const snapped = Math.round((cur.around - 45) / 90) * 90 + 45;
  const around = sameSide ? snapped + 90 * step : snapped;
  return turnTo({ ...v, name: 'iso' }, { around, up }, pivot);
}
