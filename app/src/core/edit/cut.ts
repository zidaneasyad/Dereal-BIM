import type { EdgeChange, ElementRecord, HoleShape, Id, Json, Mm, ModelView, PartRef, PathShape, Piece, Pt, Refusal, Ring, Side, Tx } from '../../contracts';
import { band } from '../geo/band';
import { elementsOf, gap, layerOf, nameOf, newIdFor, no, piecesOf, pointsAway, renameInSet, show, valueOf } from './transform';
import { across, between, crossings, flat, nearest, pushEdges, ringOf, spotOf, writeRing } from './stretch';
import { endsOf, holdFor, hostOf } from './holes';

// ───────────── split

/** Height changes along an edge, before and after distance s. */
function cutChange(c: EdgeChange, s: Mm, L: Mm): readonly [EdgeChange, EdgeChange] {
  if ('slope' in c) { const z = c.slope[0] + (c.slope[1] - c.slope[0]) * s / L; return [{ slope: [c.slope[0], z] }, { slope: [z, c.slope[1]] }]; }
  if (!('steps' in c)) return [c, c];
  const before = c.steps.filter(x => x.s < s), after = c.steps.filter(x => x.s > s);
  const z = (c.steps.filter(x => x.s <= s).at(-1) ?? c.steps[0]!).z;
  return [{ steps: before }, { steps: [{ s: 0, z }, ...after.map(x => ({ s: x.s - s, z: x.z }))] }];
}

/** Where other paths of its story cross or end on one piece of a path. */
function meets(p: Piece, el: ElementRecord, others: readonly ElementRecord[]): Pt[] {
  return others.filter(o => o.id !== el.id && o.story === el.story).flatMap(o => {
    const q = piecesOf(o.shape as Ring, false), tips = [q[0]!.a, q.at(-1)!.b].filter(e => { const [s, t] = band.st(p, e); return Math.abs(t) <= 1 && s > 0 && s < band.length(p); });
    return [...q.flatMap(x => crossings(p, x, false, false)), ...tips];
  });
}
const paths = (look: ModelView) => elementsOf(look.store).filter(o => o.shape.base === 'path' && !layerOf(o, look.store, look.modules)?.hidden);

/** The stretch of a path around a place, between its two nearest crossings, as distances from its start. Null when nothing crosses it. */
export function pieceAt(look: ModelView, id: Id, at: Pt): { readonly from: Mm; readonly to: Mm; readonly lines: readonly Piece[] } | null {
  const el = look.store.element(id);
  if (el?.shape.base !== 'path') return null;
  const pieces = piecesOf(el.shape, false), starts = [0];
  for (const p of pieces) starts.push(starts.at(-1)! + band.length(p));
  const L = starts.at(-1)!, others = paths(look), cuts = pieces.flatMap((p, k) => meets(p, el, others).map(h => starts[k]! + band.st(p, h)[0])).filter(s => s > 1 && s < L - 1);
  const here = pieces.map((p, k) => { const [s, t] = band.st(p, at), len = band.length(p); return { s: starts[k]! + Math.max(0, Math.min(len, s)), d: Math.hypot(t, Math.max(0, -s, s - len)) }; }).reduce((x, y) => y.d < x.d ? y : x).s;
  const from = Math.max(0, ...cuts.filter(s => s <= here)), to = Math.min(L, ...cuts.filter(s => s > here));
  if (from === 0 && to === L) return null;
  const lines = pieces.flatMap((p, k) => {
    const a = Math.max(from, starts[k]!), b = Math.min(to, starts[k + 1]!);
    return b - a > 0.5 ? [{ a: band.at(p, a - starts[k]!, 0), b: band.at(p, b - starts[k]!, 0), turn: p.turn * (b - a) / band.length(p) }] : [];
  });
  return { from, to, lines };
}

