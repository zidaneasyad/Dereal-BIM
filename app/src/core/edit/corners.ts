import type { Attached, Deg, EdgeChange, ElementRecord, HoleShape, Id, Json, Mm, ModelView, PartRef, PathShape, Piece, Pt, Refusal, Ring, Tx } from '../../contracts';
import { band } from '../geo/band';
import { elementsOf, flipHold, gap, lengthOf, nameOf, newIdFor, no, piecesOf, plus, pointsAway, renameInSet, show, swapEnds, valueOf } from './transform';
import { across, allowedOf, centreOf, flat, linksOf, Moves, reland, ringOf, roundOf, spotOf, writeRing } from './stretch';
import { cutPath } from './cut';
import { holdFor, hostOf } from './holes';

const single = (el: ElementRecord, look: ModelView) => el.shape.base === 'path' && el.shape.pts.length === 2 && look.modules.get(el.k)?.shapeRule.segments === 'one';
const lineOf = (el: ElementRecord): Piece => piecesOf(el.shape as Ring, false)[0]!;
const shaped = (el: ElementRecord): Refusal | void =>
  el.shape.base === 'path' || el.shape.base === 'area' ? undefined : no('not-for-this-element', `${nameOf(el)} has no corners or edges to change here. Use its settings.`);

export function addCorner(tx: Tx, edge: PartRef, at: Pt, look: ModelView, attached: Attached = true): Refusal | void {
  const el = tx.element(edge.el), bad = flat(el, edge.el) ?? (el && shaped(el));
  if (bad || !el) return bad;
  const spot = spotOf(el, edge.part);
  if (spot?.at !== 'edge') return no('not-found', `Name the edge that gets a corner, such as "${el.id}:edge.0".`);
  const r = ringOf(el, spot.ring)!, closed = el.shape.base === 'area', pieces = piecesOf(r, closed), p = pieces[spot.i]!, L = band.length(p), s = band.st(p, at)[0];
  if (s < 1 || s > L - 1) return no('bad-argument', `The new corner must lie beside ${nameOf(el)}, between its ends. Use Stretch to move an end.`);
  if (single(el, look)) {
    const allow = allowedOf(attached), links = linksOf(look, el, allow), second = cutPath(tx, el.id, 0, s, look);
    if (typeof second !== 'string') return second;
    const moves = new Moves(tx);
    moves.of(el.id).pts[1] = at;
    moves.of(second).pts[0] = at;
    reland(moves, links.landers, [moves.endPiece({ id: el.id, i: 0 }), moves.endPiece({ id: second, i: 0 })]);
    return moves.write(new Set([el.id, second]));
  }
  const turns = pieces.map(q => q.turn), h = el.shape.base === 'path' && el.shape.heights, k = spot.i;
  turns.splice(k, 1, p.turn * s / L, p.turn * (1 - s / L));
  if (h) tx.patchShape(el.id, { heights: [...h.slice(0, k + 1), h[k]! + (h[k + 1]! - h[k]!) * s / L, ...h.slice(k + 1)] });
  writeRing(tx, tx.element(el.id)!, spot.ring, { pts: [...r.pts.slice(0, k + 1), at, ...r.pts.slice(k + 1)], turns });
}

/** The one other end that meets this one. */
function mate(el: ElementRecord, i: 0 | 1, look: ModelView, allow: ReadonlySet<Id> | null | false): { readonly el: ElementRecord; readonly i: 0 | 1 } | Refusal {
  const all = linksOf(look, el, allow).same[i].filter(e => !('t' in e));
  if (all.length !== 1) {
    if (!all.length && allow !== null && linksOf(look, el).same[i].some(e => !('t' in e))) {
      return no('not-found', `The neighbour meeting ${nameOf(el)} isn't in the same working group. Group them first to change the corner together.`);
    }
    return no('ambiguous', all.length ? `${all.length + 1} elements meet at this end of ${nameOf(el)}. This works where exactly two meet.` : `Nothing meets this end of ${nameOf(el)}. Choose an end where two elements meet.`);
  }
  return { el: look.store.element(all[0]!.id)!, i: all[0]!.i };
}

