/** Where strips meet, and the corners between their arms. The rules are in architecture.md, section 15. */
import type { Box, Id, JointTolerances, Pt, Strip, StripLayer, Vec } from '../../contracts';
import { type Track, at, dirAt, loc, locate, meetAt, track } from '../geo/band';
import { boxOf, boxesTouch, growBox } from '../geo/region';
import { TAU, cross, dist, dot, sub, unit } from '../geo/vec';

export const TOL: JointTolerances = { meet: 1, weld: 0.05, probe: 0.02, straight: 1, overlap: 1, sharp: 15, farMeet: 1.5 };
const RAD = Math.PI / 180, PARALLEL = Math.sin(TOL.overlap * RAD);

/** A strip with everything the solver needs worked out once. Pairs are [right, left]. */
export interface Bar {
  readonly id: Id;
  readonly num: number;
  readonly strip: Strip;
  readonly P: Track;
  readonly layers: readonly StripLayer[];
  /** Layer lines from right to left, one more than there are layers. */
  readonly ts: readonly number[];
  readonly t0: number; readonly t1: number; readonly T: number;
  /** First and last core layer. */
  readonly c0: number; readonly c1: number;
  /** Distance to the core line and to the face on each side. */
  readonly h: readonly [number, number]; readonly H: readonly [number, number];
  /** Finish thickness on each side. */
  readonly fin: readonly [number, number];
  /** Finish materials from the core outwards, and core materials from that side inwards. */
  readonly skins: readonly [string, string]; readonly cores: readonly [string, string];
  readonly box: Box;
}
export type Sign = 1 | -1;
export const I = (g: number): 0 | 1 => g > 0 ? 1 : 0;

export function barOf(strip: Strip): Bar {
  const L = strip.layers, P = track(strip.axis), n = L.length, t0 = L[0]!.t0, t1 = L[n - 1]!.t1;
  let c0 = L.findIndex(l => l.core), c1 = L.findLastIndex(l => l.core);
  if (c0 < 0) { c0 = 0; c1 = n - 1; }
  const mats = L.map(l => l.mat), core = mats.slice(c0, c1 + 1);
  const h = [-L[c0]!.t0, L[c1]!.t1] as const, H = [-t0, t1] as const;
  const line = (t: number) => ({ a: at(P, 0, t), b: at(P, P.L, t), turn: strip.axis.turn });
  return {
    id: strip.id, num: Number(/\d+$/.exec(strip.id)?.[0] ?? 0), strip, P, layers: L, ts: [t0, ...L.map(l => l.t1)], t0, t1, T: t1 - t0, c0, c1,
    h, H, fin: [H[0] - h[0], H[1] - h[1]],
    skins: [mats.slice(0, c0).reverse().join(), mats.slice(c1 + 1).join()], cores: [core.join(), [...core].reverse().join()],
    box: growBox(boxOf([line(t0), line(t1)]), t1 - t0 + TOL.meet),
  };
}
/** The one with the lower number goes first, so nothing depends on the order in the file. */
export const before = (a: Bar, b: Bar): boolean => a.num !== b.num ? a.num < b.num : a.id < b.id;

export type End = 0 | 1;
export const tip = (w: Bar, e: End): Pt => e ? [w.P.bx, w.P.by] : [w.P.ax, w.P.ay];
const inward = (w: Bar, e: End): Vec => e ? [-w.P.ex, -w.P.ey] : [w.P.dx, w.P.dy];

/**
 * What two strips have to do with each other.
 * 'ends': end ea of a and end eb of b share a joint. 'lands': end ea of a lands on b at sb. 'crosses': at p. 'overlap': on top of each other.
 */
export type Contact =
  | { readonly k: 'ends'; readonly a: Bar; readonly ea: End; readonly b: Bar; readonly eb: End }
  | { readonly k: 'lands'; readonly a: Bar; readonly ea: End; readonly b: Bar; readonly sb: number }
  | { readonly k: 'crosses'; readonly a: Bar; readonly sa: number; readonly b: Bar; readonly sb: number; readonly p: Pt }
  | { readonly k: 'overlap'; readonly a: Bar; readonly b: Bar };

