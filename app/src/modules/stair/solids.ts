/** The body of a stair: a concrete waist slab, or treads between two stringers. */
import type { Id, Loop, Mm, Prism, Pt, Settings, SlopePlane, Solid } from '../../contracts';
import { pushEdges } from '../../core/edit/stretch';
import { piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { centroid, loopArea } from '../../core/geo/region';
import { type Layout, loopFrom, type Turn } from './layout';

/** Height z at s along a leg, rising g per mm. */
interface Slope { readonly s: Mm; readonly z: Mm; readonly g: number }
export const landing = (t: Turn): Loop => loopFrom([...t.sides[0], ...[...t.sides[1]].reverse()]);

/** floor: the underside of the floor at the top of the stair, when there is one. */
export function solidsOf(l: Layout, set: Settings, base: Mm, floor?: Mm): Solid[] {
  const out: Solid[] = [], h = l.half, R = l.riser, g = R / l.tread, steep = Math.hypot(1, g), z = (level: number) => base + level * R;
  const put = (loop: Loop, low: Mm, high: Mm, mat: Id) => { if (high - low > 0.01 && loop.length > 2 && loopArea(loop) > 1) out.push({ solid: 'prism', region: [loop], z: [low, high], mat }); };
  const strip = (leg: number, a: Mm, b: Mm, t0: Mm, t1: Mm) => loopFrom([l.at(leg, a, t0), l.at(leg, b, t0), l.at(leg, b, t1), l.at(leg, a, t1)]);
  /** From a sloped underside, never lower than floor, up to a level or sloped top. */
  const over = (leg: number, a: Mm, b: Mm, t0: Mm, t1: Mm, top: Mm | Slope, under: Slope, floor: Mm, mat: Id) => {
    if (b - a < 0.05) return;
    const way = l.way(leg), plane = (s: Mm, z: Mm, g: number): SlopePlane => ({ at: l.at(leg, s, 0), z, rise: [way[0] * g, way[1] * g] });
    const high = (s: Mm) => typeof top === 'number' ? top : top.z + (s - top.s) * top.g;
    // An edge that comes this close to the floor stands on it, so no sliver is left between them.
    const low = (s: Mm) => { const v = under.z + (s - under.s) * under.g; return Math.abs(v - floor) < 15 ? floor : v; };
    const cut = under.s + (floor - under.z) / under.g, ends = low(a) < floor && low(b) > floor ? [a, cut, b] : [a, b];
    ends.slice(1).forEach((q, i) => {
      const p = ends[i]!, from = Math.max(floor, low(p)), to = Math.max(floor, low(q)), flat = to - from < 0.01;
      if (typeof top === 'number' && flat) return put(strip(leg, p, q, t0, t1), from, top, mat);
      if (high(q) - from > 0.01) out.push({ solid: 'prism', region: [strip(leg, p, q, t0, t1)], z: [from, high(q)], mat, ...(typeof top !== 'number' && { top: plane(top.s, top.z, top.g) }), ...(!flat && { bottom: plane(p, from, (to - from) / (q - p)) }) });
    });
  };

  if (set.structure !== 'concrete') {
    const mat = set.structure === 'steel' ? 'm-baja' : 'm-kayu', thick = set.structure === 'steel' ? 12 : 50, tread = set.treadMaterial as Id, plate = set.treadThickness as Mm, deep = 250;
    for (const f of l.flights) {
      for (let j = 1; j <= f.n; j++) put(strip(f.leg, f.s0 + (j - 1) * l.tread - (set.nosing as Mm), f.s0 + j * l.tread, thick - h, h - thick), z(f.from + j) - plate, z(f.from + j), tread);
      const line = { s: f.s0, z: z(f.from + 1), g };
      for (const [t0, t1] of [[-h, thick - h], [h - thick, h]] as const) over(f.leg, f.s0, f.s1, t0, t1, line, { ...line, z: line.z - deep * steep }, base, mat);
    }
    for (const t of l.turns) {
      // A frame around the landing, the plate on top of it.
      const all = landing(t), inner = pushEdges({ pts: all.map(p => p.a) }, true, all.map(() => thick)), top = z(t.from + 1);
      if (!t.winders.length) {
        put(all, top - plate, top, tread);
        if (inner) out.push({ solid: 'prism', region: [all, [...piecesOf(inner, true)].reverse().map(band.reverse)], z: [Math.max(base, top - deep), top - plate], mat });
      }
      for (const w of t.winders) {
        put(w.loop, z(w.level) - plate, z(w.level), tread);
        for (const p of piecesOf({ pts: w.outer }, false)) {
          const way = band.directionAt(p, 0), side = band.st(p, w.ray[0])[1] > 0 ? -1 : 1, by = ([x, y]: Pt): Pt => [x + way[1] * thick * side, y - way[0] * thick * side];
          const wall = loopFrom([p.a, p.b, by(p.b), by(p.a)]);
          put(loopArea(wall) > 0 ? wall : [...wall].reverse().map(band.reverse), Math.max(base, z(w.level) - deep), z(w.level) + R, mat);
        }
      }
    }
    return out;
  }

  const mat = 'm-beton', waist = set.waist as Mm, f0 = set.finish as Mm, face = set.finishMaterial as Id, down = waist * steep;
  l.flights.forEach((f, i) => {
    const before = l.turns[i - 1], after = l.turns[i], rest = before && !before.winders.length ? Math.max(base, z(f.from) - waist) : base;
    // The line through the inner corners of the steps, moved down by the waist.
    const under = { s: f.s0, z: z(f.from) - down, g };
    for (let j = 1; j <= f.n; j++) {
      const a = f.s0 + (j - 1) * l.tread, step = a + l.tread, b = j < f.n ? step : Math.max(step, f.s1), top = z(f.from + j) - f0, foot = Math.max(base, top - R);
      over(f.leg, a, a + f0, -h, h, foot, under, rest, mat);
      if (f0) put(strip(f.leg, a, a + f0, -h, h), foot, top, face);
      over(f.leg, a + f0, step, -h, h, top, under, rest, mat);
      // Before winders the last step can be longer.
      if (b > step + 0.05) put(strip(f.leg, step, b, -h, h), Math.max(base, z(f.from + j) - down), top, mat);
      if (f0) put(strip(f.leg, a - (set.nosing as Mm), b, -h, h), top, top + f0, face);
    }
    // At the top the waist runs on under the floor until it meets its underside.
    if (!after && floor !== undefined) over(f.leg, f.s1, f.s0 + (floor - under.z) / g, -h, h, floor, under, base, mat);
    if (!after || after.winders.length) return;
    // The slope runs on under the landing until it meets its flat underside.
    const top = z(after.from + 1), low = Math.max(base, top - waist), end = Math.min(f.s1 + h, f.s0 + (low - under.z) / g), all = landing(after);
    over(f.leg, f.s1 + f0, end, -h, h, low, under, base, mat);
    if (!f0) return put(all, low, top, mat);
    const foot = Math.max(base, top - f0 - R), shift = (p: Pt): Pt => { const [x, y] = l.way(f.leg); return [p[0] + x * f0, p[1] + y * f0]; }, [right, left] = after.sides;
    over(f.leg, f.s1, f.s1 + f0, -h, h, foot, under, base, mat);
    put(strip(f.leg, f.s1, f.s1 + f0, -h, h), foot, top - f0, face);
    // Along the well of a U the edge goes straight to the other flight, so it keeps its own corner.
    const past = (side: readonly Pt[]) => [shift(side[0]!), ...side.slice(side.length > 2 ? 1 : 0)];
    put(loopFrom([...past(right), ...past(left).reverse()]), low, top - f0, mat);
    put(all, top - f0, top, face);
  });
  for (const w of l.turns.flatMap(t => t.winders)) {
    put(w.loop, Math.max(base, z(w.level - 1) - down), z(w.level) - f0, mat);
    if (f0) put(w.loop, z(w.level) - f0, z(w.level), face);
  }
  return out;
}

export const volumeOf = (s: Prism): number => {
  const [x, y] = centroid(s.region), at = (p: SlopePlane | undefined, flat: Mm) => p ? p.z + p.rise[0] * (x - p.at[0]) + p.rise[1] * (y - p.at[1]) : flat;
  return s.region.reduce((n, l) => n + loopArea(l), 0) * (at(s.top, s.z[1]) - at(s.bottom, s.z[0]));
};
