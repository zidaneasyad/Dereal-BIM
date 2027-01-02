/** Sides of a mesh, and what a plane cuts of it. */
import type { Mesh, Pt } from '../../contracts';

type P3 = readonly [number, number, number];
export interface MeshFlat { readonly n: P3; readonly rings: readonly (readonly { readonly p: P3; readonly soft?: boolean }[])[] }

const point = (m: Mesh, i: number): P3 => [m.at[i * 3]!, m.at[i * 3 + 1]!, m.at[i * 3 + 2]!];
/** Square to a face, as long as the face is large; also for a side that isn't quite flat. */
export function normalOf(m: Mesh, f: readonly number[]): P3 {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < f.length; i++) { const a = point(m, f[i]!), b = point(m, f[(i + 1) % f.length]!); x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
  return [x, y, z];
}
/** Whether two faces that share an edge run on smoothly over it: everywhere on something round, and on something built only where it bends little. */
export function bendsOf(m: Mesh): (a: number, b: number) => boolean {
  if (!m.built) return () => !!m.smooth;
  const first = new Map<string, P3>(), sharp = new Set<string>(), key = (a: number, b: number) => (a < b ? `${a}/${b}` : `${b}/${a}`);
  for (const f of m.faces) {
    const n = normalOf(m, f), l = Math.hypot(...n) || 1;
    f.forEach((a, i) => { const k = key(a, f[(i + 1) % f.length]!), o = first.get(k); if (!o) first.set(k, [n[0] / l, n[1] / l, n[2] / l]); else if ((o[0] * n[0] + o[1] * n[1] + o[2] * n[2]) / l < 0.8) sharp.add(k); });
  }
  return (a, b) => !sharp.has(key(a, b));
}
export const flatsOfMesh = (m: Mesh): MeshFlat[] => { const smooth = bendsOf(m); return m.faces.flatMap((f): MeshFlat[] => {
  const n = normalOf(m, f), ring = f.map((i, k) => ({ p: point(m, i), ...(smooth(i, f[(k + 1) % f.length]!) && { soft: true }) }));
  if (Math.hypot(...n) < 1) return [];
  return m.sheet ? [{ n, rings: [ring] }, { n: [-n[0], -n[1], -n[2]], rings: [ring.map((_, i) => { const k = ring.length - 1 - i, soft = ring[(k + ring.length - 1) % ring.length]!.soft; return { p: ring[k]!.p, ...(soft && { soft: true }) }; })] }] : [{ n, rings: [ring] }];
}); };
/** The outlines where side() is zero, flattened by flat(). Tubes that are open at an end close over it. */
export function cutMesh(m: Mesh, side: (p: P3) => number, flat: (p: P3) => Pt): Pt[][] {
  if (m.sheet) return [];
  const next = new Map<string, { to: string; at: Pt }>(), key = (a: number, b: number) => (a < b ? `${a}/${b}` : `${b}/${a}`), s: number[] = [];
  for (let i = 0; i * 3 < m.at.length; i++) s.push(side(point(m, i)));
  for (const f of m.faces) {
    let from: { k: string; at: Pt } | null = null, to: { k: string; at: Pt } | null = null;
    for (let i = 0; i < f.length; i++) {
      const a = f[i]!, b = f[(i + 1) % f.length]!, u = s[a]!, v = s[b]!;
      if (u > 0 === v > 0) continue;
      const p = point(m, a), q = point(m, b), t = u / (u - v), c = { k: key(a, b), at: flat([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]) };
      if (u > 0) from = c; else to = c;
    }
    if (from && to) next.set(from.k, { to: to.k, at: from.at });
  }
  const out: Pt[][] = [];
  while (next.size) {
    const loop: Pt[] = [];
    for (let k: string | undefined = next.keys().next().value; k !== undefined && next.has(k);) { const e = next.get(k)!; next.delete(k); loop.push(e.at); k = e.to; }
    const area = loop.reduce((n, a, i) => { const b = loop[(i + 1) % loop.length]!; return n + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
    if (loop.length > 2 && Math.abs(area) > 50) out.push(area > 0 ? loop : loop.reverse());
  }
  return out;
}
