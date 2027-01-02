import type { AreaShape, Attached, Box, Deg, ElementRecord, Grip, Handle, Id, Mm, ModelView, Part, PartRef, Piece, Pt, Refusal, Ring, Store, Tx } from '../../contracts';
import { band } from '../geo/band';
import { boxesTouch, boxOf, growBox } from '../geo/region';
import { outer, whole } from '../group';
import { elementsOf, gap, layerOf, minus, nameOf, no, piecesOf, plus, show } from './transform';
import { pullHole } from './holes';

// ───────────── lines

const FAR = 1e6;
/** Middle of the circle an arc lies on. */
export function centreOf(p: Piece): Pt {
  const h = 0.5 / Math.tan(p.turn * Math.PI / 360);
  return [(p.a[0] + p.b[0]) / 2 - (p.b[1] - p.a[1]) * h, (p.a[1] + p.b[1]) / 2 + (p.b[0] - p.a[0]) * h];
}
/** The whole line or circle a piece lies on. */
function carrier(p: Piece): Piece[] {
  if (!p.turn) {
    const u = band.directionAt(p, 0);
    return [{ a: plus(p.a, u, -FAR), b: plus(p.b, u, FAR), turn: 0 }];
  }
  const c = centreOf(p), far: Pt = [2 * c[0] - p.a[0], 2 * c[1] - p.a[1]], turn = p.turn > 0 ? 180 : -180;
  return [{ a: p.a, b: far, turn }, { a: far, b: p.a, turn }];
}
/** Where two pieces cross; with endless, the whole line or circle counts. */
export function crossings(p: Piece, q: Piece, endlessP: boolean, endlessQ: boolean): Pt[] {
  return (endlessP ? carrier(p) : [p]).flatMap(a => (endlessQ ? carrier(q) : [q]).flatMap(b => [...band.meet(a, b, false)]));
}
export const nearest = (all: readonly Pt[], to: Pt): Pt | null => all.reduce<Pt | null>((n, p) => !n || gap(p, to) < gap(n, to) ? p : n, null);

/** The same line or circle between two other points. Null when it would run backwards or have no length. */
export function between(p: Piece, a: Pt, b: Pt): Piece | null {
  if (gap(a, b) < 1) return null;
  if (!p.turn) {
    const u = band.directionAt(p, 0), v = minus(b, a);
    return u[0] * v[0] + u[1] * v[1] > 0 ? { a, b, turn: 0 } : null;
  }
  const c = centreOf(p), way = Math.sign(p.turn), angle = (q: Pt) => Math.atan2(q[1] - c[1], q[0] - c[0]) * 180 / Math.PI;
  const turn = (((angle(b) - angle(a)) * way) % 360 + 360) % 360;
  return turn > 0 && turn < 350 ? { a, b, turn: turn * way } : null;
}

// ───────────── places on a shape

export type Spot =
  | { readonly at: 'end'; readonly i: 0 | 1 }
  /** ring -1 is the path or the outline itself, 0 and up a hole in it. */
  | { readonly at: 'corner' | 'edge'; readonly ring: number; readonly i: number }
  | { readonly at: 'whole' };

/** Which corner, edge or end a part name means. On a path of one piece every other part means that piece. */
export function spotOf(el: ElementRecord, part: string | undefined): Spot | null {
  const s = el.shape;
  if (s.base === 'path' && (part === 'end.start' || part === 'end.end')) return { at: 'end', i: part === 'end.start' ? 0 : 1 };
  const m = /^(?:hole\.(\d+)\.)?(corner|edge)\.(\d+)$/.exec(part ?? '');
  if (m) {
    const ring = m[1] === undefined ? -1 : Number(m[1]), i = Number(m[3]), r = ringOf(el, ring);
    if (!r) return null;
    const n = s.base === 'path' && m[2] === 'edge' ? r.pts.length - 1 : r.pts.length;
    if (i >= n) return null;
    if (s.base === 'path' && m[2] === 'corner' && (i === 0 || i === n - 1)) return { at: 'end', i: i ? 1 : 0 };
    return { at: m[2] as 'corner' | 'edge', ring, i };
  }
  return s.base === 'path' && s.pts.length === 2 ? { at: 'edge', ring: -1, i: 0 } : { at: 'whole' };
}
export const ringOf = (el: ElementRecord, ring: number): Ring | null =>
  el.shape.base === 'path' ? (ring < 0 ? el.shape : null) : el.shape.base === 'area' ? (ring < 0 ? el.shape.outline : el.shape.holes?.[ring] ?? null) : null;
