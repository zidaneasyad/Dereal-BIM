/** What throws and catches shadows in the plan of one storey. */
import type { Derived, ElementRecord, Id, Mm, Region, Solid, Store, StoryRecord } from '../contracts';
import { cutOfStory } from './stories';

export interface PlanScene { readonly solids: readonly Solid[]; readonly groundZ: Mm; readonly rooms: readonly Region[] }

export function planScene(store: Store, story: Id, shown: Iterable<ElementRecord>, of: (id: Id) => Derived | null): PlanScene {
  const rec = store.get(story) as StoryRecord | undefined, z = rec?.level ?? 0, cut = rec ? cutOfStory(rec).z : z + 1100, solids: Solid[] = [], rooms: Region[] = [];
  let set: Record<string, unknown> | undefined, lowest = true;
  for (const r of store.project.records.values()) if (r.k === 'story') lowest &&= z <= (r as StoryRecord).level + 1; else if (r.k === 'scene') set = (r as { set?: Record<string, unknown> }).set;
  for (const e of shown) {
    if (e.story !== story) continue;
    const { volume, room } = of(e.id)?.built.offers ?? {};
    // A plan is what is left below the cut: a roof above it is taken off.
    if (volume) for (const s of volume) if ((s.solid === 'mesh' ? s.at.reduce((n, v, i) => i % 3 === 2 ? Math.min(n, v) : n, Infinity) : s.z[0]) < cut) solids.push(s);
    if (room?.region.length) rooms.push(room.region);
  }
  return { solids, groundZ: lowest ? Math.min(z, Number(set?.['scene.groundLevel'] ?? -300)) : z, rooms };
}
