/**
 * From joints to outlines. Every joint is solved once, for all its strips together, and kept until one of those strips changes.
 * Joints whose reach overlaps are solved as one group. Between groups a strip is plain, so a long strip costs no more than its changed joints.
 */
import type { EndState, Id, Issue, Joined, JoinedLine, JoinedSkin, JoinedSlice, JointApi, JointMap, JointNode, Loop, Piece, Pt, Region, Strip, ZRange } from '../../contracts';
import { type Track, at, loc, locate } from '../geo/band';
import { boxesTouch, loopArea, regionsOf } from '../geo/region';
import { dist, sub, unit, wrap } from '../geo/vec';
import { same } from '../store';
import { type Arm, type Bar, type Contact, type End, type Node, TOL, armOf, barOf, before, contactsOf, endArm, nodeOf, tip } from './nodes';
import { type Actor, mitre, ownerOf } from './owner';

type Span = readonly [from: number, to: number];
/** Ends that meet, or one crossing. A slice is a range of heights in which the same strips are there. */
interface Knot {
  readonly key: string;
  readonly bars: readonly Bar[];
  readonly ends: readonly (readonly [Bar, End])[];
  readonly slices: readonly { readonly z: ZRange; readonly nodes: readonly Node[] }[];
  readonly zones: ReadonlyMap<Bar, Span>;
}
interface Group {
  readonly knots: readonly Knot[];
  readonly spans: ReadonlyMap<Bar, readonly Span[]>;
  readonly slices: readonly GroupSlice[];
}
interface GroupSlice {
  readonly z: ZRange;
  readonly acts: readonly Actor[];
  readonly chains: ReadonlyMap<Bar, readonly Chain[]>;
  readonly failed: boolean;
}
interface Edge {
  readonly ax: number; readonly ay: number; readonly bx: number; readonly by: number;
  /** Degrees; 0 = straight. The circle is only there to recognise neighbours on the same arc. */
  readonly turn: number; readonly cx: number; readonly cy: number; readonly r: number;
  readonly a: number; readonly b: number;
  /** Null: nothing to draw here, or the neighbour draws it. */
  readonly kind: JoinedLine['kind'] | null;
  readonly open: boolean;
  readonly other: Id | null;
}
/** Part of an outline. from and to: which border of which span, span * 2 + (0 low, 1 high); -1 = closed. */
interface Chain { readonly l: number; readonly from: number; readonly to: number; readonly edges: readonly Edge[] }
/** The outline of all layers together is kept as one more layer. */
const WHOLE = 63;

/** Contract result plus the outline of the whole strip, for drawing it as one fill at small scales. */
export type SolvedSlice = JoinedSlice & { readonly whole: Region };
interface Result { readonly src: readonly unknown[]; readonly joined: Joined; readonly issues: readonly Issue[] }

/** Never changed after it is made: update() returns a new one that shares everything still valid. */
export interface JointState {
  readonly bars: ReadonlyMap<Id, Bar>;
  readonly contacts: ReadonlyMap<Id, readonly Contact[]>;
  readonly knots: ReadonlyMap<Id, readonly Knot[]>;
  readonly groups: ReadonlyMap<Knot, Group>;
  readonly results: ReadonlyMap<Id, Result>;
}
export const noJoints: JointState = { bars: new Map(), contacts: new Map(), knots: new Map(), groups: new Map(), results: new Map() };

const present = (w: Bar, z: number) => w.strip.z[0] < z && w.strip.z[1] > z;
function heights(bars: Iterable<Bar>): ZRange[] {
  const zs = [...new Set([...bars].flatMap(w => [...w.strip.z]))].sort((a, b) => a - b), out: ZRange[] = [];
  for (let i = 1; i < zs.length; i++) if (zs[i]! - zs[i - 1]! > 0.05) out.push([zs[i - 1]!, zs[i]!]);
  return out;
}
const mid = (z: ZRange) => (z[0] + z[1]) / 2;

// ───────────── groups of ends

type Tip = readonly [Bar, End];
const tipKey = (w: Bar, e: End) => `${w.id}/${e}`;
/** All ends that share a joint with this one, directly or through others. */
function gather(start: Tip, contacts: JointState['contacts'], ok: (w: Bar) => boolean): Tip[] {
  const out: Tip[] = [start], seen = new Set([tipKey(...start)]);
  for (const [w, e] of out) for (const c of contacts.get(w.id) ?? []) {
    if (c.k !== 'ends') continue;
    for (const [x, ex, y, ey] of [[c.a, c.ea, c.b, c.eb], [c.b, c.eb, c.a, c.ea]] as const) {
      if (x !== w || ex !== e || !ok(y) || seen.has(tipKey(y, ey))) continue;
      seen.add(tipKey(y, ey));
      out.push([y, ey]);
    }
  }
  return out.sort((a, b) => a[0] === b[0] ? a[1] - b[1] : before(a[0], b[0]) ? -1 : 1);
}
const landings = (ends: readonly Tip[], contacts: JointState['contacts']) =>
  ends.flatMap(([w, e]) => (contacts.get(w.id) ?? []).filter(c => c.k === 'lands' && c.a === w && c.ea === e) as Extract<Contact, { k: 'lands' }>[]);