/** Trim: the stretch around a place goes, what is left of the path stays. */
export function cutPiece(tx: Tx, id: Id, at: Pt, look: ModelView): Refusal | void {
  const el = tx.element(id), bad = flat(el, id);
  if (bad || !el) return bad;
  const found = pieceAt(look, id, at);
  if (!found || el.shape.base !== 'path') return no('not-for-this-element', `Nothing crosses ${nameOf(el)}, so there is no piece to trim. Draw across it first, or delete it.`);
  const { from, to } = found, lens = piecesOf(el.shape, false).map(p => band.length(p)), L = lens.reduce((a, b) => a + b, 0);
  for (const o of elementsOf(look.store)) {
    if (o.shape.base !== 'hole' || (o.shape.host !== id && o.shape.also !== id)) continue;
    const span = look.derive.of(o.id)?.placed[o.shape.also === id ? 'also' : 'hole']?.s;
    if (span && span[0] < to - 0.05 && span[1] > from + 0.05) return no('in-use', `This piece carries ${nameOf(o)}. Move or delete ${nameOf(o)} first.`);
  }
  const cut = (d: Mm) => { let k = 0; while (k < lens.length - 1 && d > lens[k]! + 0.5) d -= lens[k++]!; return cutPath(tx, id, k, Math.min(d, lens[k]!), look); };
  // The far cut first, so the near one still measures from the start.
  if (to < L) { const r = cut(to); if (typeof r !== 'string') return r; }
  const middle = from > 0 ? cut(from) : id;
  if (typeof middle !== 'string') return middle;
  tx.remove(middle);
}

/** Cuts a path in two at distance s along piece k. The first part keeps the id; the answer is the id of the second. */
export function cutPath(tx: Tx, id: Id, k: number, s: Mm, look: ModelView): Id | Refusal {
  const el = tx.element(id)!, shape = el.shape as PathShape, pieces = piecesOf(shape, false), p = pieces[k]!, Lk = band.length(p);
  const before = pieces.slice(0, k).reduce((n, q) => n + band.length(q), 0), cut = before + s, L = pieces.reduce((n, q) => n + band.length(q), 0);
  // At an inner corner no new point is made: the path only divides there.
  const corner = s === Lk && k < pieces.length - 1, next = k + (corner ? 2 : 1);
  const P = corner ? shape.pts[k + 1]! : look.num.pt(band.at(p, s, 0)), f = s / Lk, h = shape.heights;
  // Holes are decided first, so that nothing is written when the cut goes through one.
  const holes = new Map<Id, Partial<HoleShape>>();
  const second = newIdFor(tx, el, look.modules), host = hostOf(look.derive, id);
  for (const o of elementsOf(look.store).map(e => tx.element(e.id))) {
    if (o?.shape.base !== 'hole') continue;
    if (o.shape.also) {
      // What turns a corner stays with the half that has the corner.
      const key = o.shape.also === id ? 'also' : o.shape.host === id ? 'host' : null, span = key && look.derive.of(o.id)?.placed[key === 'also' ? 'also' : 'hole']?.s;
      if (!span) continue;
      if (span[0] < cut - 0.05 && span[1] > cut + 0.05) return no('in-use', `The cut would go through ${nameOf(o)}. Cut beside it, or move ${nameOf(o)} first.`);
      if (span[0] >= cut) holes.set(o.id, { [key]: second });
      continue;
    }
    if (o.shape.host !== id) continue;
    const { hold, dist = 0 } = o.shape, span = look.derive.of(o.id)?.placed.hole?.s;
    // Later cuts of the same path come from its end toward its start, so the distances seen by derive still hold here.
    if (span && span[0] < cut - 0.05 && span[1] > cut + 0.05) return no('in-use', `The cut would go through ${nameOf(o)}. Cut beside it, or move ${nameOf(o)} first.`);
    const at = hold === 'end' ? L - dist : hold === 'middle' ? L / 2 + dist : dist;
    const right = span ? (span[0] + span[1]) / 2 > cut : hold === 'end' ? at > cut : at >= cut;
    // It stays where it is; only what it is measured from changes. A wall that lands right at the cut counts for both halves.
    const [from, to] = right ? [cut, L] : [0, cut], ends = span && host ? endsOf(host.clear, to, from) : [from, to] as const;
    holes.set(o.id, { ...(right && { host: second }), dist: holdFor(span ?? [at, at], hold ?? 'start', ends).dist });
  }
  const own = { set: {} as Record<string, Json>, next: { ...el.set } as Record<string, Json> };
  for (const d of look.modules.get(el.k)?.settings ?? []) {
    const v = el.set?.[d.key];
    if (d.per !== 'end' || !Array.isArray(v)) continue;
    const normal = valueOf(tx, { ...el, set: {} }, d) as Json[];
    own.set[d.key] = [v[0]!, normal[1]!];
    own.next[d.key] = [normal[0]!, v[1]!];
  }
  const parts = Object.entries(el.edges ?? {}).map(([part, c]) => [part, cutChange(c, cut, L)] as const);
  const z = h && h[k]! + (h[k + 1]! - h[k]!) * f, turns = pieces.map(q => q.turn);
  const { label: _, edges: __, ...rest } = el;
  tx.add({ ...rest, id: second, set: own.next, ...(parts.length && { edges: Object.fromEntries(parts.map(([n, c]) => [n, c[1]])) }),
    shape: { ...shape, pts: [P, ...shape.pts.slice(next)], turns: [...(corner ? [] : [p.turn * (1 - f)]), ...turns.slice(k + 1)], ...(h && { heights: [z!, ...h.slice(next)] }) } });
  tx.patchShape(id, { pts: [...shape.pts.slice(0, k + 1), P], turns: [...turns.slice(0, k), p.turn * f], ...(h && { heights: [...h.slice(0, k + 1), z!] }) });
  tx.patchSettings(id, own.set);
  if (parts.length) tx.patch(id, { edges: Object.fromEntries(parts.map(([n, c]) => [n, c[0]])) });
  tx.following(() => {
    for (const [hole, fields] of holes) tx.patchShape(hole, fields);
    tx.remap([{ from: { el: id, part: 'end.end' }, to: { el: second, part: 'end.end' } }]);
    // Settings that name this element, such as "this one runs through here", follow the part that is really there.
    const [a, b] = [id, second].map(x => piecesOf(tx.element(x)!.shape as Ring, false));
    const far = (q: Pt, all: readonly Piece[]) => Math.min(...all.map(x => { const [u, t] = band.st(x, q); return Math.hypot(t, Math.max(0, -u, u - band.length(x))); }));
    for (const e of elementsOf(look.store)) {
      const o = e.id === id ? undefined : tx.element(e.id);
      if (o?.shape.base !== 'path') continue;
      const { pts } = o.shape, set = renameInSet(o, look.modules, (x, i) => x === id && far(i ? pts.at(-1)! : pts[0]!, b!) < far(i ? pts.at(-1)! : pts[0]!, a!) ? second : x);
      if (set) tx.patchSettings(o.id, set);
    }
  });
  return second;
}

