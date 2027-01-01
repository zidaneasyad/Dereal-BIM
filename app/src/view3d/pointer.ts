// From the screen to the model and back, in full precision. Plain geometry; scene.ts knows what is on screen.
import { Ray, Vector3, type Box3, type Camera } from 'three';
import type { Id, Mm, Pt } from '../contracts';
import type { Body } from './scene';

export type P3 = readonly [x: Mm, y: Mm, z: Mm];
export interface Hit3 { readonly id: Id; readonly at: P3; readonly normal: P3; readonly side: 'top' | 'bottom' | 'upright'; /** The face of the cut that opens the view. */ readonly cut?: true }
/** The camera, and where its picture lies in client pixels. */
export interface Lens { readonly camera: Camera; readonly at: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } }

const FLAT = 0.5; // a face flatter than 60 degrees is a top or a bottom
const SEAM = 1e-7; // part of a triangle: a ray exactly on the line between two triangles hits one of them
const STEEP = 0.01; // looking straight down, a pointer says nothing about height

/** Client pixels. Null behind the camera, and closer to it than it can see. */
export function project({ camera, at }: Lens, p: P3): readonly [x: number, y: number] | null {
  const v = new Vector3(...p).applyMatrix4(camera.matrixWorldInverse), near = new Vector3(0, 0, -1).applyMatrix4(camera.projectionMatrixInverse).z;
  if (v.z > near) return null;
  v.applyMatrix4(camera.projectionMatrix);
  return [at.left + (v.x + 1) / 2 * at.width, at.top + (1 - v.y) / 2 * at.height];
}
/** The pointer's ray through what the camera can see: it starts where the picture starts and ends after `reach`. */
export function rayAt({ camera, at }: Lens, x: number, y: number) {
  const nx = (x - at.left) / at.width * 2 - 1, ny = 1 - (y - at.top) / at.height * 2;
  const from = new Vector3(nx, ny, -1).unproject(camera), to = new Vector3(nx, ny, 1).unproject(camera);
  return { ray: new Ray(from, to.clone().sub(from).normalize()), reach: from.distanceTo(to) };
}
type Aim = ReturnType<typeof rayAt>;

export function meetPlane({ ray: { origin: o, direction: d }, reach }: Aim, z: Mm): Pt | null {
  const t = (z - o.z) / d.z;
  return t >= 0 && t <= reach ? [o.x + t * d.x, o.y + t * d.y] : null;
}
export function meetUpright({ ray: { origin: o, direction: d }, reach }: Aim, [x, y]: Pt): Mm | null {
  const flat = d.x * d.x + d.y * d.y, t = ((x - o.x) * d.x + (y - o.y) * d.y) / flat;
  return flat > STEEP * STEEP && t >= 0 && t <= reach ? o.z + t * d.z : null;
}

/** The first face the ray meets from its front, as the picture shows it. Nothing below `floor` counts. */
export function nearest({ ray }: Aim, shown: Iterable<readonly [Id, { readonly bodies: readonly Body[]; readonly box: Box3 }]>, floor = -Infinity, seen?: (x: Mm, y: Mm, z: Mm) => boolean): Hit3 | null {
  const { x: ox, y: oy, z: oz } = ray.origin, { x: dx, y: dy, z: dz } = ray.direction;
  let best = Infinity, hit: Hit3 | null = null;
  for (const [id, { bodies, box }] of shown) {
    if (!ray.intersectsBox(box)) continue;
    for (const { pos, nor } of bodies) for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i]!, ay = pos[i + 1]!, az = pos[i + 2]!;
      const ux = pos[i + 3]! - ax, uy = pos[i + 4]! - ay, uz = pos[i + 5]! - az, wx = pos[i + 6]! - ax, wy = pos[i + 7]! - ay, wz = pos[i + 8]! - az;
      const px = dy * wz - dz * wy, py = dz * wx - dx * wz, pz = dx * wy - dy * wx, det = ux * px + uy * py + uz * pz;
      if (det < 1e-6) continue; // from behind, or along the face
      const tx = ox - ax, ty = oy - ay, tz = oz - az, b = (tx * px + ty * py + tz * pz) / det;
      if (b < -SEAM || b > 1 + SEAM) continue;
      const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, c = (dx * qx + dy * qy + dz * qz) / det;
      if (c < -SEAM || b + c > 1 + SEAM) continue;
      const t = (wx * qx + wy * qy + wz * qz) / det, z = oz + t * dz;
      if (t < 0 || t >= best || z < floor || (seen && !seen(ox + t * dx, oy + t * dy, z))) continue;
      best = t;
      // Between the corners, so a curved face gives its true direction at this place.
      const n = (k: number) => nor[i + k]! * (1 - b - c) + nor[i + 3 + k]! * b + nor[i + 6 + k]! * c, l = Math.hypot(n(0), n(1), n(2));
      hit = { id, at: [ox + t * dx, oy + t * dy, z], normal: [n(0) / l, n(1) / l, n(2) / l], side: n(2) / l > FLAT ? 'top' : n(2) / l < -FLAT ? 'bottom' : 'upright' };
    }
  }
  return hit;
}