function knotOf(key: string, ends: readonly Tip[], bars: readonly Bar[], make: (z: number) => Node[]): Knot {
  const slices = heights(bars).map(z => ({ z, nodes: make(mid(z)) })), zones = new Map<Bar, Span>();
  for (const { nodes } of slices) for (const n of nodes) for (const a of n.arms) {
    const far = a.sN + a.sg * a.pos, back = a.passes ? a.sN : a.sN - a.sg * a.neg, old = zones.get(a.w);
    zones.set(a.w, [Math.min(far, back, old?.[0] ?? Infinity), Math.max(far, back, old?.[1] ?? -Infinity)]);
  }
  return { key, ends, bars, slices, zones };
}
function endKnot(ends: readonly Tip[], contacts: JointState['contacts']): Knot {
  const bars = [...new Set([...ends.map(e => e[0]), ...landings(ends, contacts).map(c => c.b)])];
  return knotOf(tipKey(...ends[0]!), ends, bars, z => {
    const nodes: Node[] = [], seen = new Set<string>();
    for (const e of ends) {
      if (seen.has(tipKey(...e)) || !present(e[0], z)) continue;
      const own = gather(e, contacts, w => present(w, z)), arms: Arm[] = own.map(([w, x]) => endArm(w, x));
      own.forEach(x => seen.add(tipKey(...x)));
      for (const c of landings(own, contacts)) if (present(c.b, z) && !arms.some(a => a.w === c.b)) arms.push(armOf(c.b, 1, c.sb, true), armOf(c.b, -1, c.sb, true));
      nodes.push(nodeOf(tip(...own[0]!), arms));
    }
    return nodes;
  });
}
const crossKey = (c: Extract<Contact, { k: 'crosses' }>) => `${c.a.id}x${c.b.id}x${Math.round(c.sa)}`;

// ───────────── one joint group at one height: cut all lines where they cross, ask who owns each side

interface Curve {
  readonly arc: boolean;
  readonly ax: number; readonly ay: number; readonly bx: number; readonly by: number;
  readonly ux: number; readonly uy: number;
  readonly cx: number; readonly cy: number; readonly r: number; readonly g0: number;
  readonly L: number;
  readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number;
  readonly cuts: number[];
}
function seg(ax: number, ay: number, bx: number, by: number): Curve {
  const dx = bx - ax, dy = by - ay, L = Math.sqrt(dx * dx + dy * dy), k = L || 1;
  return {
    arc: false, ax, ay, bx, by, ux: dx / k, uy: dy / k, cx: 0, cy: 0, r: 0, g0: 0, L,
    x0: Math.min(ax, bx) - .1, y0: Math.min(ay, by) - .1, x1: Math.max(ax, bx) + .1, y1: Math.max(ay, by) + .1, cuts: [0, L],
  };
}
/** The line at t of a strip between s0 and s1. An arc goes on straight past its ends. */
function edgeCurves(P: Track, t: number, s0: number, s1: number, out: Curve[]): void {
  const line = (u: number, v: number) => { const a = at(P, u, t), b = at(P, v, t); out.push(seg(a[0], a[1], b[0], b[1])); };
  if (!P.arc) return line(s0, s1);
  if (s0 < 0) line(s0, Math.min(0, s1));
  if (s1 > P.L) line(Math.max(P.L, s0), s1);
  const u = Math.max(0, s0), v = Math.min(P.L, s1), r = P.R - P.sg * t;
  if (v <= u || r <= 0.5) return;
  const g = P.a0 + P.sg * u / P.R, h = P.a0 + P.sg * v / P.R, back = h < g, a = at(P, back ? v : u, t), b = at(P, back ? u : v, t), L = Math.abs(h - g) * r;
  out.push({ arc: true, ax: a[0], ay: a[1], bx: b[0], by: b[1], ux: 0, uy: 0, cx: P.cx, cy: P.cy, r, g0: Math.min(g, h), L, x0: P.cx - r - .1, y0: P.cy - r - .1, x1: P.cx + r + .1, y1: P.cy + r + .1, cuts: [0, L] });
}
const paramOf = (c: Curve, x: number, y: number): number => {
  if (!c.arc) return (x - c.ax) * c.ux + (y - c.ay) * c.uy;
  const m = c.L / c.r / 2;
  return (wrap(Math.atan2(y - c.cy, x - c.cx) - c.g0 - m) + m) * c.r;
};
const onCurve = (c: Curve, u: number): Pt => c.arc ? [c.cx + c.r * Math.cos(c.g0 + u / c.r), c.cy + c.r * Math.sin(c.g0 + u / c.r)] : [c.ax + c.ux * u, c.ay + c.uy * u];

function crossCurves(A: Curve, B: Curve): void {
  const W = TOL.weld;
  const mark = (x: number, y: number) => {
    const u = paramOf(A, x, y), v = paramOf(B, x, y);
    if (u > -W && v > -W && u < A.L + W && v < B.L + W) { A.cuts.push(u); B.cuts.push(v); }
  };
  if (!A.arc && !B.arc) {
    const c = A.ux * B.uy - A.uy * B.ux;
    if (Math.abs(c) > 1e-9) {
      const dx = B.ax - A.ax, dy = B.ay - A.ay, u = (dx * B.uy - dy * B.ux) / c, v = (dx * A.uy - dy * A.ux) / c;
      if (u > -W && v > -W && u < A.L + W && v < B.L + W) { A.cuts.push(u); B.cuts.push(v); }
    }
  } else if (A.arc && B.arc) {
    const dx = B.cx - A.cx, dy = B.cy - A.cy, d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1e-9 && d <= A.r + B.r && d >= Math.abs(A.r - B.r)) {
      const x = (d * d + A.r * A.r - B.r * B.r) / 2 / d, h = Math.sqrt(Math.max(0, A.r * A.r - x * x)), ux = dx / d, uy = dy / d, mx = A.cx + ux * x, my = A.cy + uy * x;
      mark(mx - uy * h, my + ux * h);
      mark(mx + uy * h, my - ux * h);
    }
  } else {
    const [l, c] = A.arc ? [B, A] : [A, B], vx = l.ax - c.cx, vy = l.ay - c.cy, b = vx * l.ux + vy * l.uy, q = b * b - vx * vx - vy * vy + c.r * c.r;
    if (q >= 0) for (const k of [-b - Math.sqrt(q), -b + Math.sqrt(q)]) mark(l.ax + l.ux * k, l.ay + l.uy * k);
  }
  touch(A, B.ax, B.ay);
  touch(A, B.bx, B.by);
  touch(B, A.ax, A.ay);
  touch(B, A.bx, A.by);
}
/** An end that only just touches the other line. */
function touch(c: Curve, x: number, y: number): void {
  if (c.arc) {
    if (Math.abs(Math.sqrt((x - c.cx) ** 2 + (y - c.cy) ** 2) - c.r) >= TOL.weld) return;
  } else if (Math.abs((x - c.ax) * c.uy - (y - c.ay) * c.ux) >= TOL.weld) return;
  const u = paramOf(c, x, y);
  if (u > 0 && u < c.L) c.cuts.push(u);
}

