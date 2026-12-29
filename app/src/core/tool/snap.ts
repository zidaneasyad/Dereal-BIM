import type { Derived, ElementRecord, GuideRecord, Id, PartName, Piece, Pt, SnapApi, SnapHit, Vec } from '../../contracts';
import { band } from '../geo/band';
import { gap, piecesOf, plus } from '../edit/transform';
import { centreOf } from '../edit/stretch';
import { distTo, shown } from './hit';
import { elementsOf, layerOf } from '../edit/transform';

interface Spots { readonly points: readonly { readonly at: Pt; readonly kind: SnapHit['kind']; readonly part?: PartName }[]; readonly lines: readonly { readonly line: Piece; readonly part?: PartName }[] }
const cache = new WeakMap<Derived, Spots>();

/** Everything on one element that can be snapped to. */
function spotsOf(el: ElementRecord, d: Derived): Spots {
  let r = cache.get(d);
  if (r) return r;
  const points: { at: Pt; kind: SnapHit['kind']; part?: PartName }[] = [], lines: { line: Piece; part?: PartName }[] = [], s = el.shape;
  // A path linked to others, such as a dimension, isn't drawn through its own points; they'd be caught without being seen.
  const linked = s.base === 'path' && Object.keys(el.links ?? {}).length > 0;
  const own = linked ? [] : s.base === 'path' ? piecesOf(s, false) : s.base === 'area' ? [s.outline, ...(s.holes ?? [])].flatMap(x => piecesOf(x, true)) : [];
  own.forEach((p, i) => {
    points.push({ at: p.a, kind: s.base === 'path' && !i ? 'end' : 'corner', ...(s.base === 'path' && !i && { part: 'end.start' }) }, { at: band.at(p, band.length(p) / 2, 0), kind: 'middle' });
    if (p.turn) points.push({ at: centreOf(p), kind: 'centre' });
    lines.push({ line: p });
  });
  if (s.base === 'path' && !linked) points.push({ at: own.at(-1)!.b, kind: 'end', part: 'end.end' });
  if (s.base === 'point') points.push({ at: s.at, kind: 'centre' });
  for (const { name: part, at } of d.built.parts) {
    if (!('turn' in at)) { if (s.base !== 'path') points.push({ at, kind: 'corner', part }); continue; }
    points.push({ at: at.a, kind: 'corner', part }, { at: at.b, kind: 'corner', part });
    lines.push({ line: at, part });
  }
  cache.set(d, r = { points, lines });
  return r;
}

const FAR = 1e6;
const endless = (p: Pt, u: Vec): Piece => ({ a: plus(p, u, -FAR), b: plus(p, u, FAR), turn: 0 });
const foot = (p: Pt, o: Pt, u: Vec): Pt => plus(o, u, (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]);
const R = Math.SQRT1_2;

