import { ShapeUtils, Vector2 } from 'three';
import type { Piece, Prism, Pt, SlopePlane } from '../../contracts';
import type { Body, SolidKind, Upright } from '../scene';

const OFF = 2; // mm: how far a straight piece may stray from its arc

/** A loop as points, arcs split. */
function ring(loop: readonly Piece[]) {
  const out: { p: Pt; out: Pt; in: Pt }[] = []; // normals where the piece leaving p starts and where it ends
  for (const { a, b, turn } of loop) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), sweep = turn * Math.PI / 180;
    if (len < 0.01) continue;
    if (Math.abs(turn) < 0.001) { const n: Pt = [dy / len, -dx / len]; out.push({ p: a, out: n, in: n }); continue; }
    const d = 1 / (2 * Math.tan(sweep / 2)), cx = (a[0] + b[0]) / 2 - dy * d, cy = (a[1] + b[1]) / 2 + dx * d;
    const r = Math.hypot(a[0] - cx, a[1] - cy), step = 2 * Math.acos(Math.max(0, 1 - OFF / r));
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / Math.min(step, Math.PI / 8))), a0 = Math.atan2(a[1] - cy, a[0] - cx), sign = Math.sign(turn);
    const at = (i: number): Pt => i === 0 ? a : i === n ? b : [cx + r * Math.cos(a0 + sweep * i / n), cy + r * Math.sin(a0 + sweep * i / n)];
    const normal = (p: Pt): Pt => [sign * (p[0] - cx) / r, sign * (p[1] - cy) / r];
    for (let i = 0; i < n; i++) out.push({ p: at(i), out: normal(at(i)), in: normal(at(i + 1)) });
  }
  return out;
}
const area = (r: readonly { p: Pt }[]) => r.reduce((s, { p }, i) => { const q = r[(i + 1) % r.length]!.p; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

export function build(s: Prism): Body {
  const height = (plane: SlopePlane | undefined, flat: number) => (p: Pt) => plane ? plane.z + plane.rise[0] * (p[0] - plane.at[0]) + plane.rise[1] * (p[1] - plane.at[1]) : flat;
  const top = height(s.top, s.z[1]), bottom = height(s.bottom, s.z[0]);
  const body: Body = { mat: s.mat, pos: [], nor: [], uprights: [] };
  const vertex = (p: Pt, z: number, nx: number, ny: number, nz: number) => { body.pos.push(p[0], p[1], z); body.nor.push(nx, ny, nz); };
  const rings = s.region.map(ring).filter((r) => r.length > 2);
  if (!rings.length) return body;

  rings.forEach((r, hole) => {
    // Material is on the left: the outside runs left, holes run right. Turn a loop round if it doesn't.
    if ((area(r) > 0) === (hole > 0)) {
      const n = r.length, back = r.map((_, i) => { const e = r[(n - 2 - i + n) % n]!; return { p: r[(n - 1 - i) % n]!.p, out: [-e.in[0], -e.in[1]] as Pt, in: [-e.out[0], -e.out[1]] as Pt }; });
      r.splice(0, n, ...back);
    }
    r.forEach((c, i) => {
      const d = r[(i + 1) % r.length]!, before = r[(i - 1 + r.length) % r.length]!, p = c.p, q = d.p;
      // A leaf has no sides.
      if (s.fine && top(p) - bottom(p) < 0.01 && top(q) - bottom(q) < 0.01) return;
      const side = (v: Pt, z: number, n: Pt) => vertex(v, z, n[0], n[1], 0);
      side(p, bottom(p), c.out); side(q, bottom(q), c.in); side(q, top(q), c.in);
      side(p, bottom(p), c.out); side(q, top(q), c.in); side(p, top(p), c.out);
      const same = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1] > 0.999; // no corner here, so no line
      const u: Upright = { a: p, b: q, za: [bottom(p), top(p)], zb: [bottom(q), top(q)], smoothA: same(before.in, c.out), smoothB: same(c.in, d.out) };
      // Lines around every leaf and twig would turn a tree black.
      if (!s.fine) body.uprights.push(u);
    });
  });

  const flat = rings.map((r) => r.map(({ p }) => new Vector2(p[0], p[1])));
  const all = flat.flat(), faces = ShapeUtils.triangulateShape(flat[0]!, flat.slice(1));
  for (const [plane, z, sign] of [[s.top, top, 1], [s.bottom, bottom, -1]] as const) {
    const rx = plane?.rise[0] ?? 0, ry = plane?.rise[1] ?? 0, m = Math.hypot(rx, ry, 1);
    for (const [i, j, k] of faces as [number, number, number][]) {
      let a = all[i]!, b = all[j]!, c = all[k]!;
      if (((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) !== (sign > 0)) [b, c] = [c, b];
      for (const v of [a, b, c]) {
        const own = s.bend?.length === all.length ? s.bend[all.indexOf(v)] : undefined, [x, y] = own ?? [rx, ry], l = own ? Math.hypot(x, y, 1) : m;
        vertex([v.x, v.y], z([v.x, v.y]), -sign * x / l, -sign * y / l, sign / l);
      }
    }
  }
  return body;
}

export default { solid: 'prism', build } satisfies SolidKind<Prism>;