/** Every edge and corner of an area, holes included, under the names spotOf understands. */
export function areaSpots(s: AreaShape): { readonly parts: Part[]; readonly handles: Handle[] } {
  const rings = [[s.outline, ''] as const, ...(s.holes ?? []).map((h, i) => [h, `hole.${i}.`] as const)].map(([r, name]) => ({ r, name, edges: piecesOf(r, true) }));
  return {
    parts: rings.flatMap(({ name, edges }) => edges.map((at, i) => ({ name: `${name}edge.${i}`, at }))),
    handles: rings.flatMap(({ r, name, edges }) => [
      ...r.pts.map((at, i) => ({ name: `${name}corner.${i}`, at, kind: 'corner' as const })),
      ...edges.map((p, i) => ({ name: `${name}edge.${i}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const })),
    ]),
  };
}
export function writeRing(tx: Tx, el: ElementRecord, ring: number, r: Ring): void {
  const turns = r.turns?.some(t => t) ? r.turns : null;
  if (el.shape.base === 'path') tx.patchShape(el.id, { pts: r.pts, turns } as object);
  else if (el.shape.base === 'area') {
    const next: Ring = turns ? { pts: r.pts, turns } : { pts: r.pts };
    tx.patchShape(el.id, ring < 0 ? { outline: next } : { holes: el.shape.holes!.map((h, i) => i === ring ? next : h) });
  }
}

/** Refuses what can't be edited in the plan; otherwise nothing. */
export function flat(el: ElementRecord | undefined, id: Id): Refusal | void {
  if (!el) return no('not-found', `There is no element ${id}.`);
  if ('on' in el.shape && el.shape.on) return no('not-for-this-element', `${nameOf(el)} lies on a face of ${el.shape.on.el}, which can't be changed in the plan yet.`);
}

// ───────────── who is connected

interface End { readonly id: Id; readonly i: 0 | 1 }
interface Lander extends End { readonly t: Mm; readonly s: Mm }
interface Links {
  /** Ends of others at the same place as my start and my end. */
  readonly same: readonly [readonly End[], readonly End[]];
  /** Ends of others that land on my side. */
  readonly landers: readonly Lander[];
  /** The element my own start and end land on. */
  readonly onto: readonly [{ readonly id: Id; readonly k: number; readonly t: Mm } | null, { readonly id: Id; readonly k: number; readonly t: Mm } | null];
}
export function across(look: ModelView, id: Id): readonly [Mm, Mm] {
  const l = look.derive.of(id)?.placed.strip?.layers;
  return l?.length ? [l[0]!.t0, l.at(-1)!.t1] : [0, 0];
}
const endOf = (el: ElementRecord, i: 0 | 1): Pt => { const p = (el.shape as { pts: readonly Pt[] }).pts; return i ? p[p.length - 1]! : p[0]!; };

/** Around the drawn line and the body beside it. */
function reachOf(look: ModelView, el: ElementRecord): Box {
  const a = boxOf(piecesOf(el.shape as Ring, false)), b = look.derive.of(el.id)?.placed.box ?? a;
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}
/** false = no neighbours, null = all touching neighbours, Set = only those ids. */
export function allowedOf(attached: Attached): ReadonlySet<Id> | null | false {
  if (attached === false) return false;
  if (attached === true) return null;
  return attached.length ? new Set(attached) : false;
}
/** What follows an element on screen: its working group when active, otherwise nothing. */
export function attachedFor(store: Store, id: Id, suspended: boolean): Attached {
  return suspended || !outer(store, id) ? false : whole(store, [id]);
}

/** What is attached to a path: same story, visible and open layers, and not told to stay apart. */
export function linksOf(look: ModelView, el: ElementRecord, allow: ReadonlySet<Id> | null | false = null): Links {
  if (allow === false) return { same: [[], []], landers: [], onto: [null, null] };
  const { store, modules } = look, near = growBox(reachOf(look, el), 2), joins = modules.get(el.k)?.joins === true;
  const apart = (id: Id, i: 0 | 1) => look.derive.of(id)?.placed.strip?.ends[i].apart === true;
  const others = elementsOf(store).filter(o => {
    if (o.id === el.id || (allow && !allow.has(o.id)) || o.shape.base !== 'path' || o.shape.on || o.story !== el.story || (o.k !== el.k && !(joins && modules.get(o.k)?.joins === true))) return false;
    if (!boxesTouch(near, reachOf(look, o))) return false;
    const l = layerOf(o, store, modules);
    return !l?.hidden && !l?.locked;
  });
  const own = piecesOf(el.shape as Ring, false), [t0, t1] = across(look, el.id);
  const total = own.reduce((n, p) => n + band.length(p), 0), ends = [endOf(el, 0), endOf(el, 1)] as const;
  const same: [End[], End[]] = [[], []], landers: Lander[] = [], onto: [Links['onto'][0], Links['onto'][0]] = [null, null];
  const free = [!apart(el.id, 0), !apart(el.id, 1)];
  const on = (p: Pt, line: Piece, a: Mm, b: Mm) => { const [s, t] = band.st(line, p); return s > -1 && s < band.length(line) + 1 && t > a - 1 && t < b + 1 ? { s, t } : null; };
  for (const o of others) {
    const met = [false, false];
    for (const i of [0, 1] as const) {
      const p = endOf(o, i), at = ends.findIndex((q, k) => free[k] && gap(p, q) <= 1);
      if (apart(o.id, i)) continue;
      if (at >= 0) { same[at as 0 | 1].push({ id: o.id, i }); met[at] = true; continue; }
      let from = 0;
      for (const line of own) {
        const hit = on(p, line, t0, t1);
        if (hit) { landers.push({ id: o.id, i, t: hit.t, s: from + hit.s }); break; }
        from += band.length(line);
      }
    }
    for (const k of [0, 1] as const) {
      if (met[k] || !free[k] || onto[k] || gap(ends[k], endOf(o, 0)) <= 1 || gap(ends[k], endOf(o, 1)) <= 1) continue;
      const [a, b] = across(look, o.id);
      piecesOf(o.shape as Ring, false).some((line, n) => { const hit = on(ends[k], line, a, b); if (hit) onto[k] = { id: o.id, k: n, t: hit.t }; return hit; });
    }
  }
  // An end on my side but within the other's own thickness of my end is a corner, not a T.
  for (const l of [...landers]) {
    const [a, b] = across(look, l.id), wide = b - a + 1, k = l.s < wide ? 0 : total - l.s < wide ? 1 : null;
    if (k !== null && free[k]) { landers.splice(landers.indexOf(l), 1); same[k].push(l); }
  }
  return { same, landers, onto };
}

/** New points and turns of paths, collected before anything is written. */
export class Moves {
  readonly now = new Map<Id, { pts: Pt[]; turns: Deg[] }>();
  constructor(private readonly tx: Tx) {}
  of(id: Id): { pts: Pt[]; turns: Deg[] } {
    let r = this.now.get(id);
    if (!r) {
      const s = this.tx.element(id)!.shape as { pts: readonly Pt[]; turns?: readonly Deg[] };
      this.now.set(id, r = { pts: [...s.pts], turns: s.pts.slice(1).map((_, i) => s.turns?.[i] ?? 0) });
    }
    return r;
  }
  endPiece(e: End): Piece {
    const r = this.of(e.id), k = e.i ? r.pts.length - 2 : 0;
    return { a: r.pts[k]!, b: r.pts[k + 1]!, turn: r.turns[k]! };
  }
  /** Moves one end along its own line or circle. */
  slide(e: End, to: Pt): boolean {
    const r = this.of(e.id), p = this.endPiece(e);
    if (gap(e.i ? p.b : p.a, to) < 0.05) return true;
    const next = e.i ? between(p, p.a, to) : between(p, to, p.b);
    if (!next) return false;
    r.pts[e.i ? r.pts.length - 1 : 0] = to;
    r.turns[e.i ? r.turns.length - 1 : 0] = next.turn;
    return true;
  }
  /** Writes; everything but the named element counts as a follower. */
  write(named: ReadonlySet<Id>): Refusal | void {
    for (const [id, r] of this.now) {
      const el = this.tx.element(id)!, bad = r.pts.slice(1).some((p, i) => gap(p, r.pts[i]!) < 1);
      if (bad) return no('zero-size', `${nameOf(el)} would have no length left. Leave at least 1 mm.`);
      const put = () => writeRing(this.tx, el, -1, r);
      if (named.has(id)) put(); else this.tx.following(put);
    }
  }
}

/** Ends that landed on an old line go to the new one, along their own direction. Those that miss it stay where they are. */
export function reland(moves: Moves, landers: readonly Lander[], lines: readonly Piece[], skip: ReadonlySet<Id> = new Set()): void {
  for (const l of landers) {
    if (skip.has(l.id)) continue;
    const own = moves.endPiece(l), from = l.i ? own.b : own.a;
    const to = nearest(lines.flatMap(line => { const p = band.parallel(line, l.t); return p ? crossings(own, p, true, false) : []; }), from);
    if (to) moves.slide(l, to);
  }
}

// ───────────── the tool

const linesOf = (m: { pts: readonly Pt[]; turns: readonly Deg[] }) => piecesOf(m, false);
const tight = (el: ElementRecord) => no('out-of-range', `The curve of ${nameOf(el)} would get smaller than its own thickness. Stay further from its centre.`);

function moveEnd(tx: Tx, el: ElementRecord, i: 0 | 1, to: Pt, attached: Attached, look: ModelView): Refusal | void {
  const moves = new Moves(tx), allow = allowedOf(attached), links = allow === false ? null : linksOf(look, el, allow), by = minus(to, endOf(el, i));
  const old = new Map<Id, Links>(links ? [[el.id, links]] : []);
  const put = (e: End) => { const r = moves.of(e.id), k = e.i ? r.pts.length - 1 : 0; r.pts[k] = plus(r.pts[k]!, by); };
  for (const o of links?.same[i] ?? []) old.set(o.id, linksOf(look, tx.element(o.id)!, allow));
  put({ id: el.id, i });
  for (const o of links?.same[i] ?? []) put(o);
  const moved = new Set(moves.now.keys());
  for (const [id, l] of old) reland(moves, l.landers, linesOf(moves.of(id)), moved);
  return moves.write(new Set([el.id]));
}

/**
 * Moves lines sideways, each by its own distance. Neighbours keep their direction and get longer or shorter,
 * so a room is resized by moving one side. withLanders: ends that stand against the side come along.
 */
export function shiftLines(tx: Tx, by: ReadonlyMap<Id, Mm>, attached: Attached, look: ModelView, withLanders = true): Refusal | void {
  const moves = new Moves(tx), line = new Map<Id, Piece>(), links = new Map<Id, Links>(), allow = allowedOf(attached);
  for (const [id, t] of by) {
    const el = tx.element(id)!, p = piecesOf(el.shape as Ring, false)[0]!, next = band.parallel(p, t);
    if (!next) return tight(el);
    line.set(id, next);
    if (allow !== false) links.set(id, linksOf(look, el, allow));
  }
  const pieceOf = (id: Id, k: number) => line.get(id) ?? piecesOf(tx.element(id)!.shape as Ring, false)[k]!;
  const along = (p: Piece, q: Pt) => band.directionAt(p, band.st(p, q)[0]);
  for (const [id, me] of line) {
    const l = links.get(id), old = piecesOf(tx.element(id)!.shape as Ring, false)[0]!, t = by.get(id)!;
    const reach = Math.abs(t) * 12 + 50; // a crossing further away than this belongs to nearly parallel lines
    const ends = [me.a, me.b] as [Pt, Pt], pull: { e: End; to: Pt }[] = [];
    for (const i of [0, 1] as const) {
      const from = i ? old.b : old.a, dir = along(old, from);
      const cross = (q: Piece) => {
        const d = along(q, from);
        if (Math.abs(dir[0] * d[1] - dir[1] * d[0]) < 0.0175) return null;
        const p = nearest(crossings(me, q, true, true), from);
        return p && gap(p, from) < reach ? p : null;
      };
      const mates = (l?.same[i] ?? []).map(e => { const q = moves.endPiece(e); return { e, to: cross(line.get(e.id) ?? q), q }; });
      const onto = l?.onto[i], land = onto && band.parallel(pieceOf(onto.id, onto.k), line.has(onto.id) ? onto.t - by.get(onto.id)! : onto.t);
      ends[i] = mates.find(m => m.to)?.to ?? (land && cross(land)) ?? ends[i];
      // Someone who stays at this corner still needs the neighbour, so it may get longer but not shorter.
      const stays = mates.some(m => !m.to && !line.has(m.e.id));
      for (const m of mates) {
        if (!m.to || line.has(m.e.id)) continue;
        const s = band.st(m.q, m.to)[0];
        if (stays && !(m.e.i ? s > band.length(m.q) : s < 0)) continue;
        // One that ends beside my line, not on it, keeps that distance.
        const t0 = 't' in m.e ? m.e.t as Mm : 0, side = t0 ? band.parallel(me, t0) : me;
        const to = side && (t0 ? withLanders && nearest(crossings(m.q, side, true, true), m.e.i ? m.q.b : m.q.a) : m.to);
        if (to) pull.push({ e: m.e, to });
      }
    }
    const next = between(me, ends[0], ends[1]), el = tx.element(id)!;
    if (!next) return no('zero-size', `There is no room: ${nameOf(el)} would have no length left. Move it less far.`);
    Object.assign(moves.of(id), { pts: [next.a, next.b], turns: [next.turn] });
    if (withLanders) for (const x of l?.landers ?? []) {
      if (line.has(x.id)) continue;
      const own = moves.endPiece(x), side = band.parallel(me, x.t), to = side && nearest(crossings(own, side, true, true), x.i ? own.b : own.a);
      if (to && gap(to, x.i ? own.b : own.a) < reach) pull.push({ e: x, to });
    }
    for (const { e, to } of pull) if (!moves.slide(e, to)) return no('zero-size', `There is no room: ${nameOf(tx.element(e.id)!)} would have no length left. Move ${nameOf(el)} less than ${show(Math.abs(t))}.`);
  }
  return moves.write(new Set(by.keys()));
}

/** Moves edges of one outline or bent path sideways, each by its own distance to the left. Null when there is no room. */
export function pushEdges(r: Ring, closed: boolean, by: readonly Mm[]): Ring | null {
  const old = piecesOf(r, closed), n = old.length, lines = old.map((p, k) => by[k] ? band.parallel(p, by[k]!) : p);
  if (lines.some(l => !l)) return null;
  const at = (k: number): Pt => {
    const q = lines[k % n]!, p = closed || k > 0 ? lines[(k + n - 1) % n]! : null;
    if (!p) return q.a;
    if (!closed && k === n) return p.b;
    return nearest(crossings(p, q, true, true), r.pts[k % r.pts.length]!) ?? q.a;
  };
  const pts = Array.from({ length: closed ? n : n + 1 }, (_, k) => at(k));
  const next = lines.map((l, k) => between(l!, pts[k]!, pts[(k + 1) % pts.length]!));
  return next.some(p => !p) ? null : { pts, turns: next.map(p => p!.turn) };
}

/** How far a named part, such as a face, lies beside the drawn line. Pulling a face puts that face at the clicked point. */
export function besideLine(look: ModelView, el: ElementRecord, part: string | undefined): Mm {
  if (!part || el.shape.base !== 'path' || el.shape.pts.length > 2) return 0;
  const built = look.derive.of(el.id)?.built, at = built?.parts.find(p => p.name === part)?.at ?? built?.handles.find(h => h.name === part)?.at;
  if (!at) return 0;
  const p = 'turn' in at ? band.at(at, band.length(at) / 2, 0) : at;
  return band.st(piecesOf(el.shape, false)[0]!, p)[1];
}

/** Neighbours that would move along with this grip, for soft pre-click highlight. */
export function followersOf(look: ModelView, grip: Grip, attached: Attached): readonly Id[] {
  const allow = allowedOf(attached);
  if (allow === false) return [];
  const el = look.store.element(grip.id);
  if (!el || el.shape.base !== 'path' || el.shape.on) return [];
  const links = linksOf(look, el, allow), out = new Set<Id>();
  if (grip.what === 'node') {
    const spot = spotOf(el, grip.part);
    if (spot?.at !== 'end') return [];
    for (const o of links.same[spot.i]) {
      out.add(o.id);
      const oe = look.store.element(o.id);
      if (oe) for (const l of linksOf(look, oe, allow).landers) out.add(l.id);
    }
    for (const l of links.landers) out.add(l.id);
  } else if (grip.what === 'side' && el.shape.pts.length === 2) {
    for (const o of [...links.same[0], ...links.same[1], ...links.landers]) out.add(o.id);
  }
  out.delete(el.id);
  return [...out];
}

/** The circle that all these pieces lie on, and how far round they go. */
export function roundOf(pieces: readonly Piece[]): { readonly centre: Pt; readonly radius: Mm; readonly sweep: number } | null {
  const p = pieces[0];
  if (!p?.turn || pieces.some(q => q.turn * p.turn <= 0)) return null;
  const centre = centreOf(p), radius = gap(centre, p.a);
  return pieces.every(q => gap(centreOf(q), centre) < 1 && Math.abs(gap(centre, q.a) - radius) < 1) ? { centre, radius, sweep: pieces.reduce((n, q) => n + q.turn, 0) } : null;
}
/** Single pieces of one kind that make a full circle together, such as two half round walls: they get larger and smaller as one. */
function circleWith(look: ModelView, el: ElementRecord): Id[] {
  const c = el.shape.base === 'path' && el.shape.pts.length === 2 ? roundOf(piecesOf(el.shape, false)) : null;
  if (!c) return [el.id];
  const all = elementsOf(look.store).flatMap(o => {
    const q = o.k === el.k && o.story === el.story && o.shape.base === 'path' && o.shape.pts.length === 2 ? roundOf(piecesOf(o.shape, false)) : null;
    return q && gap(q.centre, c.centre) < 1 && Math.abs(q.radius - c.radius) < 1 ? [{ id: o.id, sweep: q.sweep }] : [];
  });
  return Math.abs(Math.abs(all.reduce((n, o) => n + o.sweep, 0)) - 360) < 0.1 && all.every(o => o.sweep * c.sweep > 0) ? all.map(o => o.id) : [el.id];
}
/** Round things keep their centre and get another radius, or go less or more far round from where they start. */
export function resize(tx: Tx, id: Id, to: { readonly radius?: Mm; readonly arc?: number }, attached: Attached, look: ModelView, ring = -1): Refusal | void {
  const el = tx.element(id), bad = flat(el, id);
  if (bad || !el) return bad;
  const r = ringOf(el, ring), closed = el.shape.base === 'area', old = r && piecesOf(r, closed), c = old && roundOf(old);
  if (!r || !old || !c || (closed && Math.abs(c.sweep) < 359.9)) return no('not-for-this-element', `${nameOf(el)} isn't round.`);
  const radius = to.radius ?? c.radius, arc = to.arc ?? Math.abs(c.sweep), way = Math.sign(c.sweep), one = look.modules.get(el.k)?.shapeRule.segments === 'one', [t0, t1] = across(look, id);
  if (!(radius >= 1) || (!closed && !(way > 0 ? radius > t1 : radius > -t0))) return tight(el);
  if (closed && to.arc !== undefined) return no('not-for-this-element', `${nameOf(el)} is an area, so its outline stays closed.`);
  if (!(arc >= 1 && arc <= (one ? 340 : 360))) return no('out-of-range', one ? `One ${nameOf(el)} goes round for 340 degrees at most. A full circle has two of them.` : 'An arc goes from 1 to 360 degrees.');
  if (one && to.arc === undefined) {
    const ids = circleWith(look, el), by = new Map(ids.map(x => [x, way * (c.radius - radius)] as const));
    return shiftLines(tx, by, attached, look);
  }
  const out = (p: Pt): Pt => [c.centre[0] + (p[0] - c.centre[0]) * radius / c.radius, c.centre[1] + (p[1] - c.centre[1]) * radius / c.radius];
  const links = el.shape.base === 'path' ? allowedOf(attached) : false, landers = links === false ? [] : linksOf(look, el, links).landers;
  if (to.arc === undefined) writeRing(tx, el, ring, { pts: r.pts.map(out), ...(r.turns && { turns: r.turns }) });
  else {
    const n = arc > 340 ? 2 : 1, a = out(r.pts[0]!), at = (k: number): Pt => { const w = way * arc * k / n * Math.PI / 180, x = a[0] - c.centre[0], y = a[1] - c.centre[1]; return [c.centre[0] + x * Math.cos(w) - y * Math.sin(w), c.centre[1] + x * Math.sin(w) + y * Math.cos(w)]; };
    const h = el.shape.base === 'path' ? el.shape.heights : undefined;
    if (h && h.length !== n + 1) tx.patchShape(id, { heights: Array.from({ length: n + 1 }, (_, k) => h[0]! + (h.at(-1)! - h[0]!) * k / n) });
    writeRing(tx, tx.element(id)!, ring, { pts: Array.from({ length: n + 1 }, (_, k) => (arc === 360 && k === n ? a : at(k))), turns: Array.from({ length: n }, () => way * arc / n) });
  }
  if (!landers.length) return;
  const moves = new Moves(tx);
  reland(moves, landers, piecesOf(tx.element(id)!.shape as Ring, false), new Set([id]));
  return moves.write(new Set([id]));
}

export function stretch(tx: Tx, handle: PartRef, to: Pt, attached: Attached, look: ModelView, keep = false): Refusal | void {
  const el = tx.element(handle.el), bad = flat(el, handle.el);
  if (bad || !el) return bad;
  if (el.shape.base === 'hole' && !el.shape.outline && !el.shape.also) return pullHole(tx, el, handle.part, to, look, keep);
  const pull = look.modules.get(el.k)?.pull, own = pull && handle.part ? pull(tx, el, handle.part, { at: to }, look) : false;
  if (own !== false) return own;
  if (el.shape.base === 'point' || el.shape.base === 'hole') return no('not-for-this-element', `${nameOf(el)} has no edge to pull here. Change its size in the settings.`);
  const spot = spotOf(el, handle.part);
  if (!spot || spot.at === 'whole') return no('not-found', `Name an end, a corner or an edge of ${nameOf(el)}, such as "${el.id}:${el.shape.base === 'path' ? 'end.end' : 'corner.0'}".`);
  // A full circle stays one: whatever is pulled, it gets another radius.
  const whole = ringOf(el, spot.at === 'end' ? -1 : spot.ring), round = whole && roundOf(piecesOf(whole, el.shape.base === 'area'));
  if (round && Math.abs(round.sweep) > 359.9) return resize(tx, el.id, { radius: gap(to, round.centre) }, attached, look, spot.at === 'end' ? -1 : spot.ring);
  if (spot.at === 'end') return moveEnd(tx, el, spot.i, to, attached, look);
  const r = ringOf(el, spot.ring)!, closed = el.shape.base === 'area';
  if (spot.at === 'corner') return writeRing(tx, el, spot.ring, { ...r, pts: r.pts.map((p, i) => i === spot.i ? to : p) });
  const t = band.st(piecesOf(r, closed)[spot.i]!, to)[1] - besideLine(look, el, handle.part);
  if (!closed && r.pts.length === 2) return shiftLines(tx, new Map(circleWith(look, el).map(id => [id, t] as const)), attached, look);
  const next = pushEdges(r, closed, piecesOf(r, closed).map((_, i) => i === spot.i ? t : 0));
  if (!next) return no('zero-size', `There is no room to move this edge of ${nameOf(el)} so far. Move it less.`);
  writeRing(tx, el, spot.ring, next);
}