/** Early-exit occlusion check: true as soon as any front-facing triangle lies closer than `maxT - 35` mm. */
export function occluded({ ray }: Aim, shown: Iterable<readonly [Id, { readonly bodies: readonly Body[]; readonly box: Box3 }]>, maxT: number, floor = -Infinity, seen?: (x: Mm, y: Mm, z: Mm) => boolean): boolean {
  const { x: ox, y: oy, z: oz } = ray.origin, { x: dx, y: dy, z: dz } = ray.direction, limit = maxT - 35;
  if (limit <= 0) return false;
  for (const [, { bodies, box }] of shown) {
    if (!ray.intersectsBox(box)) continue;
    for (const { pos } of bodies) for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i]!, ay = pos[i + 1]!, az = pos[i + 2]!;
      const ux = pos[i + 3]! - ax, uy = pos[i + 4]! - ay, uz = pos[i + 5]! - az, wx = pos[i + 6]! - ax, wy = pos[i + 7]! - ay, wz = pos[i + 8]! - az;
      const px = dy * wz - dz * wy, py = dz * wx - dx * wz, pz = dx * wy - dy * wx, det = ux * px + uy * py + uz * pz;
      if (det < 1e-6) continue;
      const tx = ox - ax, ty = oy - ay, tz = oz - az, b = (tx * px + ty * py + tz * pz) / det;
      if (b < -SEAM || b > 1 + SEAM) continue;
      const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, c = (dx * qx + dy * qy + dz * qz) / det;
      if (c < -SEAM || b + c > 1 + SEAM) continue;
      const t = (wx * qx + wy * qy + wz * qz) / det, z = oz + t * dz;
      if (t >= 0 && t < limit && z >= floor && (!seen || seen(ox + t * dx, oy + t * dy, z))) return true;
    }
  }
  return false;
}

export interface Snap3 { readonly p: P3; readonly kind: 'corner' | 'middle' | 'centre' | 'crossing' | 'edge'; readonly id?: Id }

/** Closest points between two 3D line segments; returns null if nearly parallel or separated by > 5 mm. */
function crossSegs(a: readonly number[], b: readonly number[]): P3 | null {
  const ux = a[3]! - a[0]!, uy = a[4]! - a[1]!, uz = a[5]! - a[2]!;
  const vx = b[3]! - b[0]!, vy = b[4]! - b[1]!, vz = b[5]! - b[2]!;
  const wx = a[0]! - b[0]!, wy = a[1]! - b[1]!, wz = a[2]! - b[2]!;
  const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz;
  if (uu < 1 || vv < 1) return null;
  const uv = ux * vx + uy * vy + uz * vz, uw = ux * wx + uy * wy + uz * wz, vw = vx * wx + vy * wy + vz * wz;
  const denom = uu * vv - uv * uv;
  if (denom < 1e-4 * uu * vv) return null;
  const s = Math.max(0, Math.min(1, (uv * vw - vv * uw) / denom));
  const t = Math.max(0, Math.min(1, (uu * vw - uv * uw) / denom));
  // Ignore shared corners at segment ends.
  const endS = s * s * uu <= 25 || (1 - s) * (1 - s) * uu <= 25;
  const endT = t * t * vv <= 25 || (1 - t) * (1 - t) * vv <= 25;
  if (endS && endT) return null;
  const px = a[0]! + s * ux, py = a[1]! + s * uy, pz = a[2]! + s * uz;
  const qx = b[0]! + t * vx, qy = b[1]! + t * vy, qz = b[2]! + t * vz;
  const gap2 = (px - qx) * (px - qx) + (py - qy) * (py - qy) + (pz - qz) * (pz - qz);
  return gap2 <= 25 ? [(px + qx) / 2, (py + qy) / 2, (pz + qz) / 2] : null;
}

