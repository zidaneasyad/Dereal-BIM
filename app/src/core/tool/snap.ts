import type { DeriveApi, Derived, ElementRecord, GuideRecord, Id, ModelView, PartName, Piece, Pt, SnapApi, SnapHit, SnapMark, Vec } from '../../contracts';
import { band } from '../geo/band';
import { gap, piecesOf, plus } from '../edit/transform';
import { centreOf } from '../edit/stretch';
import { blueOf, boxSpots } from './box';
import { distTo, shown } from './hit';
import { elementsOf, layerOf } from '../edit/transform';

interface Spots { readonly points: readonly { readonly at: Pt; readonly kind: SnapHit['kind']; readonly part?: PartName; readonly label?: string }[]; readonly lines: readonly { readonly line: Piece; readonly part?: PartName }[] }
const cache = new WeakMap<Derived, Spots>();

/** Everything on one element that can be snapped to. */
function spotsOf(el: ElementRecord, d: Derived): Spots {
  let r = cache.get(d);
  if (r) return r;
  const points: { at: Pt; kind: SnapHit['kind']; part?: PartName; label?: string }[] = [], lines: { line: Piece; part?: PartName }[] = [], s = el.shape;
  // A path linked to others, such as a dimension, isn't drawn through its own points; they'd be caught without being seen.
  const linked = s.base === 'path' && Object.keys(el.links ?? {}).length > 0;
  const own = linked ? [] : s.base === 'path' ? piecesOf(s, false) : s.base === 'area' ? [s.outline, ...(s.holes ?? [])].flatMap(x => piecesOf(x, true)) : [];
  own.forEach((p, i) => {
    points.push({ at: p.a, kind: s.base === 'path' && !i ? 'end' : 'corner', ...(s.base === 'path' && !i && { part: 'end.start' }) }, { at: band.at(p, band.length(p) / 2, 0), kind: 'middle' });
    if (p.turn) points.push({ at: centreOf(p), kind: 'centre' });
    lines.push({ line: p });
  });
  if (s.base === 'path' && !linked) points.push({ at: own.at(-1)!.b, kind: 'end', part: 'end.end' });
  if (s.base === 'point') points.push({ at: s.at, kind: 'centre' }, ...(s.head ? [{ at: s.head, kind: 'end' as const, part: 'head' }] : []));
  for (const { name: part, at } of d.built.parts) {
    if (!('turn' in at)) { if (s.base !== 'path') points.push({ at, kind: 'corner', part }); continue; }
    points.push({ at: at.a, kind: 'corner', part }, { at: at.b, kind: 'corner', part });
    lines.push({ line: at, part });
  }
  // The corners and edges of its body, and of the box around something irregular.
  const blue = blueOf(el, d), has = (q: Pt) => points.some(x => gap(x.at, q) < 1);
  for (const [x, y] of blue.nodes) if (!has([x, y])) points.push({ at: [x, y], kind: 'corner' });
  for (const { line } of blue.edges) if (gap(line.a, line.b) > 1 && !lines.some(l => l.line.turn === line.turn && ((gap(l.line.a, line.a) < 1 && gap(l.line.b, line.b) < 1) || (gap(l.line.a, line.b) < 1 && gap(l.line.b, line.a) < 1)))) lines.push({ line });
  for (const { line } of lines) { const at = band.at(line, band.length(line) / 2, 0); if (!has(at)) points.push({ at, kind: 'middle' }); }
  for (const [x, y] of boxSpots(blue).nodes) if (!has([x, y])) points.push({ at: [x, y], kind: 'corner', label: 'Box corner' });
  cache.set(d, r = { points, lines });
  return r;
}

const FAR = 1e6;
const endless = (p: Pt, u: Vec): Piece => ({ a: plus(p, u, -FAR), b: plus(p, u, FAR), turn: 0 });
const foot = (p: Pt, o: Pt, u: Vec): Pt => plus(o, u, (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]);
const R = Math.SQRT1_2;
const sameDir = (a: Vec, b: Vec) => Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-3;
const axisAligned = (u: Vec) => Math.abs(u[0]) < 1e-3 || Math.abs(u[1]) < 1e-3;

