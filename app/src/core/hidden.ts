/**
 * Pure hidden-line engine for isometric and perspective views.
 * Zero three.js, zero DOM, zero element names. Coordinates come out in paper mm around the camera target.
 */
import type { Box, Id, Loop, Mesh, Mm, Orbit, Piece, Prism, Pt, SlopePlane, Solid } from '../contracts';
import { flatsOfMesh } from './geo/mesh';
import { at as bandAt, track } from './geo/band';
import { loopArea } from './geo/region';
import { surfaceAt } from './paint';
import { axes } from '../view3d/orbit';

export type P3 = readonly [number, number, number];

export interface HiddenSolid {
  readonly id: Id;
  readonly solids: readonly Solid[];
  readonly layer?: Id;
}

export interface HiddenCamera {
  readonly mode: 'iso' | '3d';
  readonly orbit: Orbit;
  readonly centre: Pt;
  readonly centreZ: Mm;
  readonly scale: number;
  readonly size: readonly [Mm, Mm];
  readonly fov?: number;
  readonly near?: Mm;
}

export type HiddenCut =
  | { readonly kind: 'z'; readonly z: Mm }
  | { readonly kind: 'plane'; readonly at: P3; readonly normal: P3 };

export interface HiddenOptions {
  /** What lies behind all of them stays. */
  readonly cut?: HiddenCut | readonly HiddenCut[];
  readonly faces?: boolean;
  /** Small scales: an element is one body, without the lines between its layers. */
  readonly solid?: boolean;
  /** Faces also say where they are in space, for patterns that lie on them. */
  readonly space?: boolean;
  /** Materials to look through, such as glass: they hide only what belongs to the same element. */
  readonly clear?: readonly Id[];
  /** Unit sun vector for tone bucketing so dark faces match shadow lit check (dot(n, sun) > 0.05). */
  readonly sun?: P3;
  readonly tol?: Mm;
}

export interface HiddenLine {
  readonly el: Id;
  readonly layer?: Id;
  readonly a: Pt;
  readonly b: Pt;
  /** step: an outline with something further away behind it. */
  readonly kind: 'silhouette' | 'step' | 'edge' | 'cut';
  readonly a3: P3;
  readonly b3: P3;
  /** Present on sampled arc edges so sheet output can fit exact smooth cubic Bezier curves. */
  readonly curved?: true;
  readonly ta?: Pt;
  readonly tb?: Pt;
}

export interface HiddenPlane {
  readonly A: number;
  readonly B: number;
  readonly C: number;
  readonly near: number;
  readonly far: number;
}

export interface HiddenFace {
  readonly el: Id;
  readonly layer?: Id;
  readonly mat: Id;
  readonly rings: readonly (readonly Pt[])[];
  readonly cut: boolean;
  readonly tone: 0 | 1 | 2;
  readonly normal: P3;
  readonly depth: number;
  readonly plane: HiddenPlane;
  readonly box: Box;
  readonly convex: boolean;
  /** Goes on in another face of the same surface. */
  readonly flush: boolean;
  readonly rings3?: readonly (readonly P3[])[];
}

export interface HiddenDrawing {
  readonly lines: readonly HiddenLine[];
  readonly faces: readonly HiddenFace[];
  readonly box: Box;
}

// ───────────── vector helpers

const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len3 = (a: P3) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a: P3): P3 => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a: P3, b: P3, t: number): P3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const SUN: P3 = norm3([0.45, -0.55, 0.7]);
const DEFAULT_TOL = 0.02;
/** One millimetre of depth. In perspective d is -1/depth, so a millimetre far away is much less than one nearby. */
const slack = (iso: boolean, d: number) => (iso ? 1 : d * d);

// ───────────── solid -> 3D faces

interface ArcInfo { readonly cx: number; readonly cy: number; readonly sg: number }
interface V3 {
  readonly p: P3;
  /** True when the edge leaving this vertex lies along a smooth curve. */
  readonly soft?: boolean;
  /** True when the edge leaving this vertex was created by the cut plane. */
  readonly cut?: boolean;
  /** True when the surface goes on over the edge leaving this vertex: only drawn where it turns out of sight. */
  readonly seam?: boolean;
  /** Arc center/direction for the edge leaving this vertex (used for smooth Bezier curve reconstruction). */
  readonly arc?: ArcInfo;
}

interface RawFace {
  readonly el: Id;
  readonly layer?: Id;
  readonly mat: Id;
  readonly n: P3;
  readonly rings: readonly (readonly V3[])[];
  readonly cut?: boolean;
  /** Between two pieces of one bent surface: never seen, but the cut needs it to close. */
  readonly inner?: true;
  /** Curved side facet: always stroke hairlines so shaded facets leave zero cracks. */
  readonly curved?: true;
  readonly fine?: true;
  /** Where the cut plane runs over this face. */
  readonly cutSegs?: readonly (readonly [P3, P3])[];
  readonly solidIdx: number;
}

function sampleLoop(loop: Loop, tol: number): { p: Pt; soft: boolean; arc?: ArcInfo }[] {
  const out: { p: Pt; soft: boolean; arc?: ArcInfo }[] = [];
  let end: readonly [number, number] | null = null;
  const first = loop[0] && track(loop[0]);
  const last = loop.length ? track(loop.at(-1)!) : null;
  if (last) end = [last.ex, last.ey];
  const prevArc0 = !!last?.arc;
  for (const piece of loop) {
    const T = piece === loop[0] ? first! : track(piece);
    if (T.L < 0.01) continue;
    const curve = T.arc || (out.length ? out.at(-1)!.soft : prevArc0);
    const arc = T.arc ? { cx: T.cx, cy: T.cy, sg: T.sg } : undefined;
    out.push({ p: piece.a, soft: !!end && curve && end[0] * T.dx + end[1] * T.dy > 0.999, ...(arc && { arc }) });
    end = [T.ex, T.ey];
    if (!T.arc) continue;
    const n = Math.max(1, Math.ceil(Math.abs(T.f) / Math.min(Math.PI / 12, 2 * Math.acos(Math.max(0, 1 - tol / T.R)))));
    for (let i = 1; i < n; i++) out.push({ p: bandAt(T, T.L * i / n, 0), soft: true, arc });
  }
  return out;
}

const planeZ = (pl: SlopePlane | undefined, flat: number) => (p: Pt) =>
  pl ? pl.z + pl.rise[0] * (p[0] - pl.at[0]) + pl.rise[1] * (p[1] - pl.at[1]) : flat;

function prismFaces(s: Prism, el: Id, layer: Id | undefined, solidIdx: number): RawFace[] {
  const top = planeZ(s.top, s.z[1]);
  const bottom = planeZ(s.bottom, s.z[0]);
  const out: RawFace[] = [];
  const rings = s.region
    .map((l, i) => {
      const r = sampleLoop(l, 2);
      const flip = (loopArea(l) > 0) === (i > 0);
      if (!flip) return r;
      return r.map((_, k) => {
        const idx = r.length - 1 - k;
        const prev = (idx - 1 + r.length) % r.length;
        const pa = r[prev]!.arc;
        return { p: r[idx]!.p, soft: r[idx]!.soft, ...(pa && { arc: { cx: pa.cx, cy: pa.cy, sg: -pa.sg } }) };
      });
    })
    .filter(r => r.length > 2);
  if (!rings.length) return out;

  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const inner = r === rings[0] && s.seams?.includes(i) && { inner: true as const }, c = r[i]!, d = r[(i + 1) % r.length]!;
      const [x, y] = c.p, [u, w] = d.p;
      const dx = u - x, dy = w - y;
      if (dx * dx + dy * dy < 1e-4) continue;
      const b0 = bottom(c.p), t0 = top(c.p), b1 = bottom(d.p), t1 = top(d.p);
      if (t0 - b0 < 0.05 && t1 - b1 < 0.05) continue;
      const n = norm3([dy, -dx, 0]);
      // Edge 0: bottom c->d (not soft, may be arc), Edge 1: upright d bottom->top (soft if d.soft),
      // Edge 2: top d->c (not soft, may be arc reversed), Edge 3: upright c top->bottom (soft if c.soft).
      const topArc = c.arc ? { cx: c.arc.cx, cy: c.arc.cy, sg: -c.arc.sg } : undefined;
      const quad: V3[] = [];
      quad.push({ p: [x, y, b0], ...(c.arc && { arc: c.arc }) });
      quad.push({ p: [u, w, b1], ...(d.soft && { soft: true }) });
      if (t1 - b1 > 0.05) quad.push({ p: [u, w, t1], ...(topArc && { arc: topArc }) });
      if (t0 - b0 > 0.05) quad.push({ p: [x, y, t0], ...(c.soft && { soft: true }) });
      const curved = (c.soft || d.soft || !!c.arc) && { curved: true as const };
      if (quad.length >= 3) out.push({ el, layer, mat: s.mat, n, rings: [quad], solidIdx, ...inner, ...curved });
    }
  }

  const cap = (pl: SlopePlane | undefined, zFn: (p: Pt) => number, up: 1 | -1): RawFace => {
    const rx = pl?.rise[0] ?? 0, ry = pl?.rise[1] ?? 0;
    const n = norm3([-rx * up, -ry * up, up]);
    return {
      el, layer, mat: s.mat, n, solidIdx,
      rings: rings.map((r, k) => {
        const len = r.length;
        const ord = up > 0 ? r : [...r].reverse();
        return ord.map((c, i): V3 => {
          const arc = up > 0 ? c.arc : (() => { const orig = r[(len - 2 - i + len) % len]!.arc; return orig ? { cx: orig.cx, cy: orig.cy, sg: -orig.sg } : undefined; })();
          return { p: [c.p[0], c.p[1], zFn(c.p)], ...(!k && s.seams?.includes(up > 0 ? i : (2 * len - 2 - i) % len) && { seam: true }), ...(arc && { arc }) };
        });
      }),
    };
  };
  out.push(cap(s.top, top, 1));
  out.push(cap(s.bottom, bottom, -1));
  return out;
}

