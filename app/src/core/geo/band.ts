import type { BandApi, Piece, Pt, Vec } from '../../contracts';
import { cross, dist, dot, sub, wrap } from './vec';

const RAD = Math.PI / 180;

/** A piece with everything worked out once. Straight: direction (dx, dy). Arc: centre, radius, sg = 1 turning left, a0 = angle at the start. */
export interface Track {
  readonly arc: boolean;
  readonly ax: number; readonly ay: number; readonly bx: number; readonly by: number;
  /** Direction at the start and at the end. */
  readonly dx: number; readonly dy: number; readonly ex: number; readonly ey: number;
  readonly L: number;
  readonly cx: number; readonly cy: number; readonly R: number; readonly sg: number; readonly a0: number; readonly f: number;
}

export function track(p: Piece): Track {
  const [ax, ay] = p.a, [bx, by] = p.b, c = dist(p.a, p.b) || 1, ux = (bx - ax) / c, uy = (by - ay) / c;
  if (Math.abs(p.turn) < 1e-4) return { arc: false, ax, ay, bx, by, dx: ux, dy: uy, ex: ux, ey: uy, L: dist(p.a, p.b), cx: 0, cy: 0, R: 0, sg: 0, a0: 0, f: 0 };
  const f = p.turn * RAD, sg = Math.sign(f), R = c / 2 / Math.sin(Math.abs(f) / 2), k = sg * R * Math.cos(f / 2);
  const cx = (ax + bx) / 2 - uy * k, cy = (ay + by) / 2 + ux * k, a0 = Math.atan2(ay - cy, ax - cx), a1 = a0 + f;
  return {
    arc: true, ax, ay, bx, by, dx: -Math.sin(a0) * sg, dy: Math.cos(a0) * sg, ex: -Math.sin(a1) * sg, ey: Math.cos(a1) * sg,
    L: R * Math.abs(f), cx, cy, R, sg, a0, f,
  };
}

export function at(T: Track, s: number, t: number): [number, number] {
  if (T.arc && s >= 0 && s <= T.L) {
    const g = T.a0 + T.sg * s / T.R, r = T.R - T.sg * t;
    return [T.cx + r * Math.cos(g), T.cy + r * Math.sin(g)];
  }
  if (T.arc && s > T.L) { s -= T.L; return [T.bx + T.ex * s - T.ey * t, T.by + T.ey * s + T.ex * t]; }
  return [T.ax + T.dx * s - T.dy * t, T.ay + T.dy * s + T.dx * t];
}

/** Last result of locate(). One shared object: this runs hundreds of thousands of times. */
export const loc = { s: 0, t: 0 };
export function locate(T: Track, x: number, y: number): void {
  if (T.arc) {
    const vx = x - T.cx, vy = y - T.cy, s = T.sg * (wrap(Math.atan2(vy, vx) - T.a0 - T.f / 2) + T.f / 2) * T.R;
    if (s > T.L) {
      const wx = x - T.bx, wy = y - T.by;
      loc.s = T.L + Math.max(0, wx * T.ex + wy * T.ey);
      loc.t = wy * T.ex - wx * T.ey;
      return;
    }
    if (s >= 0) { loc.s = s; loc.t = T.sg * (T.R - Math.sqrt(vx * vx + vy * vy)); return; }
  }
  const wx = x - T.ax, wy = y - T.ay, s = wx * T.dx + wy * T.dy;
  loc.s = T.arc ? Math.min(0, s) : s;
  loc.t = wy * T.dx - wx * T.dy;
}
export function dirAt(T: Track, s: number): Vec {
  if (!T.arc || s <= 0) return [T.dx, T.dy];
  if (s >= T.L) return [T.ex, T.ey];
  const g = T.a0 + T.sg * s / T.R;
  return [-Math.sin(g) * T.sg, Math.cos(g) * T.sg];
}