/** What doesn't move on an element that is being edited, such as the other corners of a slab. Null when all of it moves, or nothing has moved yet. */
function stillOf(el: ElementRecord, d: Derived, now: Derived | null | undefined): Spots | null {
  if (!now || now.placed === d.placed) return null;
  const { axis, footprint } = now.placed.offers, ends: Pt[] = [];
  for (const { at } of now.built.parts) if ('turn' in at) ends.push(at.a, at.b); else ends.push(at);
  for (const q of [...(axis?.pieces ?? []), ...(footprint?.region.flat() ?? [])]) ends.push(q.a, q.b);
  const stays = (q: Pt) => ends.some(e => gap(e, q) < 0.5), s = spotsOf(el, d);
  const lines = s.lines.filter(l => !l.line.turn && stays(l.line.a) && stays(l.line.b));
  const points = s.points.filter(x => (x.kind === 'middle' ? lines.some(l => gap(band.at(l.line, band.length(l.line) / 2, 0), x.at) < 0.5) : x.kind !== 'centre' && stays(x.at)));
  return points.length ? { points, lines } : null;
}

function scanAll(p: Pt, radius: Mm, look: ModelView, skip: readonly Id[], after?: Pick<DeriveApi, 'of'> | null) {
  let point: (SnapHit & { d: number }) | null = null;
  const lines: { line: Piece; id: Id; part?: PartName; d: number }[] = [];
  const scan = (els: readonly ElementRecord[], keepRef: boolean) => {
    for (const el of els) {
      const goes = skip.includes(el.id);
      if (goes && !after) continue;
      const d = look.derive.of(el.id);
      if (!d) continue;
      const near = d.placed.box;
      if (goes && (p[0] < near[0] - radius || p[0] > near[2] + radius || p[1] < near[1] - radius || p[1] > near[3] + radius)) continue;
      const s = goes ? stillOf(el, d, after!.of(el.id)) : spotsOf(el, d);
      if (!s) continue;
      for (const x of s.points) {
        const far = gap(p, x.at);
        if (far > radius) continue;
        // The end of the drawn line always wins over a face or core corner beside it, or walls would look joined without being joined.
        const rank = far - (x.kind === 'end' ? radius : 0) + (x.label ? radius * 0.5 : 0);
        if (!point || rank < point.d) point = { at: x.at, kind: x.kind, ...(x.label && { label: x.label }), ...(keepRef && { of: { el: el.id, ...(x.part && { part: x.part }) } }), d: rank };
      }
      const b = d.placed.box;
      if (p[0] < b[0] - radius || p[0] > b[2] + radius || p[1] < b[1] - radius || p[1] > b[3] + radius) continue;
      for (const x of s.lines) { const far = distTo(x.line, p); if (far <= radius) lines.push({ line: x.line, id: keepRef ? el.id : '', d: far, ...(keepRef && x.part && { part: x.part }) }); }
    }
  };
  scan(shown(look, 'all'), true);
  if (!look.within && look.traceStory && look.traceStory !== look.story)
    scan(elementsOf(look.store).filter(el => el.story === look.traceStory && !layerOf(el, look.store, look.modules)?.hidden), false);
  if (look.within) {
    const pids = look.within.pointIds, lids = look.within.lineIds;
    for (let i = 0; i < look.within.points.length; i++) {
      const pid = pids?.[i];
      if (pid && skip.includes(pid)) continue;
      const at = look.within.points[i]!, far = gap(p, at);
      if (far <= radius && (!point || far < point.d)) point = { at, kind: 'corner', ...(pid && { of: { el: pid } }), d: far };
    }
    for (let i = 0; i < look.within.lines.length; i++) {
      const lid = lids?.[i];
      if (lid && skip.includes(lid)) continue;
      const line = look.within.lines[i]!, far = distTo(line, p);
      if (far <= radius) lines.push({ line, id: lid ?? '', d: far });
      const mid = band.at(line, band.length(line) / 2, 0), dm = gap(p, mid);
      if (dm <= radius && (!point || dm < point.d)) point = { at: mid, kind: 'middle', ...(lid && { of: { el: lid } }), d: dm };
    }
  }
  lines.sort((a, b) => a.d - b.d);
  return { point: point as (SnapHit & { d: number }) | null, lines };
}

type Mm = number;
export interface AlignLine { readonly origin: Pt; readonly u: Vec; readonly line: Piece; readonly kind: SnapHit['kind']; readonly label?: string; readonly group: number; readonly curved?: boolean }

export function sameMark(a: SnapMark, b: SnapMark): boolean {
  if (a.what !== b.what) return false;
  if (a.what === 'point' && b.what === 'point') return gap(a.at, b.at) < 1;
  return a.what === 'line' && b.what === 'line' && ((gap(a.line.a, b.line.a) < 1 && gap(a.line.b, b.line.b) < 1) || (gap(a.line.a, b.line.b) < 1 && gap(a.line.b, b.line.a) < 1)) && Math.abs(a.line.turn - b.line.turn) < 0.1;
}

