/** Heights of single points on a path: slopes, braces, gutters and pipes. */
import type { ElementRecord, Mm, ModelView, PathShape, StoryRecord } from '../../contracts';
import { model } from '../command/list';
import { flat, spotOf } from './stretch';
import { nameOf, no } from './transform';

/** The height of every point above the story, also when the path is level. Null when its points have no height of their own. */
export function heightsOf(look: ModelView, el: ElementRecord): readonly Mm[] | null {
  if (el.shape.base !== 'path' || !look.modules.get(el.k)?.shapeRule.heights) return null;
  if (el.shape.heights) return el.shape.heights;
  const lvl = (look.store.get(el.story) as StoryRecord | undefined)?.level ?? 0;
  return look.derive.of(el.id)?.placed.offers.axis?.z.map(z => z - lvl) ?? null;
}
export const heightCommands = [
  model('edit.pointHeight', 'part:part z:mm', (tx, a, look) => {
    const el = tx.element(a.part.el)!, bad = flat(el, el.id), spot = spotOf(el, a.part.part), z = heightsOf(look, el);
    if (bad) return bad;
    const pull = look.modules.get(el.k)?.pull;
    if (pull && a.part.part) {
      const own = pull(tx, el, a.part.part, { z: a.z + ((look.store.get(el.story) as StoryRecord | undefined)?.level ?? 0) }, look);
      if (own !== false) return own;
    }
    if (!z) return no('not-for-this-element', `The points of ${nameOf(el)} have no height of their own. Give its top a slope instead.`);
    if (spot?.at !== 'end' && spot?.at !== 'corner') return no('not-found', `Name a point of ${nameOf(el)}, such as "${el.id}:end.end".`);
    const i = spot.at === 'end' ? spot.i && (el.shape as PathShape).pts.length - 1 : spot.i;
    tx.patchShape(el.id, { heights: z.map((h, k) => k === i ? a.z : h) });
  }, ['path', 'area', 'point']),
];
