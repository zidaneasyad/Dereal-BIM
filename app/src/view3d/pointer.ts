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

export interface Snap3 { readonly p: P3; readonly kind: 'corner' | 'edge'; readonly id?: Id }

/** Snaps to visible solid corners first (within 12 px), then visible solid edges (within 10 px), skipping occluded geometry behind `hit`. */
export function snapSolidEdge(
  aim: Aim,
  lens: Lens,
  segments: Iterable<readonly [number, number, number, number, number, number]>,
  x: number,
  y: number,
  hit: Hit3 | null,
  idOf?: (segment: object) => Id | undefined,
): Snap3 | null {
  const ox = aim.ray.origin.x, oy = aim.ray.origin.y, oz = aim.ray.origin.z;
  const dx = aim.ray.direction.x, dy = aim.ray.direction.y, dz = aim.ray.direction.z;
  const depth = (p: P3) => (p[0] - ox) * dx + (p[1] - oy) * dy + (p[2] - oz) * dz;
  const hitDepth = hit ? depth(hit.at) : Infinity;
  type Best = { p: P3; dPx: number; z: number; s: object };
  let bestCorner: Best | null = null, bestEdge: Best | null = null;
  const better = (cur: { dPx: number; z: number } | null, dPx: number, z: number) =>
    !cur || dPx < cur.dPx - 2.5 || (Math.abs(dPx - cur.dPx) <= 2.5 && z < cur.z);

  // Thousands of edges, and few are near the pointer: one matrix sorts out the rest without making anything.
  const e = lens.camera.projectionMatrix.clone().multiply(lens.camera.matrixWorldInverse).elements, { left, top, width, height } = lens.at;
  const away = (s: readonly number[]) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of [0, 3]) {
      const u = s[i]!, v = s[i + 1]!, z = s[i + 2]!, w = e[3]! * u + e[7]! * v + e[11]! * z + e[15]!;
      if (w <= 0) return true;
      const px = left + ((e[0]! * u + e[4]! * v + e[8]! * z + e[12]!) / w + 1) / 2 * width, py = top + (1 - (e[1]! * u + e[5]! * v + e[9]! * z + e[13]!) / w) / 2 * height;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return x < x0 - 12 || x > x1 + 12 || y < y0 - 12 || y > y1 + 12;
  };
  for (const s of segments) {
    if (away(s)) continue;
    const a: P3 = [s[0], s[1], s[2]], b: P3 = [s[3], s[4], s[5]];
    const sa = project(lens, a), sb = project(lens, b);
    if (sa) {
      const dPx = Math.hypot(sa[0] - x, sa[1] - y);
      if (dPx <= 12) {
        const z = depth(a);
        if ((!hit || z <= hitDepth + 35) && better(bestCorner, dPx, z)) bestCorner = { p: a, dPx, z, s };
      }
    }
    if (sb) {
      const dPx = Math.hypot(sb[0] - x, sb[1] - y);
      if (dPx <= 12) {
        const z = depth(b);
        if ((!hit || z <= hitDepth + 35) && better(bestCorner, dPx, z)) bestCorner = { p: b, dPx, z, s };
      }
    }
    if (sa && sb) {
      const vx = sb[0] - sa[0], vy = sb[1] - sa[1], len2 = vx * vx + vy * vy;
      if (len2 > 1e-4) {
        const s2 = Math.max(0, Math.min(1, ((x - sa[0]) * vx + (y - sa[1]) * vy) / len2));
        const dPx = Math.hypot(sa[0] + s2 * vx - x, sa[1] + s2 * vy - y);
        if (dPx <= 10) {
          const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
          const wx = ox - a[0], wy = oy - a[1], wz = oz - a[2];
          const ee = ex * ex + ey * ey + ez * ez;
          const de = dx * ex + dy * ey + dz * ez;
          const dw = dx * wx + dy * wy + dz * wz;
          const ew = ex * wx + ey * wy + ez * wz;
          const denom = ee - de * de;
          const t = denom > 1e-6 ? Math.max(0, Math.min(1, (ew - de * dw) / denom)) : s2;
          const p: P3 = [a[0] + t * ex, a[1] + t * ey, a[2] + t * ez];
          const z = depth(p);
          if ((!hit || z <= hitDepth + 35) && better(bestEdge, dPx, z)) bestEdge = { p, dPx, z, s };
        }
      }
    }
  }
  const best = bestCorner ?? bestEdge, id = best && idOf?.(best.s);
  return best && { p: best.p, kind: bestCorner ? 'corner' : 'edge', ...(id && { id }) };
}
