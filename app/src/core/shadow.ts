/**
 * Pure vector sharp-edge cast shadows for plan, section, elevation, and 3D docs.
 * Zero DOM, zero Three.js, zero element names. Coordinates are in model mm.
 */
import type { Box, DrawShadow, Loop, Mm, Piece, Prism, Pt, Region, Solid, SlopePlane } from '../contracts';
import { at, track } from './geo/band';
import { areas, bunched } from './geo/areas';
import { boxOf, loopArea } from './geo/region';
import { kinds } from './slice';

export type P3 = readonly [number, number, number];

export interface ShadowReceiver {
  readonly id: number;
  readonly n: P3;
  readonly rings3: readonly (readonly P3[])[];
}

interface CasterFace {
  readonly n: P3;
  readonly ring: readonly P3[];
  readonly minU: number;
  readonly maxU: number;
  readonly minV: number;
  readonly maxV: number;
  readonly minL: number;
  readonly maxL: number;
}

const EPS = 1e-6;
const PLANE_GAP = 0.5;
const MIN_AREA = 50; // mm^2 — skip sliver polygons

const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Unit vector pointing toward the sun. from: compass degrees (0 = east, turning left). up: altitude degrees. */
export function sunDir(from: number, up: number): P3 {
  const f = (from * Math.PI) / 180;
  const u = (Math.max(1, Math.min(89, up)) * Math.PI) / 180;
  const cu = Math.cos(u);
  return [cu * Math.cos(f), cu * Math.sin(f), Math.sin(u)];
}

/** Orthonormal tangent frame (u, v) spanning the plane orthogonal to unit normal n. */
function basisOf(n: P3): { readonly u: P3; readonly v: P3 } {
  const flat = Math.hypot(n[0], n[1]);
  const u: P3 = flat > 1e-3 ? [-n[1] / flat, n[0] / flat, 0] : [1, 0, 0];
  const v: P3 = cross3(n, u);
  return { u, v };
}

function ringPts2(loop: Loop, tol = 2): Pt[] {
  const out: Pt[] = [];
  for (const piece of loop) {
    const T = track(piece);
    if (T.L < 0.01) continue;
    out.push(piece.a);
    if (!T.arc) continue;
    const n = Math.max(1, Math.ceil(Math.abs(T.f) / Math.min(Math.PI / 12, 2 * Math.acos(Math.max(0, 1 - tol / T.R)))));
    for (let i = 1; i < n; i++) out.push(at(T, (T.L * i) / n, 0));
  }
  return out;
}

const slopeHeight = (plane: SlopePlane | undefined, flat: number) => (p: Pt) =>
  plane ? plane.z + plane.rise[0] * (p[0] - plane.at[0]) + plane.rise[1] * (p[1] - plane.at[1]) : flat;