const SOLID_BUILDERS: Record<string, (s: Solid, el: Id, layer: Id | undefined, idx: number) => RawFace[]> = {
  prism: (s, el, layer, idx) => prismFaces(s as Prism, el, layer, idx),
  mesh: (s, el, layer, idx) => flatsOfMesh(s as Mesh).map(f => ({ el, layer, mat: s.mat, n: norm3(f.n), rings: f.rings, solidIdx: idx, ...((s as Mesh).fine && { fine: true as const }) })),
};

// ───────────── 3D plane clipping & cut cap loops

const ptKey = (p: P3) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;

function clipRingByPlane(ring: readonly V3[], at: P3, normal: P3): { ring: V3[]; crossings: P3[] } {
  const n = ring.length;
  if (n < 3) return { ring: [], crossings: [] };
  const ds = ring.map(v => dot3(sub3(v.p, at), normal));
  if (ds.every(d => d >= -1e-4)) return { ring: [...ring], crossings: [] };
  if (ds.every(d => d <= 1e-4)) return { ring: [], crossings: [] };

  const out: V3[] = [];
  const crossings: P3[] = [];
  for (let i = 0; i < n; i++) {
    const v = ring[i]!, w = ring[(i + 1) % n]!;
    const a = ds[i]!, b = ds[(i + 1) % n]!;
    const aIn = a >= 0, bIn = b >= 0;
    if (aIn) out.push(v);
    if (aIn !== bIn) {
      const t = a / (a - b);
      const q = lerp3(v.p, w.p, t);
      crossings.push(q);
      if (aIn) {
        out.push({ p: q, cut: true });
      } else {
        out.push({ p: q, ...(v.soft && { soft: true }), ...(v.seam && { seam: true }) });
      }
    }
  }
  return { ring: out.length >= 3 ? out : [], crossings };
}

