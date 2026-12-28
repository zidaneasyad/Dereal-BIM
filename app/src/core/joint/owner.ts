/** Who owns a point: the one rule all outlines come from. Runs for every small edge, so it keeps to plain numbers and shared objects. */
import type { Pt, StripLayer } from '../../contracts';
import { type Track, loc, locate, meetAt } from '../geo/band';
import { dist, dot } from '../geo/vec';
import { type Arm, type Bar, I, type Node, type Sign, type Wedge, before, so } from './nodes';

/** One strip at one group of joints: only the arms that end there and the stretches they change. */
export interface Actor {
  readonly w: Bar;
  readonly nodes: readonly Node[];
  readonly ends: readonly { readonly n: Node; readonly a: Arm }[];
  readonly spans: readonly (readonly [from: number, to: number])[];
}

interface Claim { act: Actor; i: number; core: boolean; /** Side of a finish; 0 for core. */ g: number; s: number; t: number; l: StripLayer }
let one: Claim = {} as Claim, two: Claim = {} as Claim;

const tOf = (P: Track, x: number, y: number): number => {
  if (P.arc) { locate(P, x, y); return loc.t; }
  return (y - P.ay) * P.dx - (x - P.ax) * P.dy;
};
/** Layer at depth d under the face on side g, or -1 when that is core. */
function byDepth(w: Bar, g: Sign, d: number): number {
  const L = w.layers;
  if (g > 0) { for (let i = L.length - 1; i > w.c1; i--) if (L[i]!.t0 <= w.t1 - d) return i; }
  else for (let i = 0; i < w.c0; i++) if (L[i]!.t1 >= w.t0 + d) return i;
  return -1;
}

// Result of wedgeAt: beyond the core line, beyond the face, and the finish that wraps here.
let offCore = false, offFace = false, wrapArm: Arm | null = null, wrapDepth = 0, wrapSide: Sign = 1;
function wedgeAt(w: Wedge, x: number, y: number): void {
  const A = w.ga * tOf(w.a.w.P, x, y), B = w.gb * tOf(w.b.w.P, x, y), ca = A > w.ha, cb = B > w.hb, fa = A > w.Ha, fb = B > w.Hb;
  wrapArm = null;
  if (w.kind === 'same') { offCore = ca; offFace = fa; return; }
  if (w.kind === 'in') { offCore = ca && cb; offFace = fa && fb; return; }
  if (w.kind === 'out') {
    offCore = ca || cb;
    offFace = fa || fb;
    if (w.cap) {
      const { u, c } = w.cap, k = c - x * u[0] - y * u[1];
      if (k < 0) offFace = true;
      const beside = (x - w.Q![0]) * -u[1] + (y - w.Q![1]) * u[0], arm = beside * (w.a.d[0] * -u[1] + w.a.d[1] * u[0]) >= 0 ? w.a : w.b;
      const g = arm === w.a ? w.ga : w.gb;
      if (k < arm.w.fin[I(g)]) { offCore = true; wrapArm = arm; wrapDepth = k; wrapSide = g; }
    }
    return;
  }
  const k = (x - w.p[0]) * w.u[0] + (y - w.p[1]) * w.u[1];
  if (k >= 0) {
    offCore = ca;
    offFace = fa;
    if (w.ret === 'a' && k < w.a.w.fin[I(w.ga)] && cb) { offCore = true; wrapArm = w.a; wrapDepth = k; wrapSide = w.ga; }
  } else {
    offCore = cb;
    offFace = fb;
    if (w.ret === 'b' && -k < w.b.w.fin[I(w.gb)] && ca) { offCore = true; wrapArm = w.b; wrapDepth = -k; wrapSide = w.gb; }
  }
}