export const snap: SnapApi = {
  find(p, radius, from, look, { on, lockDirection, skip, lastDirection, along }) {
    if (lockDirection && from) {
      // What lies under the pointer still decides how far; the direction stays.
      const hit = on ? snap.find(p, radius, null, look, { on, lockDirection: null, skip, lastDirection: null }) : null, at = foot(hit?.at ?? p, from, lockDirection);
      return { at, kind: 'locked', guide: { a: from, b: at, turn: 0 }, ...(hit?.of && { of: hit.of }) };
    }
    if (!on) return null;
    let point: (SnapHit & { d: number }) | null = null;
    const lines: { line: Piece; id: Id; part?: PartName; d: number }[] = [];
    for (const el of shown(look, 'all')) {
      if (skip.includes(el.id)) continue;
      const d = look.derive.of(el.id);
      if (!d) continue;
      const s = spotsOf(el, d), of = (part?: PartName) => ({ el: el.id, ...(part && { part }) });
      for (const x of s.points) {
        const far = gap(p, x.at);
        if (far > radius) continue;
        // The end of the drawn line always wins over a face or core corner beside it, or walls would look joined without being joined.
        const rank = far - (x.kind === 'end' ? radius : 0);
        if (!point || rank < point.d) point = { at: x.at, kind: x.kind, of: of(x.part), d: rank };
      }
      const b = d.placed.box;
      if (p[0] < b[0] - radius || p[0] > b[2] + radius || p[1] < b[1] - radius || p[1] > b[3] + radius) continue;
      for (const x of s.lines) { const far = distTo(x.line, p); if (far <= radius) lines.push({ line: x.line, id: el.id, d: far, ...(x.part && { part: x.part }) }); }
    }
    if (!look.within && look.traceStory && look.traceStory !== look.story) {
      for (const el of elementsOf(look.store)) {
        if (el.story !== look.traceStory || skip.includes(el.id) || layerOf(el, look.store, look.modules)?.hidden) continue;
        const d = look.derive.of(el.id);
        if (!d) continue;
        const s = spotsOf(el, d);
        for (const x of s.points) {
          const far = gap(p, x.at);
          if (far > radius) continue;
          const rank = far - (x.kind === 'end' ? radius : 0);
          if (!point || rank < point.d) point = { at: x.at, kind: x.kind, d: rank };
        }
        const b = d.placed.box;
        if (p[0] < b[0] - radius || p[0] > b[2] + radius || p[1] < b[1] - radius || p[1] > b[3] + radius) continue;
        for (const x of s.lines) { const far = distTo(x.line, p); if (far <= radius) lines.push({ line: x.line, id: '', d: far }); }
      }
    }
    if (look.within) {
      for (const at of look.within.points) { const far = gap(p, at); if (far <= radius && (!point || far < point.d)) point = { at, kind: 'corner', d: far }; }
      for (const line of look.within.lines) { const far = distTo(line, p); if (far <= radius) lines.push({ line, id: '', d: far }); }
    }
    if (point) { const { d: _, ...hit } = point; return hit; }

    const rays: { u: Vec; kind: SnapHit['kind']; at: Pt; d: number }[] = [];
    if (from && gap(p, from) > radius * 1.5) {
      const add = (u: Vec, kind: SnapHit['kind']) => { const at = foot(p, from, u), d = gap(p, at); if (d <= radius) rays.push({ u, kind, at, d }); };
      add([1, 0], 'horizontal'); add([0, 1], 'vertical'); add([R, R], 'diagonal'); add([R, -R], 'diagonal');
      for (const u of [...(lastDirection ? [lastDirection] : []), ...(along ?? [])]) { add(u, 'parallel'); add([-u[1], u[0]], 'perpendicular'); }
      rays.sort((a, b) => a.d - b.d);
    }
    const ray = rays[0], guides = [...look.store.project.records.values()].filter((r): r is GuideRecord => r.k === 'guide')
      .map(g => { const u: Vec = [Math.cos(g.angle * Math.PI / 180), Math.sin(g.angle * Math.PI / 180)], at = foot(p, g.at, u); return { line: endless(g.at, u), at, d: gap(p, at) }; })
      .filter(g => g.d <= radius).sort((a, b) => a.d - b.d);

    // Crossings: two elements, or a line with a guide or with the direction I'm drawing in.
    lines.sort((a, b) => a.d - b.d);
    const close = lines.slice(0, 8), extra = [...guides.slice(0, 2).map(g => g.line), ...(ray && from ? [endless(from, ray.u)] : [])];
    let cross: SnapHit | null = null, best = radius;
    const meet = (a: Piece, b: Piece, id?: Id, guide?: Piece) => {
      for (const at of band.meet(a, b, true)) { const d = gap(p, at); if (d <= best) { best = d; cross = { at, kind: 'crossing', ...(id && { of: { el: id } }), ...(guide && { guide }) }; } }
    };
    close.forEach((a, i) => {
      for (const b of close.slice(i + 1)) if (a.id !== b.id || !a.id) meet(a.line, b.line, a.id);
      for (const e of extra) meet(a.line, e, a.id);
    });
    extra.forEach((a, i) => { for (const b of extra.slice(i + 1)) meet(a, b); });
    if (cross) return cross;
    const line = lines[0];
    if (line) return { at: band.at(line.line, band.st(line.line, p)[0], 0), kind: 'edge', ...(line.id && { of: { el: line.id, ...(line.part && { part: line.part }) } }) };
    if (ray && from) return { at: ray.at, kind: ray.kind, guide: { a: from, b: ray.at, turn: 0 } };
    const g = guides[0];
    return g ? { at: g.at, kind: 'guide', guide: g.line } : null;
  },
};