/** Depths at which a finish can end: the face, then after each finish layer. */
function depths(w: Bar, g: number): number[] {
  const L = g > 0 ? w.layers.slice(w.c1 + 1).reverse() : w.layers.slice(0, w.c0), out = [0];
  for (const l of L) out.push(out.at(-1)! + l.t1 - l.t0);
  return out;
}

function curvesFor(nodes: readonly Node[], acts: readonly Actor[], all: boolean): Curve[] {
  const out: Curve[] = [];
  for (const { w, spans } of acts) for (const [lo, hi] of spans) for (const t of w.ts) edgeCurves(w.P, t, lo, hi, out);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of out) { x0 = Math.min(x0, c.x0); y0 = Math.min(y0, c.y0); x1 = Math.max(x1, c.x1); y1 = Math.max(y1, c.y1); }
  /** A helper line through (x, y), as long as the drawing here is large. */
  const helper = (x: number, y: number, dx: number, dy: number, reach: number) => {
    let u = -reach, v = reach;
    for (const [o, d, lo, hi] of [[x, dx, x0, x1], [y, dy, y0, y1]] as const) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return; continue; }
      const p = (lo - o) / d, q = (hi - o) / d;
      u = Math.max(u, Math.min(p, q));
      v = Math.min(v, Math.max(p, q));
    }
    if (u < v) out.push(seg(x + dx * u, y + dy * u, x + dx * v, y + dy * v));
  };
  const across = (w: Bar, s: number) => { const a = at(w.P, s, w.t0 - 1), b = at(w.P, s, w.t1 + 1); out.push(seg(a[0], a[1], b[0], b[1])); };

  for (const n of nodes) {
    if (n.free) {
      const a = n.arms[0]!;
      for (const d of new Set([...depths(a.w, -1), ...depths(a.w, 1)])) across(a.w, a.sN + a.sg * d);
      continue;
    }
    for (const w of n.wedges) {
      const big = 4 * (w.a.w.T + w.b.w.T), sides = [[w.a, w.ga, 1], [w.b, w.gb, -1]] as const;
      if (w.kind === 'step') {
        const at = new Set<number>([0]);
        for (const [arm, g, k] of sides) if (w.ret === (k > 0 ? 'a' : 'b')) for (const d of depths(arm.w, g)) at.add(k * d);
        for (const d of at) helper(w.p[0] + w.u[0] * d, w.p[1] + w.u[1] * d, -w.u[1], w.u[0], big);
      }
      if (w.cap) {
        const { u, c } = w.cap, q = w.Q!, k = c - q[0] * u[0] - q[1] * u[1];
        for (const d of new Set(sides.flatMap(([arm, g]) => depths(arm.w, g)))) helper(q[0] + u[0] * (k - d), q[1] + u[1] * (k - d), -u[1], u[0], big);
        helper(q[0], q[1], u[0], u[1], big * 3);
      }
    }
    // Dividing lines where the owner rule uses them: between cores of one material, and between the two finishes in a corner. all: between any two finishes.
    const { ending } = n, two = n.arms.length === 2 && ending.length === 2 && !n.butt;
    const mitred = (X: Bar, g: number, ix: number, Y: Bar, h: number, iy: number) => {
      const m = X.layers[ix]!.mat === Y.layers[iy]!.mat ? mitre(n, X, g, ix, Y, h, iy) : null;
      if (m && dist(m[0], m[1]) > TOL.weld) out.push(seg(m[0][0], m[0][1], m[1][0], m[1][1]));
    };
    const cores = (w: Bar) => [...w.layers.keys()].filter(i => i >= w.c0 && i <= w.c1), skin = (w: Bar, g: number) => [...w.layers.keys()].filter(i => g > 0 ? i > w.c1 : i < w.c0);
    if (n.arms.length > 2) for (let i = 0; i < ending.length; i++) for (let j = i + 1; j < ending.length; j++) {
      const a = ending[i]!, b = ending[j]!;
      if (!cores(a.w).some(x => cores(b.w).some(y => a.w.layers[x]!.mat === b.w.layers[y]!.mat))) continue;
      const u = unit(sub(a.d, b.d));
      helper(n.p[0], n.p[1], -u[1], u[0], 6 * (a.w.T + b.w.T));
    }
    if (two) for (const ix of cores(ending[0]!.w)) for (const iy of cores(ending[1]!.w)) for (const h of [1, -1]) mitred(ending[0]!.w, 1, ix, ending[1]!.w, h, iy);
    if (!all) for (const v of n.wedges) if (v.kind !== 'same') for (const ix of skin(v.a.w, v.ga)) for (const iy of skin(v.b.w, v.gb)) mitred(v.a.w, v.ga, ix, v.b.w, v.gb, iy);
    const bars = all ? [...new Set(n.arms.map(a => a.w))] : [];
    for (const [i, X] of bars.entries()) for (const Y of bars.slice(i + 1)) for (const g of [1, -1]) for (const h of [1, -1]) for (const ix of skin(X, g)) for (const iy of skin(Y, h)) mitred(X, g, ix, Y, h, iy);
    for (const a of ending) across(a.w, a.sN + a.sg * a.body);
  }
  return out;
}

