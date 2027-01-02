/** Where bodies of different elements share a place, the material with the higher score keeps it. Knows bodies and materials, never an element by name. */
import type { Box, Derived, Id, Piece, PlanItem, Prism, Pt, Quantity, Region, SlopePlane, Solid, ZRange } from '../contracts';
import { band, loc, locate, track } from './geo/band';
import { combine } from './geo/combine';
import { boxOf, boxesTouch, centroid, clipRegion, growBox, region } from './geo/region';
import prism from './cut/prism';

interface Part { readonly s: Prism; readonly box: Box; readonly z: ZRange }
/** What one element brings. net: elements of one net have settled their corners among themselves. */
export interface Body { readonly id: Id; readonly solids: readonly Solid[]; readonly net: string | null; readonly box: Box; readonly z: ZRange; readonly parts: readonly Part[] }

const heightOf = (p: SlopePlane | undefined, flat: number) => ([x, y]: Pt) => (p ? p.z + p.rise[0] * (x - p.at[0]) + p.rise[1] * (y - p.at[1]) : flat);
function partOf(s: Prism): Part {
  const pts = s.region[0]!.map(p => p.a), ends = (p: SlopePlane | undefined, flat: number) => (p ? pts.map(heightOf(p, 0)) : [flat]);
  return { s, box: boxOf(s.region[0]!), z: [Math.min(...ends(s.bottom, s.z[0])), Math.max(...ends(s.top, s.z[1]))] };
}
export function bodyOf(id: Id, solids: readonly Solid[], net: string | null): Body {
  const parts = solids.flatMap(s => (s.solid === 'prism' && s.region[0]?.length ? [partOf(s)] : [])), all = parts.map(p => p.box);
  return {
    id, solids, net, parts,
    box: [Math.min(...all.map(b => b[0])), Math.min(...all.map(b => b[1])), Math.max(...all.map(b => b[2])), Math.max(...all.map(b => b[3]))],
    z: [Math.min(...parts.map(p => p.z[0])), Math.max(...parts.map(p => p.z[1]))],
  };
}

/** Closer than this is touching. */
const TOUCH = 0.5;
const overlap = (a: { readonly box: Box; readonly z: ZRange }, b: { readonly box: Box; readonly z: ZRange }) => boxesTouch(a.box, growBox(b.box, -TOUCH)) && a.z[0] < b.z[1] - TOUCH && b.z[0] < a.z[1] - TOUCH;
/** Whether these two can be in each other's way at all. */
export const meets = (a: Body, b: Body) => a.id !== b.id && !(a.net && a.net === b.net) && overlap(a, b);

type Strength = (mat: Id) => number;
/** The higher score. Of two alike, which are drawn as one, the older one holds what they share, so it counts once. */
function beats(a: Body, ma: Id, b: Body, mb: Id, strength: Strength): boolean {
  const older = a.id.length - b.id.length || (a.id < b.id ? -1 : 1);
  return (strength(ma) - strength(mb) || -older) > 0;
}
/**
 * Whether c, a part of o, takes the room of s, a part of p. Something that ends within a layered body is stopped by its
 * core: a wall, beam or column up to the floor above it doesn't come out through the tiles, although it is stronger than tiles.
 */
function takes(o: Body, c: Part, p: Body, s: Part, strength: Strength): boolean {
  return beats(o, c.s.mat, p, s.s.mat, strength) ? !stopped(s, p, c, strength) : stopped(c, o, s, strength);
}
/** Whether s ends in o, with a part of o at least as strong between c and the rest of s. */
function stopped(c: Part, o: Body, s: Part, strength: Strength): boolean {
  const up = s.z[1] < o.z[1] + TOUCH && s.z[0] < c.z[0], down = s.z[0] > o.z[0] - TOUCH && s.z[1] > c.z[1];
  return (up || down) && o.parts.some(w => w !== c && (up && w.z[1] < c.z[0] + TOUCH && s.z[0] < w.z[0] || down && w.z[0] > c.z[1] - TOUCH && s.z[1] > w.z[1])
    && strength(w.s.mat) >= strength(s.s.mat) && [0, 1].every(i => w.box[i]! < Math.max(c.box[i]!, s.box[i]!) + 1 && w.box[i + 2]! > Math.min(c.box[i + 2]!, s.box[i + 2]!) - 1));
}

