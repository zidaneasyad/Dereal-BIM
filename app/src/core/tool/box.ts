/** The blue places of an element, for taking all of it: the corners and edges of its body, and the box around it. Worked out once from what was built. */
import type { Derived, ElementRecord, Mm, Piece, Pt, Solid } from '../../contracts';
import { gap, piecesOf } from '../edit/transform';
import { band } from '../geo/band';

export type P3 = readonly [x: Mm, y: Mm, z: Mm];
/** An edge: its line in plan, and the height at its begin and end. An upright one has no length in plan. */
export interface Edge3 { readonly line: Piece; readonly z: readonly [Mm, Mm] }
export interface Blue {
  readonly nodes: readonly P3[];
  readonly edges: readonly Edge3[];
  /** Around something irregular, along its own direction. Four corners left round, from its bottom to its top. */
  readonly box: { readonly pts: readonly Pt[]; readonly z: readonly [Mm, Mm] } | null;
}
const NONE: Blue = { nodes: [], edges: [], box: null };
/** With more corners than this, a stair or a chair shows only the box. */
const MANY = 48;
const known = new WeakMap<Derived, Blue>();

/** The direction an element runs in, so that its box turns with it. */
function wayOf(el: ElementRecord, d: Derived): number {
  const s = el.shape, along = (p: Piece | undefined) => p ? Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]) : 0;
  if (s.base === 'point') return (s.angle ?? 0) * Math.PI / 180;
  if (s.base === 'path') return along(piecesOf(s, false)[0]);
  if (s.base === 'area') return along(piecesOf(s.outline, true).reduce((a, b) => (gap(b.a, b.b) > gap(a.a, a.b) + 1 ? b : a)));
  const side = d.built.parts.find(x => x.name.startsWith('side'))?.at;
  return side && 'turn' in side ? along(side) : 0;
}
const heightAt = (s: Extract<Solid, { solid: 'prism' }>, p: Pt): readonly [Mm, Mm] => {
  const on = (f: typeof s.top, flat: Mm) => (f ? f.z + (p[0] - f.at[0]) * f.rise[0] + (p[1] - f.at[1]) * f.rise[1] : flat);
  return [on(s.bottom, s.z[0]), on(s.top, s.z[1])];
};

/** Places of a body that lie on something without volume, such as a dimension or a grid line, are none: it is held by its own line. */
export function blueOf(el: ElementRecord, d: Derived): Blue {
  const old = known.get(d);
  if (old) return old;
  const solids = d.whole ?? d.built.offers.volume ?? [], out = solids.length ? work(el, d, solids) : NONE;
  known.set(d, out);
  return out;
}
function work(el: ElementRecord, d: Derived, solids: readonly Solid[]): Blue {
  const turn = wayOf(el, d), c = Math.cos(turn), s = Math.sin(turn);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const reach = (x: Mm, y: Mm, lo: Mm, hi: Mm) => { const u = x * c + y * s, v = y * c - x * s; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; if (lo < z0) z0 = lo; if (hi > z1) z1 = hi; };
  const ring = d.placed.bounds, own = ring && ring.length > 2 && gap(ring[0]!.a, ring.at(-1)!.b) < 1 ? ring : null;
  if (own) for (const p of own) reach(...p.a, ...d.placed.z);
  else for (const solid of solids) {
    if (solid.solid === 'mesh') { for (let i = 0; i < solid.at.length; i += 3) reach(solid.at[i]!, solid.at[i + 1]!, solid.at[i + 2]!, solid.at[i + 2]!); continue; }
    for (const p of solid.region[0] ?? []) {
      const n = p.turn ? 8 : 1, L = p.turn ? band.length(p) : 0;
      for (let i = 0; i < n; i++) { const q = i ? band.at(p, L * i / n, 0) : p.a; reach(q[0], q[1], ...heightAt(solid, q)); }
    }
  }
  const at = (u: Mm, v: Mm): Pt => [u * c - v * s, u * s + v * c], pts = [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], box = { pts, z: [z0, z1] as const };

  const nodes: P3[] = [], edges: Edge3[] = [], prisms = own ? [] : solids.filter(x => x.solid === 'prism');
  const add = (p: P3) => { if (!nodes.some(q => Math.abs(q[2] - p[2]) < 1 && Math.abs(q[0] - p[0]) < 1 && Math.abs(q[1] - p[1]) < 1)) nodes.push(p); };
  const edge = (line: Piece, a: Mm, b: Mm) => {
    const same = (e: Edge3) => Math.abs(e.line.turn) === Math.abs(line.turn) && ((gap(e.line.a, line.a) < 1 && gap(e.line.b, line.b) < 1 && Math.abs(e.z[0] - a) < 1 && Math.abs(e.z[1] - b) < 1) || (gap(e.line.a, line.b) < 1 && gap(e.line.b, line.a) < 1 && Math.abs(e.z[0] - b) < 1 && Math.abs(e.z[1] - a) < 1));
    if (!edges.some(same)) edges.push({ line, z: [a, b] });
  };
  /** One side of a body: its bottom, its top, and the uprights where it doesn't run on smoothly. */
  const side = (p: Piece, za: readonly [Mm, Mm], zb: readonly [Mm, Mm], startsSharp: boolean, endsSharp: boolean) => {
    edge(p, za[0], zb[0]); edge(p, za[1], zb[1]);
    for (const [q, z, sharp] of [[p.a, za, startsSharp], [p.b, zb, endsSharp]] as const) if (sharp) { add([q[0], q[1], z[0]]); add([q[0], q[1], z[1]]); if (z[1] - z[0] > 1) edge({ a: q, b: q, turn: 0 }, z[0], z[1]); }
  };
  const smooth = (p: Piece, q: Piece) => { const u = band.directionAt(p, band.length(p)), v = band.directionAt(q, 0); return u[0] * v[0] + u[1] * v[1] > 0.995; };
  const faces = d.built.offers.faces;
  if (faces?.length && faces.length < MANY) {
    // The body may be cut up by openings and layers; its faces know the whole side.
    const heights = (p: Pt, flat: readonly [Mm, Mm]): readonly [Mm, Mm] => {
      let lo = Infinity, hi = -Infinity;
      for (const x of prisms) for (const l of x.region) for (const q of l) if (Math.abs(q.a[0] - p[0]) < 1 && Math.abs(q.a[1] - p[1]) < 1) { const [a, b] = heightAt(x, p); lo = Math.min(lo, a); hi = Math.max(hi, b); }
      return lo < hi ? [lo, hi] : flat;
    };
    for (const { line, z } of faces) {
      const before = faces.find(f => gap(f.line.b, line.a) < 1), after = faces.find(f => gap(f.line.a, line.b) < 1);
      side(line, heights(line.a, z), heights(line.b, z), !before || !smooth(before.line, line), !after || !smooth(line, after.line));
    }
  } else if (prisms.reduce((n, x) => n + x.region.reduce((m, l) => m + l.length * 2, 0), 0) < MANY * 3) {
    for (const x of prisms) for (const l of x.region) l.forEach((p, i) => side(p, heightAt(x, p.a), heightAt(x, p.b), !smooth(l[(i + l.length - 1) % l.length]!, p), !smooth(p, l[(i + 1) % l.length]!)));
  }
  const few = nodes.length > 0 && nodes.length <= MANY, straight = el.shape.base !== 'area' && few && nodes.length <= 8 && nodes.length >= 6;
  const fits = few && pts.every(p => box.z.every(z => nodes.some(n => Math.abs(n[2] - z) < 1 && Math.abs(n[0] - p[0]) < 1 && Math.abs(n[1] - p[1]) < 1)));
  return { nodes: few ? nodes : [], edges: few ? edges : [], box: straight || fits ? null : box };
}