type Carrier = { readonly line: true; readonly p: Pt; readonly d: Vec } | { readonly line: false; readonly c: Pt; readonly r: number };
function crossings(A: Carrier, B: Carrier): Pt[] {
  if (A.line && B.line) {
    const c = cross(A.d, B.d);
    if (Math.abs(c) < 1e-9) return [];
    const k = cross(sub(B.p, A.p), B.d) / c;
    return [[A.p[0] + A.d[0] * k, A.p[1] + A.d[1] * k]];
  }
  if (!A.line && B.line) return crossings(B, A);
  if (A.line && !B.line) {
    if (B.r <= 0) return [];
    const v = sub(A.p, B.c), b = dot(v, A.d), q = b * b - dot(v, v) + B.r * B.r;
    if (q < 0) return [];
    return [-b - Math.sqrt(q), -b + Math.sqrt(q)].map(k => [A.p[0] + A.d[0] * k, A.p[1] + A.d[1] * k]);
  }
  if (A.line || B.line) return [];
  const dx = B.c[0] - A.c[0], dy = B.c[1] - A.c[1], d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1e-9 || A.r <= 0 || B.r <= 0 || d > A.r + B.r || d < Math.abs(A.r - B.r)) return [];
  const x = (d * d + A.r * A.r - B.r * B.r) / 2 / d, h = Math.sqrt(Math.max(0, A.r * A.r - x * x)), ux = dx / d, uy = dy / d;
  const mx = A.c[0] + ux * x, my = A.c[1] + uy * x;
  return [[mx - uy * h, my + ux * h], [mx + uy * h, my - ux * h]];
}

/** The line at t as carriers, each with the stretch of s where it counts. */
function carriers(T: Track, t: number): readonly (readonly [Carrier, number, number])[] {
  const start: Carrier = { line: true, p: at(T, 0, t), d: [T.dx, T.dy] };
  if (!T.arc) return [[start, -Infinity, Infinity]];
  return [[start, -Infinity, 0], [{ line: false, c: [T.cx, T.cy], r: T.R - T.sg * t }, 0, T.L], [{ line: true, p: at(T, T.L, t), d: [T.ex, T.ey] }, T.L, Infinity]];
}
/** Where the line at t of P crosses the line at u of Q, straight extensions included. */
export function meetAt(P: Track, t: number, Q: Track, u: number): Pt[] {
  const out: Pt[] = [];
  for (const [A, a0, a1] of carriers(P, t)) for (const [B, b0, b1] of carriers(Q, u)) for (const p of crossings(A, B)) {
    if (P.arc) { const s = along(P, p, A, a0); if (s < a0 - .01 || s > a1 + .01) continue; }
    if (Q.arc) { const s = along(Q, p, B, b0); if (s < b0 - .01 || s > b1 + .01) continue; }
    out.push(p);
  }
  return out;
}
function along(T: Track, p: Pt, c: Carrier, from: number): number {
  if (c.line) return dot(sub(p, c.p), c.d) + (from === -Infinity ? 0 : from);
  return T.sg * (wrap(Math.atan2(p[1] - T.cy, p[0] - T.cx) - T.a0 - T.f / 2) + T.f / 2) * T.R;
}

const radius = (p: Piece) => Math.abs(p.turn) < 1e-4 ? null : dist(p.a, p.b) / 2 / Math.sin(Math.abs(p.turn) * RAD / 2);

export const band: BandApi = {
  length: p => track(p).L,
  at: (p, s, t) => at(track(p), s, t),
  st(p, q) { locate(track(p), q[0], q[1]); return [loc.s, loc.t]; },
  directionAt: (p, s) => dirAt(track(p), s),
  parallel(p, t) {
    const T = track(p);
    return T.arc && T.R - T.sg * t < 0.5 ? null : { a: at(T, 0, t), b: at(T, T.L, t), turn: p.turn };
  },
  meet(p, q, extend) {
    const P = track(p), Q = track(q), all = meetAt(P, 0, Q, 0);
    const on = (T: Track, x: Pt) => { locate(T, x[0], x[1]); return loc.s >= -.01 && loc.s <= T.L + .01; };
    return extend ? all : all.filter(x => on(P, x) && on(Q, x));
  },
  radius,
  // The bulge is on the right of a path that turns left.
  turnForRadius(a, b, r, side) {
    const c = dist(a, b);
    return r < c / 2 || r <= 0 ? null : 2 * Math.asin(Math.min(1, c / 2 / r)) / RAD * (side === 'left' ? -1 : 1);
  },
  turnThrough(a, b, q) {
    const u = sub(q, a), v = sub(b, q), turn = 2 * Math.atan2(cross(u, v), dot(u, v)) / RAD;
    return Math.abs(turn) < 1e-4 || Math.abs(turn) > 359.99 ? 0 : turn;
  },
  reverse: p => ({ a: p.b, b: p.a, turn: -p.turn + 0 }),
};