const MOST = 150; // sums of areas for one element
const SMALL = 100; // mm²: what is left over by rounding
const big = (r: Region) => region.area(r) > SMALL;
const minus = (r: Region, by: Region) => apart(r, by).out;
/** What of r lies outside the other, and what inside. A slab with a hundred walls in it stays quick: what lies free within it is a hole at once. */
function apart(r: Region, by: Region): { readonly out: Region[]; readonly inside: Region[] } {
  const box = growBox(boxOf(by[0]!), 1), close = r.flat().filter(p => boxesTouch(boxOf([p]), box)), free = !close.length || !by.flat().some(q => { const b = growBox(boxOf([q]), 1); return close.some(p => boxesTouch(boxOf([p]), b)); });
  if (free && r.length + by.length > 2 && (by.length > 1 || !close.length && r.slice(1).some(l => boxesTouch(boxOf(l), box)))) return slow(r, by);
  if (!free) return slow(r, by);
  if (region.contains(r, by[0]![0]!.a)) return { out: [[...r, [...by[0]!].reverse().map(band.reverse)]], inside: [by] };
  return region.contains(by, r[0]![0]!.a) ? { out: [], inside: [r] } : { out: [r], inside: [] };
}
let sums = 0;
function slow(r: Region, by: Region) {
  sums++;
  const cut = (a: Region, b: Region) => combine(a, b, 'cut').filter(big);
  // Holes that lie elsewhere stay out of the sum.
  const box = growBox(boxOf(by[0]!), 1), far = r.slice(1).filter(l => !boxesTouch(boxOf(l), box)), out = cut(far.length ? r.filter(l => !far.includes(l)) : r, by);
  const whole = far.length ? out.map(o => [...o, ...far.filter(l => region.contains(o, l[0]!.a))]) : out;
  return { out: whole, inside: cut(by, r).reduce<Region[]>((left, o) => left.flatMap(x => cut(x, o)), [by]) };
}
/** The part of a region where a slope lies above zero, and the part where it lies below. */
function split(r: Region, f: (p: Pt) => number): { readonly up: Region[]; readonly down: Region[] } {
  const v = r[0]!.map(p => f(p.a)), bent = r[0]!.some(p => p.turn);
  if (!bent && v.every(x => x > -TOUCH)) return v.some(x => x > TOUCH) ? { up: [r], down: [] } : { up: [], down: [r] };
  if (!bent && v.every(x => x < TOUCH)) return { up: [], down: [r] };
  const o: Pt = r[0]![0]!.a, z = f(o), gx = f([o[0] + 1, o[1]]) - z, gy = f([o[0], o[1] + 1]) - z, g = Math.hypot(gx, gy);
  if (g < 1e-9) return z > 0 ? { up: [r], down: [] } : { up: [], down: [r] };
  const p: Pt = [o[0] - gx * z / g / g, o[1] - gy * z / g / g], way = track({ a: p, b: [p[0] + gx / g * 1e6, p[1] + gy / g * 1e6], turn: 0 });
  return { up: clipRegion(r, way, 0, way.L, 'inside').regions.filter(big), down: clipRegion(r, way, 0, way.L, 'outside').regions.filter(big) };
}
/** A piece of this body with another outline, bottom or top. */
function piece(s: Prism, r: Region, low: readonly [number, SlopePlane | undefined], high: readonly [number, SlopePlane | undefined]): Prism {
  const { region: _r, z: _z, top: _t, bottom: _b, seams, bend: _n, ...rest } = s, old = (seams ?? []).map(i => track(s.region[0]![i]!));
  const on = (p: Piece) => old.some(T => [p.a, p.b].every(q => { locate(T, q[0], q[1]); return Math.abs(loc.t) < 0.3 && loc.s > -0.3 && loc.s < T.L + 0.3; }));
  const kept = old.length ? r[0]!.flatMap((p, i) => (on(p) ? [i] : [])) : [];
  return { ...rest, region: r, z: [low[0], high[0]], ...(low[1] && { bottom: low[1] }), ...(high[1] && { top: high[1] }), ...(kept.length && { seams: kept }) };
}
/** a without the room that c takes. */
function without(a: Part, c: Part): readonly Part[] {
  const { out, inside: shared } = apart(a.s.region, c.s.region);
  if (!shared.length) return [a];
  const { z, top, bottom } = a.s, low = [z[0], bottom] as const, high = [z[1], top] as const, cLow = [c.s.z[0], c.s.bottom] as const, cHigh = [c.s.z[1], c.s.top] as const;
  const [al, ah, cl, ch] = [low, high, cLow, cHigh].map(([flat, p]) => heightOf(p, flat)) as [(p: Pt) => number, (p: Pt) => number, (p: Pt) => number, (p: Pt) => number];
  const made: Prism[] = [];
  let hit = false;
  for (const r of shared) {
    // Under c: up to its underside, where that isn't above a altogether. Over c: from its top.
    const under = split(r, p => cl(p) - al(p)).up.map(q => split(q, p => ah(p) - cl(p))), over = split(r, p => ah(p) - ch(p)).up.map(q => split(q, p => ch(p) - al(p)));
    const before = made.length;
    for (const u of under) { for (const q of u.up) made.push(piece(a.s, q, low, cLow)); for (const q of u.down) made.push(piece(a.s, q, low, high)); }
    for (const o of over) { for (const q of o.up) made.push(piece(a.s, q, cHigh, high)); for (const q of o.down) made.push(piece(a.s, q, low, high)); }
    hit ||= made.length !== before + 1 || made.at(-1)!.region !== r || made.at(-1)!.z[0] !== z[0] || made.at(-1)!.z[1] !== z[1] || made.at(-1)!.top !== top || made.at(-1)!.bottom !== bottom;
  }
  return hit ? [...out.map(r => piece(a.s, r, low, high)), ...made].map(partOf) : [a];
}
/** The skins of one wall as one outline, so what they take has no lines and slivers between them. */
const known = new WeakMap<Body, Map<string, readonly Part[]>>();
function inOne(o: Body, parts: readonly Part[]): readonly Part[] {
  if (parts.length < 2) return parts;
  const all = known.get(o) ?? new Map<string, readonly Part[]>(), key = parts.map(p => o.parts.indexOf(p)).join();
  known.set(o, all);
  let done = all.get(key);
  if (!done) {
    const out: Part[] = [];
    for (let p of parts) {
      for (let i = 0; i < out.length; i++) {
        const q = out[i]!;
        if (q.s.z[0] !== p.s.z[0] || q.s.z[1] !== p.s.z[1] || JSON.stringify([q.s.top, q.s.bottom]) !== JSON.stringify([p.s.top, p.s.bottom]) || !boxesTouch(growBox(q.box, 1), p.box)) continue;
        const one = combine(q.s.region, p.s.region, 'add');
        if (one.length !== 1) continue;
        p = partOf({ ...q.s, region: one[0]! });
        out.splice(i, 1); i = -1;
      }
      out.push(p);
    }
    all.set(key, done = out);
  }
  return done;
}
const volumeOf = (s: Prism) => { const c = centroid(s.region); return region.area(s.region) * (heightOf(s.top, s.z[1])(c) - heightOf(s.bottom, s.z[0])(c)); };