/** What to draw between a layer and whatever is on its other side. */
function lineKind(w: Bar, i: number, o: Bar | null, j: number): Edge['kind'] {
  const core = i >= w.c0 && i <= w.c1;
  if (!o) return core ? 'core' : 'face';
  if (o === w ? j < i : before(o, w)) return null;
  if (w.layers[i]!.mat === o.layers[j]!.mat) return null;
  return core !== (j >= o.c0 && j <= o.c1) ? 'core' : 'skin';
}

function arrange(nodes: readonly Node[], acts: readonly Actor[], all: boolean): Map<Bar, Chain[]> | null {
  const curves = curvesFor(nodes, acts, all), n = curves.length;
  for (let i = 0; i < n; i++) {
    const A = curves[i]!;
    for (let j = i + 1; j < n; j++) {
      const B = curves[j]!;
      if (A.x0 <= B.x1 && B.x0 <= A.x1 && A.y0 <= B.y1 && B.y0 <= A.y1) crossCurves(A, B);
    }
  }
  // Points within 0.05 mm become one.
  const xs: number[] = [], ys: number[] = [], grid = new Map<number, number[]>();
  const point = (x: number, y: number): number => {
    const fx = x / .2, fy = y / .2, gx = Math.floor(fx), gy = Math.floor(fy);
    // Offsets, not cell numbers: those can't be counted up any more for a point very far away.
    for (let i = fx - gx < .25 ? -1 : 0, m = fx - gx > .75 ? 1 : 0; i <= m; i++) for (let j = fy - gy < .25 ? -1 : 0, n = fy - gy > .75 ? 1 : 0; j <= n; j++) {
      const c = grid.get((gx + i) * 67108864 + gy + j);
      if (c) for (const k of c) if ((xs[k]! - x) ** 2 + (ys[k]! - y) ** 2 <= TOL.weld ** 2) return k;
    }
    xs.push(x);
    ys.push(y);
    const key = gx * 67108864 + gy, c = grid.get(key);
    if (c) c.push(xs.length - 1); else grid.set(key, [xs.length - 1]);
    return xs.length - 1;
  };
  // Pieces between the same two points are taken together: lo and hi are the outermost of them.
  interface Bit { a: number; b: number; mx: number; my: number; nx: number; ny: number; lo: number; hi: number; turn: number; c: Curve }
  const bits = new Map<number, Bit>();
  for (const c of curves) {
    const q = c.cuts.sort((x, y) => x - y);
    let from = Math.max(0, q[0]!);
    for (let k = 1; k < q.length; k++) {
      const to = Math.min(c.L, q[k]!);
      if (to - from < TOL.weld && k < q.length - 1) continue;
      const u0 = from, m = (from + to) / 2, [mx, my] = onCurve(c, m);
      from = to;
      if (to <= u0 || !inside(acts, mx, my)) continue;
      const p = onCurve(c, u0), r = onCurve(c, to);
      let a = point(p[0], p[1]), b = point(r[0], r[1]);
      if (a === b) continue;
      const back = a > b, bow = c.arc && (to - u0) ** 2 / 8 / c.r > TOL.weld;
      let nx = -c.uy, ny = c.ux;
      if (c.arc) { const g = c.g0 + m / c.r; nx = -Math.cos(g); ny = -Math.sin(g); }
      if (back) { [a, b] = [b, a]; nx = -nx; ny = -ny; }
      const h = mx * nx + my * ny, key = a * 65536 + b + (bow ? 4294967296 * (1 + Math.round(c.r) % 1024 * 2 + (back ? 1 : 0)) : 0), old = bits.get(key);
      if (old) { const d = mx * old.nx + my * old.ny; old.lo = Math.min(old.lo, d); old.hi = Math.max(old.hi, d); }
      else bits.set(key, { a, b, mx, my, nx, ny, lo: h, hi: h, turn: c.arc ? (to - u0) / c.r * 180 / Math.PI * (back ? -1 : 1) : 0, c });
    }
  }
  const lists = new Map<number, Edge[]>();
  const add = (k: number, e: Edge) => { const l = lists.get(k); if (l) l.push(e); else lists.set(k, [e]); };
  for (const { a, b, mx, my, nx, ny, lo, hi, turn, c } of bits.values()) {
    const h = mx * nx + my * ny, up = hi - h + TOL.probe, down = h - lo + TOL.probe;
    const l = ownerOf(acts, mx + nx * up, my + ny * up), r = ownerOf(acts, mx - nx * down, my - ny * down);
    if (l === r) continue;
    for (const [me, it, u, v, f] of [[l, r, a, b, turn], [r, l, b, a, -turn]] as const) {
      if (me < 0) continue;
      const k = me >> 6, w = acts[k]!.w;
      // Outside its stretch the strip is plain, and its lines are added later.
      if (!inside([acts[k]!], mx, my)) continue;
      const o = it < 0 ? null : acts[it >> 6]!.w;
      const e: Edge = {
        ax: xs[u]!, ay: ys[u]!, bx: xs[v]!, by: ys[v]!, turn: f, cx: c.cx, cy: c.cy, r: c.r, a: u, b: v,
        kind: lineKind(w, me & 63, o, it & 63), open: !o, other: o && o !== w ? o.id : null,
      };
      add(me, e);
      if (o !== w) add(k * 64 + WHOLE, e);
    }
  }
  const out = new Map<Bar, Chain[]>();
  for (const [k, { w, spans }] of acts.entries()) {
    const chains: Chain[] = [];
    for (const l of [...w.layers.keys(), WHOLE]) {
      const [right, left] = l === WHOLE ? [w.t0, w.t1] : [w.ts[l]!, w.ts[l + 1]!], starts: [number, number][] = [], stops = new Map<number, number>();
      const border = (s: number, t: number) => { const p = at(w.P, s, t); return point(p[0], p[1]); };
      spans.forEach(([lo, hi], j) => {
        if (lo > 0) { starts.push([border(lo, right), j * 2]); stops.set(border(lo, left), j * 2); }
        if (hi < w.P.L) { starts.push([border(hi, left), j * 2 + 1]); stops.set(border(hi, right), j * 2 + 1); }
      });
      if (!chain(lists.get(k * 64 + l) ?? [], l, starts, stops, chains)) return null;
    }
    out.set(w, chains);
  }
  return out;
}