function chainCutLoops(segs: readonly [P3, P3][], capNormal: P3): V3[][] {
  if (!segs.length) return [];
  // Build undirected adjacency with endpoint welding
  const pts: P3[] = [];
  const keyMap = new Map<string, number>();
  const getIdx = (p: P3) => {
    const k = ptKey(p);
    const hit = keyMap.get(k);
    if (hit !== undefined) return hit;
    const i = pts.length;
    pts.push(p);
    keyMap.set(k, i);
    return i;
  };
  const adj = new Map<number, number[]>();
  const edges: [number, number][] = [];
  for (const [a, b] of segs) {
    const ia = getIdx(a), ib = getIdx(b);
    if (ia === ib) continue;
    if (edges.some(([x, y]) => (x === ia && y === ib) || (x === ib && y === ia))) continue;
    edges.push([ia, ib]);
    const la = adj.get(ia); if (la) la.push(ib); else adj.set(ia, [ib]);
    const lb = adj.get(ib); if (lb) lb.push(ia); else adj.set(ib, [ia]);
  }

  const used = new Set<string>();
  const eKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const loops: P3[][] = [];
  for (const [s0, s1] of edges) {
    if (used.has(eKey(s0, s1))) continue;
    const loop: P3[] = [pts[s0]!];
    let prev = s0, cur = s1;
    used.add(eKey(s0, s1));
    let guard = 0;
    while (cur !== s0 && guard++ < edges.length + 2) {
      loop.push(pts[cur]!);
      const next = (adj.get(cur) ?? []).find(x => x !== prev && !used.has(eKey(cur, x)));
      if (next === undefined) break;
      used.add(eKey(cur, next));
      prev = cur;
      cur = next;
    }
    if (loop.length >= 3 && cur === s0) loops.push(loop);
  }
  if (!loops.length) return [];

  // Orient loops on the cut plane using basis (u, v) where u x v = capNormal
  const ref: P3 = Math.abs(capNormal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm3(cross3(ref, capNormal));
  const v = cross3(capNormal, u);
  const signedArea = (lp: readonly P3[]) => {
    let a = 0;
    for (let i = 0; i < lp.length; i++) {
      const p = lp[i]!, q = lp[(i + 1) % lp.length]!;
      a += dot3(p, u) * dot3(q, v) - dot3(q, u) * dot3(p, v);
    }
    return a / 2;
  };
  return loops
    .filter(lp => Math.abs(signedArea(lp)) > 1)
    .map(lp => {
      const oriented = signedArea(lp) < 0 ? [...lp].reverse() : lp;
      return oriented.map(p => ({ p, cut: true }));
    });
}

function clipSolidByPlane(faces: readonly RawFace[], cut: HiddenCut, el: Id, layer: Id | undefined, solidIdx: number): RawFace[] {
  const at: P3 = cut.kind === 'z' ? [0, 0, cut.z] : cut.at;
  const normal: P3 = cut.kind === 'z' ? [0, 0, -1] : norm3(cut.normal);
  const capN: P3 = [-normal[0], -normal[1], -normal[2]];

  const out: RawFace[] = [];
  const segs: [P3, P3][] = [];
  let mat = '';
  for (const f of faces) {
    mat = f.mat;
    const rings: V3[][] = [], crossings: P3[] = [];
    for (const r of f.rings) {
      const res = clipRingByPlane(r, at, normal);
      if (res.ring.length >= 3) rings.push(res.ring);
      crossings.push(...res.crossings);
    }
    const older = (f.cutSegs ?? []).flatMap(([a, b]): [P3, P3][] => {
      const d = dot3(sub3(a, at), normal), e = dot3(sub3(b, at), normal);
      if (d < 1e-4 && e < 1e-4) return [];
      return d >= 0 && e >= 0 ? [[a, b]] : d >= 0 ? [[a, lerp3(a, b, d / (d - e))]] : [[lerp3(a, b, d / (d - e)), b]];
    });
    // Along the cut the face starts, stops, starts again: in the order of the line, over all its rings.
    const along = cross3(f.n, normal), cutSegs: [P3, P3][] = [];
    crossings.sort((a, b) => dot3(a, along) - dot3(b, along));
    for (let i = 0; i + 1 < crossings.length; i += 2) cutSegs.push([crossings[i]!, crossings[i + 1]!]);
    segs.push(...cutSegs);
    if (rings.length) out.push({ ...f, rings, cutSegs: [...older, ...cutSegs] });
  }
  if (segs.length) {
    const capLoops = chainCutLoops(segs, capN);
    if (capLoops.length) {
      // Group outer vs holes by signed area magnitude (largest first as outer; small ones inside become holes)
      const ref: P3 = Math.abs(capN[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const u = norm3(cross3(ref, capN)), v = cross3(capN, u);
      const areaOf = (lp: readonly V3[]) => {
        let a = 0;
        for (let i = 0; i < lp.length; i++) {
          const p = lp[i]!.p, q = lp[(i + 1) % lp.length]!.p;
          a += dot3(p, u) * dot3(q, v) - dot3(q, u) * dot3(p, v);
        }
        return Math.abs(a / 2);
      };
      const sorted = [...capLoops].sort((a, b) => areaOf(b) - areaOf(a));
      const inCap = (lp: readonly V3[], pt: P3) => {
        const px = dot3(pt, u), py = dot3(pt, v);
        let ins = false;
        for (let i = 0; i < lp.length; i++) {
          const a = lp[i]!.p, b = lp[(i + 1) % lp.length]!.p;
          const ax = dot3(a, u), ay = dot3(a, v), bx = dot3(b, u), by = dot3(b, v);
          if ((ay > py) !== (by > py) && px < ax + (py - ay) / (by - ay) * (bx - ax)) ins = !ins;
        }
        return ins;
      };
      const groups: V3[][][] = [];
      for (const lp of sorted) {
        const host = groups.find(g => inCap(g[0]!, lp[0]!.p));
        if (host) host.push([...lp].reverse());
        else groups.push([lp]);
      }
      for (const g of groups) {
        out.push({ el, layer, mat, n: capN, rings: g, cut: true, solidIdx });
      }
    }
  }
  return out;
}

// ───────────── projection

interface ProjV {
  readonly x: number;
  readonly y: number;
  /** Smaller d means closer to the eye. Iso: -cb (mm). Perspective: -1/depth (exact linear). */
  readonly d: number;
  readonly p3: P3;
  readonly soft?: boolean;
  readonly cut?: boolean;
}

interface ProjFace {
  readonly el: Id;
  readonly layer?: Id;
  readonly mat: Id;
  readonly n: P3;
  readonly cut: boolean;
  readonly curved?: true;
  readonly solidIdx: number;
  readonly rings: readonly (readonly ProjV[])[];
  readonly plane: HiddenPlane;
  readonly box: Box;
  readonly box3: readonly [number, number, number, number, number, number];
  readonly convex: boolean;
  readonly planeKey: string;
  readonly centroidD: number;
}

/** How far along p -> q in the model, for a place t along it on paper. In perspective the far half is shorter on paper. */
const inModel = (p: ProjV, q: ProjV, t: number, iso: boolean) => (iso ? t : (t * q.d) / ((1 - t) * p.d + t * q.d));

interface Projector {
  readonly mode: 'iso' | '3d';
  readonly r: P3;
  readonly up: P3;
  readonly back: P3;
  readonly eye: P3;
  readonly near: number;
  readonly far: number;
  readonly fScale: number;
  frontFacing(n: P3, p0: P3): boolean;
  projectPoint(p: P3): ProjV;
  clipNear(ring: readonly V3[]): V3[];
  planeOf(n: P3, p0: P3): { A: number; B: number; C: number } | null;
}

export function makeProjector(cam: HiddenCamera): Projector {
  const { r, up, back } = axes(cam.orbit);
  const C: P3 = [cam.centre[0], cam.centre[1], cam.centreZ];
  const scale = cam.scale || 100;
  if (cam.mode === 'iso') {
    return {
      mode: 'iso', r, up, back, eye: C, near: -Infinity, far: Infinity, fScale: 1 / scale,
      frontFacing: (n) => dot3(n, back) > 1e-5,
      projectPoint(p) {
        const d = sub3(p, C);
        return { x: dot3(d, r) / scale, y: dot3(d, up) / scale, d: -dot3(d, back), p3: p };
      },
      clipNear: ring => [...ring],
      planeOf(n, p0) {
        const nb = dot3(n, back);
        if (Math.abs(nb) < 1e-6) return null;
        const nr = dot3(n, r), nu = dot3(n, up);
        const k = dot3(n, sub3(p0, C));
        return { A: (nr * scale) / nb, B: (nu * scale) / nb, C: -k / nb };
      },
    };
  }
  const fovRad = ((cam.fov ?? 40) * Math.PI) / 180;
  const far = (cam.size[1] * scale) / (2 * Math.tan(fovRad / 2));
  const near = cam.near ?? Math.max(10, far / 38);
  const eye: P3 = [C[0] + far * back[0], C[1] + far * back[1], C[2] + far * back[2]];
  const fScale = far / scale;
  return {
    mode: '3d', r, up, back, eye, near, far, fScale,
    frontFacing: (n, p0) => dot3(n, sub3(eye, p0)) > 1e-3,
    projectPoint(p) {
      const rel = sub3(p, C);
      const cx = dot3(rel, r), cy = dot3(rel, up), cb = dot3(rel, back);
      const depth = Math.max(near * 0.5, far - cb);
      return { x: (cx / depth) * fScale, y: (cy / depth) * fScale, d: -1 / depth, p3: p };
    },
    clipNear(ring) {
      const n = ring.length;
      if (n < 3) return [];
      const depths = ring.map(v => far - dot3(sub3(v.p, C), back));
      if (depths.every(dp => dp >= near)) return [...ring];
      if (depths.every(dp => dp <= near)) return [];
      const out: V3[] = [];
      for (let i = 0; i < n; i++) {
        const v = ring[i]!, w = ring[(i + 1) % n]!;
        const a = depths[i]! - near, b = depths[(i + 1) % n]! - near;
        if (a >= 0) out.push(v);
        if ((a >= 0) !== (b >= 0)) {
          const t = a / (a - b);
          const q = lerp3(v.p, w.p, t);
          out.push({ p: q, ...(a < 0 && v.soft && { soft: true }), cut: false });
        }
      }
      return out.length >= 3 ? out : [];
    },
    planeOf(n, p0) {
      const m = dot3(n, sub3(p0, eye));
      if (Math.abs(m) < 1e-4) return null;
      const nr = dot3(n, r), nu = dot3(n, up), nb = dot3(n, back);
      return { A: -nr / (m * fScale), B: -nu / (m * fScale), C: nb / m };
    },
  };
}

// ───────────── 2D geometry & clipping

const boxOfProj = (rings: readonly (readonly ProjV[])[]): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const v of r) {
    if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x;
    if (v.y < y0) y0 = v.y; if (v.y > y1) y1 = v.y;
  }
  return [x0, y0, x1, y1];
};

const box3Of = (rings: readonly (readonly V3[])[]): readonly [number, number, number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const r of rings) for (const { p } of r) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2];
  }
  return [x0, y0, z0, x1, y1, z1];
};

const isConvex2 = (r: readonly { x: number; y: number }[]) => {
  if (r.length < 3) return false;
  if (r.length === 3) return true;
  let sign = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, c = r[(i + 2) % r.length]!;
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) > 1e-5) {
      const s = cr > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return true;
};

const orient2 = (r: readonly { x: number; y: number }[]) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!, q = r[(i + 1) % r.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a;
};

export function pointInFace(rings: readonly (readonly { x: number; y: number }[])[], x: number, y: number, tol = 0): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const ex = b.x - a.x, ey = b.y - a.y;
      if (tol > 0) {
        const l2 = ex * ex + ey * ey || 1;
        const k = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / l2));
        if (Math.hypot(a.x + ex * k - x, a.y + ey * k - y) < tol) return true;
      }
      if ((a.y > y) !== (b.y > y) && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
    }
  }
  return inside;
}

/**
 * Parameter intervals [t0, t1] in [0, 1] where segment p -> q lies strictly inside face AND behind its plane.
 * Works uniformly for isometric (d = -cb) and perspective (d = -1/depth).
 */
