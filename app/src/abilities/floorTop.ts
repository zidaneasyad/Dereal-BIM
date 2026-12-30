import type { Mm, Pt, Region, SlopePlane } from '../contracts';
import { inLoop } from '../core/geo/region';
import { heightAt } from './underside';

/** Finished top surface of a floor, per region. */
export type FloorTop = readonly { readonly region: Region; readonly plane: SlopePlane }[];
declare module '../contracts' { interface AbilityMap { floorTop: FloorTop } }

/** Height of the finished top surface at q, or null outside. */
export function floorTopAt(all: FloorTop, q: Pt): Mm | null {
  const u = all.find(x => x.region.reduce((is, l) => is !== inLoop(l, q[0], q[1]), false));
  return u ? heightAt(u.plane, q) : null;
}