/** Is this spot beside a strip, within the stretch this group works on? */
function inside(acts: readonly Actor[], x: number, y: number): boolean {
  for (const { w, spans } of acts) {
    locate(w.P, x, y);
    if (loc.t < w.t0 - .2 || loc.t > w.t1 + .2) continue;
    for (const p of spans) if (loc.s > p[0] - .1 && loc.s < p[1] + .1) return true;
  }
  return false;
}

/** Links edges into outlines. False when one doesn't close. */
function chain(edges: readonly Edge[], l: number, starts: readonly [number, number][], stops: ReadonlyMap<number, number>, out: Chain[]): boolean {
  const used = new Set<Edge>();
  const next = (e: Edge): Edge | null => {
    let best: Edge | null = null, most = -Infinity;
    for (const x of edges) {
      if (x.a !== e.b || used.has(x)) continue;
      const f = wrap(Math.atan2(x.by - x.ay, x.bx - x.ax) - Math.atan2(e.by - e.ay, e.bx - e.ax));
      if (f > most) { most = f; best = x; }
    }
    if (!best) for (const x of edges) if (!used.has(x) && Math.hypot(x.ax - e.bx, x.ay - e.by) <= .3) return x;
    return best;
  };
  for (const [v, from] of starts) {
    const run: Edge[] = [];
    let to: number | undefined;
    for (let e = edges.find(x => x.a === v && !used.has(x)) ?? null; e; e = next(e)) {
      used.add(e);
      run.push(e);
      to = stops.get(e.b);
      if (to !== undefined) break;
    }
    if (to === undefined) return false;
    out.push({ l, from, to, edges: run });
  }
  for (const first of edges) {
    if (used.has(first)) continue;
    const run: Edge[] = [];
    let length = 0, closed = false;
    for (let e: Edge | null = first; e; e = next(e)) {
      used.add(e);
      run.push(e);
      length += Math.hypot(e.bx - e.ax, e.by - e.ay);
      if (e.b === first.a) { closed = true; break; }
    }
    if (!closed) { const e = run.at(-1)!, gap = Math.hypot(e.bx - first.ax, e.by - first.ay); if (gap > .3 && length >= 2) return false; closed = gap <= .3; }
    if (closed && length >= 2) out.push({ l, from: -1, to: -1, edges: run });
  }
  return true;
}

// ───────────── plain stretches, and the square cut when an outline doesn't close

function plainEdge(w: Bar, j: number, s0: number, s1: number, l: number): Edge {
  const t = w.ts[j]!, a = at(w.P, s0, t), b = at(w.P, s1, t), P = w.P;
  // The line at j lies right of layer j and left of layer j - 1.
  const i = l === WHOLE ? (j ? j - 1 : 0) : l, o = i === j ? j - 1 : j, outer = o < 0 || o >= w.layers.length;
  return {
    ax: a[0], ay: a[1], bx: b[0], by: b[1], turn: P.arc ? (s1 - s0) / P.R * P.sg * 180 / Math.PI : 0, cx: P.cx, cy: P.cy, r: P.arc ? P.R - P.sg * t : 0, a: -1, b: -1,
    kind: lineKind(w, i, outer ? null : w, o), open: outer, other: null,
  };
}
function squareCut(acts: readonly Actor[]): Map<Bar, Chain[]> {
  const out = new Map<Bar, Chain[]>();
  for (const { w, spans } of acts) {
    const chains: Chain[] = [], L = w.P.L;
    for (const l of [...w.layers.keys(), WHOLE]) {
      const right = l === WHOLE ? 0 : l, left = l === WHOLE ? w.layers.length : l + 1;
      const end = (s: number, i: number, j: number): Edge => {
        const a = at(w.P, s, w.ts[i]!), b = at(w.P, s, w.ts[j]!);
        return { ax: a[0], ay: a[1], bx: b[0], by: b[1], turn: 0, cx: 0, cy: 0, r: 0, a: -1, b: -1, kind: l >= w.c0 && l <= w.c1 ? 'core' : 'face', open: true, other: null };
      };
      spans.forEach(([lo, hi], j) => {
        const u = Math.max(0, lo), v = Math.min(L, hi), go = plainEdge(w, right, u, v, l), back = plainEdge(w, left, v, u, l), a = end(0, left, right), b = end(L, right, left);
        if (lo > 0 && hi < L) chains.push({ l, from: j * 2, to: j * 2 + 1, edges: [go] }, { l, from: j * 2 + 1, to: j * 2, edges: [back] });
        else if (lo > 0) chains.push({ l, from: j * 2, to: j * 2, edges: [go, b, back] });
        else if (hi < L) chains.push({ l, from: j * 2 + 1, to: j * 2 + 1, edges: [back, a, go] });
        else chains.push({ l, from: -1, to: -1, edges: [go, b, back, a] });
      });
    }
    out.set(w, chains);
  }
  return out;
}