/** Makes one element out of two that meet: the undoing of a split or an added corner. */
function join(tx: Tx, a: ElementRecord, i: 0 | 1, b: ElementRecord, j: 0 | 1, look: ModelView, allow: ReadonlySet<Id> | null | false): Refusal | void {
  if (a.k !== b.k) return no('not-for-this-element', `${nameOf(a)} and ${nameOf(b)} are different kinds of elements, so they can't become one.`);
  if (a.edges || b.edges) return no('in-use', `${nameOf(a.edges ? a : b)} has a slope or a step. Remove it first, then remove the corner.`);
  const A = lineOf(a), B = lineOf(b), La = band.length(A), Lb = band.length(B);
  const from = i ? A.a : A.b, to = j ? B.a : B.b; // the two ends that stay
  if (gap(from, to) < 1) return no('zero-size', 'Without this corner nothing would be left. Delete one of the two instead.');
  // Two parts of one circle become one arc again; anything else becomes straight.
  const same = A.turn && B.turn && gap(centreOf(A), centreOf(B)) < 1 && Math.abs(gap(centreOf(A), A.a) - gap(centreOf(B), B.a)) < 1;
  const turnB = i === j ? -B.turn : B.turn, whole = same && Math.sign(A.turn) === Math.sign(turnB) && Math.abs(A.turn + turnB) < 350 ? A.turn + turnB : 0;
  const pts: readonly [Pt, Pt] = i ? [from, to] : [to, from], next: Piece = { a: pts[0], b: pts[1], turn: whole }, L = band.length(next);
  const corner = i ? A.b : A.a, sj = Math.min(Math.max(band.st(next, corner)[0], 0), L), links = [a, b].map(e => linksOf(look, e, allow));
  const set: Record<string, Json> = {};
  for (const d of look.modules.get(a.k)?.settings ?? []) {
    if (d.per !== 'end') continue;
    const own = valueOf(tx, a, d) as Json[], far = (valueOf(tx, b, d) as Json[])[1 - j]!;
    set[d.key] = i ? [own[0]!, far] : [far, own[1]!];
  }
  // The faces at the two ends that stay, measured on the new line.
  const [endA, endB] = [[a, La, i], [b, Lb, j]].map(([e, len, k]) => { const h = hostOf(look.derive, (e as ElementRecord).id)?.ends ?? [0, len as Mm]; return k ? h[0] : (len as Mm) - h[1]; }) as [Mm, Mm];
  const ends = i ? [endA, L - endB] as const : [endB, L - endA] as const;
  tx.patchShape(a.id, { pts, turns: [whole] });
  tx.patchSettings(a.id, set);
  tx.following(() => {
    for (const e of elementsOf(look.store)) {
      const s = e.shape;
      if (s.base === 'hole' && s.also) {
        if (s.host === b.id || s.also === b.id) tx.patchShape(e.id, s.host === b.id ? { host: a.id } : { also: a.id });
      } else if (s.base === 'hole' && (s.host === a.id || s.host === b.id) && !s.outline) {
        const onB = s.host === b.id, turned = onB && i === j, h: HoleShape = turned ? { ...s, ...flipHold(s) } : s, len = onB ? Lb : La;
        // Where its part begins on the new line.
        const start = onB === !!i ? sj : 0, dist = h.dist ?? 0, at = look.derive.of(e.id)?.placed.hole?.s;
        if (turned) tx.patchSettings(e.id, swapEnds(tx, e, look.modules, true));
        if (at) { tx.patchShape(e.id, { host: a.id, ...holdFor(turned ? [start + len - at[1], start + len - at[0]] : [start + at[0], start + at[1]], h.hold ?? 'start', ends) }); continue; }
        tx.patchShape(e.id, { host: a.id, ...(h.hold && { hold: h.hold }), dist: h.hold === 'middle' ? start + len / 2 + dist - L / 2 : h.hold === 'end' ? (start || onB === !!i ? dist : L - sj + dist) : start + dist });
      }
      if (e.id === a.id || e.id === b.id) continue;
      const renamed = renameInSet(e, look.modules, x => x === b.id ? a.id : x);
      if (renamed) tx.patchSettings(e.id, renamed);
    }
    tx.remap([{ from: { el: b.id, part: j ? 'end.start' : 'end.end' }, to: { el: a.id, part: i ? 'end.end' : 'end.start' } }, { from: { el: b.id }, to: { el: a.id } }]);
  });
  tx.remove(b.id);
  const moves = new Moves(tx);
  reland(moves, links.flatMap((l, n) => l.landers.map(x => n && i === j ? { ...x, t: -x.t } : x)), [next], new Set([a.id, b.id]));
  return moves.write(new Set());
}