function hiddenIntervals(
  face: { rings: readonly (readonly { x: number; y: number }[])[]; plane: HiddenPlane; convex: boolean },
  px: number, py: number, pd: number,
  qx: number, qy: number, qd: number,
  tol: number,
  iso: boolean,
): readonly (readonly [number, number])[] {
  const { A, B, C } = face.plane;
  // g > 0 means segment point is behind face plane (edge.d > face.d + eps)
  const g0 = pd - (A * px + B * py + C) - slack(iso, pd);
  const g1 = qd - (A * qx + B * qy + C) - slack(iso, qd);
  if (g0 <= 0 && g1 <= 0) return [];
  let lo = 0, hi = 1;
  if (g0 <= 0) lo = g0 / (g0 - g1);
  else if (g1 <= 0) hi = g0 / (g0 - g1);
  if (lo >= hi - 1e-9) return [];

  const dx = qx - px, dy = qy - py;
  if (face.convex && face.rings.length === 1) {
    const r = face.rings[0]!;
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const ex = b.x - a.x, ey = b.y - a.y, L = Math.hypot(ex, ey);
      if (L < 1e-6) continue;
      // r is CCW in screen coords; s0 >= 0 means point is on the left (inside).
      const s0 = (ex * (py - a.y) - ey * (px - a.x)) / L + tol;
      const k = (ex * dy - ey * dx) / L;
      if (Math.abs(k) < 1e-9) {
        if (s0 < 0) return [];
        continue;
      }
      const t = -s0 / k;
      if (k > 0) { if (t > lo) lo = t; }
      else if (t < hi) hi = t;
      if (lo >= hi - 1e-9) return [];
    }
    return [[lo, hi]];
  }

  const L = Math.hypot(dx, dy) || 1;
  const ts = [lo, hi];
  for (const r of face.rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const sa = (dx * (a.y - py) - dy * (a.x - px)) / L;
      const sb = (dx * (b.y - py) - dy * (b.x - px)) / L;
      if (Math.abs(sa) < tol) ts.push(((a.x - px) * dx + (a.y - py) * dy) / (L * L));
      if (Math.abs(sb) < tol) ts.push(((b.x - px) * dx + (b.y - py) * dy) / (L * L));
      if ((sa > 0) !== (sb > 0)) {
        const s = sa / (sa - sb);
        const ix = a.x + (b.x - a.x) * s, iy = a.y + (b.y - a.y) * s;
        ts.push(((ix - px) * dx + (iy - py) * dy) / (L * L));
      }
    }
  }
  const all = ts.filter(t => t >= lo - 1e-9 && t <= hi + 1e-9).sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < all.length; i++) {
    const a = all[i]!, b = all[i + 1]!;
    if (b - a < 1e-7) continue;
    const m = (a + b) / 2;
    if (!pointInFace(face.rings, px + dx * m, py + dy * m, tol)) continue;
    const last = out.at(-1);
    if (last && a - last[1] < 1e-7) last[1] = b;
    else out.push([a, b]);
  }
  return out;
}

function subtractIntervals(gone: readonly (readonly [number, number])[]): [number, number][] {
  if (!gone.length) return [[0, 1]];
  const sorted = [...gone].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = 0;
  for (const [a, b] of sorted) {
    if (a > cur + 1e-7) out.push([cur, a]);
    if (b > cur) cur = b;
  }
  if (cur < 1 - 1e-7) out.push([cur, 1]);
  return out;
}

// ───────────── uniform 2D grid

interface Grid {
  readonly x0: number;
  readonly y0: number;
  readonly invW: number;
  readonly invH: number;
  readonly cols: number;
  readonly rows: number;
  readonly cells: number[][];
}

function buildGrid(boxes: readonly Box[]): Grid | null {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    if (b[0] < x0) x0 = b[0]; if (b[1] < y0) y0 = b[1];
    if (b[2] > x1) x1 = b[2]; if (b[3] > y1) y1 = b[3];
  }
  const w = Math.max(1e-3, x1 - x0), h = Math.max(1e-3, y1 - y0);
  const dim = Math.max(8, Math.min(48, Math.ceil(Math.sqrt(boxes.length / 3))));
  const cells: number[][] = Array.from({ length: dim * dim }, () => []);
  const invW = dim / w, invH = dim / h;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]!;
    const cx0 = Math.max(0, Math.min(dim - 1, Math.floor((b[0] - x0) * invW)));
    const cx1 = Math.max(0, Math.min(dim - 1, Math.floor((b[2] - x0) * invW)));
    const cy0 = Math.max(0, Math.min(dim - 1, Math.floor((b[1] - y0) * invH)));
    const cy1 = Math.max(0, Math.min(dim - 1, Math.floor((b[3] - y0) * invH)));
    for (let cy = cy0; cy <= cy1; cy++) {
      const row = cy * dim;
      for (let cx = cx0; cx <= cx1; cx++) cells[row + cx]!.push(i);
    }
  }
  return { x0, y0, invW, invH, cols: dim, rows: dim, cells };
}

function queryGrid(grid: Grid, box: Box, stamp: Int32Array, mark: number, out: number[]): void {
  out.length = 0;
  const cx0 = Math.max(0, Math.min(grid.cols - 1, Math.floor((box[0] - grid.x0) * grid.invW)));
  const cx1 = Math.max(0, Math.min(grid.cols - 1, Math.floor((box[2] - grid.x0) * grid.invW)));
  const cy0 = Math.max(0, Math.min(grid.rows - 1, Math.floor((box[1] - grid.y0) * grid.invH)));
  const cy1 = Math.max(0, Math.min(grid.rows - 1, Math.floor((box[3] - grid.y0) * grid.invH)));
  for (let cy = cy0; cy <= cy1; cy++) {
    const row = cy * grid.cols;
    for (let cx = cx0; cx <= cx1; cx++) {
      const cell = grid.cells[row + cx]!;
      for (let i = 0; i < cell.length; i++) {
        const idx = cell[i]!;
        if (stamp[idx] !== mark) {
          stamp[idx] = mark;
          out.push(idx);
        }
      }
    }
  }
}

// ───────────── edge extraction, intersection & deduplication

interface CandEdge {
  readonly el: Id;
  readonly layer?: Id;
  readonly mat: Id;
  readonly kind: 'silhouette' | 'edge' | 'cut';
  readonly p: ProjV;
  readonly q: ProjV;
  readonly solidIdx?: number;
  readonly planeKey?: string;
  readonly planeKey2?: string;
  readonly arc?: ArcInfo;
}

const KIND_RANK: Record<HiddenLine['kind'], number> = { edge: 1, step: 2, silhouette: 3, cut: 4 };

function boxesOverlap(a: Box, b: Box, tol = 0): boolean {
  return a[0] <= b[2] + tol && a[2] >= b[0] - tol && a[1] <= b[3] + tol && a[3] >= b[1] - tol;
}

function boxes3Overlap(
  a: readonly [number, number, number, number, number, number],
  b: readonly [number, number, number, number, number, number],
): boolean {
  return a[0] <= b[3] + 0.5 && a[3] >= b[0] - 0.5
    && a[1] <= b[4] + 0.5 && a[4] >= b[1] - 0.5
    && a[2] <= b[5] + 0.5 && a[5] >= b[2] - 0.5;
}

/** Clips a 3D line segment (p0 + t * dir) against a projected face's 2D rings in 3D space (via screen coords). */
function faceClipSeg(
  face: ProjFace,
  p: ProjV,
  q: ProjV,
): [number, number] | null {
  const px = p.x, py = p.y, qx = q.x, qy = q.y;
  const dx = qx - px, dy = qy - py;
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return null;
  const ts = [0, 1];
  for (const r of face.rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      const sa = (dx * (a.y - py) - dy * (a.x - px)) / L;
      const sb = (dx * (b.y - py) - dy * (b.x - px)) / L;
      if ((sa > 0) !== (sb > 0)) {
        const s = sa / (sa - sb);
        const ix = a.x + (b.x - a.x) * s, iy = a.y + (b.y - a.y) * s;
        ts.push(((ix - px) * dx + (iy - py) * dy) / (L * L));
      }
    }
  }
  const all = ts.filter(t => t >= 0 && t <= 1).sort((a, b) => a - b);
  let best: [number, number] | null = null;
  for (let i = 0; i + 1 < all.length; i++) {
    const a = all[i]!, b = all[i + 1]!;
    if (b - a < 1e-4) continue;
    const m = (a + b) / 2;
    if (pointInFace(face.rings, px + dx * m, py + dy * m, 0)) {
      if (!best || b - a > best[1] - best[0]) best = [a, b];
    }
  }
  return best;
}

function planeIntersectionEdge(a: ProjFace, b: ProjFace, proj: Projector): CandEdge | null {
  if (a.solidIdx === b.solidIdx) return null;
  if (Math.abs(dot3(a.n, b.n)) > 0.999) return null;
  const dir = norm3(cross3(a.n, b.n));
  if (len3(dir) < 0.01) return null;
  const pa = a.rings[0]![0]!.p3, pb = b.rings[0]![0]!.p3;
  const da = dot3(a.n, pa), db = dot3(b.n, pb);
  const nn = dot3(a.n, b.n), det = 1 - nn * nn;
  if (Math.abs(det) < 1e-5) return null;
  const c1 = (da - db * nn) / det;
  const c2 = (db - da * nn) / det;
  const o: P3 = [
    c1 * a.n[0] + c2 * b.n[0],
    c1 * a.n[1] + c2 * b.n[1],
    c1 * a.n[2] + c2 * b.n[2],
  ];
  // Compute rough t range spanning both 3D boxes
  const span = (bx: readonly [number, number, number, number, number, number]): [number, number] => {
    let t0 = Infinity, t1 = -Infinity;
    for (const x of [bx[0], bx[3]]) for (const y of [bx[1], bx[4]]) for (const z of [bx[2], bx[5]]) {
      const t = (x - o[0]) * dir[0] + (y - o[1]) * dir[1] + (z - o[2]) * dir[2];
      if (t < t0) t0 = t; if (t > t1) t1 = t;
    }
    return [t0, t1];
  };
  const sa = span(a.box3), sb = span(b.box3);
  const t0 = Math.max(sa[0], sb[0]), t1 = Math.min(sa[1], sb[1]);
  if (t1 - t0 < 1) return null;
  const p0: P3 = [o[0] + dir[0] * t0, o[1] + dir[1] * t0, o[2] + dir[2] * t0];
  const p1: P3 = [o[0] + dir[0] * t1, o[1] + dir[1] * t1, o[2] + dir[2] * t1];
  const v0 = proj.projectPoint(p0), v1 = proj.projectPoint(p1);
  const ia = faceClipSeg(a, v0, v1), ib = faceClipSeg(b, v0, v1);
  if (!ia || !ib) return null;
  const lo = Math.max(ia[0], ib[0]), hi = Math.min(ia[1], ib[1]);
  if (hi - lo < 1e-4) return null;
  const iso = proj.mode === 'iso', q0 = lerp3(p0, p1, inModel(v0, v1, lo, iso)), q1 = lerp3(p0, p1, inModel(v0, v1, hi, iso));
  return { el: a.el, layer: a.layer, mat: a.mat, kind: 'edge', p: proj.projectPoint(q0), q: proj.projectPoint(q1) };
}