const boxes = new WeakMap<object, { readonly nodes: readonly P3[]; readonly edges: readonly Edge3[] }>();
/** The box as corners and edges. */
export function boxSpots(b: Blue): { readonly nodes: readonly P3[]; readonly edges: readonly Edge3[] } {
  if (!b.box) return NONE;
  let r = boxes.get(b.box);
  if (!r) {
    const { pts, z } = b.box, ring = piecesOf({ pts }, true);
    boxes.set(b.box, r = { nodes: pts.flatMap(p => z.map((h): P3 => [p[0], p[1], h])), edges: [...z.flatMap(h => ring.map((line): Edge3 => ({ line, z: [h, h] }))), ...pts.map((p): Edge3 => ({ line: { a: p, b: p, turn: 0 }, z }))] });
  }
  return r;
}
/** All blue corners and edges, those of the box included. */
export const allBlue = (b: Blue) => { const more = boxSpots(b); return { nodes: [...b.nodes, ...more.nodes], edges: [...b.edges, ...more.edges] }; };

/** Seen straight from above, or from the side of a section line: places that fall together are one. */
export function flatBlue(b: Blue, from?: Piece | null): { readonly nodes: readonly Pt[]; readonly lines: readonly Piece[]; readonly box: readonly Piece[] } {
  const L = from ? gap(from.a, from.b) || 1 : 1, on = (p: Pt, z: Mm): Pt => (from ? [((p[0] - from.a[0]) * (from.b[0] - from.a[0]) + (p[1] - from.a[1]) * (from.b[1] - from.a[1])) / L, z] : p);
  const nodes: Pt[] = [], take = (q: Pt) => { if (!nodes.some(n => gap(n, q) < 1)) nodes.push(q); };
  const lay = (edges: readonly Edge3[]) => { const out: Piece[] = []; for (const { line, z } of edges) { const a = on(line.a, z[0]), b = on(line.b, z[1]); if (gap(a, b) > 1 && !out.some(o => o.turn === (from ? 0 : line.turn) && ((gap(o.a, a) < 1 && gap(o.b, b) < 1) || (gap(o.a, b) < 1 && gap(o.b, a) < 1)))) out.push({ a, b, turn: from ? 0 : line.turn }); } return out; };
  const spots = boxSpots(b);
  for (const n of [...b.nodes, ...spots.nodes]) take(on([n[0], n[1]], n[2]));
  return { nodes, lines: lay(b.edges), box: lay(spots.edges) };
}
