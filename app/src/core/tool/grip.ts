/** What a click on a selected element means: which node, which side, or all of it, and where every action from there begins. */
import type { Derived, ElementRecord, Grip, Id, Mm, ModelView, PartName, PartRef, Piece, Pt, ToolInput, ToolSpec, Vec } from '../../contracts';
import { besideLine, ringOf, spotOf } from '../edit/stretch';
import { piecesOf } from '../edit/transform';
import { band } from '../geo/band';
import { distTo, hit } from './hit';

interface Line { readonly part: PartName; readonly line: Piece }
/** The sides that can be pushed: the edges of an outline, the two outermost lines along a straight or curved piece, the jambs of an opening. */
export function sidesOf(look: ModelView, el: ElementRecord, d: Derived): readonly Line[] {
  const s = el.shape, all = d.built.parts.flatMap(({ name: part, at }) => ('turn' in at ? [{ part, line: at }] : []));
  if (s.base === 'point') return [];
  if (s.base === 'hole') return all.filter(x => x.part.startsWith('jamb'));
  if (s.base === 'area' || s.pts.length > 2) return all.filter(x => spotOf(el, x.part)?.at === 'edge' || d.built.handles.some(h => h.kind === 'edge' && h.name === x.part));
  const far = all.map(x => ({ ...x, t: besideLine(look, el, x.part) }));
  return far.length ? [far.reduce((a, b) => (b.t < a.t ? b : a)), far.reduce((a, b) => (b.t > a.t ? b : a))] : [];
}
/** The closest place on a line. */
export const footOn = (line: Piece, p: Pt): Pt => band.at(line, Math.max(0, Math.min(band.length(line), band.st(line, p)[0])), 0);

/** Of everything that is selected under the point: a node before a side, a side before a body. */
export function gripAt(p: Pt, radius: Mm, look: ModelView, among: readonly Id[]): Grip | null {
  let best: Grip | null = null, rank = 9, far = 0;
  const take = (r: number, f: number, g: Omit<Grip, 'by'>) => { if (r < rank || (r === rank && f < far)) { best = { ...g, by: p }; rank = r; far = f; } };
  if (look.within?.boxOf) {
    for (const id of among) {
      const el = look.store.element(id);
      if (!el || el.story === look.within.id || look.derive.of(id)?.placed.offers.datum) continue;
      if (!look.modules.get(el.k)?.settings.some(d => d.rises)) continue;
      const b = look.within.boxOf(id);
      if (!b || p[0] < b[0] - radius || p[0] > b[2] + radius || p[1] < b[1] - radius || p[1] > b[3] + radius) continue;
      const cx = Math.max(b[0], Math.min(b[2], p[0]));
      const dTop = Math.abs(p[1] - b[3]), dBase = Math.abs(p[1] - b[1]);
      if (dTop <= radius && dTop <= dBase) take(0, dTop, { id, what: 'top', at: [cx, b[3]], z: b[3] });
      else if (dBase <= radius) take(0, dBase, { id, what: 'base', at: [cx, b[1]], z: b[1] });
      else if (p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]) take(2, 0, { id, what: 'body', at: p, z: p[1] });
    }
  }
  const hits = hit.at(p, radius, look, among), done = new Set<Id>();
  for (const { id, what, part, dist } of hits) {
    const el = look.store.element(id)!, d = look.derive.of(id)!, base = el.shape.base;
    if (what === 'handle') {
      const h = d.built.handles.find(x => x.name === part)!, line = h.kind === 'edge' && sidesOf(look, el, d).find((x, _, all) => x.part === part || all.every(y => y.part === x.part))?.line;
      if (line) take(0, dist, { id, what: 'side', part: h.name, at: h.at, line });
      else if (h.kind !== 'middle' && (base !== 'point' || look.modules.get(el.k)?.pull)) take(0, dist, { id, what: 'node', part: h.name, at: h.at });
      else take(0, dist, { id, what: 'body', at: h.at, ...(base === 'hole' && { part: h.name }) });
      continue;
    }
    if (done.has(id)) continue;
    done.add(id);
    const inside = hits.some(h => h.id === id && h.what === 'body');
    const [side, other] = sidesOf(look, el, d).map(x => ({ ...x, d: distTo(x.line, p) })).sort((a, b) => a.d - b.d);
    // In something thin the middle stays free for moving all of it.
    if (side && side.d <= (inside && other ? Math.min(radius, (side.d + other.d) * 0.3) : radius)) take(1, side.d, { id, what: 'side', part: side.part, at: footOn(side.line, p), line: side.line });
    // An opening slides with its middle, wherever it was taken.
    else if (base === 'hole') take(2, 0, { id, what: 'body', part: 'middle', at: d.built.handles.find(h => h.name === 'middle')?.at ?? p });
    else if (inside || base === 'point') take(2, 0, { id, what: 'body', at: p });
  }
  return best;
}

/** The answers a grip already gives to the first questions of a tool. */
export function answers(spec: ToolSpec, g: Grip): Pick<ToolInput, 'points' | 'parts' | 'chain'> {
  const [first] = spec.steps, points: Record<string, Pt> = {}, parts: Record<string, PartRef> = {};
  // Offsetting works on the whole outline; pushing is there for one side.
  if (first?.ask === 'part' || first?.ask === 'element') parts[first.key] = { el: g.id, ...(first.ask === 'part' && g.part && spec.command !== 'edit.offset' && { part: g.part }) };
  const at = spec.steps.find(s => s.ask === 'point');
  // Only a point that later ones are measured from. Any other one is the place that moves with the pointer.
  if (at && !at.from && spec.steps.some(s => s.from === at.key)) points[at.key] = g.at;
  return { points, parts, chain: at?.corners ? [g.at] : [] };
}

/** What these carry with the pointer isn't something to snap to. */
export const CARRIES: readonly string[] = ['edit.stretch', 'edit.move', 'edit.offset', 'edit.addCorner', 'edit.curveEdge'];

/** Directions of the sides that meet in a node. */
export function sidesAt(el: ElementRecord, part: PartName | undefined): Vec[] {
  const spot = spotOf(el, part), ring = spot?.at === 'corner' ? ringOf(el, spot.ring) : spot?.at === 'end' ? ringOf(el, -1) : null;
  if (!ring || !spot || spot.at === 'whole') return [];
  const all = piecesOf(ring, el.shape.base === 'area'), n = all.length, way = (p: Piece, end: boolean) => band.directionAt(p, end ? band.length(p) : 0);
  return spot.at === 'end' ? [spot.i ? way(all[n - 1]!, true) : way(all[0]!, false)] : [way(all[(spot.i + n - 1) % n]!, true), way(all[spot.i]!, false)];
}