function claim(act: Actor, x: number, y: number, out: Claim): boolean {
  const w = act.w, L = w.layers;
  locate(w.P, x, y);
  const s = loc.s, t = loc.t;
  if (t <= w.t0 || t >= w.t1) return false;
  let i = 0;
  while (t >= L[i]!.t1) i++;
  for (const { n, a } of act.ends) {
    const o = so(a, s);
    if (o > a.pos) continue;
    if (o < -a.neg) return false;
    let core = i >= w.c0 && i <= w.c1;
    if (n.free) {
      if (o < 0) return false;
      const finish = w.strip.ends[a.e].finish, g: Sign = i < w.c0 ? -1 : 1;
      if (finish === 'bare' && !core && o < w.fin[I(g)]) return false;
      if (finish === 'wrap') {
        const first: Sign = w.strip.wrapFrom === 'left' ? 1 : -1, from = w.fin[I(first)] > 0 ? first : -first as Sign;
        if (o < w.fin[I(from)] && (core || g === from)) {
          const k = byDepth(w, from, o);
          i = core ? k : from > 0 ? Math.max(i, k) : Math.min(i, k);
        }
      }
      continue;
    }
    if (o < a.body) for (const c of n.ending) {
      if (c === a || c.virt || a.virt) continue;
      locate(c.w.P, x, y);
      if (so(c, loc.s) >= c.body && loc.t > c.w.t0 && loc.t < c.w.t1) return false;
    }
    const wl = a.wl!, wr = a.wr!;
    if (o > a.body + 1e-6 && !wl.cap && !wr.cap && !wl.ret && !wr.ret) continue;
    if (core) {
      for (const b of a.butts) if ((x - b.p[0]) * b.u[0] + (y - b.p[1]) * b.u[1] < 0) return false;
      for (const v of n.wedges) {
        wedgeAt(v, x, y);
        if (!offCore) continue;
        if (wrapArm !== a || offFace) return false;
        i = byDepth(w, wrapSide, wrapDepth);
        if (i < 0) return false;
        core = false;
        break;
      }
    } else {
      const g: Sign = i < w.c0 ? -1 : 1, v = g === a.sg ? wl : wr;
      if (v.kind === 'step' && ((x - v.p[0]) * v.u[0] + (y - v.p[1]) * v.u[1]) * (v.a === a ? 1 : -1) < 0) return false;
      wedgeAt(v, x, y);
      if (!offCore || offFace) return false;
      if (wrapArm) {
        if (wrapArm !== a) return false;
        const k = byDepth(w, wrapSide, wrapDepth);
        if (k < 0) return false;
        i = wrapSide > 0 ? Math.max(i, k) : Math.min(i, k);
      }
    }
  }
  out.act = act;
  out.i = i;
  out.core = i >= w.c0 && i <= w.c1;
  out.g = out.core ? 0 : i < w.c0 ? -1 : 1;
  out.s = s;
  out.t = t;
  out.l = L[i]!;
  return true;
}

/** The dividing line between two layers of one material at a corner: from the inner crossing to the outer one. */
export function mitre(n: Node, x: Bar, gx: number, ix: number, y: Bar, gy: number, iy: number): readonly [Pt, Pt] | null {
  const at = (w: Bar) => n.arms.findIndex(a => a.w === w), key = ((at(x) * 64 + ix) * 2 + I(gx)) * 8192 + (at(y) * 64 + iy) * 2 + I(gy);
  let m = n.mitres.get(key);
  if (m !== undefined) return m;
  const near = (inner: boolean) => {
    const edge = (l: StripLayer, g: number) => g > 0 === inner ? l.t0 : l.t1;
    let best: Pt | null = null;
    for (const p of meetAt(x.P, edge(x.layers[ix]!, gx), y.P, edge(y.layers[iy]!, gy))) if (!best || dist(p, n.p) < dist(best, n.p)) best = p;
    return best;
  };
  const A = near(true), B = near(false);
  n.mitres.set(key, m = A && B ? [A, B] : null);
  return m;
}
/** True when (x, y) lies on the side of the line that direction d points to. */
const onSide = (m: readonly [Pt, Pt], x: number, y: number, d: readonly [number, number]): boolean => {
  const vx = m[1][0] - m[0][0], vy = m[1][1] - m[0][1];
  return (vx * (y - m[0][1]) - vy * (x - m[0][0])) * (vx * d[1] - vy * d[0]) > 0;
};
function toward(n: Node, w: Bar, other: Bar, g: number) {
  const own = n.arms.filter(a => a.w === w);
  if (own.length === 1) return own[0]!.d;
  const o = n.arms.find(a => a.w === other)!, k = g * o.sg;
  return dot(own[0]!.d, [-o.d[1] * k, o.d[0] * k]) >= 0 ? own[0]!.d : own[1]!.d;
}
const rank = (a: Arm | null): number => !a ? 0 : a.passes ? 2 : a.virt ? 1 : 0;