function groupOf(knots: readonly Knot[]): Group {
  const zones = new Map<Bar, Span[]>();
  for (const k of knots) for (const [w, z] of k.zones) { const l = zones.get(w); if (l) l.push(z); else zones.set(w, [z]); }
  const spans = new Map<Bar, Span[]>();
  for (const [w, l] of zones) {
    const out: Span[] = [];
    for (const z of l.sort((a, b) => a[0] - b[0])) { const o = out.at(-1); if (o && z[0] <= o[1]) out[out.length - 1] = [o[0], Math.max(o[1], z[1])]; else out.push(z); }
    spans.set(w, out);
  }
  const bars = [...spans.keys()].sort((a, b) => before(a, b) ? -1 : 1);
  const slices = heights(bars).map((z): GroupSlice => {
    const m = mid(z), nodes = knots.flatMap(k => k.slices.find(s => s.z[0] < m && s.z[1] > m)?.nodes ?? []);
    const acts = bars.filter(w => present(w, m)).map((w): Actor => {
      const own = nodes.filter(n => n.arms.some(a => a.w === w));
      return { w, nodes: own, ends: own.flatMap(n => n.ending.filter(a => a.w === w).map(a => ({ n, a }))), spans: spans.get(w)! };
    });
    // Unusual joints need more lines to close.
    const chains = arrange(nodes, acts, false) ?? arrange(nodes, acts, true);
    return { z, acts, chains: chains ?? squareCut(acts), failed: !chains };
  });
  return { knots, spans, slices };
}

// ───────────── one strip: its groups and the plain stretches between them

/** Joins edges that go on in the same line or arc. ok says which neighbours may become one. */
function merge(loop: readonly Edge[], ok: (a: Edge, b: Edge) => boolean): Edge[][] {
  const goesOn = (a: Edge, b: Edge): boolean => {
    if (!ok(a, b)) return false;
    if (a.turn && b.turn) return a.turn * b.turn > 0 && Math.abs(a.r - b.r) < .01 && Math.abs(a.cx - b.cx) < .01 && Math.abs(a.cy - b.cy) < .01;
    if (a.turn || b.turn) return false;
    const ux = a.bx - a.ax, uy = a.by - a.ay, vx = b.bx - b.ax, vy = b.by - b.ay, n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    return ux * vx + uy * vy > 0 && Math.abs(ux * vy - uy * vx) < 1e-4 * n;
  };
  let first = loop.findIndex((e, i) => !goesOn(loop[(i + loop.length - 1) % loop.length]!, e));
  if (first < 0) first = 0;
  const out: Edge[][] = [];
  for (let i = 0; i < loop.length; i++) {
    const e = loop[(first + i) % loop.length]!;
    if (i && goesOn(out.at(-1)!.at(-1)!, e)) out.at(-1)!.push(e); else out.push([e]);
  }
  return out;
}
const pieceOf = (run: readonly Edge[]): Piece => {
  const a = run[0]!, b = run.at(-1)!;
  return { a: [a.ax, a.ay], b: [b.bx, b.by], turn: run.reduce((n, e) => n + e.turn, 0) };
};

const free: EndState = { joint: 'free', with: [] };
function endState(slices: readonly GroupSlice[], w: Bar, e: End): EndState {
  for (const s of slices) for (const x of s.acts) if (x.w === w) for (const { n, a } of x.ends) {
    if (a.e !== e) continue;
    if (n.free) return free;
    const others = [...new Set(n.arms.map(b => b.w).filter(b => b !== w))].sort((p, q) => before(p, q) ? -1 : 1).map(b => b.id);
    const joint = others.length > 1 ? 'many' : n.ending.length === 1 ? 'tee' : n.wedges.some(v => v.kind === 'step' && Math.abs(v.th - Math.PI) < Math.PI / 180) ? 'straight' : 'corner';
    return { joint, with: others };
  }
  return free;
}