/** What is left of a body between the others, and how much of each material went away. The same list when nothing did. */
export function leftOf(own: Body, others: readonly Body[], strength: Strength): { readonly solids: readonly Solid[]; readonly lost: ReadonlyMap<Id, number> } {
  const lost = new Map<Id, number>();
  let changed = false, k = 0;
  sums = 0;
  const solids = own.solids.flatMap((s): readonly Solid[] => {
    if (s.solid !== 'prism' || !s.region[0]?.length) return [s];
    const part = own.parts[k++]!;
    let now: readonly Part[] = [part];
    for (const o of others) if (overlap(part, o)) for (const c of inOne(o, o.parts.filter(c => overlap(part, c) && takes(o, c, own, part, strength)))) { if (sums > MOST) break; now = now.flatMap(p => (overlap(p, c) ? without(p, c) : [p])); }
    // Many whole roofs on one spot and the like: no cut is better than a standstill.
    if (sums > MOST || (now.length === 1 && now[0] === part)) return [s];
    changed = true;
    lost.set(s.mat, (lost.get(s.mat) ?? 0) + volumeOf(s) - now.reduce((n, p) => n + volumeOf(p.s), 0));
    return now.map(p => ({ ...p.s, solid: 'prism' as const }));
  });
  return { solids: changed ? solids : own.solids, lost };
}
/** Volume counts once. An amount without a material is that of the whole element. */
export function quantitiesOf(all: readonly Quantity[], lost: ReadonlyMap<Id, number>): readonly Quantity[] {
  const total = [...lost.values()].reduce((n, v) => n + v, 0);
  return all.map(q => (q.key === 'volume' ? { ...q, value: Math.max(0, q.value - (q.mat ? lost.get(q.mat) ?? 0 : total) / 1e9) } : q));
}