/** Find a point or line under the pointer to create a hover-alignment mark. */
export function markAt(p: Pt, radius: Mm, look: ModelView, skip: readonly Id[]): SnapMark | null {
  const { point, lines } = scanAll(p, radius, look, skip);
  if (point) {
    const dirs: Vec[] = [];
    const pushDir = (u: Vec) => { if (!axisAligned(u) && !dirs.some(d => sameDir(d, u))) dirs.push(u); };
    for (const l of lines) {
      if (l.line.turn) continue;
      if (gap(l.line.a, point.at) < 1) pushDir(band.directionAt(l.line, 0));
      else if (gap(l.line.b, point.at) < 1) { const u = band.directionAt(l.line, 0); pushDir([-u[0], -u[1]]); }
    }
    return dirs.length ? { what: 'point', at: point.at, dirs } : { what: 'point', at: point.at };
  }
  const first = lines[0];
  return first ? { what: 'line', line: first.line } : null;
}

/** Alignment rays derived from active hover marks. */
export function markLines(marks: readonly SnapMark[], from: Pt | null): AlignLine[] {
  const out: AlignLine[] = [];
  marks.forEach((m, i) => {
    const g = i + 1;
    if (m.what === 'point') {
      out.push({ origin: m.at, u: [1, 0], line: endless(m.at, [1, 0]), kind: 'horizontal', group: g });
      out.push({ origin: m.at, u: [0, 1], line: endless(m.at, [0, 1]), kind: 'vertical', group: g });
      for (const u of m.dirs ?? []) {
        out.push({ origin: m.at, u, line: endless(m.at, u), kind: 'parallel', label: 'in line', group: g });
        const n: Vec = [-u[1], u[0]];
        out.push({ origin: m.at, u: n, line: endless(m.at, n), kind: 'perpendicular', label: 'square', group: g });
      }
    } else if (!m.line.turn) {
      const u = band.directionAt(m.line, 0), n: Vec = [-u[1], u[0]];
      out.push({ origin: m.line.a, u, line: endless(m.line.a, u), kind: 'parallel', label: 'in line', group: g });
      if (from) {
        out.push({ origin: from, u, line: endless(from, u), kind: 'parallel', label: 'parallel', group: g });
        out.push({ origin: from, u: n, line: endless(from, n), kind: 'perpendicular', label: 'square', group: g });
      }
    } else {
      out.push({ origin: m.line.a, u: band.directionAt(m.line, 0), line: m.line, kind: 'guide', label: 'in line', group: g, curved: true });
    }
  });
  return out;
}

const seg = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });
const nearPt = (a: Pt, b: Pt) => gap(a, b) < 1;