function assemble(w: Bar, groups: readonly Group[], contacts: readonly Contact[]): Result {
  const places = groups.flatMap((g, k) => (g.spans.get(w) ?? []).map((span, j) => ({ k, j, span }))).sort((a, b) => a.span[0] - b.span[0]);
  const [z0, z1] = w.strip.z, zs = [...new Set([z0, z1, ...groups.flatMap(g => g.slices.flatMap(s => [...s.z]))])].filter(z => z >= z0 && z <= z1).sort((a, b) => a - b);
  const slices: SolvedSlice[] = [], issues: Issue[] = [], L = w.P.L;
  let area = 0;
  for (let i = 1; i < zs.length; i++) {
    const z: ZRange = [zs[i - 1]!, zs[i]!];
    if (z[1] - z[0] <= 0.05) continue;
    const m = mid(z), here = groups.map(g => g.slices.find(s => s.z[0] < m && s.z[1] > m)!);
    const skins: JoinedSkin[] = [], lines: JoinedLine[] = [];
    let whole: Region = [];
    for (const l of [...w.layers.keys(), WHOLE]) {
      const loops: Edge[][] = [], starts = new Map<number, { readonly to: number; readonly edges: readonly Edge[] }>();
      const right = l === WHOLE ? 0 : l, left = l === WHOLE ? w.layers.length : l + 1;
      here.forEach((s, k) => {
        const place = (code: number) => places.findIndex(p => p.k === k && p.j === code >> 1) * 2 + (code & 1);
        for (const c of s.chains.get(w) ?? []) if (c.l === l) { if (c.from < 0) loops.push([...c.edges]); else starts.set(place(c.from), { to: place(c.to), edges: c.edges }); }
      });
      while (starts.size) {
        const loop: Edge[] = [];
        for (let code = starts.keys().next().value; code !== undefined && starts.has(code);) {
          const c = starts.get(code)!, p = c.to >> 1;
          starts.delete(code);
          loop.push(...c.edges);
          const up = c.to & 1, s0 = places[p]!.span[up]!, s1 = places[p + (up ? 1 : -1)]!.span[up ? 0 : 1]!;
          if (Math.abs(s1 - s0) > 1e-6) loop.push(plainEdge(w, up ? right : left, s0, s1, l));
          code = up ? c.to + 1 : c.to - 1;
        }
        loops.push(loop);
      }
      const outlines: Loop[] = loops.map(x => merge(x, () => true).map(pieceOf)).filter(x => Math.abs(loopArea(x)) > 0.5);
      if (l === WHOLE) { whole = outlines; continue; }
      for (const region of regionsOf(outlines)) { skins.push({ layer: l, mat: w.layers[l]!.mat, region }); area += region.reduce((n, x) => n + loopArea(x), 0) * (z[1] - z[0]); }
      for (const x of loops) for (const run of merge(x, (a, b) => a.kind === b.kind && a.open === b.open && a.other === b.other)) {
        const { kind, open, other } = run[0]!;
        if (kind) lines.push({ piece: pieceOf(run), kind, open, layer: l, ...(other !== null && { other }) });
      }
    }
    const ends = [endState(here, w, 0), endState(here, w, 1)] as const;
    slices.push({ z, skins, lines, ends, whole });
    for (const s of here) if (s.failed && !issues.some(x => x.code === 'joint-fallback')) {
      const els = s.acts.map(x => x.w.id);
      issues.push({ code: 'joint-fallback', level: 'warning', els, at: s.acts[0]!.nodes[0]!.p, say: `The joint of ${els.join(', ')} could not be worked out, so the ends are cut square.` });
    }
  }
  for (const c of contacts) if (c.k === 'overlap') issues.push({ code: 'overlap', level: 'warning', els: [c.a.id, c.b.id], say: `${c.a.id} and ${c.b.id} lie on top of each other, so they don't join.` });
  w.strip.ends.forEach((end, e) => {
    if (end.through && end.through !== w.id && !slices.some(s => s.ends[e]!.with.includes(end.through!)))
      issues.push({ code: 'override-unused', level: 'note', els: [w.id], at: tip(w, e as End), say: `${end.through} should run through here, but it isn't at this joint.` });
  });
  const share = area / (L * w.T * (z1 - z0));
  if (!slices.some(s => s.skins.length)) issues.push({ code: 'overlap', level: 'warning', els: [w.id], say: `${w.id} lies completely inside another element.` });
  else if (share < 0.1) issues.push({ code: 'too-short', level: 'warning', els: [w.id], say: `${w.id} is shorter than its joints: ${Math.round(share * 100)}% of it is left.` });
  return { src: [w, ...groups], joined: { id: w.id, slices }, issues };
}

// ───────────── changes

