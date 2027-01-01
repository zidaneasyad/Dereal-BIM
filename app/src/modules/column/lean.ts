/** A slanted column: its line runs from a foot to a head, its profile stands square to that line, and each end is cut by a plane. */
import { heightAt, undersideAt } from '../../abilities/underside';
import type { Ask, ElementRecord, Loop, Mesh, Mm, ModelView, Pt, Shape, SlopePlane, Solid, ZRange } from '../../contracts';
import { gap, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { inLoop } from '../../core/geo/region';

type P3 = readonly [number, number, number];
export type Cut = 'level' | 'square' | 'along';

const cornersOf = (l: Loop): Pt[] => l.flatMap(p => p.turn ? Array.from({ length: 12 }, (_, i) => i ? band.at(p, band.length(p) * i / 12, 0) : p.a) : [p.a]);

/** The plane of what it meets at this point: the beam, floor or roof closest to the height it would have by itself. */
export function meets(ask: Ask, p: Pt, z: Mm, top: boolean): SlopePlane | null {
  const box = [p[0] - 2, p[1] - 2, p[0] + 2, p[1] + 2] as const, found: SlopePlane[] = [];
  for (const { value: f } of ask.around(box, 'frame')) if (f.role === 'span' && inLoop(f.boundary, p[0], p[1])) found.push(top ? f.low ?? { at: p, z: f.z[0], rise: [0, 0] } : f.high ?? { at: p, z: f.z[1], rise: [0, 0] });
  if (top) for (const { value } of ask.around(box, 'underside')) { const u = undersideAt(value, p); if (u) found.push(u.plane); }
  return found.reduce<SlopePlane | null>((a, b) => !a || Math.abs(heightAt(b, p) - z) < Math.abs(heightAt(a, p) - z) ? b : a, null);
}

export interface Leaning { readonly rings: (l: Loop) => readonly [low: readonly P3[], top: readonly P3[]]; readonly slice: (l: Loop, z: Mm) => Loop; readonly long: Mm }
/** foot and head: the middle of the profile at both heights. Outlines are given around [0, 0]. */
export function leaning(foot: Pt, head: Pt, z: ZRange, cuts: readonly [Cut, Cut], planes: readonly [SlopePlane | null, SlopePlane | null]): Leaning {
  const long = Math.hypot(head[0] - foot[0], head[1] - foot[1], z[1] - z[0]), ax = (head[0] - foot[0]) / long, ay = (head[1] - foot[1]) / long, az = (z[1] - z[0]) / long;
  /** A point of the profile after the shortest turn that brings the upright onto the line. */
  const turned = ([x, y]: Pt): P3 => { const k = (ax * x + ay * y) / (1 + az); return [foot[0] + x - ax * k, foot[1] + y - ay * k, z[0] - ax * x - ay * y]; };
  const along = (p: P3, t: Mm): P3 => [p[0] + ax * t, p[1] + ay * t, p[2] + az * t];
  const end = (p: P3, i: 0 | 1): P3 => {
    const pl = cuts[i] === 'along' ? planes[i] : null;
    if (pl) return along(p, (heightAt(pl, [p[0], p[1]]) - p[2]) / (az - pl.rise[0] * ax - pl.rise[1] * ay));
    return along(p, cuts[i] === 'square' ? i * long : (z[i] - p[2]) / az);
  };
  const ringOf = (l: Loop) => cornersOf(l).map(turned);
  return {
    long,
    rings: l => { const r = ringOf(l); return [r.map(p => end(p, 0)), r.map(p => end(p, 1))]; },
    slice: (l, at) => piecesOf({ pts: ringOf(l).map(p => along(p, (at - p[2]) / az)).map(p => [p[0], p[1]] as Pt) }, true),
  };
}
/** The body between two rings; with an inner outline, the shell around it. */
export function bodyOf(lean: Leaning, outer: Loop, mat: string, smooth: boolean, inner?: Loop): Solid {
  const rings = [...lean.rings(outer), ...(inner ? lean.rings(inner) : [])], n = rings[0]!.length, faces: number[][] = [], every = Array.from({ length: n }, (_, i) => i);
  for (const i of every) { const j = (i + 1) % n; faces.push([i, j, n + j, n + i]); if (inner) faces.push([2 * n + j, 2 * n + i, 3 * n + i, 3 * n + j], [j, i, 2 * n + i, 2 * n + j], [n + i, n + j, 3 * n + j, 3 * n + i]); }
  if (!inner) faces.push([...every].reverse(), every.map(i => n + i));
  return { solid: 'mesh', mat, at: rings.flat(2), faces, built: true, ...(smooth && { smooth: true as const }) } as Mesh & { readonly solid: 'mesh' };
}

/** What stands or runs at this point, that an end can hold on to. */
export function holdAt(look: ModelView, me: ElementRecord, p: Pt, z: Mm): string | null {
  let best: { id: string; far: number } | null = null;
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.id === me.id || r.story !== me.story || (r.shape.base !== 'path' && r.shape.base !== 'area' && !(r.shape.base === 'point' && look.modules.get(r.k)?.offers.includes('frame')))) continue;
    const at = look.derive.of(r.id)?.placed;
    if (!at || at.offers.datum || p[0] < at.box[0] - 1 || p[0] > at.box[2] + 1 || p[1] < at.box[1] - 1 || p[1] > at.box[3] + 1) continue;
    const ring = at.offers.frame?.boundary ?? (r.shape.base === 'area' ? piecesOf(r.shape.outline, true) : null);
    if (ring && !inLoop(ring, p[0], p[1])) continue;
    const far = z < at.z[0] ? at.z[0] - z : z > at.z[1] ? z - at.z[1] : 0;
    if (far <= 1500 && (!best || far < best.far)) best = { id: r.id, far };
  }
  return best?.id ?? null;
}
/** Where a point that lay on a shape goes when that shape changes. */
export function carried(a: Shape, b: Shape, p: Pt): Pt {
  if (a.base === 'point' && b.base === 'point') { const u = a.head ?? a.at, v = b.head ?? b.at; return [p[0] + v[0] - u[0], p[1] + v[1] - u[1]]; }
  const rings = [a, b].map(s => s.base === 'path' ? piecesOf(s, false) : s.base === 'area' ? piecesOf(s.outline, true) : []);
  const near = rings[0]!.map((q, i) => { const L = band.length(q), [s, t] = band.st(q, p); return { i, L, s, t, far: gap(band.at(q, Math.max(0, Math.min(L, s)), 0), p) }; }).sort((x, y) => x.far - y.far)[0], on = near && rings[1]![near.i];
  // Along a piece it keeps its share of the length, so the end of a beam stays its end.
  return on && near.L ? band.at(on, near.s / near.L * band.length(on), near.t) : p;
}
