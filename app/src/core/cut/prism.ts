import type { Loop, Prism, Pt, SlopePlane } from '../../contracts';
import { at, track } from '../geo/band';
import { clipRegion, loopArea } from '../geo/region';
import type { Corner, CutKind, Flat } from '../section';

/** A loop as points, arcs within tol mm. soft: the outline runs on smoothly through this point. */
function ring(loop: Loop, tol: number): { p: Pt; soft: boolean }[] {
  const out: { p: Pt; soft: boolean }[] = [];
  let end: readonly [number, number] | null = null;
  const first = loop[0] && track(loop[0]), last = loop.length ? track(loop.at(-1)!) : null;
  if (last) end = [last.ex, last.ey];
  const prevArc0 = !!last?.arc;
  for (const piece of loop) {
    const T = piece === loop[0] ? first! : track(piece);
    if (T.L < 0.01) continue;
    const curve = T.arc || (out.length ? out.at(-1)!.soft : prevArc0);
    out.push({ p: piece.a, soft: !!end && curve && end[0] * T.dx + end[1] * T.dy > 0.999 });
    end = [T.ex, T.ey];
    if (!T.arc) continue;
    const n = Math.max(1, Math.ceil(Math.abs(T.f) / Math.min(Math.PI / 12, 2 * Math.acos(Math.max(0, 1 - tol / T.R)))));
    for (let i = 1; i < n; i++) out.push({ p: at(T, T.L * i / n, 0), soft: true });
  }
  return out;
}
const height = (plane: SlopePlane | undefined, flat: number) => (p: Pt) => plane ? plane.z + plane.rise[0] * (p[0] - plane.at[0]) + plane.rise[1] * (p[1] - plane.at[1]) : flat;

const prism: CutKind<Prism> = {
  solid: 'prism',
  faces(s) {
    const top = height(s.top, s.z[1]), bottom = height(s.bottom, s.z[0]), out: Flat[] = [];
    const rings = s.region.map((l, i) => { const r = ring(l, 2); return (loopArea(l) > 0) === (i > 0) ? r.map((c, k) => ({ p: r[r.length - 1 - k]!.p, soft: r[r.length - 1 - k]!.soft })) : r; }).filter(r => r.length > 2);
    for (const r of rings) r.forEach((c, i) => {
      // Between two pieces of one bent surface there is nothing to see.
      if (r === rings[0] && s.seams?.includes(i)) return;
      const d = r[(i + 1) % r.length]!, [x, y] = c.p, [u, w] = d.p;
      out.push({ n: [w - y, x - u, 0], rings: [[{ p: [x, y, bottom(c.p)] }, { p: [u, w, bottom(d.p)], soft: d.soft }, { p: [u, w, top(d.p)] }, { p: [x, y, top(c.p)], soft: c.soft }]] });
    });
    // A level top or bottom is seen as a line, which its sides already draw.
    const cap = (plane: SlopePlane, z: (p: Pt) => number, up: 1 | -1): Flat => ({
      n: [-plane.rise[0] * up, -plane.rise[1] * up, up],
      rings: rings.map((r, k) => { const n = r.length; return (up > 0 ? r : [...r].reverse()).map((c, i): Corner => ({ p: [c.p[0], c.p[1], z(c.p)], ...(!k && s.seams?.includes(up > 0 ? i : (2 * n - 2 - i) % n) && { soft: true }) })); }),
    });
    if (s.top) out.push(cap(s.top, top, 1));
    if (s.bottom) out.push(cap(s.bottom, bottom, -1));
    return out;
  },
  level(s, z) {
    let left = [s.region];
    for (const [plane, flat, up] of [[s.top, s.z[1], 1], [s.bottom, s.z[0], -1]] as const) {
      const [rx, ry] = plane?.rise ?? [0, 0], L = Math.hypot(rx, ry);
      if (L < 1e-9) { if (((plane?.z ?? flat) - z) * up <= 0) return []; continue; }
      // From the line where this side stands at the height of the cut, along the slope, into the material.
      const gone = (z - plane!.z) / L / L, p: Pt = [plane!.at[0] + rx * gone, plane!.at[1] + ry * gone], far = 1e6 * up / L;
      const way = track({ a: p, b: [p[0] + rx * far, p[1] + ry * far], turn: 0 });
      left = left.flatMap(r => clipRegion(r, way, 0, way.L, 'inside').regions);
    }
    return left;
  },
  cut(s, a, u) {
    const top = height(s.top, s.z[1]), bottom = height(s.bottom, s.z[0]), hits: number[] = [];
    const side = (p: Pt) => (p[1] - a[1]) * u[0] - (p[0] - a[0]) * u[1], along = (p: Pt) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
    for (const l of s.region) {
      const sides = l.map(p => side(p.a));
      if (l.every(p => !p.turn) && (sides.every(x => x > 0) || sides.every(x => x <= 0))) continue;
      const r = ring(l, 0.05);
      r.forEach(({ p }, i) => {
        const q = r[(i + 1) % r.length]!.p, m = side(p), n = side(q);
        if (m > 0 !== n > 0) hits.push(along(p) + (along(q) - along(p)) * m / (m - n));
      });
    }
    hits.sort((x, y) => x - y);
    const out: Pt[][] = [];
    for (let i = 0; i + 1 < hits.length; i += 2) {
      let x = hits[i]!, y = hits[i + 1]!;
      const z = (s: number) => { const p: Pt = [a[0] + u[0] * s, a[1] + u[1] * s]; return [bottom(p), top(p)] as const; };
      const f = z(x)[1] - z(x)[0], g = z(y)[1] - z(y)[0];
      if (y - x < 0.1 || (f < 0.1 && g < 0.1)) continue;
      // Where a slope runs out, the piece ends in a point.
      if (f < 0) x += (y - x) * f / (f - g); else if (g < 0) y -= (y - x) * g / (g - f);
      const [b0, t0] = z(x), [b1, t1] = z(y);
      out.push([[x, b0], [y, b1], ...(t1 - b1 > 0.1 ? [[y, t1] as Pt] : []), ...(t0 - b0 > 0.1 ? [[x, t0] as Pt] : [])]);
    }
    return out;
  },
};
export default prism;