function polyArea2(pts: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function isConvex2(pts: readonly Pt[]): boolean {
  if (pts.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, c = pts[(i + 2) % pts.length]!;
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-3) continue;
    const s = cr > 0 ? 1 : -1;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return sign !== 0;
}

/** 2D convex hull (Andrew's monotone chain) returned CCW. */
function convexHull2(pts: readonly Pt[]): Pt[] {
  if (pts.length <= 2) return [...pts];
  const sorted = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower: Pt[] = [];
  for (const p of sorted) {
    while (lower.length >= 2) {
      const a = lower[lower.length - 2]!, b = lower[lower.length - 1]!;
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 1e-4) lower.pop();
      else break;
    }
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!;
    while (upper.length >= 2) {
      const a = upper[upper.length - 2]!, b = upper[upper.length - 1]!;
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 1e-4) upper.pop();
      else break;
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function makeCCW(pts: readonly Pt[]): Pt[] {
  return polyArea2(pts) < 0 ? [...pts].reverse() : [...pts];
}

/** Sutherland-Hodgman clip of subject polygon against a CCW convex clip polygon. */
function clipConvex2(subject: readonly Pt[], clipPoly: readonly Pt[]): Pt[] {
  let output = [...subject];
  for (let i = 0; i < clipPoly.length && output.length; i++) {
    const a = clipPoly[i]!, b = clipPoly[(i + 1) % clipPoly.length]!;
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!, q = input[(j + 1) % input.length]!;
      const dp = ex * (p[1] - a[1]) - ey * (p[0] - a[0]);
      const dq = ex * (q[1] - a[1]) - ey * (q[0] - a[0]);
      if (dp >= -1e-4) output.push(p);
      if ((dp >= -1e-4) !== (dq >= -1e-4)) {
        const t = dp / (dp - dq);
        output.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return output;
}

function boxOfPts(pts: readonly Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function boxesOverlap(a: Box, b: Box, pad = 0): boolean {
  return a[0] <= b[2] + pad && a[2] >= b[0] - pad && a[1] <= b[3] + pad && a[3] >= b[1] - pad;
}

function boxOfRegion(r: Region): Box {
  return boxOf(r.flat());
}

/** Normalizes any Region so outer loop is CCW (area > 0) and holes are CW (area < 0). */
function normalizeRegion(r: Region): Region {
  if (!r.length) return r;
  return r.map((loop, i) => {
    const a = loopArea(loop);
    if ((i === 0 && a < 0) || (i > 0 && a > 0)) {
      return [...loop].reverse().map(p => ({ a: p.b, b: p.a, turn: -p.turn }));
    }
    return loop;
  });
}

function regionToPts(r: Region, tol = 2): Pt[][] {
  return r.map(loop => ringPts2(loop, tol)).filter(pts => pts.length >= 3);
}

function solidFaces(s: Solid): { n: P3; ring: P3[] }[] {
  if (s.solid === 'prism') {
    const p = s as Prism;
    const top = slopeHeight(p.top, p.z[1]);
    const bot = slopeHeight(p.bottom, p.z[0]);
    const rings = p.region.map((l, i) => {
      const r = ringPts2(l, 2);
      const area = polyArea2(r);
      return (area > 0) === (i > 0) ? [...r].reverse() : r;
    }).filter(r => r.length >= 3);
    if (!rings.length) return [];
    const out: { n: P3; ring: P3[] }[] = [];
    for (const r of rings) {
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!, b = r[(i + 1) % r.length]!;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const l = Math.hypot(dx, dy);
        if (l < 0.05) continue;
        out.push({
          n: [dy / l, -dx / l, 0],
          ring: [[a[0], a[1], bot(a)], [b[0], b[1], bot(b)], [b[0], b[1], top(b)], [a[0], a[1], top(a)]],
        });
      }
    }
    // Include horizontal and sloped caps (unlike core/cut/prism.ts which omits flat caps).
    const outer = rings[0]!;
    if (rings.length === 1) {
      const tn: P3 = p.top ? norm3([-p.top.rise[0], -p.top.rise[1], 1]) : [0, 0, 1];
      const bn: P3 = p.bottom ? norm3([p.bottom.rise[0], p.bottom.rise[1], -1]) : [0, 0, -1];
      out.push({ n: tn, ring: outer.map(pt => [pt[0], pt[1], top(pt)] as P3) });
      out.push({ n: bn, ring: [...outer].reverse().map(pt => [pt[0], pt[1], bot(pt)] as P3) });
    } else {
      // Triangulate/skip holed caps via flat fallback: outer minus holes projected if needed.
      const tn: P3 = p.top ? norm3([-p.top.rise[0], -p.top.rise[1], 1]) : [0, 0, 1];
      const bn: P3 = p.bottom ? norm3([p.bottom.rise[0], p.bottom.rise[1], -1]) : [0, 0, -1];
      out.push({ n: tn, ring: outer.map(pt => [pt[0], pt[1], top(pt)] as P3) });
      out.push({ n: bn, ring: [...outer].reverse().map(pt => [pt[0], pt[1], bot(pt)] as P3) });
    }
    return out;
  }
  const flats = kinds.get(s.solid)?.faces(s) ?? [];
  return flats.flatMap(f => {
    if (!f.rings.length || f.rings[0]!.length < 3) return [];
    return [{ n: norm3(f.n), ring: f.rings[0]!.map(c => c.p) }];
  });
}

/**
 * Converts a solid into shadow-casting units: convex prisms become a single hull emitter
 * (3-6x faster, zero internal face seams); concave/holed solids fall back to sun-facing faces.
 */
interface CasterSolid {
  readonly convexPts?: readonly P3[];
  readonly faces?: readonly CasterFace[];
  readonly minU: number;
  readonly maxU: number;
  readonly minV: number;
  readonly maxV: number;
  readonly minL: number;
  readonly maxL: number;
}

/** Sizes in mm below which nothing is seen of a shadow on paper. */
const STICK = 60, DECK = 300;
/** How wide a region is, taken as a strip. */
const widthOf = (r: Region) => { const around = r.flat().reduce((n, p) => n + Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), 0); return around ? 2 * Math.abs(r.reduce((n, l) => n + loopArea(l), 0)) / around : 0; };
/** Plants draw their own shadow: thousands of leaves would take minutes. Sticks throw none. */
const casts = (s: Solid) => s.solid === 'mesh' ? !s.whole && !s.sheet : !(s.solid === 'prism' && s.z[1] - s.z[0] < STICK && widthOf(s.region) < STICK);
function buildCasters(solids: readonly Solid[], L: P3): { casters: CasterSolid[]; sU: P3; sV: P3 } {
  const { u: sU, v: sV } = basisOf(L);
  const casters: CasterSolid[] = [];
  const boundsOf = (pts: readonly P3[]) => {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, minL = Infinity, maxL = -Infinity;
    for (const p of pts) {
      const pu = dot3(p, sU), pv = dot3(p, sV), pl = dot3(p, L);
      if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
      if (pl < minL) minL = pl; if (pl > maxL) maxL = pl;
    }
    return { minU, maxU, minV, maxV, minL, maxL };
  };
  for (const s of solids) {
    if (!casts(s)) continue;
    if (s.solid === 'prism') {
      const p = s as Prism;
      if (p.region.length === 1) {
        const ring = ringPts2(p.region[0]!, 2);
        const ccw = makeCCW(ring);
        if (ccw.length >= 3 && isConvex2(ccw)) {
          const top = slopeHeight(p.top, p.z[1]);
          const bot = slopeHeight(p.bottom, p.z[0]);
          const pts: P3[] = [];
          for (const pt of ccw) {
            pts.push([pt[0], pt[1], bot(pt)]);
            pts.push([pt[0], pt[1], top(pt)]);
          }
          casters.push({ convexPts: pts, ...boundsOf(pts) });
          continue;
        }
      }
    }
    const raw = solidFaces(s);
    const keepAll = raw.length < 4;
    const faces: CasterFace[] = [];
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, minL = Infinity, maxL = -Infinity;
    for (const f of raw) {
      if (!keepAll && dot3(f.n, L) <= 1e-4) continue;
      const b = boundsOf(f.ring);
      if (b.minU < minU) minU = b.minU; if (b.maxU > maxU) maxU = b.maxU;
      if (b.minV < minV) minV = b.minV; if (b.maxV > maxV) maxV = b.maxV;
      if (b.minL < minL) minL = b.minL; if (b.maxL > maxL) maxL = b.maxL;
      faces.push({ n: f.n, ring: f.ring, ...b });
    }
    if (faces.length) casters.push({ faces, minU, maxU, minV, maxV, minL, maxL });
  }
  return { casters, sU, sV };
}

/** Projects a convex solid's points above receiver plane (p0, n) into a single CCW 2D shadow hull. */
function projectConvexHull2(
  pts: readonly P3[],
  p0: P3,
  n: P3,
  nl: number,
  L: P3,
  to2: (p: P3) => Pt,
): Pt[] {
  const half = pts.length / 2;
  const out: Pt[] = [];
  let anyAbove = false;
  for (let i = 0; i < half; i++) {
    const b = pts[i * 2]!;
    const t = pts[i * 2 + 1]!;
    const db = dot3(sub3(b, p0), n);
    const dt = dot3(sub3(t, p0), n);
    if (db <= 0 && dt <= 0) continue;
    if (db > PLANE_GAP || dt > PLANE_GAP) anyAbove = true;
    if (db >= 0) {
      const k = db / nl;
      out.push(to2([b[0] - k * L[0], b[1] - k * L[1], b[2] - k * L[2]]));
    }
    if (dt >= 0) {
      const k = dt / nl;
      out.push(to2([t[0] - k * L[0], t[1] - k * L[1], t[2] - k * L[2]]));
    }
    if ((db >= 0) !== (dt >= 0)) {
      const s = db / (db - dt);
      out.push(to2([b[0] + (t[0] - b[0]) * s, b[1] + (t[1] - b[1]) * s, b[2] + (t[2] - b[2]) * s]));
    }
  }
  if (!anyAbove || out.length < 3) return [];
  return convexHull2(out);
}

/** Clip 3D ring to the half-space dot(p - p0, n) >= gap. */
function clipFrontHalf(ring: readonly P3[], p0: P3, n: P3, gap = PLANE_GAP): P3[] {
  const ds = ring.map(p => dot3(sub3(p, p0), n) - gap);
  if (ds.every(d => d >= 0)) return [...ring];
  if (ds.every(d => d < 0)) return [];
  const out: P3[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const da = ds[i]!, db = ds[(i + 1) % ring.length]!;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out.length >= 3 ? out : [];
}

/**
 * Computes united, clipped 3D cast-shadow polygons for each lit receiver face.
 * Dark faces (dot(n, L) <= 0.05) receive ZERO shadow polygons.
 */
export function faceShadows(
  solids: readonly Solid[],
  receivers: readonly ShadowReceiver[],
  shadow: DrawShadow,
): Map<number, readonly (readonly (readonly P3[])[])[]> {
  const out = new Map<number, readonly (readonly (readonly P3[])[])[]>();
  if (!shadow.on || shadow.strength <= 0 || !solids.length || !receivers.length) return out;
  const L = sunDir(shadow.from, shadow.up);
  const { casters, sU, sV } = buildCasters(solids, L);
  if (!casters.length) return out;
  // Seen from the sun, only what lies in front of a face can shade it.
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const c of casters) { u0 = Math.min(u0, c.minU); v0 = Math.min(v0, c.minV); u1 = Math.max(u1, c.maxU); v1 = Math.max(v1, c.maxV); }
  const cell = Math.max(500, Math.max(u1 - u0, v1 - v0) / 64), wide = Math.floor((u1 - u0) / cell) + 1, grid = new Map<number, number[]>(), seen = new Int32Array(casters.length);
  const over = (a: number, b: number, c: number, d: number, fn: (key: number) => void) => {
    const x1 = Math.min(wide - 1, Math.floor((b - u0) / cell)), y1 = Math.floor((Math.min(d, v1) - v0) / cell);
    for (let x = Math.max(0, Math.floor((a - u0) / cell)); x <= x1; x++) for (let y = Math.max(0, Math.floor((c - v0) / cell)); y <= y1; y++) fn(y * wide + x);
  };
  casters.forEach((c, i) => over(c.minU, c.maxU, c.minV, c.maxV, k => { const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }));
  let turn = 0;

  for (const recv of receivers) {
    const rn = norm3(recv.n);
    const nl = dot3(rn, L);
    // Dark faces turned away from the sun are already in self-shadow: never paint a second shadow.
    if (nl <= 0.05 || !recv.rings3.length || recv.rings3[0]!.length < 3) continue;
    const p0 = recv.rings3[0]![0]!;

    // Sun-space bounds of receiver for fast rejection.
    let rMinU = Infinity, rMaxU = -Infinity, rMinV = Infinity, rMaxV = -Infinity, rMinL = Infinity;
    for (const rg of recv.rings3) {
      for (const p of rg) {
        const pu = dot3(p, sU), pv = dot3(p, sV), pl = dot3(p, L);
        if (pu < rMinU) rMinU = pu; if (pu > rMaxU) rMaxU = pu;
        if (pv < rMinV) rMinV = pv; if (pv > rMaxV) rMaxV = pv;
        if (pl < rMinL) rMinL = pl;
      }
    }

    const { u: ru, v: rv } = basisOf(rn);
    const w0 = dot3(p0, rn);
    const to2 = (p: P3): Pt => [dot3(p, ru), dot3(p, rv)];
    const to3 = (q: Pt): P3 => [
      ru[0] * q[0] + rv[0] * q[1] + rn[0] * w0,
      ru[1] * q[0] + rv[1] * q[1] + rn[1] * w0,
      ru[2] * q[0] + rv[2] * q[1] + rn[2] * w0,
    ];

    const recvRings2 = recv.rings3.map(rg => rg.map(to2));
    const outer2 = makeCCW(recvRings2[0]!);
    // On a face this narrow no shadow can be told from an edge.
    if (polyArea2(outer2) * 2 < STICK / 2 * outer2.reduce((n, a, i) => { const b = outer2[(i + 1) % outer2.length]!; return n + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0)) continue;
    const simpleConvex = recvRings2.length === 1 && isConvex2(outer2);
    const recvBox = boxOfPts(outer2);

    const pushPoly = (poly2: readonly Pt[]) => {
      if (poly2.length < 3 || !boxesOverlap(boxOfPts(poly2), recvBox, 0.1)) return;
      const poly = makeCCW(poly2), kept = simpleConvex ? clipConvex2(poly, outer2) : poly;
      if (kept.length > 2 && polyArea2(kept) >= MIN_AREA) projected.push(kept);
    };

    const projected: Pt[][] = [];
    const near: number[] = [];
    turn++;
    over(rMinU - 1, rMaxU + 1, rMinV - 1, rMaxV + 1, k => { for (const i of grid.get(k) ?? []) if (seen[i] !== turn) { seen[i] = turn; near.push(i); } });
    for (const i of near) {
      const c = casters[i]!;
      if (c.maxU < rMinU - 1 || c.minU > rMaxU + 1 || c.maxV < rMinV - 1 || c.minV > rMaxV + 1 || c.maxL <= rMinL + PLANE_GAP) continue;
      if (c.convexPts) {
        pushPoly(projectConvexHull2(c.convexPts, p0, rn, nl, L, to2));
      } else if (c.faces) {
        for (const f of c.faces) {
          if (f.maxU < rMinU - 1 || f.minU > rMaxU + 1 || f.maxV < rMinV - 1 || f.minV > rMaxV + 1 || f.maxL <= rMinL + PLANE_GAP) continue;
          const front = clipFrontHalf(f.ring, p0, rn, PLANE_GAP);
          if (!front.length) continue;
          pushPoly(front.map(p => {
            const t = dot3(sub3(p, p0), rn) / nl;
            return to2([p[0] - t * L[0], p[1] - t * L[1], p[2] - t * L[2]]);
          }));
        }
      }
    }

    if (!projected.length) continue;
    const united = simpleConvex ? areas([bunched(projected)], ([n]) => n! > 0)
      : areas([bunched(projected), recvRings2.map((r, i) => (polyArea2(r) > 0) === (i > 0) ? [...r].reverse() : r)], ([n, on]) => n! > 0 && on! > 0);
    if (!united.length) continue;
    const rings3Out = united.map(reg => regionToPts(reg, 2).map(pts => pts.map(to3)));
    if (rings3Out.length) out.set(recv.id, rings3Out);
  }
  return out;
}

/**
 * Computes sharp vector cast shadows in plan, broken cleanly across floor steps.
 * Receivers are upward-facing slab/floor/roof surfaces sorted HIGH-to-LOW plus the ground plane.
 * Room regions are subtracted unless shadow.insideRooms is true.
 */
export function planShadows(
  solids: readonly Solid[],
  groundZ: Mm,
  shadow: DrawShadow,
  roomRegions?: readonly Region[],
): readonly Region[] {
  if (!shadow.on || shadow.strength <= 0 || !solids.length) return [];
  const L = sunDir(shadow.from, shadow.up);
  if (L[2] <= 0.01) return [];

  // Collect horizontal upward-facing surfaces above groundZ as receivers.
  interface HorizRecv { readonly z: Mm; readonly region: Region; readonly box: Box }
  const horiz: HorizRecv[] = [];
  for (const s of solids) {
    if (s.solid !== 'prism') continue;
    const p = s as Prism;
    // Skip steeply sloped tops (roofs still cast shadows as casters; only horizontal decks receive plan steps cleanly).
    if (p.top && (Math.abs(p.top.rise[0]) > 1e-3 || Math.abs(p.top.rise[1]) > 1e-3)) continue;
    const zTop = p.top ? p.top.z : p.z[1];
    if (zTop <= groundZ + 1 || widthOf(p.region) < DECK / 2) continue;
    const reg = normalizeRegion(p.region);
    horiz.push({ z: zTop, region: reg, box: boxOfRegion(reg) });
  }
  // High-to-low so higher decks claim their footprint first and lower decks/ground get exact step breaks.
  horiz.sort((a, b) => b.z - a.z);

  const { casters } = buildCasters(solids, L);
  if (!casters.length) return [];

  // Pre-build caster shadow projections onto horizontal plane z.
  const castOntoZ = (z: Mm): { poly: Pt[]; box: Box }[] => {
    const out: { poly: Pt[]; box: Box }[] = [];
    const p0: P3 = [0, 0, z];
    const n: P3 = [0, 0, 1];
    const to2 = (pt: P3): Pt => [pt[0], pt[1]];
    for (const c of casters) {
      if (c.convexPts) {
        const hull = projectConvexHull2(c.convexPts, p0, n, L[2], L, to2);
        if (hull.length >= 3 && Math.abs(polyArea2(hull)) >= MIN_AREA) out.push({ poly: hull, box: boxOfPts(hull) });
      } else if (c.faces) {
        for (const f of c.faces) {
          const front = clipFrontHalf(f.ring, p0, n, PLANE_GAP);
          if (!front.length) continue;
          const pts: Pt[] = front.map(pt => {
            const t = (pt[2] - z) / L[2];
            return [pt[0] - t * L[0], pt[1] - t * L[1]];
          });
          if (Math.abs(polyArea2(pts)) < MIN_AREA) continue;
          const ccw = makeCCW(pts);
          out.push({ poly: ccw, box: boxOfPts(ccw) });
        }
      }
    }
    return out;
  };

  const lit = (rings: readonly Region[]) => rings.flatMap(r => regionToPts(r)), touching = <T extends { readonly box: Box }>(list: readonly T[], b: Box) => list.filter(x => boxesOverlap(x.box, b, 0.1));
  const dark = shadow.insideRooms ? [] : (roomRegions ?? []).map(r => { const region = normalizeRegion(r); return { region, box: boxOfRegion(region) }; });
  const out: Region[] = [], done: HorizRecv[] = [];
  // From the highest floor down: what a higher one covers isn't seen on a lower one.
  for (let i = 0; i < horiz.length;) {
    const z = horiz[i]!.z, level: HorizRecv[] = [];
    while (i < horiz.length && z - horiz[i]!.z < 1) level.push(horiz[i++]!);
    const b = level.reduce<Box>((m, h) => [Math.min(m[0], h.box[0]), Math.min(m[1], h.box[1]), Math.max(m[2], h.box[2]), Math.max(m[3], h.box[3])], level[0]!.box);
    const casts = touching(castOntoZ(z), b).map(c => c.poly);
    if (casts.length) out.push(...areas([bunched(casts), lit(level.map(h => h.region)), lit(touching(done, b).map(h => h.region)), lit(touching(dark, b).map(h => h.region))], ([n, on, above, room]) => n! > 0 && on! > 0 && above! <= 0 && room! <= 0));
    done.push(...level);
  }
  const casts = castOntoZ(groundZ).map(c => c.poly);
  if (casts.length) out.push(...areas([bunched(casts), lit(done.map(h => h.region)), lit(dark.map(h => h.region))], ([n, above, room]) => n! > 0 && above! <= 0 && room! <= 0));
  return out.filter(r => loopArea(r[0]!) >= MIN_AREA);
}