export function contactsOf(v: Bar, w: Bar): Contact[] {
  if (!boxesTouch(v.box, w.box) || Math.min(v.strip.z[1], w.strip.z[1]) - Math.max(v.strip.z[0], w.strip.z[0]) < 0.5) return [];
  const [a, b] = before(v, w) ? [v, w] : [w, v], out: Contact[] = [];
  for (const [x, y] of [[a, b], [b, a]] as const) for (const e of [0, 1] as const) {
    if (x.strip.ends[e].apart) continue;
    const c = landing(x, e, y);
    // Two ends at one point find each other twice.
    if (c && !out.some(o => o.k === c.k && (c.k === 'overlap' || (c.k === 'ends' && o.k === 'ends' && o.a === c.b && o.ea === c.eb && o.eb === c.ea)))) out.push(c);
  }
  const met = out.length > 0;
  for (const p of meetAt(a.P, (a.t0 + a.t1) / 2, b.P, (b.t0 + b.t1) / 2)) {
    locate(a.P, p[0], p[1]);
    const sa = loc.s;
    locate(b.P, p[0], p[1]);
    const sb = loc.s;
    if (sa < 0 || sb < 0 || sa > a.P.L || sb > b.P.L) continue;
    if (Math.abs(cross(dirAt(a.P, sa), dirAt(b.P, sb))) < PARALLEL) { if (!met) out.push({ k: 'overlap', a, b }); }
    else out.push({ k: 'crosses', a, sa, b, sb, p });
  }
  return out;
}

function landing(a: Bar, ea: End, b: Bar): Contact | null {
  const p = tip(a, ea), da = inward(a, ea), ends = b.strip.ends;
  // An end that is left apart isn't there for the others that meet at the same point either.
  if (([0, 1] as const).some(eb => ends[eb].apart && dist(tip(b, eb), p) <= TOL.meet)) return null;
  for (const eb of [1, 0] as const) {
    if (dist(tip(b, eb), p) > TOL.meet) continue;
    const db = inward(b, eb);
    return Math.abs(Math.atan2(cross(da, db), dot(da, db))) < TOL.overlap * RAD ? { k: 'overlap', a, b } : { k: 'ends', a, ea, b, eb };
  }
  locate(b.P, p[0], p[1]);
  const { s, t } = loc, L = b.P.L;
  if (t < b.t0 - TOL.meet || t > b.t1 + TOL.meet || s < -TOL.meet || s > L + TOL.meet) return null;
  const on = Math.abs(t) <= TOL.meet;
  if (Math.abs(cross(dirAt(b.P, s), da)) < PARALLEL) {
    for (const eb of [1, 0] as const) if (on && !ends[eb].apart && (eb ? L - s : s) <= TOL.meet && dot(inward(b, eb), da) < 0) return { k: 'ends', a, ea, b, eb };
    return { k: 'overlap', a, b };
  }
  // Only a reference line that ends on the other one joins. Bodies that merely touch stay apart.
  if (!on) return null;
  // b's own end lies completely under the width of a: a corner, not a T.
  for (const eb of [1, 0] as const) {
    if (ends[eb].apart || (eb ? L - s : s) > 4 * (a.T + b.T)) continue;
    const under = [b.t0, b.t1].every(u => { const q = at(b.P, eb ? L : 0, u); locate(a.P, q[0], q[1]); return loc.t >= a.t0 - TOL.meet && loc.t <= a.t1 + TOL.meet; });
    if (under) return { k: 'ends', a, ea, b, eb };
  }
  return { k: 'lands', a, ea, b, sb: Math.min(L, Math.max(0, s)) };
}

export interface Arm {
  readonly w: Bar;
  /** 1 = the strip runs away from the joint toward its end. */
  readonly sg: Sign;
  readonly sN: number;
  readonly e: End;
  readonly passes: boolean;
  /** Direction away from the joint. */
  readonly d: Vec;
  readonly g: number;
  /** Beyond this distance no other ending arm may enter. */
  body: number;
  /** Half planes this arm stays in: point, direction. */
  readonly butts: { readonly p: Pt; readonly u: Vec }[];
  /** Corner on its left (turning on from it) and on its right. */
  wl?: Wedge; wr?: Wedge;
  /** Two ends in one line with the same core count as passing. */
  virt: boolean;
  /** How far the joint reaches into the strip, and past its end. */
  pos: number; neg: number;
}
/** The corner between arm a and the next arm b, turning left. ga, gb: the side of each strip that faces it. */
export interface Wedge {
  readonly a: Arm; readonly b: Arm;
  readonly th: number;
  readonly ga: Sign; readonly gb: Sign;
  /** Core line and face of each, times its side. */
  readonly ha: number; readonly Ha: number; readonly hb: number; readonly Hb: number;
  readonly Q: Pt | null; readonly F: Pt | null;
  readonly kind: 'same' | 'step' | 'in' | 'out';
  readonly cap: { readonly u: Vec; readonly c: number } | null;
  /** Straight corners: butt point, direction toward a, and which core sticks out. */
  p: Pt; u: Vec; ret: 'a' | 'b' | null; flush: boolean;
}
export interface Node {
  readonly p: Pt;
  readonly free: boolean;
  readonly arms: readonly Arm[];
  readonly ending: readonly Arm[];
  readonly wedges: readonly Wedge[];
  readonly butt: boolean;
  readonly mitres: Map<number, readonly [Pt, Pt] | null>;
}

