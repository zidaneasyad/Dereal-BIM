import type { Mm, Pt, Region, SlopePlane } from '../contracts';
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