/** Everywhere behind: only the outline of a face counts. */
const ANY_DEPTH: HiddenPlane = { A: 0, B: 0, C: -1e12, near: 0, far: 0 };

/** How far behind a line something may lie and still belong to what the line is drawn on. */
const NEAR = 300, ANYWHERE = 1e7;

/** Where an edge has one of these faces at both sides. Faces in one surface: a seam, nothing to draw.
 *  With `reach` only what lies no further behind than that counts: without it the edge is an outline. */
function bothSides(e: CandEdge, flush: readonly ProjFace[], by: number, iso: boolean, reach?: number): (readonly [number, number])[] {
  const { p, q } = e, L = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / L * by, ny = (q.x - p.x) / L * by;
  const box: Box = [Math.min(p.x, q.x) - by, Math.min(p.y, q.y) - by, Math.max(p.x, q.x) + by, Math.max(p.y, q.y) + by];
  const near = flush.filter(f => boxesOverlap(box, f.box));
  if (!near.length) return [];
  const back = (d: number) => reach === undefined ? 0 : iso ? d + reach : -1 / (reach - 1 / d);
  const side = (k: 1 | -1) => near.flatMap(f => hiddenIntervals(reach === undefined ? { rings: f.rings, convex: f.convex, plane: ANY_DEPTH } : f, p.x + nx * k, p.y + ny * k, back(p.d), q.x + nx * k, q.y + ny * k, back(q.d), 1e-4, iso));
  // Beside the line a slanting face ends a hair earlier than the line itself.
  const more = 4 * by / L, whole = (t: number) => t < more ? 0 : t > 1 - more ? 1 : t, left = side(1), right = left.length ? side(-1) : [];
  return left.flatMap(([a, b]) => right.flatMap(([c, d]): [number, number][] => Math.min(b, d) > Math.max(a, c) ? [[whole(Math.max(a, c)), whole(Math.min(b, d))]] : []));
}

/** How far one face lies in front of another where they overlap on paper: below 0 the first is nearer, above 0 the second. Both when they run through each other. */
function between(f: ProjFace, g: ProjFace, iso: boolean): readonly [number, number] {
  let low = 0, high = 0;
  const at = (x: number, y: number) => {
    const a = f.plane.A * x + f.plane.B * y + f.plane.C, b = g.plane.A * x + g.plane.B * y + g.plane.C, by = (a - b) / slack(iso, Math.min(Math.abs(a), Math.abs(b)) || 1);
    low = Math.min(low, by); high = Math.max(high, by);
  };
  for (const r of f.rings) for (const v of r) if (pointInFace(g.rings, v.x, v.y)) at(v.x, v.y);
  for (const r of g.rings) for (const v of r) if (pointInFace(f.rings, v.x, v.y)) at(v.x, v.y);
  for (const r of f.rings) for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, ux = b.x - a.x, uy = b.y - a.y;
    for (const q of g.rings) for (let j = 0; j < q.length; j++) {
      const c = q[j]!, d = q[(j + 1) % q.length]!, vx = d.x - c.x, vy = d.y - c.y, k = ux * vy - uy * vx;
      if (Math.abs(k) < 1e-9) continue;
      const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / k, w = ((c.x - a.x) * uy - (c.y - a.y) * ux) / k;
      if (t > 1e-6 && t < 1 - 1e-6 && w > 1e-6 && w < 1 - 1e-6) at(a.x + ux * t, a.y + uy * t);
    }
  }
  return [low, high];
}

