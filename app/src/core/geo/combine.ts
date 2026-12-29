/** Plus and minus for areas. All sides are cut where they meet; a part with the result on one side of it only belongs to the new outline. */
import type { Loop, Piece, Pt, Region } from '../../contracts';
import { at, band, loc, locate, meetAt, track } from './band';
import { boxesTouch, boxOf, growBox, inLoop, loopArea, region } from './region';
import { cross, dist, dot, sub } from './vec';

/** Points this close are one. Corners are saved in steps of 0.1 mm, so a point on a slanting side can lie this far beside it. */
const WELD = 0.15;
interface Side { readonly from: number; readonly to: number; readonly p: Piece }

export const middle = (p: Piece): Pt => band.at(p, band.length(p) / 2, 0);

/** Two pieces as one, when they lie in one line or on one circle. */
function joined(p: Piece, q: Piece): Piece | null {
  const one: Piece = { a: p.a, b: q.b, turn: p.turn + q.turn };
  if (Math.abs(one.turn) > 340 || dist(one.a, one.b) <= WELD) return null;
  const T = track(one);
  return [p.b, middle(p), middle(q)].every(m => { locate(T, m[0], m[1]); return Math.abs(loc.t) < WELD && loc.s > 0 && loc.s < T.L; }) ? one : null;
}

/** a with b joined to it, or with b cut out of it; the largest part first. Loops run as in any Region and don't cross themselves. */
export function combine(a: Region, b: Region, how: 'add' | 'cut'): Region[] {
  const both = [a, b], nodes: Pt[] = [];
  const sides = both.flatMap((r, of) => r.flat().map(p => ({ p, of, T: track(p), box: growBox(boxOf([p]), WELD), cuts: [] as number[] })));
  const node = (q: Pt): number => {
    let best = -1, near = WELD;
    nodes.forEach((n, i) => { const d = dist(n, q); if (d <= near) { near = d; best = i; } });
    return best < 0 ? nodes.push(q) - 1 : best;
  };
  // Corners come first, so a crossing beside one takes its place.
  for (const { p } of sides) node(p.a);
  type Cut = typeof sides[0];
  /** How far along a side this point lies, or null beside it. */
  const place = ({ T }: Cut, q: Pt) => { locate(T, q[0], q[1]); return Math.abs(loc.t) < WELD && loc.s > -WELD && loc.s < T.L + WELD ? loc.s : null; };
  const cut = ({ T, cuts }: Cut, s: number | null) => { if (s !== null && s > WELD && s < T.L - WELD) cuts.push(s); };
  for (const x of sides) for (const y of sides) if (x.of < y.of && boxesTouch(x.box, y.box)) {
    for (const q of meetAt(x.T, 0, y.T, 0)) { const s = place(x, q), t = place(y, q); if (s !== null && t !== null) { cut(x, s); cut(y, t); } }
    for (const [u, v] of [[x, y], [y, x]] as const) for (const q of [v.p.a, v.p.b]) cut(u, place(u, q));
  }

  // on: per region, the side of the part where its area lies. 1 left, 2 right, 0 the part doesn't bound it.
  const parts: (Side & { readonly mid: Pt; readonly on: [number, number] })[] = [];
  for (const { p, of, T, cuts } of sides) {
    let from = node(p.a), s0 = 0;
    for (const s of [...cuts.sort((x, y) => x - y), T.L]) {
      const to = node(s === T.L ? p.b : at(T, s, 0));
      if (to === from) continue;
      const mid = at(T, (s0 + s) / 2, 0);
      let x = parts.find(o => (o.from === from ? o.to === to : o.from === to && o.to === from) && dist(o.mid, mid) < WELD * 2);
      if (!x) parts.push(x = { from, to, p: { a: nodes[from]!, b: nodes[to]!, turn: p.turn * (s - s0) / T.L }, mid, on: [0, 0] });
      x.on[of]! |= x.from === from ? 1 : 2;
      from = to; s0 = s;
    }
  }
  const boxes = both.map(r => boxOf(r.flat()));
  const left = new Set<Side>(parts.flatMap(({ from, to, p, mid, on }): Side[] => {
    const all = both.map((r, i) => !on[i] && boxesTouch(boxes[i]!, [...mid, ...mid]) && region.contains(r, mid));
    const [l, r] = [1, 2].map(side => { const [A, B] = all.map((is, i) => is || (on[i]! & side) > 0); return how === 'add' ? A || B : A && !B; });
    return l === r ? [] : [l ? { from, to, p } : { from: to, to: from, p: band.reverse(p) }];
  }));

  const loops: Piece[][] = [];
  /** From the near end of a piece to a point just along it. */
  const way = (p: Piece) => sub(band.at(p, Math.min(1, band.length(p) / 2), 0), p.a);
  for (const first of left) {
    left.delete(first);
    for (const run = [first]; run.length;) {
      const e = run.at(-1)!, k = run.findIndex(x => x.from === e.to);
      if (k >= 0) { loops.push(run.splice(k).map(x => x.p)); continue; }
      // The sharpest turn to the left, so areas that only touch in a corner stay apart.
      const back = way(band.reverse(e.p));
      let next: Side | null = null, most = -Infinity;
      for (const x of left) if (x.from === e.to) { const v = way(x.p), f = Math.atan2(-cross(back, v), -dot(back, v)); if (f > most) { most = f; next = x; } }
      if (next) { left.delete(next); run.push(next); } else run.pop();
    }
  }

  const done = loops.flatMap(l => {
    for (let i = 0, still = 0; still < l.length;) {
      const j = (i + 1) % l.length, one = joined(l[i]!, l[j]!);
      if (one) { l[i] = one; l.splice(j, 1); still = 0; if (j < i) i--; } else { i = j; still++; }
    }
    // Under 1 mm wide on average is nothing.
    const size = loopArea(l);
    return Math.abs(size) * 2 > l.reduce((n, p) => n + band.length(p), 0) ? [{ l: l as Loop, size }] : [];
  });
  // Smallest first, so a hole goes to the closest outline around it.
  const out = done.filter(x => x.size > 0).sort((x, y) => x.size - y.size).map(x => [x.l]);
  for (const { l, size } of done) if (size < 0) { const m = middle(l[0]!); out.find(r => inLoop(r[0]!, m[0], m[1]))?.push(l); }
  return out.reverse();
}