export const so = (a: Arm, s: number): number => a.sg * (s - a.sN);
const soAt = (a: Arm, p: Pt): number => { locate(a.w.P, p[0], p[1]); return so(a, loc.s); };
const nearest = (ps: readonly Pt[], n: Pt): Pt | null => ps.length ? ps.reduce((a, b) => dist(a, n) <= dist(b, n) ? a : b) : null;

export function armOf(w: Bar, sg: Sign, sN: number, passes: boolean): Arm {
  const v = dirAt(w.P, sN), d: Vec = [v[0] * sg, v[1] * sg];
  return { w, sg, sN, e: sg > 0 ? 0 : 1, passes, d, g: Math.atan2(d[1], d[0]), body: 0, butts: [], virt: false, pos: 0, neg: 0 };
}
export const endArm = (w: Bar, e: End): Arm => armOf(w, e ? -1 : 1, e ? w.P.L : 0, false);

export function nodeOf(p: Pt, list: readonly Arm[]): Node {
  const mitres = new Map<number, readonly [Pt, Pt] | null>();
  if (list.length === 1) {
    const a = list[0]!;
    a.pos = Math.max(...a.w.fin) + 5;
    a.neg = 5;
    return { p, free: true, arms: list, ending: list, wedges: [], butt: false, mitres };
  }
  const arms = [...list].sort((a, b) => a.g - b.g || (before(a.w, b.w) ? -1 : 1)), m = arms.length, ending = arms.filter(a => !a.passes);
  const wedges = arms.map((a, i) => {
    const b = arms[(i + 1) % m]!;
    let th = b.g - a.g + (i === m - 1 ? TAU : 0);
    if (th <= 0) th += TAU;
    const w = wedgeOf(a, b, th, p);
    a.wl = w;
    b.wr = w;
    return w;
  });
  let at0 = p, butt = false;
  if (m === 2 && ending.length === 2 && wedges.some(w => w.kind === 'step')) {
    butt = true;
    at0 = wedges.find(w => w.kind !== 'step')?.Q ?? p;
  }
  for (const w of wedges) {
    const { a, b } = w;
    if (w.kind === 'step') {
      w.p = at0;
      w.u = unit(sub(a.d, b.d));
      a.butts.push({ p: w.p, u: w.u });
      b.butts.push({ p: w.p, u: [-w.u[0], -w.u[1]] });
      const k = at(b.w.P, b.sN, w.gb * w.hb);
      locate(a.w.P, k[0], k[1]);
      const out = w.ha - w.ga * loc.t;
      w.ret = out > 0.5 ? 'a' : out < -0.5 ? 'b' : null;
      w.flush = Math.abs(out) <= 0.5;
    } else if (w.kind !== 'same') {
      for (const x of [a, b]) for (const q of [w.Q!, w.F!]) x.body = Math.max(x.body, Math.min(soAt(x, q), x.w.P.L + x.w.T));
    }
  }
  for (const { kind, flush, a, b, ga, gb } of wedges) {
    if (kind !== 'step' || !flush || a.w.c0 !== a.w.c1 || b.w.c0 !== b.w.c1 || a.w.layers[a.w.c0]!.mat !== b.w.layers[b.w.c0]!.mat) continue;
    const k = at(b.w.P, b.sN, -gb * b.w.h[I(-gb)]);
    locate(a.w.P, k[0], k[1]);
    if (Math.abs(a.w.h[I(-ga)] + ga * loc.t) < 0.5) a.virt = b.virt = true;
  }
  const node: Node = { p, free: false, arms, ending, wedges, butt, mitres };
  reach(node);
  return node;
}