function splitArea(tx: Tx, el: ElementRecord, a: Pt, b: Pt, look: ModelView): Refusal | void {
  if (el.shape.base !== 'area') return;
  const line: Piece = { a, b, turn: 0 }, ring = el.shape.outline, all = piecesOf(ring, true);
  const hits: { k: number; p: Pt }[] = [];
  all.forEach((p, k) => { for (const q of crossings(p, line, false, true)) if (!hits.some(h => gap(h.p, q) < 0.1)) hits.push({ k, p: q }); });
  if (hits.length !== 2) return no('not-for-this-element', hits.length < 2 ? `The line doesn't cross ${nameOf(el)}. Click two points on either side of it.` : `The line crosses the outline of ${nameOf(el)} ${hits.length} times. Choose a line that crosses it twice.`);
  const holes = el.shape.holes ?? [];
  if (holes.some(h => piecesOf(h, true).some(p => crossings(p, line, false, true).length))) return no('in-use', `The line goes through a hole of ${nameOf(el)}. Choose a line beside it.`);
  const [u, v] = hits as [typeof hits[0], typeof hits[0]], n = all.length;
  // Walk along the outline from one crossing to the other; the cut closes it.
  const walk = (from: typeof u, to: typeof u): Ring => {
    const out: Piece[] = [], steps = (to.k - from.k + n) % n;
    for (let i = 0; i <= steps; i++) {
      const p = all[(from.k + i) % n]!, q = between(p, i ? p.a : from.p, i === steps ? to.p : p.b);
      if (q) out.push(q);
    }
    return { pts: [...out.map(p => p.a), to.p], turns: [...out.map(p => p.turn), 0] };
  };
  const [one, two] = [walk(u, v), walk(v, u)], inside = (h: Ring, r: Ring) => look.geo.contains([piecesOf(r, true)], h.pts[0]!);
  const part = (r: Ring) => { const own = holes.filter(h => inside(h, r)); return { outline: r, ...(own.length && { holes: own }) }; };
  const { label: _, edges: __, ...rest } = el;
  const second = newIdFor(tx, el, look.modules);
  tx.add({ ...rest, id: second, shape: { ...el.shape, holes: undefined, ...part(two) } as ElementRecord['shape'] });
  tx.patchShape(el.id, { holes: null, ...part(one) } as object);
  tx.following(() => {
    for (const h of elementsOf(look.store)) if (h.shape.base === 'hole' && h.shape.host === el.id && h.shape.outline && inside(h.shape.outline, two)) tx.patchShape(h.id, { host: second });
  });
}

