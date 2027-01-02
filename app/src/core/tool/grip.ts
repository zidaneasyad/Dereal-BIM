/** What a click on a selected element means: which node, which side, or all of it, and where every action from there begins. */
import type { Box, Derived, ElementRecord, Grip, Id, Mm, ModelView, ModuleHost, PartName, PartRef, Piece, Pt, ToolInput, ToolSpec, Vec } from '../../contracts';
import { besideLine, ringOf, spotOf } from '../edit/stretch';
import { gap, piecesOf } from '../edit/transform';
import { band } from '../geo/band';
import { looksOf } from '../looks';
import { blueOf, flatBlue } from './box';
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

/** What its own line, outline or point is made of: here it is stretched and gets nodes. Something without a body is held by what is drawn. */
export function refLines(look: ModelView, el: ElementRecord, d: Derived): readonly Line[] {
  const s = el.shape;
  if (!d.built.offers.volume?.length || s.base === 'area') return sidesOf(look, el, d);
  return s.base === 'path' ? piecesOf(s, false).map((line, i) => ({ part: `edge.${i}`, line })) : [];
}
/** Around a large selection there is one box, upright and along the page. */
const MANY = 50;
const around = new WeakMap<readonly Id[], { readonly rev: number; readonly box: Box; readonly z: readonly [Mm, Mm] }>();
export function boxOfAll(look: ModelView, among: readonly Id[]): { readonly box: Box; readonly z: readonly [Mm, Mm] } | null {
  if (among.length <= MANY) return null;
  let r = around.get(among);
  if (r?.rev !== look.store.rev) {
    let [x0, y0, x1, y1, z0, z1] = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity];
    for (const id of among) { const at = look.derive.of(id)?.placed; if (at) { x0 = Math.min(x0, at.box[0]); y0 = Math.min(y0, at.box[1]); x1 = Math.max(x1, at.box[2]); y1 = Math.max(y1, at.box[3]); z0 = Math.min(z0, at.z[0]); z1 = Math.max(z1, at.z[1]); } }
    around.set(among, r = { rev: look.store.rev, box: [x0, y0, x1, y1], z: [z0, z1] });
  }
  return r!;
}
export const cornersOf = (b: Box): Pt[] => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];

/** The line a section looks from, while one is on screen. */
export const lookLine = (look: ModelView): Piece | null => (look.within ? looksOf(look.store, { modules: look.modules } as ModuleHost, look.within.id)?.line ?? null : null);

/** In a section: where the two ends of a straight one are, when it is seen from the front. way: how far the drawing goes for one mm along it. */
export function sidesInSection(look: ModelView, el: ElementRecord): readonly { readonly part: string; readonly u: Mm; readonly at: Pt; readonly along: Vec; readonly way: number }[] {
  const from = lookLine(look), s = el.shape;
  if (!from || s.base !== 'path' || s.pts.length !== 2 || s.turns?.[0]) return [];
  const [a, b] = s.pts as readonly [Pt, Pt], L = gap(a, b) || 1, along: Vec = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], d = band.directionAt(from, 0), way = along[0] * d[0] + along[1] * d[1];
  return Math.abs(way) < 0.5 ? [] : [a, b].map((at, i) => ({ part: i ? 'end.end' : 'end.start', u: band.st(from, at)[0], at, along, way }));
}
/** In a section: the plane or line it is measured from, seen from the side. */
export function refInSection(look: ModelView, id: Id): Piece | null {
  const b = look.within?.boxOf?.(id), d = look.derive.of(id), el = look.store.element(id);
  if (!b || !d || !el || !look.modules.get(el.k)?.settings.some(x => x.rises)) return null;
  const z = Math.max(b[1], Math.min(b[3], d.placed.refZ ?? d.placed.offers.axis?.z[0] ?? d.placed.z[0]));
  return { a: [b[0], z], b: [b[2], z], turn: 0 };
}

/**
 * Of everything that is selected under the point: a node before a line, a line before a body, and where both lie together its own line or point
 * before the blue corner or edge of its body. The second one is what Tab goes to.
 */
