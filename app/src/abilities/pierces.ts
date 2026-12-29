import type { Region, ZRange } from '../contracts';
/** Room that must stay free, above the story: a floor that reaches into it opens there. */
export interface Free {
  readonly region: Region;
  readonly z: ZRange;
  /** The next step of a flight: its four corners go on from the ones before, so both can be cut out as one. */
  readonly goesOn?: true;
}
declare module '../contracts' { interface AbilityMap { pierces: readonly Free[] } }

/** What has to be cut out of a floor between these heights, in as few shapes as possible. */
export function cutsFor(free: readonly Free[], [bottom, top]: ZRange): Region[] {
  const out: Region[] = [];
  let open = false;
  for (const f of free) {
    const now = f.z[0] < top && f.z[1] > bottom, before = open && f.goesOn && out.pop()![0]!, l = f.region[0]!;
    if (now) out.push(before ? [[{ ...before[0]!, b: l[1]!.a }, l[1]!, { ...l[2]!, b: before[3]!.a }, before[3]!]] : f.region);
    else if (before) out.push([before]);
    open = now;
  }
  return out;
}