/** The part of a face in front of another one's plane (side 1) or behind it (side -1). The far part reaches a hair over the line, so that no seam shows. */
function partOf(f: ProjFace, g: ProjFace, side: 1 | -1): ProjFace | null {
  const dA = f.plane.A - g.plane.A, dB = f.plane.B - g.plane.B;
  const A = dA * side, B = dB * side, C = (f.plane.C - g.plane.C) * side - (side < 0 ? 0.05 * Math.hypot(dA, dB) : 0);
  const rings = f.rings.map(r => {
    const out: ProjV[] = [];
    r.forEach((v, i) => {
      const w = r[(i + 1) % r.length]!, a = A * v.x + B * v.y + C, b = A * w.x + B * w.y + C, t = a / (a - b);
      if (a <= 0) out.push(v);
      if (a <= 0 !== b <= 0) out.push({ x: v.x + (w.x - v.x) * t, y: v.y + (w.y - v.y) * t, d: v.d + (w.d - v.d) * t, p3: v.p3 });
    });
    return out;
  }).filter(r => r.length > 2);
  if (!rings.length) return null;
  const xs = rings.flatMap(r => r.map(v => v.x)), ys = rings.flatMap(r => r.map(v => v.y));
  return { ...f, rings, convex: false, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

/** Back to front, so that painting them one over the other gives what is seen. The middle alone isn't enough: a long wall may be near and far at once.
 *  Where faces run through each other no order is right: the smaller one is cut in a near and a far part. */
function paintOrder(faces: readonly ProjFace[], iso: boolean): ProjFace[] {
  const size = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
  const start = [...faces].sort((a, b) => b.centroidD - a.centroidD), grid = buildGrid(start.map(f => f.box));
  if (!grid) return start;
  const stamp = new Int32Array(start.length), hits: number[] = [], pairs: [number, number, number][] = [], parts = start.map((f): ProjFace[] => [f]);
  start.forEach((f, i) => {
    queryGrid(grid, f.box, stamp, i + 1, hits);
    for (const j of hits) if (j > i && boxesOverlap(f.box, start[j]!.box, -1e-3)) {
      const [low, high] = between(f, start[j]!, iso), through = low < -1 && high > 1;
      if (through) {
        // The smaller one is cut: a wall that a whole stair runs into would fall into hundreds of pieces.
        const [c, o] = size(f.box) < size(start[j]!.box) ? [i, start[j]!] : [j, f];
        if (parts[c]!.length < 64) parts[c] = parts[c]!.flatMap(p => [partOf(p, o, -1), partOf(p, o, 1)].filter(q => q !== null));
      }
      if (low < -1 || high > 1) pairs.push([i, j, through ? 0 : low + high]);
    }
  });
  // first[k]: what has to be painted before k.
  const all: ProjFace[] = [], at = parts.map(l => l.map(f => all.push(f) - 1)), first: number[][] = all.map(() => []);
  for (const [i, j, by] of pairs) for (const a of at[i]!) for (const b of at[j]!) {
    let sign = by;
    if (at[i]!.length + at[j]!.length > 2) {
      if (!boxesOverlap(all[a]!.box, all[b]!.box, -1e-3)) continue;
      const [low, high] = between(all[a]!, all[b]!, iso);
      sign = Math.max(high, -low) <= 1 ? 0 : high + low;
    }
    if (sign < 0) first[a]!.push(b); else if (sign > 0) first[b]!.push(a);
  }
  const out: ProjFace[] = [], state = new Uint8Array(all.length);
  for (let i = 0; i < all.length; i++) {
    const todo = [i];
    while (todo.length) {
      const k = todo.at(-1)!;
      if (state[k] === 0) { state[k] = 1; for (const j of first[k]!) if (state[j] === 0) todo.push(j); } else { todo.pop(); if (state[k] === 1) { state[k] = 2; out.push(all[k]!); } }
    }
  }
  return out;
}

/** Joins collinear touching segments of same (el, kind, layer) and drops duplicates within tol (higher priority wins). */
function mergeAndDedupeLines(raw: readonly HiddenLine[], tol: number): HiddenLine[] {
  if (!raw.length) return [];
  // Bucket by angle (0..180 deg) and normal offset
  const buckets = new Map<string, HiddenLine[]>();
  const keyOf = (l: HiddenLine) => {
    let dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)) { dx = -dx; dy = -dy; }
    const ang = Math.round(Math.atan2(dy, dx) / 0.005);
    const nx = -dy, ny = dx;
    const off = Math.round((l.a[0] * nx + l.a[1] * ny) / Math.max(tol * 1.5, 0.02));
    return `${ang}|${off}`;
  };
  for (const l of raw) {
    if (Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) < tol) continue;
    const k = keyOf(l);
    const list = buckets.get(k);
    if (list) list.push(l); else buckets.set(k, [l]);
  }
  const out: HiddenLine[] = [];
  for (const list of buckets.values()) {
    // Higher priority first: cut > silhouette > edge
    const sorted = [...list].sort((a, b) => KIND_RANK[b.kind] - KIND_RANK[a.kind]);
    const kept: { line: HiddenLine; ux: number; uy: number; ox: number; oy: number; s0: number; s1: number }[] = [];
    for (const l of sorted) {
      let dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1];
      const len = Math.hypot(dx, dy);
      if (len < tol) continue;
      let ux = dx / len, uy = dy / len;
      let a = l.a, b = l.b, a3 = l.a3, b3 = l.b3;
      if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) {
        ux = -ux; uy = -uy;
        a = l.b; b = l.a; a3 = l.b3; b3 = l.a3;
      }
      const nx = -uy, ny = ux;
      // Check against already-kept collinear lines
      let remaining: [number, number][] = [[0, len]];
      for (const k of kept) {
        if (Math.abs(k.ux * ux + k.uy * uy) < 0.9999) continue;
        const perp = Math.abs((k.ox - a[0]) * nx + (k.oy - a[1]) * ny);
        if (perp > tol * 1.5) continue;
        const ks0 = (k.ox - a[0]) * ux + (k.oy - a[1]) * uy + k.s0;
        const ks1 = (k.ox - a[0]) * ux + (k.oy - a[1]) * uy + k.s1;
        const lo = Math.min(ks0, ks1), hi = Math.max(ks0, ks1);
        const next: [number, number][] = [];
        for (const [r0, r1] of remaining) {
          if (hi <= r0 + tol || lo >= r1 - tol) { next.push([r0, r1]); continue; }
          if (lo > r0 + tol) next.push([r0, lo]);
          if (hi < r1 - tol) next.push([hi, r1]);
        }
        remaining = next;
        if (!remaining.length) break;
      }
      for (const [r0, r1] of remaining) {
        if (r1 - r0 < tol) continue;
        const t0 = r0 / len, t1 = r1 / len;
        const na: Pt = [a[0] + ux * r0, a[1] + uy * r0];
        const nb: Pt = [a[0] + ux * r1, a[1] + uy * r1];
        const na3 = lerp3(a3, b3, t0), nb3 = lerp3(a3, b3, t1);
        const cInfo = l.curved ? { curved: true as const, ...(l.ta && { ta: l.ta }), ...(l.tb && { tb: l.tb }) } : undefined;
        // Merge with an existing kept segment of same el/kind/layer if endpoints touch (skip curved so exact tangents stay intact)
        const touch = !l.curved && kept.find(k =>
          !k.line.curved
          && k.line.el === l.el && k.line.kind === l.kind && k.line.layer === l.layer
          && Math.abs(k.ux * ux + k.uy * uy) >= 0.9999
          && Math.abs((k.ox - na[0]) * nx + (k.oy - na[1]) * ny) <= tol * 1.5
          && (Math.hypot(k.line.b[0] - na[0], k.line.b[1] - na[1]) <= tol * 2 || Math.hypot(nb[0] - k.line.a[0], nb[1] - k.line.a[1]) <= tol * 2),
        );
        if (touch) {
          if (Math.hypot(touch.line.b[0] - na[0], touch.line.b[1] - na[1]) <= tol * 2) {
            touch.line = { ...touch.line, b: nb, b3: nb3 };
            touch.s1 = Math.hypot(nb[0] - touch.ox, nb[1] - touch.oy);
          } else {
            touch.line = { ...touch.line, a: na, a3: na3 };
            touch.ox = na[0]; touch.oy = na[1];
            touch.s1 = Math.hypot(touch.line.b[0] - na[0], touch.line.b[1] - na[1]);
          }
        } else {
          kept.push({
            line: { el: l.el, ...(l.layer && { layer: l.layer }), a: na, b: nb, kind: l.kind, a3: na3, b3: nb3, ...cInfo },
            ux, uy, ox: na[0], oy: na[1], s0: 0, s1: r1 - r0,
          });
        }
      }
    }
    for (const k of kept) out.push(k.line);
  }
  return out;
}

// ───────────── main entry

function toneOf(n: P3, sun?: P3): 0 | 1 | 2 {
  if (sun) return n[2] > 0.7 ? 2 : dot3(n, sun) > 0.05 ? 1 : 0;
  const s = dot3(n, SUN);
  return s >= 0.55 ? 2 : s >= 0.12 ? 1 : 0;
}

const planeKeyOf = (n: P3, p0: P3) => {
  let nx = n[0], ny = n[1], nz = n[2];
  if (nx < -1e-4 || (Math.abs(nx) <= 1e-4 && (ny < -1e-4 || (Math.abs(ny) <= 1e-4 && nz < 0)))) {
    nx = -nx; ny = -ny; nz = -nz;
  }
  const d = nx * p0[0] + ny * p0[1] + nz * p0[2];
  return `${Math.round(nx * 100)},${Math.round(ny * 100)},${Math.round(nz * 100)},${Math.round(d)}`;
};

