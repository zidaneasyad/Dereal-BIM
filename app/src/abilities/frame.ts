import type { ElementRecord, Id, LayerRecord, Mm, ModelView, Piece, Pt, SlopePlane, ZRange } from '../contracts';
import { at, band, loc, locate, meetAt, track } from '../core/geo/band';
import { inLoop } from '../core/geo/region';

/** Structural frame element participating in face/side end trimming (columns and beams). */
export interface FrameMember {
  readonly role: 'post' | 'span';
  readonly boundary: readonly Piece[];
  readonly z: ZRange;
  readonly depth: Mm;
  readonly width: Mm;
  readonly tips?: readonly Pt[];
  /** Lower and upper face, when each is one plane. */
  readonly low?: SlopePlane;
  readonly high?: SlopePlane;
  /** Joined with its own kind already, so those don't cut each other off here. */
  readonly joins?: true;
}

declare module '../contracts' {
  interface AbilityMap { frame: FrameMember }
}

export function inOrNearLoop(loop: readonly Piece[], p: Pt, tol = 1.5): boolean {
  if (inLoop(loop, p[0], p[1])) return true;
  if (loop.length === 2 && Math.abs(loop[0]!.turn) === 180 && Math.abs(loop[1]!.turn) === 180) {
    const a = loop[0]!.a, b = loop[0]!.b, cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, R = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
    return Math.hypot(p[0] - cx, p[1] - cy) <= R + tol;
  }
  if (inLoop(loop, p[0], p[1] + 1e-3) && inLoop(loop, p[0], p[1] - 1e-3)) return true;
  for (const q of loop) {
    const L = band.length(q), [s, t] = band.st(q, p);
    const ds = s < 0 ? -s : s > L ? s - L : 0;
    if (Math.hypot(ds, t) <= tol) return true;
  }
  return false;
}

/** Distance from one end of a span piece to trim back so it stops at a post face or deeper/running-through span side. */
export function trimEndDist(
  piece: Piece,
  end: 0 | 1,
  endZ: ZRange,
  myDepth: Mm,
  myId: Id,
  candidates: readonly { readonly id: Id; readonly value: FrameMember }[],
  joins = false,
): Mm {
  const T = track(piece);
  if (T.L < 2) return 0;
  const endPt = end ? piece.b : piece.a;
  let best = 0;
  for (const { id, value: f } of candidates) {
    if (id === myId || (joins && f.joins) || !(endZ[1] > f.z[0] + 1 && endZ[0] < f.z[1] - 1)) continue;
    if (f.role === 'span') {
      // A beam that runs the same way lies beside this one; only a crossing one carries it.
      const [q, r] = [f.tips?.[0], f.tips?.at(-1)], w = q && r ? [r[0] - q[0], r[1] - q[1]] as const : null;
      if (w && !piece.turn && Math.abs(w[0] * (piece.b[1] - piece.a[1]) - w[1] * (piece.b[0] - piece.a[0])) < 0.02 * Math.hypot(...w) * T.L) continue;
      if (f.depth < myDepth - 0.1) continue;
      if (Math.abs(f.depth - myDepth) <= 0.1) {
        const isCorner = !!f.tips?.some(tp => Math.hypot(tp[0] - endPt[0], tp[1] - endPt[1]) <= Math.max(f.width, 50) + 2);
        if (isCorner && myId < id) continue;
      }
    }
    if (!inOrNearLoop(f.boundary, endPt, 1.5)) continue;
    for (const edge of f.boundary) {
      if (!piece.turn && !edge.turn) {
        const px = piece.b[0] - piece.a[0], py = piece.b[1] - piece.a[1];
        const ex = edge.b[0] - edge.a[0], ey = edge.b[1] - edge.a[1];
        const den = px * ey - py * ex;
        if (Math.abs(den) < 1e-6) continue;
        const dx = edge.a[0] - piece.a[0], dy = edge.a[1] - piece.a[1];
        const u = (dx * py - dy * px) / den;
        if (u < -1e-6 || u > 1 + 1e-6) continue;
        const t = (dx * ey - dy * ex) / den;
        if (t < -1e-6 || t > 1 + 1e-6) continue;
        const s = t * T.L, d = end ? T.L - s : s;
        if (d <= 1 || d >= T.L - 1) continue;
        const fMid = end ? 1 - d / (2 * T.L) : d / (2 * T.L);
        const midPt: Pt = [piece.a[0] + px * fMid, piece.a[1] + py * fMid];
        if (inOrNearLoop(f.boundary, midPt, 1.5) && d > best) best = d;
        continue;
      }
      for (const q of meetAt(T, 0, track(edge), 0)) {
        locate(T, q[0], q[1]);
        const d = end ? T.L - loc.s : loc.s;
        if (d <= 1 || d >= T.L - 1) continue;
        const midPt = at(T, end ? T.L - d / 2 : d / 2, 0);
        if (inOrNearLoop(f.boundary, midPt, 1.5) && d > best) best = d;
      }
    }
  }
  return best;
}

/** Finds a visible post (point-shaped frame offerer) containing `pt` on the matching story or Z range. */
export function findPostAt(look: ModelView, story: Id, pt: Pt, z?: ZRange): Id | null {
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r)) continue;
    const el = r as ElementRecord;
    if (el.shape.base !== 'point') continue;
    const mod = look.modules.get(el.k);
    if (!mod?.offers.includes('frame')) continue;
    if ((look.store.get(el.layer ?? mod.defaultLayer) as LayerRecord | undefined)?.hidden) continue;
    const f = look.derive.of(el.id)?.placed.offers.frame;
    if (!f || f.role !== 'post') continue;
    if (z ? !(z[1] > f.z[0] + 1 && z[0] < f.z[1] - 1) : el.story !== story) continue;
    if (inOrNearLoop(f.boundary, pt, 2)) return el.id;
  }
  return null;
}