export function removeCorner(tx: Tx, corner: PartRef, look: ModelView, attached: Attached = true): Refusal | void {
  const el = tx.element(corner.el), bad = flat(el, corner.el) ?? (el && shaped(el));
  if (bad || !el) return bad;
  const spot = spotOf(el, corner.part);
  if (spot?.at === 'end') {
    if (!single(el, look)) return no('not-for-this-element', `This is the end of ${nameOf(el)}, not a corner. Use Stretch or Trim to change its length.`);
    const allow = allowedOf(attached), m = mate(el, spot.i, look, allow);
    return 'refused' in m ? m : join(tx, el, spot.i, m.el, m.i, look, allow);
  }
  if (spot?.at !== 'corner') return no('not-found', `Name the corner to remove, such as "${el.id}:${el.shape.base === 'path' ? 'end.end' : 'corner.0'}".`);
  const r = ringOf(el, spot.ring)!, closed = el.shape.base === 'area', turns = piecesOf(r, closed).map(p => p.turn);
  if (closed && r.pts.length < 4) return no('zero-size', `${nameOf(el)} needs at least three corners. Delete it instead.`);
  const round = roundOf(piecesOf(r, closed));
  if (round && Math.abs(round.sweep) > 359.9) return no('not-for-this-element', 'A circle needs this point to go round. Type a smaller arc to open it.');
  const k = spot.i;
  turns[(k + turns.length - 1) % turns.length] = 0;
  turns.splice(k, 1);
  if (el.shape.base === 'path' && el.shape.heights) tx.patchShape(el.id, { heights: el.shape.heights.filter((_, i) => i !== k) });
  writeRing(tx, tx.element(el.id)!, spot.ring, { pts: r.pts.filter((_, i) => i !== k), turns });
}