export const snap: SnapApi = {
  find(p, radius, from, look, { on, lockDirection, skip, lastDirection, along, marks, prefer, after }) {
    if (lockDirection && from) {
      if (!on) {
        const at = foot(p, from, lockDirection);
        return { at, kind: 'locked', guide: seg(from, at) };
      }
      const { point, lines } = scanAll(p, radius, look, skip, after);
      if (point) {
        const at = foot(point.at, from, lockDirection);
        return { at, kind: 'locked', lookAt: point.at, ...(point.of && { of: point.of }), guides: [seg(from, at), ...(gap(point.at, at) > 1 ? [seg(point.at, at)] : [])] };
      }
      const ml = marks?.length ? markLines(marks, null).filter(x => !x.curved || distTo(x.line, p) <= radius) : [];
      let hitLine: { line: Piece; id?: Id; part?: PartName; label?: string } | null = lines[0] ?? null;
      if (!hitLine && ml.length) {
        const bestMl = ml.map(x => ({ ...x, d: distTo(x.line, p) })).filter(x => x.d <= radius).sort((a, b) => a.d - b.d)[0];
        if (bestMl) hitLine = { line: bestMl.line, label: bestMl.label };
      }
      if (hitLine) {
        const lockL = endless(from, lockDirection), meets = band.meet(lockL, hitLine.line, true);
        const at = meets.length ? meets.reduce((a, b) => gap(p, b) < gap(p, a) ? b : a) : foot(p, from, lockDirection);
        const lookAt = band.at(hitLine.line, band.st(hitLine.line, p)[0], 0);
        return {
          at, kind: 'locked', lookAt,
          ...(hitLine.id && { of: { el: hitLine.id, ...(hitLine.part && { part: hitLine.part }) } }),
          ...(hitLine.label && { label: hitLine.label }),
          guides: [seg(from, at), ...(gap(lookAt, at) > 1 ? [seg(lookAt, at)] : [])],
        };
      }
      const at = foot(p, from, lockDirection);
      return { at, kind: 'locked', guide: seg(from, at) };
    }
    if (!on) return null;
    const { point, lines } = scanAll(p, radius, look, skip, after);
    // Level and plumb from the start come first; a point of something else has to be meant, with the pointer right on it.
    const axis = from && gap(p, from) > radius * 1.5 ? ([[1, 0], [0, 1]] as const).map(u => ({ u, d: gap(p, foot(p, from, u)) })).sort((a, b) => a.d - b.d)[0]! : null;
    const straight = !!axis && axis.d <= radius * 0.6;
    if (point && !(straight && gap(p, point.at) > radius * 0.6 && gap(point.at, foot(point.at, from!, axis.u)) > 1)) { const { d: _, ...hit } = point; return hit; }

    const aligns: (AlignLine & { at: Pt; d: number })[] = [];
    if (from && gap(p, from) > radius * 1.5) {
      const add = (u: Vec, kind: SnapHit['kind'], label?: string) => {
        const at = foot(p, from, u), d = gap(p, at);
        if (d <= radius) aligns.push({ origin: from, u, line: endless(from, u), kind, ...(label && { label }), group: 0, at, d });
      };
      add([1, 0], 'horizontal'); add([0, 1], 'vertical'); add([R, R], 'diagonal'); add([R, -R], 'diagonal');
      for (const u of [...(lastDirection ? [lastDirection] : []), ...(along ?? [])]) { add(u, 'parallel', 'parallel'); add([-u[1], u[0]], 'perpendicular', 'square'); }
    }
    if (marks?.length) {
      for (const m of markLines(marks, from)) {
        const at = m.curved ? band.at(m.line, band.st(m.line, p)[0], 0) : foot(p, m.origin, m.u), d = gap(p, at);
        if (d <= radius) aligns.push({ ...m, at, d });
      }
    }
    for (const r of look.store.project.records.values()) {
      if (r.k !== 'guide') continue;
      const g = r as GuideRecord, u: Vec = [Math.cos(g.angle * Math.PI / 180), Math.sin(g.angle * Math.PI / 180)], at = foot(p, g.at, u), d = gap(p, at);
      if (d <= radius) aligns.push({ origin: g.at, u, line: endless(g.at, u), kind: 'guide', group: -1, at, d });
    }
    aligns.sort((a, b) => Math.abs(a.d - b.d) > 1e-3 ? a.d - b.d : (b.label ? 1 : 0) - (a.label ? 1 : 0) || b.group - a.group);

    // Crossings: two elements, an element line with an alignment line, or two alignment lines from different sources.
    const close = lines.slice(0, 8), extra = aligns.slice(0, 6);
    let cross: SnapHit | null = null, best = radius;
    const meet = (a: Piece, b: Piece, id?: Id, from?: Pt, label?: string) => {
      for (const at of band.meet(a, b, true)) {
        const d = gap(p, at);
        if (d <= best) {
          best = d;
          cross = { at, kind: 'crossing', ...(id && { of: { el: id } }), ...(from && { guides: [seg(from, at)] }), ...(label && { label }) };
        }
      }
    };
    close.forEach((a, i) => {
      for (const b of close.slice(i + 1)) if (a.id !== b.id || !a.id) meet(a.line, b.line, a.id);
      for (const e of extra) meet(a.line, e.line, a.id, e.origin, e.label);
    });
    extra.forEach((a, i) => {
      for (const b of extra.slice(i + 1)) {
        if (a.group === b.group && a.group >= 0) continue;
        for (const at of band.meet(a.line, b.line, true)) {
          const d = gap(p, at);
          if (d <= best) {
            best = d;
            const g: Piece[] = [];
            if (!a.curved && !nearPt(a.origin, at)) g.push(seg(a.origin, at));
            if (!b.curved && !nearPt(b.origin, at)) g.push(seg(b.origin, at));
            const label = a.label ?? b.label;
            cross = { at, kind: 'crossing', ...(g.length && { guides: g }), ...(label && { label }) };
          }
        }
      }
    });
    if (cross) return cross;
    if (straight) { const at = foot(p, from!, axis.u); return { at, kind: axis.u[0] ? 'horizontal' : 'vertical', guide: seg(from!, at) }; }
    const line = lines[0];
    if (line) return { at: band.at(line.line, band.st(line.line, p)[0], 0), kind: 'edge', ...(line.id && { of: { el: line.id, ...(line.part && { part: line.part }) } }) };
    if (!aligns.length) return null;
    let pick = aligns[0]!;
    if (prefer && !prefer.of && prefer.kind !== 'edge' && prefer.kind !== 'crossing') {
      const kept = aligns.find(a => a.kind === prefer.kind && a.label === prefer.label && a.d <= pick.d + radius * 0.25);
      if (kept) pick = kept;
    }
    const g = pick.curved ? pick.line : seg(pick.origin, pick.at);
    return { at: pick.at, kind: pick.kind, guide: g, ...(pick.label && { label: pick.label }) };
  },
};