/** Takes strips in and out. changed: every id whose result is new, changed or gone. */
export function updateJoints(old: JointState, put: readonly Strip[], gone: readonly Id[]): { readonly state: JointState; readonly changed: ReadonlySet<Id> } {
  const bars = new Map(old.bars), contacts = new Map(old.contacts), knots = new Map(old.knots), groups = new Map(old.groups), results = new Map(old.results);
  const dead = new Set<Knot>(), fresh = new Set<Bar>(), changed = new Set<Id>(), redo: Tip[] = [];
  const kill = (k: Knot) => {
    if (dead.has(k)) return;
    dead.add(k);
    for (const e of k.ends) redo.push(e);
    for (const w of k.bars) knots.set(w.id, (knots.get(w.id) ?? []).filter(x => x !== k));
  };
  const keep = (k: Knot) => { for (const w of k.bars) knots.set(w.id, [...(knots.get(w.id) ?? []), k]); };
  const kills = (w: Bar, e: End) => { for (const k of knots.get(w.id) ?? []) if (k.ends.some(x => x[0] === w && x[1] === e)) kill(k); };

  for (const id of [...gone, ...put.map(s => s.id)]) {
    const w = bars.get(id);
    if (!w) continue;
    for (const k of knots.get(id) ?? []) kill(k);
    for (const c of contacts.get(id) ?? []) { const o = c.a === w ? c.b : c.a; contacts.set(o.id, (contacts.get(o.id) ?? []).filter(x => x !== c)); if (c.k === 'overlap') changed.add(o.id); }
    for (const m of [bars, contacts, knots]) m.delete(id);
  }
  for (const s of put) {
    const w = barOf(s), own: Contact[] = [];
    for (const o of bars.values()) {
      if (!boxesTouch(w.box, o.box)) continue;
      const found = contactsOf(w, o);
      if (!found.length) continue;
      own.push(...found);
      contacts.set(o.id, [...(contacts.get(o.id) ?? []), ...found]);
      for (const c of found) {
        if (c.k === 'overlap') changed.add(o.id);
        if (c.k === 'ends' || c.k === 'lands') kills(c.a, c.ea);
        if (c.k === 'ends') kills(c.b, c.eb);
      }
    }
    bars.set(s.id, w);
    contacts.set(s.id, own);
    fresh.add(w);
    redo.push([w, 0], [w, 1]);
  }

  const made = new Set<Knot>(), seen = new Set<string>(), live = (w: Bar) => bars.get(w.id) === w;
  for (const e of redo) {
    if (!live(e[0]) || seen.has(tipKey(...e))) continue;
    const ends = gather(e, contacts, () => true);
    ends.forEach(x => seen.add(tipKey(...x)));
    const k = endKnot(ends, contacts);
    made.add(k);
  }
  for (const k of made) keep(k);
  // A crossing counts only when its two strips don't already share a joint there.
  const near = new Set<Bar>([...fresh, ...[...dead, ...made].flatMap(k => k.bars.filter(live))]), done = new Set<Contact>();
  for (const w of near) for (const c of contacts.get(w.id)!) {
    if (c.k !== 'crosses' || done.has(c)) continue;
    done.add(c);
    const { a, b, p } = c, key = crossKey(c), have = knots.get(a.id)?.find(k => k.key === key);
    const shared = knots.get(a.id)?.some(k => k.ends.length && k.bars.includes(b) && k.slices.some(s => s.nodes.some(n => dist(n.p, p) < 2 * (a.T + b.T) && [a, b].every(x => n.arms.some(y => y.w === x)))));
    if (shared) { if (have) kill(have); continue; }
    if (have) continue;
    const k = knotOf(key, [], [a, b], z => !present(a, z) || !present(b, z) ? []
      : [nodeOf(p, [armOf(a, 1, c.sa, true), armOf(a, -1, c.sa, true), armOf(b, 1, c.sb, true), armOf(b, -1, c.sb, true)])]);
    made.add(k);
    keep(k);
  }

  // Joints that reach into each other are solved together.
  const start = new Set(made), stale = new Set<Bar>(fresh);
  const drop = (g: Group) => { for (const k of g.knots) { groups.delete(k); if (!dead.has(k)) start.add(k); for (const w of k.bars) if (live(w)) stale.add(w); } };
  for (const k of dead) { const g = groups.get(k); if (g) drop(g); }
  const taken = new Set<Knot>();
  for (const k of start) {
    if (taken.has(k)) continue;
    taken.add(k);
    const all = [k];
    for (const x of all) {
      const g = groups.get(x);
      if (g) drop(g);
      for (const [w, z] of x.zones) for (const y of knots.get(w.id)!) {
        const u = y.zones.get(w);
        if (!u || taken.has(y) || u[0] > z[1] || u[1] < z[0]) continue;
        taken.add(y);
        all.push(y);
      }
    }
    const before = old.groups.get(k), g = before && before.knots.length === all.length && all.every(x => before.knots.includes(x)) ? before
      : groupOf(all.sort((a, b) => a.key < b.key ? -1 : 1));
    for (const x of all) { groups.set(x, g); for (const w of x.bars) stale.add(w); }
  }

  for (const id of gone) if (!bars.has(id) && results.delete(id)) changed.add(id);
  for (const w of new Set([...stale, ...[...changed].map(id => bars.get(id)).filter(x => !!x)])) {
    const from = (g: Group) => g.spans.get(w)![0]![0], own = [...new Set(knots.get(w.id)!.map(k => groups.get(k)!))].sort((a, b) => from(a) - from(b)), was = results.get(w.id);
    if (was && !changed.has(w.id) && was.src.length === own.length + 1 && was.src[0] === w && own.every(g => was.src.includes(g))) continue;
    const r = assemble(w, own, contacts.get(w.id)!);
    if (was && same(was.joined, r.joined) && same(was.issues, r.issues)) { results.set(w.id, { ...r, joined: was.joined, issues: was.issues }); changed.delete(w.id); continue; }
    results.set(w.id, r);
    changed.add(w.id);
  }
  return { state: { bars, contacts, knots, groups, results }, changed };
}

/** The strip that owns a point at a height, and its layer. */
function ownerIn(s: JointState, p: Pt, z: number): { readonly id: Id; readonly layer: number } | null {
  let plain: { id: Id; layer: number } | null = null;
  for (const w of s.bars.values()) {
    if (!present(w, z)) continue;
    locate(w.P, p[0], p[1]);
    const u = loc.s, t = loc.t;
    if (t <= w.t0 || t >= w.t1) continue;
    let joint = false;
    for (const g of new Set(s.knots.get(w.id)!.map(k => s.groups.get(k)!))) {
      if (!g.spans.get(w)!.some(x => u >= x[0] && u <= x[1])) continue;
      joint = true;
      const { acts, chains, failed } = g.slices.find(x => x.z[0] < z && x.z[1] > z)!, k = ownerOf(acts, p[0], p[1]);
      if (k >= 0 && !failed) return { id: acts[k >> 6]!.w.id, layer: k & 63 };
      if (failed && chains.has(w) && u >= 0 && u <= w.P.L) joint = false;
    }
    if (!joint && u >= 0 && u <= w.P.L) plain ??= { id: w.id, layer: w.layers.findIndex(l => t < l.t1) };
  }
  return plain;
}

const states = new WeakMap<JointMap, JointState>();
export const joint: JointApi = {
  nodes(strips) {
    const { state } = updateJoints(noJoints, strips, []), joints: JointNode[] = [];
    for (const k of new Set([...state.knots.values()].flat())) for (const n of k.slices.find(s => s.nodes.some(x => !x.free))?.nodes ?? [])
      if (!n.free) joints.push({ at: n.p, arms: n.arms.map(a => ({ id: a.w.id, s: a.sN, away: a.sg > 0 ? 'to-end' : 'to-start', passes: a.passes })) });
    const map: JointMap = { strips: new Map(strips.map(s => [s.id, s])), joints };
    states.set(map, state);
    return map;
  },
  neighbours(map, id) {
    const s = states.get(map)!, out = new Set<Id>([id]);
    for (const k of s.knots.get(id) ?? []) for (const w of s.groups.get(k)!.spans.keys()) out.add(w.id);
    return [...out];
  },
  solve(map, id) {
    const { joined, issues } = states.get(map)!.results.get(id)!;
    return { joined, issues };
  },
  ownerAt: (map, p, z) => ownerIn(states.get(map)!, p, z),
};