export function gripsAt(p: Pt, radius: Mm, look: ModelView, among: readonly Id[]): readonly Grip[] {
  const found: { readonly rank: number; readonly far: number; readonly g: Grip }[] = [];
  const take = (rank: number, far: number, g: Omit<Grip, 'by'>) => found.push({ rank, far, g: { ...g, by: p } });
  const LATER = radius * 0.25, all = boxOfAll(look, among);
  const blue = (id: Id, el: ElementRecord, nodes: readonly Pt[], lines: readonly Piece[], up: boolean) => {
    // An opening slides with its middle, wherever it was taken.
    const slides = el.shape.base === 'hole' && !up ? look.derive.of(id)!.built.handles.find(h => h.name === 'middle') : null, more = (at: Pt) => ({ id, what: 'body' as const, at: slides?.at ?? at, ...(slides && { part: 'middle' }), ...(up && { z: at[1] }) });
    for (const q of nodes) { const far = Math.hypot(q[0] - p[0], q[1] - p[1]); if (far <= radius) take(0, far + LATER, { ...more(q), blue: 'node' }); }
    for (const line of lines) { const far = distTo(line, p); if (far <= radius) take(1, far + LATER, { ...more(footOn(line, p)), line, blue: 'edge' }); }
  };
  if (all && !look.within) for (const q of cornersOf(all.box)) { const far = Math.hypot(q[0] - p[0], q[1] - p[1]); if (far <= radius) take(0, far, { id: among[0]!, what: 'body', at: q, blue: 'node' }); }
  const from = lookLine(look), flat = (id: Id) => { const el = look.store.element(id); return !look.within || el?.story === look.within.id || !!look.derive.of(id)?.placed.offers.datum; };
  if (!all) for (const id of among) {
    const el = look.store.element(id), d = el && look.derive.of(id);
    if (!el || !d) continue;
    if (!flat(id)) {
      if (!look.within?.boxOf?.(id)) continue;
      const ref = refInSection(look, id);
      if (ref) { const far = distTo(ref, p); if (far <= radius) take(1, far, { id, what: 'base', at: footOn(ref, p), z: ref.a[1], line: ref }); }
    } else if (look.within) continue;
    const b = d.placed.strip && look.within?.boxOf?.(id);
    if (b) {
      // What stands like a wall gets higher by its top and, seen from the front, longer by its two sides.
      const top: Piece = { a: [b[0], b[3]], b: [b[2], b[3]], turn: 0 }, far = distTo(top, p), ends = sidesInSection(look, el);
      if (far <= radius) take(1, far, { id, what: 'top', at: footOn(top, p), z: b[3], line: top });
      for (const { part, u } of ends) { const line: Piece = { a: [u, b[1]], b: [u, b[3]], turn: 0 }, off = distTo(line, p); if (off <= radius) take(1, off, { id, what: 'side', part, at: footOn(line, p), z: p[1], line }); }
    }
    const seen = flatBlue(blueOf(el, d), flat(id) ? null : from);
    blue(id, el, seen.nodes, [...seen.lines, ...seen.box], !flat(id));
  }
  const hits = hit.at(p, radius, look, among), done = new Set<Id>();
  for (const { id, what, part, dist } of hits) {
    const el = look.store.element(id)!, d = look.derive.of(id)!, base = el.shape.base;
    if (!flat(id)) { if (!done.has(id)) take(2, 0, { id, what: 'body', at: p, z: p[1] }); done.add(id); continue; }
    if (what === 'handle') {
      if (all) continue;
      const h = d.built.handles.find(x => x.name === part)!, lines = h.kind === 'edge' && sidesOf(look, el, d), line = lines && lines.find((x, _, every) => x.part === part || every.every(y => y.part === x.part))?.line;
      const own = h.kind === 'middle' && base === 'path' ? refLines(look, el, d).find(x => x.part === 'edge.0') : null;
      if (line) take(0, dist, { id, what: 'side', part: h.name, at: h.at, line });
      else if (own) take(0, dist, { id, what: 'side', ...own, at: h.at });
      else if (h.kind !== 'middle' && (base !== 'point' || look.modules.get(el.k)?.pull)) take(0, dist, { id, what: 'node', part: h.name, at: h.at });
      else take(0, dist, { id, what: 'body', at: h.at, ...((base === 'hole' || base === 'point') && { part: h.name }) });
      continue;
    }
    if (done.has(id)) continue;
    done.add(id);
    const inside = hits.some(h => h.id === id && h.what === 'body'), solid = !!d.built.offers.volume?.length;
    const [side, other] = all ? [] : refLines(look, el, d).map(x => ({ ...x, d: distTo(x.line, p) })).sort((a, b) => a.d - b.d);
    // In something thin without a body the middle stays free for moving all of it.
    if (side && side.d <= (inside && other && !solid ? Math.min(radius, (side.d + other.d) * 0.3) : radius)) take(1, side.d, { id, what: 'side', part: side.part, at: footOn(side.line, p), line: side.line });
    if (base === 'hole') take(2, 0, { id, what: 'body', part: 'middle', at: d.built.handles.find(h => h.name === 'middle')?.at ?? p });
    // Held by an outline that isn't its own line, such as the rim of a vault: that means all of it.
    else if (inside || (base === 'point' && !solid) || (base === 'path' && solid && !(side && side.d <= radius))) take(2, 0, { id, what: 'body', at: p });
  }
  const best = found.sort((a, b) => a.rank - b.rank || a.far - b.far)[0];
  if (!best) return [];
  const next = found.find(x => x.rank < 2 && !x.g.blue !== !best.g.blue && x.far <= best.far + radius);
  return next ? [best.g, next.g] : [best.g];
}
export const gripAt = (p: Pt, radius: Mm, look: ModelView, among: readonly Id[]): Grip | null => gripsAt(p, radius, look, among)[0] ?? null;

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