export function split(tx: Tx, ids: readonly Id[], at: Pt | readonly [Pt, Pt] | 'crossings', look: ModelView): Refusal | void {
  const line = Array.isArray(at[0]) ? at as readonly [Pt, Pt] : null, point = line || at === 'crossings' ? null : at as Pt;
  if (line && gap(line[0], line[1]) < 0.1) return no('zero-size', 'The two points of the cut line are the same. Click the second one further away.');
  const others = at === 'crossings' ? paths(look) : [];
  const plans: { el: ElementRecord; cuts: { k: number; s: Mm }[]; off: number }[] = [];
  let atEnd = false;
  for (const id of ids) {
    const el = tx.element(id), bad = flat(el, id);
    if (bad || !el) return bad;
    if (el.shape.base === 'area') {
      if (!line) return no('bad-argument', `Click two points to cut ${nameOf(el)} along a line.`);
      const r = splitArea(tx, el, line[0], line[1], look);
      if (r) return r;
      continue;
    }
    if (el.shape.base !== 'path') return no('not-for-this-element', `${nameOf(el)} can't be split. Only elements with a length or an outline can.`);
    const pieces = piecesOf(el.shape, false), cuts: { k: number; s: Mm }[] = [];
    const add = (k: number, s: Mm) => {
      const L = band.length(pieces[k]!);
      if ((k === 0 && s < 1) || (k === pieces.length - 1 && s > L - 1)) { atEnd = true; return; }
      // Within 1 mm of an inner corner means that corner: the end of the piece before it.
      const c = k > 0 && s < 1 ? { k: k - 1, s: band.length(pieces[k - 1]!) } : { k, s: s > L - 1 ? L : Math.max(s, 0) };
      if (!cuts.some(x => x.k === c.k && Math.abs(x.s - c.s) < 1)) cuts.push(c);
    };
    let off = 0;
    if (point) {
      const best = pieces.map((p, k) => { const [s, t] = band.st(p, point), L = band.length(p); return { k, s, d: Math.hypot(t, Math.max(0, -s, s - L)) }; }).reduce((x, y) => y.d < x.d ? y : x);
      const [t0, t1] = across(look, id);
      off = Math.max(0, best.d - Math.max(-t0, t1, 1));
      add(best.k, best.s);
    } else pieces.forEach((p, k) => {
      const hits = line ? crossings(p, { a: line[0], b: line[1], turn: 0 }, false, false)
        : meets(p, el, others);
      for (const h of hits) add(k, band.st(p, h)[0]);
    });
    plans.push({ el, cuts, off });
  }
  if (!plans.length) return;
  // One point cuts what it lies on; when it lies on nothing, the closest one.
  const close = point && plans.length > 1 ? plans.filter(p => p.off === 0) : plans;
  const chosen = close.length ? close : [plans.reduce((x, y) => y.off < x.off ? y : x)];
  if (!chosen.some(p => p.cuts.length)) {
    return no('bad-argument', atEnd ? 'That point is already an end. Click somewhere between the two ends.' : at === 'crossings' ? 'Nothing crosses the selection. Choose a point or a line to cut at.' : "The line doesn't cross the selection. Click two points on either side of it.");
  }
  for (const { el, cuts } of chosen) for (const c of cuts.sort((x, y) => y.k - x.k || y.s - x.s)) {
    const r = cutPath(tx, el.id, c.k, c.s, look);
    if (typeof r !== 'string') return r;
  }
}

// ───────────── trim and extend