function wedgeOf(a: Arm, b: Arm, th: number, p: Pt): Wedge {
  const ga = a.sg, gb = -b.sg as Sign, ha = a.w.h[I(ga)], Ha = a.w.H[I(ga)], hb = b.w.h[I(gb)], Hb = b.w.H[I(gb)];
  const base = { a, b, th, ga, gb, ha, Ha, hb, Hb, p, u: [0, 0] as Vec, ret: null, flush: false };
  if (a.w === b.w && a.passes) return { ...base, Q: null, F: null, kind: 'same', cap: null };
  const Q = nearest(meetAt(a.w.P, ga * ha, b.w.P, gb * hb), p), F = nearest(meetAt(a.w.P, ga * Ha, b.w.P, gb * Hb), p);
  const limit = TOL.farMeet * Math.max(a.w.T, b.w.T), far = (q: Pt | null) => !q || dist(q, p) > limit;
  const kind = !Q || !F || Math.abs(th - Math.PI) < TOL.straight * RAD || (th > Math.PI / 2 && th < 1.5 * Math.PI && (far(Q) || far(F))) ? 'step'
    : th < Math.PI ? 'in' : 'out';
  let cap: Wedge['cap'] = null;
  if (kind === 'out' && th > TAU - TOL.sharp * RAD) {
    const u = unit([-a.d[0] - b.d[0], -a.d[1] - b.d[1]]);
    cap = { u, c: dot(F!, u) - (a.w.T + b.w.T) / 4 / Math.tan((TAU - th) / 2) };
  }
  return { ...base, Q, F, kind, cap };
}

/** How far this joint changes each arm. Between two joints a strip is plain, and is never calculated again. */
function reach(n: Node): void {
  const widest = Math.max(...n.arms.map(a => a.w.T)), step = n.wedges.some(w => w.kind === 'step');
  for (const a of n.arms) {
    a.pos = a.body;
    if (!a.passes && step) a.neg = 2 * widest;
    for (const w of n.wedges) {
      if (w.kind === 'step' && (w.a === a || w.b === a)) for (const t of [a.w.t0, a.w.t1]) {
        const o = at(a.w.P, a.sN, t), k = dot(sub(w.p, o), w.u) / (dot(a.d, w.u) || 1);
        a.pos = Math.max(a.pos, Math.abs(k) + Math.max(...a.w.fin) + (a.w.P.arc ? a.w.T : 0));
        a.neg = Math.max(a.neg, Math.abs(k));
      }
      if (w.cap && (w.a === a || w.b === a)) a.pos = Math.max(a.pos, a.body + Math.max(...a.w.fin) + a.w.T);
      if (!a.passes && w.kind !== 'step') for (const q of [w.Q, w.F]) if (q) a.neg = Math.max(a.neg, -soAt(a, q));
    }
  }
  // Everywhere the faces of two strips cross.
  for (let i = 0; i < n.arms.length; i++) for (let j = i + 1; j < n.arms.length; j++) {
    const a = n.arms[i]!, b = n.arms[j]!;
    const sin = Math.abs(cross(a.d, b.d)), size = (w: Bar) => Math.max(Math.abs(w.t0), Math.abs(w.t1));
    if (a.w === b.w || sin < PARALLEL) continue;
    // Two ending arms never go past each other's body start, so their far crossings don't count.
    const most = a.passes || a.virt || b.passes || b.virt ? Infinity : 2 * widest;
    for (const t of [a.w.t0, a.w.t1]) for (const u of [b.w.t0, b.w.t1]) {
      const k = nearest(meetAt(a.w.P, t, b.w.P, u), n.p);
      // Two arcs may only meet again far away.
      const q = k && dist(k, n.p) < 3 * (size(a.w) + size(b.w)) / sin ? k : null;
      for (const x of [a, b]) {
        const o = q ? soAt(x, q) : 2 * widest;
        x.pos = Math.max(x.pos, Math.min(most, o));
        x.neg = Math.max(x.neg, Math.min(most, q ? -o : o));
      }
    }
  }
  // A stronger core runs on until the body of another arm starts.
  for (const a of n.ending) for (const c of n.ending) if (a !== c) for (const t of [c.w.t0, c.w.t1]) a.neg = Math.max(a.neg, -soAt(a, at(c.w.P, c.sN + c.sg * c.body, t)));
  // Nearly parallel strips cross very far away; no joint needs more than the strip itself.
  for (const a of n.arms) { a.pos = Math.min(a.pos, a.w.P.L + widest) + 5; a.neg = Math.min(a.neg, 40 * widest) + 5; }
}
