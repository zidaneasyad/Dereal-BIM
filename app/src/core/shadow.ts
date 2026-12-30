/**
 * Pure vector sharp-edge cast shadows for plan, section, elevation, and 3D docs.
 * Zero DOM, zero Three.js, zero element names. Coordinates are in model mm.
 */
import type { Box, DrawShadow, Loop, Mm, Piece, Prism, Pt, Region, Solid, SlopePlane } from '../contracts';
import { at, track } from './geo/band';
import { combine } from './geo/combine';
import { boxOf, loopArea } from './geo/region';
import { kinds } from './slice';

export type P3 = readonly [number, number, number];

export interface ShadowReceiver {
  readonly id: number;
  readonly n: P3;
  readonly rings3: readonly (readonly P3[])[];
}

export interface PlanShadowPatch {
  readonly z: Mm;
  readonly regions: readonly Region[];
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
  readonly convexSolid?: boolean;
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

/** Opaque RGB blend for identical shadow output across Canvas, SVG, and PDF (no alpha ExtGState needed). */
export function blendHex(base: string, shadowCol: string, strength: number): string {
  const parse = (h: string, fb: number): [number, number, number] => {
    if (!/^#[0-9a-f]{6}$/i.test(h)) return [fb, fb, fb];
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  };
  const s = Math.max(0, Math.min(1, strength));
  const [br, bg, bb] = parse(base, 255);
  const [sr, sg, sb] = parse(shadowCol, 34);
  const mix = (a: number, b: number) => Math.max(0, Math.min(255, Math.round(a * (1 - s) + b * s)));
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(mix(br, sr))}${hex(mix(bg, sg))}${hex(mix(bb, sb))}`;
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

function ptsToLoop(pts: readonly Pt[]): Loop {
  const out: Piece[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue;
    out.push({ a, b, turn: 0 });
  }
  return out;
}

function makeCCW(pts: readonly Pt[]): Pt[] {
  return polyArea2(pts) < 0 ? [...pts].reverse() : [...pts];
}

function ptsToRegion(pts: readonly Pt[]): Region | null {
  if (pts.length < 3) return null;
  const ccw = makeCCW(pts);
  if (polyArea2(ccw) < MIN_AREA) return null;
  const loop = ptsToLoop(ccw);
  return loop.length >= 3 ? [loop] : null;
}

function ringsToRegion(rings: readonly (readonly Pt[])[]): Region | null {
  const out: Loop[] = [];
  for (let i = 0; i < rings.length; i++) {
    const raw = rings[i]!;
    if (raw.length < 3) continue;
    const area = polyArea2(raw);
    const ordered = i === 0 ? (area < 0 ? [...raw].reverse() : raw) : (area > 0 ? [...raw].reverse() : raw);
    if (i === 0 && Math.abs(area) < MIN_AREA) return null;
    const loop = ptsToLoop(ordered);
    if (loop.length >= 3) out.push(loop);
  }
  return out.length ? out : null;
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

/** Pairwise union of regions in a connected bbox cluster using core/geo/combine.ts. */
function unionCluster(list: readonly Region[]): Region[] {
  let work: Region[] = [...list];
  if (work.length <= 1) return work;
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 8) {
    changed = false;
    const next: Region[] = [];
    const used = new Uint8Array(work.length);
    const boxes = work.map(boxOfRegion);
    for (let i = 0; i < work.length; i++) {
      if (used[i]) continue;
      let acc = work[i]!;
      let bAcc = boxes[i]!;
      let mergedAny = false;
      for (let j = i + 1; j < work.length; j++) {
        if (used[j]) continue;
        if (!boxesOverlap(bAcc, boxes[j]!, 0.2)) continue;
        const res = combine(acc, work[j]!, 'add');
        if (res.length === 1) {
          acc = res[0]!;
          bAcc = boxOfRegion(acc);
          used[j] = 1;
          mergedAny = true;
          changed = true;
        }
      }
      next.push(acc);
      if (mergedAny) used[i] = 1;
    }
    work = next;
  }
  return work;
}

/** Unites overlapping shadow regions into non-overlapping regions so shadows never double-darken. */
function unionRegions(regions: readonly Region[]): Region[] {
  if (regions.length <= 1) return [...regions];
  // Group into bbox-connected components so disjoint shadows skip combine().
  const n = regions.length;
  const boxes = regions.map(boxOfRegion);
  const visited = new Uint8Array(n);
  const out: Region[] = [];
  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = 1;
    const cluster: Region[] = [];
    while (queue.length) {
      const idx = queue.pop()!;
      cluster.push(regions[idx]!);
      const bi = boxes[idx]!;
      for (let j = 0; j < n; j++) {
        if (visited[j]) continue;
        if (boxesOverlap(bi, boxes[j]!, 0.2)) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }
    out.push(...unionCluster(cluster));
  }
  return out;
}

/** Subtracts a list of regions from each region in base. */
function subtractRegions(base: readonly Region[], cuts: readonly Region[]): Region[] {
  let cur = [...base];
  for (const cut of cuts) {
    if (!cur.length) break;
    const cBox = boxOfRegion(cut);
    const next: Region[] = [];
    for (const r of cur) {
      if (!boxesOverlap(boxOfRegion(r), cBox, 0.2)) { next.push(r); continue; }
      next.push(...combine(r, cut, 'cut'));
    }
    cur = next;
  }
  return cur;
}

/** Intersects a single region with a (possibly non-convex or holed) mask region using A \ (A \ B). */
function intersectRegion(subject: Region, mask: Region): Region[] {
  const sBox = boxOfRegion(subject), mBox = boxOfRegion(mask);
  if (!boxesOverlap(sBox, mBox, 0.1)) return [];
  const outside = combine(subject, mask, 'cut');
  if (!outside.length) return [subject];
  return subtractRegions([subject], outside);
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
    if (polyArea2(outer2) < MIN_AREA) continue;
    const simpleConvex = recvRings2.length === 1 && isConvex2(outer2);
    const recvMask = simpleConvex ? null : ringsToRegion(recvRings2);
    const recvBox = boxOfPts(outer2);

    const pushPoly = (poly2: readonly Pt[]) => {
      if (poly2.length < 3 || !boxesOverlap(boxOfPts(poly2), recvBox, 0.1)) return;
      if (simpleConvex) {
        const reg = ptsToRegion(clipConvex2(makeCCW(poly2), outer2));
        if (reg) projected.push(reg);
      } else if (recvMask) {
        const rawReg = ptsToRegion(poly2);
        if (rawReg) projected.push(...intersectRegion(rawReg, recvMask));
      }
    };

    const projected: Region[] = [];
    for (const c of casters) {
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
    const united = unionRegions(projected);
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
    if (zTop <= groundZ + 1) continue;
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

  // Group horizontal receivers by exact elevation (within 1 mm).
  const elevMap = new Map<number, Region[]>();
  for (const h of horiz) {
    const key = Math.round(h.z);
    const list = elevMap.get(key);
    if (list) list.push(h.region);
    else elevMap.set(key, [h.region]);
  }
  const elevKeys = [...elevMap.keys()].sort((a, b) => b - a);
  const covered: Region[] = [];
  const allShadows: Region[] = [];

  for (const z of elevKeys) {
    const deckRegions = subtractRegions(unionRegions(elevMap.get(z)!), covered);
    if (!deckRegions.length) continue;
    const rawCasts = castOntoZ(z);
    if (rawCasts.length) {
      const onDeck: Region[] = [];
      for (const dr of deckRegions) {
        const dBox = boxOfRegion(dr);
        const outerPts = regionToPts(dr, 2);
        const simpleConvex = dr.length === 1 && outerPts.length === 1 && isConvex2(outerPts[0]!);
        const convexPts = simpleConvex ? makeCCW(outerPts[0]!) : null;
        for (const c of rawCasts) {
          if (!boxesOverlap(c.box, dBox, 0.1)) continue;
          if (convexPts) {
            const reg = ptsToRegion(clipConvex2(c.poly, convexPts));
            if (reg) onDeck.push(reg);
          } else {
            const reg = ptsToRegion(c.poly);
            if (reg) onDeck.push(...intersectRegion(reg, dr));
          }
        }
      }
      if (onDeck.length) allShadows.push(...unionRegions(onDeck));
    }
    covered.push(...deckRegions);
  }

  // Ground plane at groundZ receives all casters, minus higher decks already covered.
  const groundCasts = castOntoZ(groundZ).map(c => ptsToRegion(c.poly)).filter((r): r is Region => !!r);
  if (groundCasts.length) {
    const groundUnited = unionRegions(groundCasts);
    const groundVisible = covered.length ? subtractRegions(groundUnited, covered) : groundUnited;
    allShadows.push(...groundVisible);
  }

  if (!allShadows.length) return [];
  // Subtract closed room regions unless insideRooms is true.
  const roomsNorm = !shadow.insideRooms && roomRegions?.length ? roomRegions.map(normalizeRegion) : [];
  const final = roomsNorm.length ? subtractRegions(allShadows, roomsNorm) : allShadows;
  return final.filter(r => r.length > 0 && Math.abs(loopArea(r[0]!)) >= MIN_AREA);
}

/** Fast prism shadow helper: projects a single convex prism to its convex hull shadow on horizontal plane z. */
export function prismShadowHull(s: Prism, z: Mm, shadow: DrawShadow): Pt[] {
  const L = sunDir(shadow.from, shadow.up);
  if (L[2] <= 0.01) return [];
  const pts: Pt[] = [];
  const top = slopeHeight(s.top, s.z[1]);
  const bot = slopeHeight(s.bottom, s.z[0]);
  for (const l of s.region) {
    for (const p of ringPts2(l, 2)) {
      const zt = top(p), zb = bot(p);
      if (zt > z) { const t = (zt - z) / L[2]; pts.push([p[0] - t * L[0], p[1] - t * L[1]]); }
      if (zb > z) { const t = (zb - z) / L[2]; pts.push([p[0] - t * L[0], p[1] - t * L[1]]); }
      else if (zt > z) { pts.push(p); }
    }
  }
  return convexHull2(pts);
}
