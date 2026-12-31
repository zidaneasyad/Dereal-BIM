import type { Derived, ElementRecord, Mm, Pt, Region, SlopePlane } from '../contracts';
import { piecesOf } from '../core/edit/transform';
import { at, loc, locate, meetAt, track } from '../core/geo/band';
import { inLoop } from '../core/geo/region';
/** Limits what stands below it: one plane per part, each only inside its region. */
export type Underside = readonly { readonly region: Region; readonly plane: SlopePlane }[];
declare module '../contracts' { interface AbilityMap { underside: Underside } }

export const heightAt = (p: SlopePlane, q: Pt): Mm => p.z + (q[0] - p.at[0]) * p.rise[0] + (q[1] - p.at[1]) * p.rise[1];
/** The part over a point and its height there. Null in the open air. */
export function undersideAt(all: Underside, q: Pt): { readonly plane: SlopePlane; readonly z: Mm } | null {
  const u = all.find(u => u.region.reduce((is, l) => is !== inLoop(l, q[0], q[1]), false));
  return u ? { plane: u.plane, z: heightAt(u.plane, q) } : null;
}
/** True when any stretch of a path element passes beneath one of the given undersides above its base. */
export function isUnderUnderside(undersides: readonly Underside[], el: Pick<ElementRecord, 'shape'>, derived: Derived | null | undefined): boolean {
  if (el.shape.base !== 'path' || !undersides.length) return false;
  const eb = derived?.placed.box;
  if (eb) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const u of undersides) for (const part of u) for (const loop of part.region) for (const p of loop) {
      for (const q of [p.a, p.b]) {
        if (q[0] < x0) x0 = q[0]; if (q[1] < y0) y0 = q[1];
        if (q[0] > x1) x1 = q[0]; if (q[1] > y1) y1 = q[1];
      }
    }
    if (eb[2] < x0 - 2 || eb[0] > x1 + 2 || eb[3] < y0 - 2 || eb[1] > y1 + 2) return false;
  }
  const low = derived?.placed.z[0] ?? -Infinity, strip = derived?.placed.strip;
  const pieces = strip ? [strip.axis] : piecesOf(el.shape, false);
  let offsets: readonly number[] = [0];
  if (strip?.layers.length) {
    const t0 = strip.layers[0]!.t0, t1 = strip.layers.at(-1)!.t1, tm = (t0 + t1) / 2;
    offsets = Math.abs(t1 - t0) > 2 ? [tm, t0 + 1, t1 - 1] : [tm];
  }
  const edges = undersides.flat().flatMap(u => u.region.flat());
  for (const piece of pieces) {
    const T = track(piece);
    if (T.L < 1) continue;
    const marks = [0, T.L];
    for (const edge of edges) for (const q of meetAt(T, offsets[0]!, track(edge), 0)) {
      locate(T, q[0], q[1]);
      if (loc.s > 0 && loc.s < T.L) marks.push(loc.s);
    }
    const s = marks.sort((a, b) => a - b).filter((m, i, l) => !i || m - l[i - 1]! > 0.5);
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1]!, b = s[i]!;
      if (b - a <= 1) continue;
      const m = (a + b) / 2;
      for (const t of offsets) {
        const pt = at(T, m, t);
        for (const u of undersides) {
          const hit = undersideAt(u, pt);
          if (hit && hit.z > low + 1) return true;
        }
      }
    }
  }
  return false;
}
