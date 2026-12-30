/** The cut faces of the open 3D view: the section on that plane, filled and hatched as on paper. */
import { BufferGeometry, Color, Float32BufferAttribute, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, ShapeUtils, Vector2, type Ray, type Scene } from 'three';
import type { Id, Piece, Region, SceneCut, Solid } from '../contracts';
import { region } from '../core/geo/region';
import { inSpace, joined, linesAround, patchesOf, planeAt, STRONG, type P3, type Patch, type Plane } from '../core/slice';
import { hatch } from '../draw/hatch';
import { flatten } from '../draw/paths';
import type { Hit3 } from './pointer';

const LIGHT = '#ececea', WHITE = '#ffffff', INK = '#6e6e74';

/** The faces of one plane. */
export function capsIn(world: Scene, dark: string, on: string) {
  // The fill lies a hair behind its hatch, and the chosen element between the two.
  const fill = (by: number) => { const m = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ vertexColors: true, side: 2, fog: false, polygonOffset: true, polygonOffsetFactor: by, polygonOffsetUnits: by })); m.frustumCulled = m.visible = false; world.add(m); return m; };
  const base = fill(2), chosen = fill(1), marks = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: INK, fog: false }));
  marks.frustumCulled = marks.visible = false;
  world.add(marks);
  let raw: readonly Patch[] = [], plane: Plane | null = null, lines: { heavy: P3[][]; fine: P3[][] } = { heavy: [], fine: [] }, gaps: { gap: number; to: number }[] = [];

  function paint(m: Mesh, list: readonly { r: Region; colour: string }[]) {
    const pos: number[] = [], col: number[] = [], c = new Color();
    for (const { r, colour } of list) {
      const rings = r.map(l => flatten(l, 2).map(([x, y]) => new Vector2(x, y))), all = rings.flat();
      if (!rings[0] || rings[0].length < 3) continue;
      c.set(colour);
      for (const t of ShapeUtils.triangulateShape(rings[0], rings.slice(1))) for (const i of t) { pos.push(...inSpace(plane!, all[i]!.x, all[i]!.y)); col.push(c.r, c.g, c.b); }
    }
    put(m, pos).setAttribute('color', new Float32BufferAttribute(col, 3));
  }
  function put(o: Mesh | LineSegments, pos: number[]) {
    o.geometry.dispose();
    o.geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3));
    o.visible = pos.length > 0;
    return o.geometry;
  }

  /** The widest a hatch was ever drawn, by its name and scale: one that would only be grey from here isn't worked out. */
  const widest = new Map<string, number>();
  let seenAt = 1, again: (() => void) | null = null, left: string[] = [], cost = 0;

  return {
    get plane() { return plane; },
    set(parts: readonly { readonly id: Id; readonly solids: readonly Solid[] }[], cut: SceneCut | null, others: readonly SceneCut[], selected: ReadonlySet<Id>, mmPerPixel: number) {
      again = null; left = [];
      plane = cut && planeAt(cut.at, cut.normal);
      raw = plane ? patchesOf(parts, plane, others.map((o) => planeAt(o.at, o.normal))) : [];
      if (!cut || !plane) { base.visible = chosen.visible = marks.visible = false; lines = { heavy: [], fine: [] }; return; }
      const done = joined(raw, cut.priority), strong = (m: Id) => cut.priority(m) >= STRONG, pos: number[] = [], found: { gap: number; lines: readonly (readonly [number, number, number, number])[] }[] = [];
      // In the hand the plane comes first; hatches that take long follow when it rests.
      const plain = !!cut.moving && cost > 6, start = performance.now();
      paint(base, done.map(({ mat, r }) => {
        const how = cut.hatchOf(mat), key = how ? `${how.id} ${cut.scale}` : '', wide = widest.get(key);
        if (how && wide !== undefined && (plain || wide / mmPerPixel < 3)) { left.push(key); return { r, colour: strong(mat) ? LIGHT : WHITE }; }
        const h = how && hatch(r, how.id, cut.scale, how.record);
        if (h?.lines.length) { found.push(h); if (Number.isFinite(h.gap)) widest.set(key, Math.max(wide ?? 0, h.gap)); }
        return { r, colour: !h || h.solid ? dark : h.grey ?? (strong(mat) ? LIGHT : WHITE) };
      }));
      if (!plain) cost = performance.now() - start;
      if (left.length && !plain) again = () => this.set(parts, cut, others, selected, seenAt);
      paint(chosen, raw.filter(p => selected.has(p.id)).map(({ r }) => ({ r, colour: on })));
      // Wide hatches first: from far away the narrow ones, which would turn grey, are left out.
      gaps = [];
      for (const h of found.sort((a, b) => b.gap - a.gap)) { for (const l of h.lines) pos.push(...inSpace(plane, l[0], l[1]), ...inSpace(plane, l[2], l[3])); gaps.push({ gap: h.gap, to: pos.length / 3 }); }
      put(marks, pos);
      const at = plane, path = (p: Piece): P3[] => { const pts = p.turn ? flatten([p, { a: p.b, b: p.a, turn: 0 }], 2) : [p.a, p.b]; return pts.map(([x, y]) => inSpace(at, x, y)); };
      const { outline, fine } = linesAround(done, strong), one = done.every(d => !cut.hatchOf(d.mat));
      lines = one ? { heavy: outline.map(path), fine: [] } : { heavy: fine.cut.map(path), fine: [...fine.edge, ...fine.skin].map(path) };
    },
    lines: () => lines,
    forScale(mmPerPixel: number) {
      seenAt = mmPerPixel;
      if (again && left.some((k) => widest.get(k)! / mmPerPixel >= 3)) again();
      let n = 0;
      for (const g of gaps) if (g.gap / mmPerPixel >= 3) n = g.to;
      marks.geometry.setDrawRange(0, n);
      marks.visible = n > 0 && base.visible;
    },
    /** The cut face the ray meets, when it comes from the open side. Otherwise where it enters the half that stays. */
    meet({ origin: o, direction: d }: Ray): { readonly hit: Hit3 | null; readonly enters: number; readonly t: number } | null {
      if (!plane) return null;
      const n = plane.normal, k = d.x * n[0] + d.y * n[1] + d.z * n[2], t = -((o.x - plane.at[0]) * n[0] + (o.y - plane.at[1]) * n[1] + (o.z - plane.at[2]) * n[2]) / k;
      if (!(k > 1e-9 && t > 0)) return null;
      const q: P3 = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t], along = (a: P3) => (q[0] - plane!.at[0]) * a[0] + (q[1] - plane!.at[1]) * a[1] + (q[2] - plane!.at[2]) * a[2], x = along(plane.u), y = along(plane.v);
      const p = raw.find(c => x >= c.box[0] && x <= c.box[2] && y >= c.box[1] && y <= c.box[3] && region.contains(c.r, [x, y]));
      return { hit: p ? { id: p.id, at: q, normal: [-n[0], -n[1], -n[2]], side: n[2] < 0 ? 'top' : n[2] > 0 ? 'bottom' : 'upright', cut: true } : null, enters: q[2], t };
    },
  };
}