/** Round and chamfer: both sides are shortened and a new piece closes the gap. */
function cutCorner(tx: Tx, corner: PartRef, size: Mm, round: boolean, look: ModelView, attached: Attached = true): Refusal | void {
  const el = tx.element(corner.el), bad = flat(el, corner.el) ?? (el && shaped(el));
  if (bad || !el) return bad;
  const spot = spotOf(el, corner.part);
  if (!spot || (spot.at !== 'corner' && spot.at !== 'end')) return no('not-found', `Name the corner, such as "${el.id}:${el.shape.base === 'path' ? 'end.end' : 'corner.0'}".`);
  if (size < 1) return no('zero-size', `${round ? 'The radius' : 'The distance'} must be 1 or more.`);
  const allow = allowedOf(attached);
  let P: Pt, one: Piece, two: Piece, other: { el: ElementRecord; i: 0 | 1 } | null = null;
  if (spot.at === 'end') {
    const m = mate(el, spot.i, look, allow);
    if ('refused' in m) return m;
    other = m;
    // Both seen as running away from the corner.
    const away = (e: ElementRecord, i: 0 | 1) => { const p = piecesOf(e.shape as Ring, false).at(i ? -1 : 0)!; return i ? band.reverse(p) : p; };
    one = away(el, spot.i); two = away(m.el, m.i); P = one.a;
  } else {
    const r = ringOf(el, spot.ring)!, all = piecesOf(r, el.shape.base === 'area');
    P = r.pts[spot.i]!; one = band.reverse(all[(spot.i + all.length - 1) % all.length]!); two = all[spot.i]!;
  }
  if (one.turn || two.turn) return no('not-for-this-element', `${round ? 'Rounding' : 'A chamfer'} works between two straight sides, and one side here is curved. Straighten it first.`);
  const u = band.directionAt(one, 0), v = band.directionAt(two, 0), angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
  if (angle > 3.12 || angle < 0.02) return no('not-for-this-element', 'The two sides run in one line here, so there is no corner to change.');
  const tan = Math.tan(angle / 2), back = round ? size / tan : size, room = Math.min(band.length(one), band.length(two)) - 1;
  if (back > room) return no('out-of-range', `${show(size)} is too large for this corner. The largest that fits is ${show(Math.floor((round ? room * tan : room) + 1e-6))}.`);
  const a = plus(P, u, back), b = plus(P, v, back), cross = u[0] * v[1] - u[1] * v[0];
  // From a to b: a corner that turns left when coming in along "one" gives an arc that turns left.
  const turn = round ? (180 - angle * 180 / Math.PI) * (cross < 0 ? 1 : -1) : 0;
  // Heights of a path's points. One without its own can still say them through its axis.
  const zOf = (e: ElementRecord) => e.shape.base === 'path' ? e.shape.heights ?? look.derive.of(e.id)?.placed.offers.axis?.z : undefined;
  /** The height where a side is cut off, on its own slope: from the corner (point k) toward point next. */
  const part = (z: readonly Mm[], k: number, next: number, side: Piece) => z[k]! + (z[next]! - z[k]!) * back / band.length(side);
  if (!other) {
    const s = spot as { i: number; ring: number }, r = ringOf(el, s.ring)!, turns = piecesOf(r, el.shape.base === 'area').map(p => p.turn);
    turns.splice(s.i, 0, turn);
    const h = el.shape.base === 'path' && el.shape.heights;
    if (h) tx.patchShape(el.id, { heights: h.flatMap((z, i) => i === s.i ? [part(h, i, i - 1, one), part(h, i, i + 1, two)] : [z]) });
    return writeRing(tx, tx.element(el.id)!, s.ring, { pts: r.pts.flatMap((p, i) => i === s.i ? [a, b] : [p]), turns });
  }
  const i = (spot as { i: 0 | 1 }).i, line: Piece = i ? { a, b, turn } : { a: b, b: a, turn: -turn };
  const [t0, t1] = across(look, el.id);
  if (round && (!band.parallel(line, t0) || !band.parallel(line, t1))) return no('out-of-range', `The radius ${show(size)} is smaller than the thickness on the inside of the curve. Use more than ${show(Math.max(-t0, t1))}.`);
  const links = [linksOf(look, el, allow), linksOf(look, other.el, allow)], moves = new Moves(tx);
  const { label: _, edges: __, links: ___, ...rest } = el, set = { ...el.set };
  for (const d of look.modules.get(el.k)?.settings ?? []) if (d.per === 'end' || pointsAway(d)) delete set[d.key];
  const sides = ([[el, i, one], [other.el, other.i, two]] as const).map(([e, end, side]) => {
    const z = zOf(e), k = z && end ? z.length - 1 : 0;
    return { e, k, z, cut: z && part(z, k, end ? k - 1 : 1, side) };
  });
  const [za, zb] = [sides[0]!.cut, sides[1]!.cut], own = sides.some(x => x.e.shape.base === 'path' && x.e.shape.heights);
  // The new piece runs from one height to the other; two level ones at the same height need none.
  const heights = za !== undefined && zb !== undefined && (own || za !== zb) ? i ? [za, zb] : [zb, za] : null;
  tx.add({ ...rest, id: newIdFor(tx, el, look.modules), set, shape: { base: 'path', pts: [line.a, line.b], turns: [line.turn], ...(heights && { heights }) } });
  for (const { e, k, z, cut } of sides) if (z && e.shape.base === 'path' && e.shape.heights) tx.patchShape(e.id, { heights: z.map((v, n) => n === k ? cut! : v) });
  const put = (id: Id, end: 0 | 1, p: Pt) => { const m = moves.of(id); m.pts[end ? m.pts.length - 1 : 0] = p; };
  put(el.id, i, a);
  put(other.el.id, other.i, b);
  // What stood against the part that is gone goes to the new piece.
  const gone = links.flatMap((l, n) => l.landers.filter(x => { const e = n ? other!.el : el, k = n ? other!.i : i, L = lengthOf(e.shape as PathShape); return k ? x.s > L - back : x.s < back; }));
  reland(moves, gone, [line]);
  return moves.write(new Set([el.id, other.el.id]));
}
export const roundCorner = (tx: Tx, corner: PartRef, radius: Mm, look: ModelView, attached: Attached = true) => cutCorner(tx, corner, radius, true, look, attached);
export const chamferCorner = (tx: Tx, corner: PartRef, distance: Mm, look: ModelView, attached: Attached = true) => cutCorner(tx, corner, distance, false, look, attached);