export function trim(tx: Tx, end: PartRef, to: PartRef, both: boolean): Refusal | void {
  const el = tx.element(end.el), goal = tx.element(to.el), bad = flat(el, end.el) ?? flat(goal, to.el);
  if (bad || !el || !goal) return bad;
  const spot = spotOf(el, end.part);
  if (el.shape.base !== 'path' || spot?.at !== 'end') return no('not-for-this-element', `Name the end to shorten or lengthen, such as "${el.id}:end.end".`);
  if (el.id === goal.id) return no('bad-argument', `${nameOf(el)} can't meet itself. Choose another element to end at.`);
  if (both && goal.shape.base !== 'path') return no('not-for-this-element', `${nameOf(goal)} has no end to bring along. Turn off "both".`);
  const lines = goal.shape.base === 'path' ? piecesOf(goal.shape, false) : goal.shape.base === 'area' ? [goal.shape.outline, ...(goal.shape.holes ?? [])].flatMap(r => piecesOf(r, true)) : null;
  if (!lines) return no('not-for-this-element', `${nameOf(goal)} has no line to end at. Choose something with an edge.`);
  /** The end piece of a path brought to p, or null when it would turn round. */
  const reach = (s: PathShape, i: 0 | 1, p: Pt) => { const q = piecesOf(s, false).at(i ? -1 : 0)!; return i ? between(q, q.a, p) : between(q, p, q.b); };
  const put = (e: ElementRecord, i: 0 | 1, p: Pt) => {
    const s = e.shape as PathShape, n = s.pts.length, turns = piecesOf(s, false).map(q => q.turn);
    turns[i ? n - 2 : 0] = reach(s, i, p)!.turn;
    writeRing(tx, e, -1, { pts: s.pts.map((q, k) => k === (i ? n - 1 : 0) ? p : q), turns });
  };
  const shape = el.shape, own = piecesOf(shape, false).at(spot.i ? -1 : 0)!, from = spot.i ? own.b : own.a;
  const hits = (endless: boolean) => lines.flatMap(l => crossings(own, l, true, endless)).filter(p => reach(shape, spot.i, p));
  const p = nearest(hits(false), from) ?? nearest(hits(true), from);
  if (!p) return no('not-for-this-element', `${nameOf(el)} never meets ${nameOf(goal)} in this direction. Choose the other end, or an element that isn't parallel.`);
  put(el, spot.i, p);
  if (!both) return;
  const g = goal.shape as PathShape, named = spotOf(goal, to.part), i = named?.at === 'end' ? named.i : gap(g.pts[0]!, p) < gap(g.pts.at(-1)!, p) ? 0 : 1;
  if (!reach(g, i, p)) return no('zero-size', `${nameOf(goal)} would have no length left. Name its other end.`);
  put(goal, i, p);
}

// ───────────── offset

export function offset(tx: Tx, of: PartRef, distance: Mm, side: Side, look: ModelView): Refusal | void {
  const el = tx.element(of.el), bad = flat(el, of.el);
  if (bad || !el) return bad;
  if (el.shape.base !== 'path' && el.shape.base !== 'area') return no('not-for-this-element', `${nameOf(el)} has no line to offset. Use Multiply for copies.`);
  if (distance < 0.1) return no('zero-size', 'The distance is zero. Give a distance above 0.');
  const spot = spotOf(el, of.part), closed = el.shape.base === 'area', edge = closed && spot?.at === 'edge' ? spot : null;
  if (!spot) return no('not-found', `${nameOf(el)} has no part "${of.part}".`);
  const ring = ringOf(el, edge?.ring ?? -1)!, t = side === 'left' ? distance : -distance;
  const next = pushEdges(ring, closed, piecesOf(ring, closed).map((_, i) => !edge || edge.i === i ? t : 0));
  if (!next) return no('zero-size', `${show(distance)} is too far: a side of ${nameOf(el)} would have no length left. Use less, or the other side.`);
  if (closed) return writeRing(tx, el, edge?.ring ?? -1, next);
  const { label: _, group: __, ...rest } = el, set = { ...el.set };
  // Which neighbour runs through is a matter of the original's own corners.
  for (const d of look.modules.get(el.k)?.settings ?? []) if (pointsAway(d)) delete set[d.key];
  tx.add({ ...rest, id: newIdFor(tx, el, look.modules), set, shape: { ...el.shape, ...next } });
}