interface Level { readonly of: Body; readonly mat: Id; readonly r: Region; readonly box: Box }
const levels = (b: Body, z: number): Level[] => b.parts.flatMap(({ s, z: [lo, hi] }) => (lo < z && hi > z ? prism.level(s, z).map(r => ({ of: b, mat: s.mat, r, box: boxOf(r[0]!) })) : []));
/** The plan at one height: areas give way, and lines go where they would lie in another body or between two of the same score. */
export function planOf(items: readonly PlanItem[], own: Body, others: readonly Body[], z: number, strength: Strength): readonly PlanItem[] {
  const mine = levels(own, z), near = mine.length ? others.filter(o => o.z[0] < z && o.z[1] > z).flatMap(o => levels(o, z)).filter(l => mine.some(m => boxesTouch(m.box, l.box))) : [];
  if (!near.length) return items;
  const all = [...mine, ...near];
  const at = (x: number, y: number) => all.reduce<Level | null>((best, l) => (boxesTouch(l.box, [x, y, x, y]) && (!best || beats(l.of, l.mat, best.of, best.mat, strength)) && region.contains(l.r, [x, y]) ? l : best), null);
  const hidden = (p: Piece, s: number) => {
    const [l, r] = [0.6, -0.6].map(t => { const q = band.at(p, s, t); return at(q[0], q[1]); });
    return !!l && !!r && (l.of !== own && r.of !== own || l.of !== r.of && strength(l.mat) === strength(r.mat));
  };
  return items.flatMap((i): PlanItem[] => {
    if (i.paper) return [i];
    if (i.t === 'fill' && i.fill !== 'white') {
      const box = boxOf(i.region[0] ?? []), over = near.filter(l => boxesTouch(l.box, growBox(box, -TOUCH)) && beats(l.of, l.mat, own, i.mat, strength));
      if (!over.length) return [i];
      let left: Region[] = [i.region];
      for (const l of over) left = left.flatMap(r => minus(r, l.r));
      return left.map(r => ({ ...i, region: r }));
    }
    if (i.t !== 'line' || !(i.pen === 'cut' || i.pen === 'edge' || i.pen === 'skin')) return [i];
    let same = true;
    const pieces = i.pieces.flatMap((p): Piece[] => {
      const L = band.length(p), b = growBox(boxOf([p]), 1), sides = near.filter(l => boxesTouch(l.box, b));
      if (!sides.length || L < TOUCH) return [p];
      const cuts = [0, L];
      for (const l of sides) for (const loop of l.r) for (const e of loop) {
        for (const q of band.meet(p, e, false)) cuts.push(band.st(p, q)[0]);
        // Sides that lie along this line don't cross it; their corners do.
        const [s, t] = band.st(p, e.a);
        if (Math.abs(t) < 1) cuts.push(s);
      }
      cuts.sort((x, y) => x - y);
      const runs: [number, number][] = [];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const s0 = Math.max(0, cuts[k]!), s1 = Math.min(L, cuts[k + 1]!);
        if (s1 - s0 < 0.05 || (s1 - s0 > TOUCH && hidden(p, (s0 + s1) / 2))) continue;
        const last = runs.at(-1);
        if (last && s0 - last[1] < 0.1) last[1] = s1; else runs.push([s0, s1]);
      }
      if (runs.length === 1 && runs[0]![0] < 0.1 && runs[0]![1] > L - 0.1) return [p];
      same = false;
      return runs.map(([s0, s1]) => ({ a: band.at(p, s0, 0), b: band.at(p, s1, 0), turn: p.turn * (s1 - s0) / L }));
    });
    return same ? [i] : pieces.length ? [{ ...i, pieces }] : [];
  });
}