/** turn 0 straightens. Ends that stand against the edge follow it. */
export function curveEdge(tx: Tx, edge: PartRef, turn: Deg, look: ModelView, attached: Attached = true): Refusal | void {
  const el = tx.element(edge.el), bad = flat(el, edge.el) ?? (el && shaped(el));
  if (bad || !el) return bad;
  const spot = spotOf(el, edge.part);
  if (spot?.at !== 'edge') return no('not-found', `Name the edge to curve, such as "${el.id}:edge.0".`);
  if (look.modules.get(el.k)?.shapeRule.curved === false) return no('not-for-this-element', `${nameOf(el)} can only be straight.`);
  if (Math.abs(turn) > 340) return no('out-of-range', 'This is nearly a full circle. Stay under 340 degrees, or use two curved pieces.');
  const r = ringOf(el, spot.ring)!, all = piecesOf(r, el.shape.base === 'area'), next: Piece = { ...all[spot.i]!, turn }, [t0, t1] = across(look, el.id);
  if (turn && (!band.parallel(next, t0) || !band.parallel(next, t1))) return no('out-of-range', `The curve is tighter than ${nameOf(el)} is thick. Make it flatter: a radius above ${show(Math.max(-t0, t1))}.`);
  const allow = allowedOf(attached), links = el.shape.base === 'path' && allow !== false ? linksOf(look, el, allow) : null;
  writeRing(tx, el, spot.ring, { pts: r.pts, turns: all.map((p, i) => i === spot.i ? turn : p.turn) });
  if (!links) return;
  const moves = new Moves(tx);
  reland(moves, links.landers, piecesOf(tx.element(el.id)!.shape as Ring, false), new Set([el.id]));
  return moves.write(new Set([el.id]));
}

export function heightChange(tx: Tx, edge: PartRef, change: EdgeChange | null): Refusal | void {
  const el = tx.element(edge.el), bad = flat(el, edge.el);
  if (bad || !el) return bad;
  const path = el.shape.base === 'path', part = edge.part ?? '';
  if (path ? part !== 'top' && part !== 'bottom' : spotOf(el, part)?.at !== 'edge') return no('not-found', `Name the ${path ? 'top or bottom' : 'edge'} of ${nameOf(el)}, such as "${el.id}:${path ? 'top' : 'edge.0'}".`);
  if (change) {
    const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
    if ('follow' in change) return no('not-for-this-element', 'Following a roof comes with the roof tool. Type two heights for a slope instead.');
    if ('slope' in change ? !(change.slope?.length === 2 && change.slope.every(ok)) : !(change.steps?.length && change.steps.every(s => ok(s.s) && ok(s.z)))) return no('bad-argument', 'Give {"slope": [height at start, height at end]} or {"steps": [{"s": 0, "z": 3500}, {"s": 2000, "z": 2800}]}.');
    if ('steps' in change) {
      const L = path ? lengthOf(el.shape as PathShape) : Infinity;
      if (change.steps[0]!.s !== 0 || change.steps.some((s, i) => i > 0 && s.s <= change.steps[i - 1]!.s) || change.steps.at(-1)!.s >= L) return no('out-of-range', `Steps start at 0 and go up along the edge${path ? `, below its length of ${show(L)}` : ''}.`);
    }
  }
  tx.patch(el.id, { edges: { ...el.edges, [part]: change } as ElementRecord['edges'] });
}
