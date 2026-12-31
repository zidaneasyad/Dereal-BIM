import { datumOnStory } from '../../abilities/datum';
import type { Box, Derived, HitApi, HitResult, Id, ModelView, Piece, Pt } from '../../contracts';
import { band } from '../geo/band';
import { region } from '../geo/region';
import { elementsOf, layerOf } from '../edit/transform';

const isPiece = (v: Pt | Piece): v is Piece => 'turn' in v;
export function distTo(p: Piece, q: Pt): number {
  const [s, t] = band.st(p, q), L = band.length(p);
  return s >= 0 && s <= L ? Math.abs(t) : Math.hypot(...[p.a, p.b].map(e => [q[0] - e[0], q[1] - e[1]] as const)[s < 0 ? 0 : 1]!);
}
const near = (b: Box, p: Pt, r: number) => p[0] > b[0] - r && p[0] < b[2] + r && p[1] > b[1] - r && p[1] < b[3] + r;

/** Inside what is drawn filled, so a wall is hit in its body and a door opening isn't part of it. */
const inBody = (d: Derived, p: Pt) => d.plans.some(c => c.items.some(i => i.t === 'fill' && !i.paper && region.contains(i.region, p)));
export const shown = (look: ModelView, among: 'all' | readonly Id[]) =>
  (among === 'all' ? elementsOf(look.store) : among.flatMap(id => look.store.element(id) ?? [])).filter(e => {
    if (layerOf(e, look.store, look.modules)?.hidden) return false;
    if (look.within) return e.story === look.within.id || !!look.derive.of(e.id)?.placed.offers.datum;
    if (!look.story) return !look.store.element(e.story);
    if (e.story === look.story) return true;
    const datum = look.derive.of(e.id)?.placed.offers.datum;
    return !!datum && datumOnStory(datum, e.story, look.story);
  });

/** An arc as short straight pieces; exact enough for a box selection. */
const chords = (p: Piece): Pt[] => { const n = Math.max(1, Math.ceil(Math.abs(p.turn) / 10)), L = band.length(p); return Array.from({ length: n + 1 }, (_, i) => band.at(p, L * i / n, 0)); };
function crosses(b: Box, p: Pt, q: Pt): boolean {
  let lo = 0, hi = 1;
  for (const k of [0, 1] as const) {
    const d = q[k] - p[k], min = b[k]!, max = b[k + 2]!;
    if (!d) { if (p[k] < min || p[k] > max) return false; continue; }
    const [u, v] = [(min - p[k]) / d, (max - p[k]) / d].sort((x, y) => x - y) as [number, number];
    lo = Math.max(lo, u); hi = Math.min(hi, v);
  }
  return lo <= hi;
}

export const hit: HitApi = {
  at(p, radius, look, among) {
    const out: (HitResult & { readonly size: number; readonly first?: true })[] = [];
    for (const { id } of shown(look, among)) {
      const d = look.derive.of(id), b = d?.placed.box;
      if (!d || !b || !near(b, p, radius)) continue;
      const size = (b[2] - b[0]) * (b[3] - b[1]);
      for (const h of d.built.handles) {
        const dist = Math.hypot(h.at[0] - p[0], h.at[1] - p[1]);
        if (dist <= radius) out.push({ id, part: h.name, what: 'handle', dist, size });
      }
      let edge: HitResult | null = null;
      for (const x of d.built.parts) {
        if (!isPiece(x.at)) continue;
        const dist = distTo(x.at, p);
        if (dist <= radius && dist < (edge?.dist ?? Infinity)) edge = { id, part: x.name, what: 'edge', dist };
      }
      if (edge) out.push({ ...edge, size });
      // Inside an opening the opening is meant, not the lines of the wall that run past it.
      if (inBody(d, p)) out.push({ id, what: 'body', dist: 0, size, ...(d.placed.hole && { first: true as const }) });
      else if (d.placed.hole) {
        // The leaf and its swing are part of a door as well.
        const dist = Math.min(...d.plans.flatMap(c => c.items.flatMap(i => i.t === 'line' ? i.pieces.map(x => distTo(x, p)) : [])));
        if (dist <= radius / 2) out.push({ id, what: 'body', dist, size });
      }
    }
    const seen = look.within?.at(p);
    if (seen && (among === 'all' || among.includes(seen))) out.push({ id: seen, what: 'body', dist: 0, size: Infinity });
    const rank = { handle: 0, edge: 2, body: 3 }, of = (h: typeof out[number]) => h.first ? 1 : rank[h.what];
    // Of two bodies on top of each other, the smaller one is meant.
    return out.sort((a, c) => of(a) - of(c) || Math.round((a.dist - c.dist) * 10) || a.size - c.size).map(({ size: _, first: __, ...h }) => h);
  },
  box(b, touch, look) {
    return shown(look, 'all').filter(({ id }) => {
      const d = look.derive.of(id), x = d?.placed.box;
      if (!d || !x) return false;
      if (x[0] >= b[0] && x[1] >= b[1] && x[2] <= b[2] && x[3] <= b[3]) return true;
      if (!touch || x[2] < b[0] || x[0] > b[2] || x[3] < b[1] || x[1] > b[3]) return false;
      return inBody(d, [b[0], b[1]]) || d.built.parts.some(y => isPiece(y.at) && chords(y.at).some((q, i, all) => i > 0 && crosses(b, all[i - 1]!, q)));
    }).map(e => e.id);
  },
};