/**
 * Snaps to visible solid points first (within 12 px: corner, middle, centre, crossing),
 * then visible solid edges (within 10 px), skipping occluded geometry behind `hit`.
 * Uses a single clip-space matrix with zero Vector3 allocations inside the loop.
 */
export function snapSolidEdge(
  aim: Aim,
  lens: Lens,
  segments: Iterable<readonly [number, number, number, number, number, number]>,
  x: number,
  y: number,
  hit: Hit3 | null,
  idOf?: (segment: object) => Id | undefined,
  centres?: Iterable<{ readonly p: P3; readonly id: Id; readonly kind?: 'corner' }>,
): Snap3 | null {
  const ox = aim.ray.origin.x, oy = aim.ray.origin.y, oz = aim.ray.origin.z;
  const dx = aim.ray.direction.x, dy = aim.ray.direction.y, dz = aim.ray.direction.z;
  const depth = (px: number, py: number, pz: number) => (px - ox) * dx + (py - oy) * dy + (pz - oz) * dz;
  const hitDepth = hit ? depth(hit.at[0], hit.at[1], hit.at[2]) : Infinity;

  type Best = { p: P3; kind: Snap3['kind']; dPx: number; z: number; id?: Id };
  let bestPt: Best | null = null, bestEdge: Best | null = null;
  const take = (cur: Best | null, p: P3, kind: Snap3['kind'], dPx: number, z: number, id?: Id): Best =>
    !cur || dPx < cur.dPx - 2.5 || (Math.abs(dPx - cur.dPx) <= 2.5 && z < cur.z) ? { p, kind, dPx, z, id } : cur;

  const m = lens.camera.projectionMatrix.clone().multiply(lens.camera.matrixWorldInverse).elements;
  const m0 = m[0]!, m1 = m[1]!, m3 = m[3]!, m4 = m[4]!, m5 = m[5]!, m7 = m[7]!, m8 = m[8]!, m9 = m[9]!, m11 = m[11]!, m12 = m[12]!, m13 = m[13]!, m15 = m[15]!;
  const { left, top, width, height } = lens.at, hw = width * 0.5, hh = height * 0.5;
  const near: { s: readonly [number, number, number, number, number, number]; id?: Id }[] = [];

  for (const s of segments) {
    const ax = s[0], ay = s[1], az = s[2], bx = s[3], by = s[4], bz = s[5];
    const wa = m3 * ax + m7 * ay + m11 * az + m15;
    if (wa <= 0) continue;
    const wb = m3 * bx + m7 * by + m11 * bz + m15;
    if (wb <= 0) continue;
    const sax = left + ((m0 * ax + m4 * ay + m8 * az + m12) / wa + 1) * hw;
    const say = top + (1 - (m1 * ax + m5 * ay + m9 * az + m13) / wa) * hh;
    const sbx = left + ((m0 * bx + m4 * by + m8 * bz + m12) / wb + 1) * hw;
    const sby = top + (1 - (m1 * bx + m5 * by + m9 * bz + m13) / wb) * hh;
    const x0 = sax < sbx ? sax : sbx, x1 = sax > sbx ? sax : sbx;
    if (x < x0 - 12 || x > x1 + 12) continue;
    const y0 = say < sby ? say : sby, y1 = say > sby ? say : sby;
    if (y < y0 - 12 || y > y1 + 12) continue;

    const id = idOf?.(s);
    const da = Math.hypot(sax - x, say - y);
    if (da <= 12) {
      const z = depth(ax, ay, az);
      if (!hit || z <= hitDepth + 35) bestPt = take(bestPt, [ax, ay, az], 'corner', da, z, id);
    }
    const db = Math.hypot(sbx - x, sby - y);
    if (db <= 12) {
      const z = depth(bx, by, bz);
      if (!hit || z <= hitDepth + 35) bestPt = take(bestPt, [bx, by, bz], 'corner', db, z, id);
    }
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
    const wm = m3 * mx + m7 * my + m11 * mz + m15;
    if (wm > 0) {
      const smx = left + ((m0 * mx + m4 * my + m8 * mz + m12) / wm + 1) * hw;
      const smy = top + (1 - (m1 * mx + m5 * my + m9 * mz + m13) / wm) * hh;
      const dm = Math.hypot(smx - x, smy - y);
      if (dm <= 12) {
        const z = depth(mx, my, mz);
        if (!hit || z <= hitDepth + 35) bestPt = take(bestPt, [mx, my, mz], 'middle', dm, z, id);
      }
    }
    const vx = sbx - sax, vy = sby - say, len2 = vx * vx + vy * vy;
    if (len2 > 1e-4) {
      const s2 = Math.max(0, Math.min(1, ((x - sax) * vx + (y - say) * vy) / len2));
      const dPx = Math.hypot(sax + s2 * vx - x, say + s2 * vy - y);
      if (dPx <= 10) {
        if (near.length < 12) near.push({ s, id });
        const ex = bx - ax, ey = by - ay, ez = bz - az;
        const wx = ox - ax, wy = oy - ay, wz = oz - az;
        const ee = ex * ex + ey * ey + ez * ez;
        const de = dx * ex + dy * ey + dz * ez;
        const dw = dx * wx + dy * wy + dz * wz;
        const ew = ex * wx + ey * wy + ez * wz;
        const denom = ee - de * de;
        const t = denom > 1e-6 ? Math.max(0, Math.min(1, (ew - de * dw) / denom)) : s2;
        const px = ax + t * ex, py = ay + t * ey, pz = az + t * ez;
        const z = depth(px, py, pz);
        if (!hit || z <= hitDepth + 35) bestEdge = take(bestEdge, [px, py, pz], 'edge', dPx, z, id);
      }
    }
  }

  if (centres) {
    for (const c of centres) {
      const cx = c.p[0], cy = c.p[1], cz = c.p[2];
      const w = m3 * cx + m7 * cy + m11 * cz + m15;
      if (w <= 0) continue;
      const sx = left + ((m0 * cx + m4 * cy + m8 * cz + m12) / w + 1) * hw;
      const sy = top + (1 - (m1 * cx + m5 * cy + m9 * cz + m13) / w) * hh;
      const dPx = Math.hypot(sx - x, sy - y);
      if (dPx <= 12) {
        const z = depth(cx, cy, cz);
        if (!hit || z <= hitDepth + 35) bestPt = take(bestPt, c.p, c.kind ?? 'centre', dPx, z, c.id);
      }
    }
  }

  if (near.length > 1) {
    for (let i = 0; i < near.length; i++) {
      const a = near[i]!;
      for (let j = i + 1; j < near.length; j++) {
        const b = near[j]!;
        const p = crossSegs(a.s, b.s);
        if (!p) continue;
        const w = m3 * p[0] + m7 * p[1] + m11 * p[2] + m15;
        if (w <= 0) continue;
        const sx = left + ((m0 * p[0] + m4 * p[1] + m8 * p[2] + m12) / w + 1) * hw;
        const sy = top + (1 - (m1 * p[0] + m5 * p[1] + m9 * p[2] + m13) / w) * hh;
        const dPx = Math.hypot(sx - x, sy - y);
        if (dPx <= 12) {
          const z = depth(p[0], p[1], p[2]);
          if (!hit || z <= hitDepth + 35) bestPt = take(bestPt, p, 'crossing', dPx, z, a.id);
        }
      }
    }
  }

  const best = bestPt ?? bestEdge;
  return best && { p: best.p, kind: best.kind, ...(best.id && { id: best.id }) };
}
