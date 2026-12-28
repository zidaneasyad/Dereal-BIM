import type { Pt, Vec } from '../../contracts';

export const add = (a: Pt, b: Vec): Pt => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Pt, b: Pt): Vec => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1];
/** Positive when b lies to the left of a. */
export const cross = (a: Vec, b: Vec): number => a[0] * b[1] - a[1] * b[0];
export const len = (a: Vec): number => Math.sqrt(a[0] * a[0] + a[1] * a[1]);
export const dist = (a: Pt, b: Pt): number => {
  const x = a[0] - b[0], y = a[1] - b[1];
  return Math.sqrt(x * x + y * y);
};
export const unit = (a: Vec): Vec => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
/** A quarter turn to the left. */
export const left = (a: Vec): Vec => [-a[1], a[0]];
export const TAU = Math.PI * 2;
/** Into (-pi, pi]. */
export const wrap = (x: number): number => {
  x %= TAU;
  return x > Math.PI ? x - TAU : x <= -Math.PI ? x + TAU : x;
};