function beats(p: Claim, q: Claim, x: number, y: number): boolean {
  if (p.core !== q.core) return p.core;
  const P = p.act.w, Q = q.act.w;
  let n: Node | null = null, a: Arm | null = null, b: Arm | null = null, near = Infinity;
  for (const k of p.act.nodes) {
    if (!q.act.nodes.includes(k)) continue;
    const d = (k.p[0] - x) ** 2 + (k.p[1] - y) ** 2;
    if (d < near) { near = d; n = k; }
  }
  if (n) { a = n.arms.find(k => k.w === P)!; b = n.arms.find(k => k.w === Q)!; }
  const both = !!a && !!b && !a.passes && !b.passes, order = before(P, Q), wide = Math.abs(P.T - Q.T) > 0.05 ? P.T > Q.T : null;
  if (p.core) {
    if (n) for (const k of n.ending) {
      const win = k.w.strip.ends[k.e].through;
      if (win === P.id) return true;
      if (win === Q.id) return false;
    }
    if (both && n!.arms.length === 2 && !n!.butt) {
      const w = n!.wedges.find(v => v.th >= Math.PI)!, gx = w.a === a ? w.ga : w.gb, gy = w.b === b ? w.gb : w.ga;
      const alike = P.cores[I(gx)] === Q.cores[I(gy)];
      if (alike) {
        const ip = gx > 0 ? P.c1 - p.i : p.i - P.c0, iq = gy > 0 ? Q.c1 - q.i : q.i - Q.c0;
        if (ip !== iq) return ip < iq;
      }
      if (alike || p.l.mat === q.l.mat) { const m = mitre(n!, P, -gx, p.i, Q, -gy, q.i); if (m) return onSide(m, x, y, a!.d); }
    }
    const plain = both && !a!.virt && !b!.virt;
    if (plain && n!.arms.length > 2 && p.l.mat === q.l.mat) {
      const vx = x - n!.p[0], vy = y - n!.p[1];
      return vx * a!.d[0] + vy * a!.d[1] > vx * b!.d[0] + vy * b!.d[1];
    }
    if (plain) { const ip = so(a!, p.s) >= a!.body; if (ip !== so(b!, q.s) >= b!.body) return ip; }
    if (p.l.priority !== q.l.priority) return p.l.priority > q.l.priority;
    const pass = rank(a) - rank(b);
    if (p.l.mat === q.l.mat) return pass ? pass > 0 : wide ?? order;
    return wide ?? (pass ? pass > 0 : order);
  }
  if (n) {
    const alike = P.skins[I(p.g)] === Q.skins[I(q.g)];
    if (alike || p.l.mat === q.l.mat) {
      const ip = p.g > 0 ? p.i - P.c1 : P.c0 - p.i, iq = q.g > 0 ? q.i - Q.c1 : Q.c0 - q.i;
      if (alike && ip !== iq) {
        const outer = n.wedges.some(w => w.th > Math.PI && ((w.a.w === P && w.ga === p.g && w.b.w === Q && w.gb === q.g) || (w.b.w === P && w.gb === p.g && w.a.w === Q && w.ga === q.g)));
        return outer ? ip > iq : ip < iq;
      }
      const m = mitre(n, P, p.g, p.i, Q, q.g, q.i);
      if (m) return onSide(m, x, y, toward(n, P, Q, q.g));
    }
    if (both) { const ip = so(a!, p.s) >= a!.body; if (ip !== so(b!, q.s) >= b!.body) return ip; }
  }
  if (p.l.priority !== q.l.priority) return p.l.priority > q.l.priority;
  if (wide !== null) return wide;
  const pass = rank(a) - rank(b);
  return pass ? pass > 0 : order;
}

/** Number of the actor times 64 plus the layer, or -1 when nobody owns the point. */
export function ownerOf(acts: readonly Actor[], x: number, y: number): number {
  let best = -1;
  for (let k = 0; k < acts.length; k++) {
    if (!claim(acts[k]!, x, y, two)) continue;
    if (best >= 0 && !beats(two, one, x, y)) continue;
    best = k;
    const t = one; one = two; two = t;
  }
  return best < 0 ? -1 : best * 64 + one.i;
}