export function computeHidden(
  solids: readonly HiddenSolid[],
  camera: HiddenCamera,
  options: HiddenOptions = {},
): HiddenDrawing {
  const tol = options.tol ?? DEFAULT_TOL;
  const proj = makeProjector(camera), iso = camera.mode === 'iso';
  const frontFaces: ProjFace[] = [];
  const rawEdges: CandEdge[] = [], seams = new Map<string, { readonly rec: EdgeRec; readonly idx: number } | null>();
  const draw = (rec: EdgeRec, kind: CandEdge['kind'], solidIdx: number) => {
    let a3 = rec.a3, b3 = rec.b3;
    if (proj.mode === '3d') {
      const C: P3 = [camera.centre[0], camera.centre[1], camera.centreZ];
      const da = proj.far - dot3(sub3(a3, C), proj.back) - proj.near;
      const db = proj.far - dot3(sub3(b3, C), proj.back) - proj.near;
      if (da < 0 && db < 0) return;
      if (da < 0) a3 = lerp3(a3, b3, da / (da - db));
      else if (db < 0) b3 = lerp3(a3, b3, da / (da - db));
    }
    rawEdges.push({
      el: rec.el, layer: rec.layer, mat: rec.mat, kind,
      p: proj.projectPoint(a3), q: proj.projectPoint(b3),
      solidIdx,
      planeKey: rec.pk1 ?? rec.planeKey,
      planeKey2: rec.pk2,
      ...(rec.arc && { arc: rec.arc }),
    });
  };

  interface EdgeRec {
    readonly a3: P3;
    readonly b3: P3;
    front: number;
    back: number;
    soft: boolean;
    way?: boolean;
    fold?: true;
    seam?: boolean;
    fine?: boolean;
    cut: boolean;
    arc?: ArcInfo;
    n1?: P3;
    n2?: P3;
    pk1?: string;
    pk2?: string;
    el: Id;
    layer?: Id;
    mat: Id;
    planeKey: string;
  }

  const cuts: readonly HiddenCut[] = !options.cut ? [] : 'kind' in options.cut ? [options.cut] : options.cut;
  let solidIdx = 0;
  for (const item of solids) {
    for (const s of item.solids) {
      const idx = solidIdx++;
      const builder = SOLID_BUILDERS[s.solid];
      if (!builder) continue;
      let faces = builder(s, item.id, item.layer, idx);
      const whole = s.solid === 'mesh' ? s.whole : undefined;
      // What is never cut stays whole on the side of its foot. A level cut leaves it standing.
      for (const cut of cuts) if (!whole) faces = clipSolidByPlane(faces, cut, item.id, item.layer, idx);
        else if (cut.kind !== 'z' && dot3(sub3([whole[0], whole[1], cut.at[2]], cut.at), cut.normal) < 0) faces = [];
      if (!faces.length) continue;
      // After the cut: what is cut shows its own material.
      if (s.paint) faces = faces.map((f) => (f.cut ? f : { ...f, mat: surfaceAt(s, f.n[0], f.n[1], f.n[2], f.rings[0]!) }));

      const edgeMap = new Map<string, EdgeRec>(), shell = s.solid === 'mesh' && !!s.sheet && !!s.built;
      for (const f of faces) {
        const p0 = f.rings[0]?.[0]?.p;
        if (!p0 || f.inner) continue;
        const isFront = proj.frontFacing(f.n, p0);
        // Of something open and built only the sides that are seen count; where it folds away they turn against each other.
        if (!isFront && shell) continue;
        const pk = planeKeyOf(f.n, p0);

        const sides: (readonly [V3, V3])[] = f.rings.flatMap(r => r.map((v, i) => [v, r[(i + 1) % r.length]!] as const));
        for (const [a, b] of f.cutSegs ?? []) sides.push([{ p: a }, { p: b }]);
        for (const [v, w] of sides) {
            // The rim of a clipped face may bridge a gap; its true cut lines come from cutSegs.
            if (v.cut && !f.cut) continue;
            const ka = ptKey(v.p), kb = ptKey(w.p);
            if (ka === kb) continue;
            const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
            let rec = edgeMap.get(ek);
            if (!rec) {
              rec = { a3: v.p, b3: w.p, front: 0, back: 0, soft: !!v.soft, ...(v.seam && { seam: true }), cut: !!f.cut, ...(f.fine && { fine: true }), ...(v.arc && { arc: v.arc }), el: f.el, layer: f.layer, mat: f.mat, planeKey: pk };
              edgeMap.set(ek, rec);
            } else {
              if (v.soft) rec.soft = true;
              if (v.seam) rec.seam = true;
              if (f.cut) rec.cut = true;
              if (!rec.arc && v.arc) rec.arc = v.arc;
            }
            if (isFront) {
              if (shell) { const way = ka < kb; if (rec.way === undefined) rec.way = way; else if (rec.way === way) rec.fold = true; }
              rec.front++;
              if (!rec.n1) { rec.n1 = f.n; rec.pk1 = pk; }
              else if (!rec.n2) { rec.n2 = f.n; rec.pk2 = pk; }
            } else {
              rec.back++;
            }
        }

        if (!isFront) continue;
        const clippedRings: ProjV[][] = [];
        for (const r of f.rings) {
          const cr = proj.clipNear(r);
          if (cr.length < 3) continue;
          const pr = cr.map(v => ({ ...proj.projectPoint(v.p), ...(v.soft && { soft: true }), ...(v.cut && { cut: true }) }));
          clippedRings.push(pr);
        }
        if (!clippedRings.length) continue;
        // Keep outer ring CCW in screen coordinates for convex edge clipper
        const mainArea = orient2(clippedRings[0]!);
        if (Math.abs(mainArea) < 1e-4) continue;
        const oriented = clippedRings.map((r, ri) => ((orient2(r) > 0) === (ri > 0) ? [...r].reverse() : r));
        const plEq = proj.planeOf(f.n, p0);
        if (!plEq) continue;
        let near = Infinity, far = -Infinity, sumD = 0, cntD = 0;
        for (const r of oriented) for (const v of r) {
          if (v.d < near) near = v.d; if (v.d > far) far = v.d;
          sumD += v.d; cntD++;
        }
        frontFaces.push({
          el: f.el, layer: f.layer, mat: f.mat, n: f.n, cut: !!f.cut, ...(f.curved && { curved: true }), solidIdx: idx,
          rings: oriented,
          plane: { ...plEq, near, far },
          box: boxOfProj(oriented),
          box3: box3Of(f.rings),
          convex: oriented.length === 1 && isConvex2(oriented[0]!),
          planeKey: pk,
          centroidD: sumD / (cntD || 1),
        });
      }

      // Classify solid edges into silhouette / edge / cut
      for (const rec of edgeMap.values()) {
        if (rec.front === 0) continue;
        // A seam shows once the piece at its other side looks away: then only one of the two comes by here.
        if (rec.seam && !rec.cut) { const a = ptKey(rec.a3), b = ptKey(rec.b3), key = a < b ? `${a}|${b}` : `${b}|${a}`; seams.set(key, seams.has(key) || rec.front > 1 ? null : { rec, idx }); continue; }
        let kind: HiddenLine['kind'] | null = null;
        if (rec.cut && rec.front >= 1) kind = 'cut';
        else if (shell && (rec.front === 1 || (rec.fold && rec.front === 2))) kind = rec.fine ? 'edge' : 'silhouette';
        else if (rec.front >= 1 && rec.back >= 1) kind = rec.fine ? 'edge' : 'silhouette';
        else if (rec.front >= 2 && !rec.soft && (!rec.n1 || !rec.n2 || dot3(rec.n1, rec.n2) < 0.999)) kind = 'edge';
        // The rim of a mark on a surface.
        else if (rec.fine && !rec.soft && rec.front === 1) kind = 'edge';
        if (!kind) continue;
        draw(rec, kind, idx);
      }
    }
  }
  for (const s of seams.values()) if (s) draw(s.rec, 'silhouette', s.idx);

  // Spatial grid over front-facing faces
  const fBoxes = frontFaces.map(f => f.box);
  const grid = buildGrid(fBoxes);
  const stamp = new Int32Array(frontFaces.length);
  const hitBuf: number[] = [];
  let mark = 1;
  const through = (f: ProjFace, el: Id) => f.el !== el && !!options.clear?.includes(f.mat);

  // Where bodies run through each other.
  if (grid) {
    for (let i = 0; i < frontFaces.length; i++) {
      const a = frontFaces[i]!;
      queryGrid(grid, a.box, stamp, ++mark, hitBuf);
      for (let k = 0; k < hitBuf.length; k++) {
        const j = hitBuf[k]!;
        if (j <= i) continue;
        const b = frontFaces[j]!;
        if (a.solidIdx === b.solidIdx) continue;
        if (!boxesOverlap(a.box, b.box, tol) || !boxes3Overlap(a.box3, b.box3)) continue;
        const ie = planeIntersectionEdge(a, b, proj);
        // Where one only stands against the other, its own edge is there already.
        if (ie && [a, b].every(f => bothSides(ie, [f], tol * 2, iso).length)) rawEdges.push(ie);
      }
    }
  }

  const flush = new Map<string, ProjFace[]>();
  const add = (k: string, f: ProjFace) => { const l = flush.get(k); if (l) l.push(f); else flush.set(k, [f]); };
  for (const f of frontFaces) { add(f.planeKey, f); add(`${f.mat}|${f.planeKey}`, f); if (options.solid) add(`:${f.el}|${f.planeKey}`, f); }
  const visible: HiddenLine[] = [];

  for (const e of rawEdges) {
    const len = Math.hypot(e.q.x - e.p.x, e.q.y - e.p.y);
    if (len < tol) continue;
    const eBox: Box = [
      Math.min(e.p.x, e.q.x) - tol, Math.min(e.p.y, e.q.y) - tol,
      Math.max(e.p.x, e.q.x) + tol, Math.max(e.p.y, e.q.y) + tol,
    ];
    const maxD = Math.max(e.p.d, e.q.d);
    const gone: (readonly [number, number])[] = [];
    for (const pk of [e.planeKey, e.planeKey2]) {
      if (!pk) continue;
      const byMat = flush.get(`${e.mat}|${pk}`);
      if (byMat) gone.push(...bothSides(e, byMat, tol / 2, iso));
      if (options.solid) {
        const byEl = flush.get(`:${e.el}|${pk}`);
        if (byEl) gone.push(...bothSides(e, byEl, tol / 2, iso));
      }
    }
    let within: (readonly [number, number])[] = [], before: (readonly [number, number])[] = [];
    if (grid) {
      queryGrid(grid, eBox, stamp, ++mark, hitBuf);
      for (let k = 0; k < hitBuf.length; k++) {
        const f = frontFaces[hitBuf[k]!]!;
        if (f.solidIdx === e.solidIdx && (f.planeKey === e.planeKey || f.planeKey === e.planeKey2)) continue;
        if (f.plane.near >= maxD || through(f, e.el)) continue;
        if (!boxesOverlap(eBox, f.box, tol)) continue;
        const iv = hiddenIntervals(f, e.p.x, e.p.y, e.p.d, e.q.x, e.q.y, e.q.d, 1e-4, iso);
        for (const seg of iv) gone.push(seg);
      }
    }
    const open = subtractIntervals(gone);
    if (!open.length) continue;
    if (grid && e.kind === 'silhouette') {
      const all = hitBuf.map(k => frontFaces[k]!);
      within = bothSides(e, all, tol * 2, iso, NEAR);
      // Everything has something close behind it: no outline to look at twice.
      if (all.length && subtractIntervals([...within, ...gone]).some(([a, b]) => (b - a) * len > 0.3)) before = bothSides(e, all, tol * 2, iso, ANYWHERE);
    }
    // A heavy bit of a third of a millimetre is only a dot at a corner.
    const outline = before.length || within.length ? subtractIntervals(within).filter(([a, b]) => (b - a) * len > 0.3) : null;
    const air = outline && subtractIntervals(before).filter(([a, b]) => (b - a) * len > 0.3);
    const pieces = !outline || !air ? open.map(o => [...o, e.kind] as const) : open.flatMap(([a, b]) => {
      const heavy = outline.map(([c, d]) => [Math.max(a, c), Math.min(b, d)] as const).filter(([c, d]) => d > c);
      return [...heavy.flatMap(([c, d]) => {
        const out = air.map(([s, t]) => [Math.max(c, s), Math.min(d, t)] as const).filter(([s, t]) => t > s);
        return [...out.map(o => [...o, e.kind] as const), ...subtractIntervals([[0, c], [d, 1], ...out]).map(o => [...o, 'step' as const] as const)];
      }), ...subtractIntervals([[0, a], [b, 1], ...heavy]).map(o => [...o, 'edge' as const] as const)];
    });
    const arcTan = (p3: P3, arc: ArcInfo): Pt | undefined => {
      const dx = p3[0] - arc.cx, dy = p3[1] - arc.cy, r = Math.hypot(dx, dy);
      if (r < 1e-3) return undefined;
      const tx = (-dy / r) * arc.sg, ty = (dx / r) * arc.sg;
      const p0 = proj.projectPoint(p3), p1 = proj.projectPoint([p3[0] + tx * 10, p3[1] + ty * 10, p3[2]]);
      const l = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      return l > 1e-6 ? [(p1.x - p0.x) / l, (p1.y - p0.y) / l] : undefined;
    };
    for (const [t0, t1, kind] of pieces) {
      if ((t1 - t0) * len < tol) continue;
      const a3 = lerp3(e.p.p3, e.q.p3, inModel(e.p, e.q, t0, iso));
      const b3 = lerp3(e.p.p3, e.q.p3, inModel(e.p, e.q, t1, iso));
      const ta = e.arc ? arcTan(a3, e.arc) : undefined;
      const tb = e.arc ? arcTan(b3, e.arc) : undefined;
      visible.push({
        el: e.el,
        ...(e.layer && { layer: e.layer }),
        a: [e.p.x + (e.q.x - e.p.x) * t0, e.p.y + (e.q.y - e.p.y) * t0],
        b: [e.p.x + (e.q.x - e.p.x) * t1, e.p.y + (e.q.y - e.p.y) * t1],
        kind,
        a3,
        b3,
        ...(e.arc && ta && tb && { curved: true as const, ta, tb }),
      });
    }
  }

  const lines = mergeAndDedupeLines(visible, tol);

  // Build visible faces sorted back-to-front
  const outFaces: HiddenFace[] = [];
  if (options.faces !== false) {
    const alive = frontFaces.filter((f, fi) => {
      if (!grid) return true;
      // Only cull if completely covered by a single nearer face
      queryGrid(grid, f.box, stamp, ++mark, hitBuf);
      const outer = f.rings[0]!;
      let cx = 0, cy = 0, cd = 0;
      for (const v of outer) { cx += v.x; cy += v.y; cd += v.d; }
      cx /= outer.length; cy /= outer.length; cd /= outer.length;
      for (let k = 0; k < hitBuf.length; k++) {
        const j = hitBuf[k]!;
        if (j === fi) continue;
        const g = frontFaces[j]!;
        if (g.plane.near >= f.plane.far || through(g, f.el)) continue;
        if (g.box[0] > f.box[0] + tol || g.box[2] < f.box[2] - tol || g.box[1] > f.box[1] + tol || g.box[3] < f.box[3] - tol) continue;
        if (cd - (g.plane.A * cx + g.plane.B * cy + g.plane.C) <= slack(iso, cd)) continue;
        if (!pointInFace(g.rings, cx, cy, tol)) continue;
        const allHidden = outer.every(v => {
          return v.d - (g.plane.A * v.x + g.plane.B * v.y + g.plane.C) > slack(iso, v.d) && pointInFace(g.rings, v.x, v.y, tol);
        });
        if (allHidden) return false;
      }
      return true;
    });
    for (const f of paintOrder(alive.filter(f => !options.clear?.includes(f.mat)), iso)) {
      outFaces.push({
        el: f.el,
        ...(f.layer && { layer: f.layer }),
        mat: f.mat,
        rings: f.rings.map(r => r.map(v => [v.x, v.y] as Pt)),
        cut: f.cut,
        tone: toneOf(f.n, options.sun),
        normal: f.n,
        depth: f.centroidD,
        plane: f.plane,
        box: f.box,
        convex: f.convex,
        flush: flush.get(f.planeKey)!.length > 1 || !!f.curved,
        ...(options.space && { rings3: f.rings.map(r => r.map(v => v.p3)) }),
      });
    }
  }

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lines) {
    for (const p of [l.a, l.b]) {
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
  }
  for (const f of outFaces) {
    if (f.box[0] < x0) x0 = f.box[0]; if (f.box[2] > x1) x1 = f.box[2];
    if (f.box[1] < y0) y0 = f.box[1]; if (f.box[3] > y1) y1 = f.box[3];
  }
  const box: Box = x0 <= x1 ? [x0, y0, x1, y1] : [0, 0, 0, 0];
  return { lines, faces: outFaces, box };
}

