/** What a plant is made of in 3D, and the materials plants bring along. */
import type { Mesh } from '../../contracts';
import { leafAt, type Limb, type P3, type Plant } from './grow';

export const BARK = 'm-kulit-pohon', LEAF = 'm-daun';
/** Colours of its own: bark, marks in the bark, leaves, young ones, old ones that fall. */
export const OWN = [[BARK, 'Bark', 20, 'solid', '#93806f'], ['m-kulit-gelap', 'Bark lines', 20, 'none', '#6a594b'], [LEAF, 'Leaves', 5, 'none', '#6f9a4e'], ['m-daun-muda', 'Young leaves', 5, 'none', '#a3c063'], ['m-daun-gugur', 'Fallen leaves', 5, 'none', '#c8743a'], ['m-bunga', 'Flowers', 5, 'none', '#d5578f']] as const;
const AGE = { full: LEAF, young: 'm-daun-muda', old: 'm-daun-gugur', flower: 'm-bunga' } as const;

export interface Body { readonly what: 'wood' | 'leaf' | 'fallen'; readonly mesh: Mesh }
/** Leaves as one body: a tree is a handful of bodies, not thousands. */
function leafy(leaves: readonly (readonly P3[])[], mat: string): Mesh {
  const at: number[] = [], faces: number[][] = [];
  for (const pts of leaves) { const k = at.length / 3; for (const p of pts) at.push(...p); faces.push(pts.map((_, i) => k + i)); }
  return { mat, at, faces, sheet: true, fine: true };
}
/** Rings of points along a limb. The trunk's lie level, so it stands on the ground. */
function tubes(limbs: readonly Limb[], sides: (l: Limb) => number, round?: (z: number, turn: number) => number): Omit<Mesh, 'mat'> {
  const at: number[] = [], faces: number[][] = [];
  for (const l of limbs) {
    const n = sides(l), first = at.length / 3, last = l.path.length - 1;
    l.path.forEach((p, i) => {
      const a = l.path[Math.max(0, i - 1)]!, b = l.path[Math.min(last, i + 1)]!, w = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, L = Math.hypot(w[0], w[1]) || 1, D = Math.hypot(...w) || 1;
      const u: P3 = round ? [1, 0, 0] : [-w[1] / L, w[0] / L, 0], v: P3 = round ? [0, 1, 0] : [-w[0] * w[2] / L / D, -w[1] * w[2] / L / D, L / D];
      for (let k = 0; k < n; k++) { const t = k * 2 * Math.PI / n, r = l.r[i]! * (round?.(p[2], t) ?? 1), c = Math.cos(t) * r, s = Math.sin(t) * r; at.push(p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s); }
    });
    // Seen along the limb the points of a branch run right round, those of the trunk left round.
    for (let i = 0; i < last; i++) for (let k = 0; k < n; k++) { const a = first + i * n + k, b = first + i * n + (k + 1) % n; if (round) faces.push([a, b, b + n], [a, b + n, a + n]); else faces.push([a, a + n, b + n, b]); }
    if (last > 0) { const end = Array.from({ length: n }, (_, k) => first + last * n + k); faces.push(round ? end : end.reverse()); }
  }
  return { at, faces, smooth: true };
}
export function bodiesOf(g: Plant): readonly Body[] {
  const [roots, turn] = g.roots, { path: up, r: thick } = g.trunk ?? { path: [], r: [] }, r0 = thick.at(5) ?? 50;
  // At the ground the trunk spreads into roots; higher up it is nearly round.
  const round = (z: number, t: number) => 1 + 0.34 * Math.exp(-z / (r0 * 2)) * Math.cos(roots * (t - turn)) + 0.05 * Math.cos(3 * t + z / 400);
  const marks: number[] = [], sides: number[][] = [];
  for (const { z, turn: t, long } of g.bark) {
    const on = (h: number, a: number): P3 => { const i = Math.max(1, up.findIndex((p) => p[2] > h)), p = up[i - 1]!, q = up[i]!, k = (h - p[2]) / (q[2] - p[2]), r = (thick[i - 1]! + (thick[i]! - thick[i - 1]!) * k) * round(h, a) + 2; return [p[0] + (q[0] - p[0]) * k + Math.cos(a) * r, p[1] + (q[1] - p[1]) * k + Math.sin(a) * r, h]; };
    const k = marks.length / 3;
    marks.push(...on(z, t), ...on(z + long * 0.4, t + 0.09), ...on(z + long, t + 0.03), ...on(z + long * 0.5, t - 0.05));
    sides.push([k, k + 1, k + 2, k + 3]);
  }
  const leaves = (['full', 'young', 'old', 'flower'] as const).map((age) => ({ what: 'leaf' as const, mesh: leafy([...g.rosettes.filter((r) => r.age === age).flatMap((r) => r.leaves.map(leafAt)), ...(g.flaps ?? []).filter((f) => f.age === age).map((f) => f.at)], AGE[age]) }));
  return [
    { what: 'wood', mesh: { ...tubes(g.trunk ? [g.trunk] : [], () => 14, round), mat: BARK } },
    { what: 'wood', mesh: { ...tubes(g.limbs, (l) => (l.order ? 3 : 5)), mat: g.green ? LEAF : BARK, fine: true } },
    { what: 'wood', mesh: { mat: 'm-kulit-gelap', at: marks, faces: sides, fine: true } },
    ...leaves, { what: 'fallen', mesh: leafy(g.fallen.map(leafAt), g.rosettes.some((r) => r.age === 'flower') ? 'm-bunga' : 'm-daun-gugur') },
  ];
}