/** Asked for one face after the other, always against the same faces. */
const grids = new WeakMap<readonly HiddenFace[], { readonly grid: Grid | null; readonly flat: readonly { rings: { x: number; y: number }[][]; plane: HiddenPlane; convex: boolean }[]; readonly stamp: Int32Array; mark: number }>();

/** Clips 2D segments lying on a given face plane against closer faces in the drawing (used for material hatch patterns). */
export function clipLinesAgainstFaces(
  segments: readonly (readonly [Pt, Pt])[],
  ownerPlane: HiddenPlane,
  faces: readonly HiddenFace[],
  mode: 'iso' | '3d',
  tol = DEFAULT_TOL,
): [Pt, Pt][] {
  if (!segments.length) return [];
  let known = grids.get(faces);
  if (!known) grids.set(faces, known = { grid: buildGrid(faces.map(f => f.box)), flat: faces.map(f => ({ rings: f.rings.map(r => r.map(p => ({ x: p[0], y: p[1] }))), plane: f.plane, convex: f.convex })), stamp: new Int32Array(faces.length), mark: 0 });
  const { grid, flat, stamp } = known, hitBuf: number[] = [];
  const dAt = (p: Pt) => ownerPlane.A * p[0] + ownerPlane.B * p[1] + ownerPlane.C;
  const out: [Pt, Pt][] = [];
  for (const [a, b] of segments) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < tol) continue;
    const da = dAt(a), db = dAt(b), maxD = Math.max(da, db);
    const sBox: Box = [Math.min(a[0], b[0]) - tol, Math.min(a[1], b[1]) - tol, Math.max(a[0], b[0]) + tol, Math.max(a[1], b[1]) + tol];
    const gone: (readonly [number, number])[] = [];
    if (grid) {
      queryGrid(grid, sBox, stamp, ++known.mark, hitBuf);
      for (let k = 0; k < hitBuf.length; k++) {
        const f = faces[hitBuf[k]!]!;
        if (f.plane === ownerPlane || f.plane.near >= maxD) continue;
        if (!boxesOverlap(sBox, f.box, tol)) continue;
        const iv = hiddenIntervals(flat[hitBuf[k]!]!, a[0], a[1], da, b[0], b[1], db, 1e-4, mode === 'iso');
        for (const seg of iv) gone.push(seg);
      }
    }
    for (const [t0, t1] of subtractIntervals(gone)) {
      if ((t1 - t0) * len < tol) continue;
      out.push([
        [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0],
        [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1],
      ]);
    }
  }
  return out;
}
