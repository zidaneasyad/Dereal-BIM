import type { AnyRecord, ElementRecord, Id, LayerRecord, Mm, ModelView, PartRef, Piece, Pt, Tx } from '../contracts';
import { band } from '../core/geo/band';
import { cross, dot, sub, unit } from '../core/geo/vec';

/** A reference datum line (such as a structural axis) shown across storeys, sections, elevations, and 3D views. */
export interface DatumLine {
  readonly piece: Piece;
  readonly label: string;
  /** Bubble diameter on paper in mm. */
  readonly bubble: Mm;
  readonly bubbles: 'start' | 'end' | 'both';
  /** Where bubbles appear on upright lines in sections and elevations. */
  readonly secBubbles: 'top' | 'bottom' | 'both';
  readonly onStories: 'all' | 'own' | readonly Id[];
}

export const datumOnStory = (d: DatumLine, ownStory: Id, targetStory: Id): boolean =>
  d.onStories === 'all' || targetStory === ownStory || (d.onStories !== 'own' && d.onStories.includes(targetStory));

declare module '../contracts' {
  interface AbilityMap { datum: DatumLine }
}

const d2 = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const isDatum = (look: ModelView, r: AnyRecord | undefined) => !!r && 'shape' in r && !!look.modules.get((r as ElementRecord).k)?.offers.includes('datum');
const datumPiece = (el: ElementRecord | undefined): Piece | null =>
  el?.shape.base === 'path' && el.shape.pts.length >= 2 ? { a: el.shape.pts[0]!, b: el.shape.pts[1]!, turn: el.shape.turns?.[0] ?? 0 } : null;
export const compareAxisLabels = (a: string, b: string) => {
  const na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
  return na !== nb ? (na ? 1 : -1) : a.localeCompare(b, undefined, { numeric: true });
};
export const axisLinks = (prefix: string, ids: readonly Id[]): Record<string, PartRef> =>
  Object.fromEntries(ids.map((el, i) => [`${prefix}.${i}`, { el, part: 'ref' }]));

export function findAxesAt(look: ModelView, story: Id, pt: Pt, tol = 2): readonly Id[] {
  const hits: [Id, number, Pt][] = [];
  for (const r of look.store.project.records.values()) {
    if (!isDatum(look, r)) continue;
    const el = r as ElementRecord, d = !(look.store.get(el.layer ?? look.modules.get(el.k)!.defaultLayer) as LayerRecord | undefined)?.hidden && look.derive.of(el.id)?.placed.offers.datum;
    if (!d || !datumOnStory(d, el.story, story)) continue;
    const [s, t] = band.st(d.piece, pt);
    if (Math.abs(t) <= tol && s >= -tol && s <= band.length(d.piece) + tol) hits.push([el.id, Math.abs(t), unit(sub(d.piece.b, d.piece.a))]);
  }
  hits.sort((a, b) => a[1] - b[1]);
  const p: [Id, number, Pt][] = [];
  for (const h of hits) if (!p.length || Math.abs(cross(p[0]![2], h[2])) > 0.01) { p.push(h); if (p.length === 2) break; }
  const nm = (id: Id) => { const r = look.store.element(id); return String(r?.set?.name ?? r?.label ?? id); };
  return p.map(h => h[0]).sort((a, b) => compareAxisLabels(nm(a), nm(b)));
}

const wrap = (d: number) => { const x = ((d + 180) % 360 + 360) % 360 - 180; return x <= -180 ? x + 360 : x; };
const ang = (a: Piece, b: Piece) => wrap((Math.atan2(b.b[1] - b.a[1], b.b[0] - b.a[0]) - Math.atan2(a.b[1] - a.a[1], a.b[0] - a.a[0])) * 180 / Math.PI);
function followAxes(oldAt: Pt, oldAngle: number, e: readonly { oldPiece: Piece; newPiece: Piece; changed: boolean }[]): { at: Pt; angle: number } | null {
  if (!e.length || !e.some(x => x.changed)) return null;
  if (e.length >= 2) {
    const x = (a: Piece, b: Piece): Pt | null => {
      const da = sub(a.b, a.a), db = sub(b.b, b.a), den = cross(da, db);
      if (Math.abs(den) < 1e-6) return null;
      const t = cross(sub(b.a, a.a), db) / den;
      return [a.a[0] + da[0] * t, a.a[1] + da[1] * t];
    };
    const [a0, a1] = e, c0 = x(a0!.oldPiece, a1!.oldPiece), c1 = x(a0!.newPiece, a1!.newPiece);
    if (!c0 || !c1) return null;
    const ox = oldAt[0] - c0[0], oy = oldAt[1] - c0[1], r0 = ang(a0!.oldPiece, a0!.newPiece);
    if (Math.abs(r0 - ang(a1!.oldPiece, a1!.newPiece)) < 0.05 && Math.abs(r0) > 1e-4) {
      const r = r0 * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
      return { at: [c1[0] + ox * c - oy * s, c1[1] + ox * s + oy * c], angle: wrap(oldAngle + r0) };
    }
    return { at: [c1[0] + ox, c1[1] + oy], angle: oldAngle };
  }
  const { oldPiece: o, newPiece: n } = e[0]!, u0 = unit(sub(o.b, o.a)), u1 = unit(sub(n.b, n.a)), n0: Pt = [-u0[1], u0[0]], n1: Pt = [-u1[1], u1[0]];
  if (dot(u0, u1) > 1 - 1e-9) {
    const da = dot(sub(n.a, o.a), u0), ds = Math.abs(da - dot(sub(n.b, o.b), u0)) < 1 ? da : 0, dt = dot(sub(n.a, o.a), n0);
    return { at: [oldAt[0] + u0[0] * ds + n0[0] * dt, oldAt[1] + u0[1] * ds + n0[1] * dt], angle: oldAngle };
  }
  const p = (q: Piece): Pt => d2(o.a, n.a) < 1e-3 ? q.a : d2(o.b, n.b) < 1e-3 ? q.b : [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2];
  const d = sub(oldAt, p(o)), p1 = p(n), s = dot(d, u0), t = dot(d, n0);
  return { at: [p1[0] + u1[0] * s + n1[0] * t, p1[1] + u1[1] * s + n1[1] * t], angle: wrap(oldAngle + ang(o, n)) };
}

function idsFor(links: ElementRecord['links'], prefix: string): Id[] {
  if (!links) return [];
  const head = `${prefix}.`, out: { i: number; el: Id }[] = [];
  for (const k in links) if (k.startsWith(head) && links[k]?.el) out.push({ i: Number(k.slice(head.length)), el: links[k]!.el });
  return out.length <= 1 ? (out.length ? [out[0]!.el] : []) : out.sort((a, b) => a.i - b.i).map(x => x.el);
}

type Changed = ReadonlyMap<Id, { readonly before?: AnyRecord; readonly after?: AnyRecord; readonly followed?: boolean }>;
/** Handles both relinking on direct element edits and following linked datum lines. */
export function syncAxisLinks(
  tx: Tx,
  look: ModelView,
  changed: Changed,
  kind: string,
  pointsOf: (el: ElementRecord, angle: number) => readonly { readonly prefix: string; readonly pt: Pt }[],
  onFollow: (el: ElementRecord, res: readonly ({ readonly at: Pt; readonly angle: number } | null)[]) => void,
): void {
  const datums = new Map<Id, { oldPiece: Piece; newPiece: Piece }>();
  let anyDirect = false;
  for (const [id, c] of changed) {
    const r = (c.after ?? c.before) as ElementRecord | undefined;
    if (r?.k === kind && !c.followed) anyDirect = true;
    if (!c.before || !c.after || !isDatum(look, c.after)) continue;
    const o = datumPiece(c.before as ElementRecord), n = datumPiece(c.after as ElementRecord);
    if (o && n && (d2(o.a, n.a) > 1e-4 || d2(o.b, n.b) > 1e-4)) datums.set(id, { oldPiece: o, newPiece: n });
  }
  if (!anyDirect && !datums.size) return;
  const cache = new Map<Id, Piece | null>();
  const entries = (ids: readonly Id[]) => ids.flatMap(id => {
    const ch = datums.get(id);
    if (ch) return [{ ...ch, changed: true }];
    if (!cache.has(id)) cache.set(id, datumPiece(tx.element(id)));
    const p = cache.get(id);
    return p ? [{ oldPiece: p, newPiece: p, changed: false }] : [];
  });
  const list = datums.size ? look.store.project.records.values() : changed.keys();
  for (const raw of list) {
    const id = typeof raw === 'string' ? raw : raw.id;
    const now = tx.element(id);
    if (!now || now.k !== kind) continue;
    const c = changed.get(id), angle = (now.shape as { angle?: number }).angle ?? 0, pts = pointsOf(now, angle);
    if (c && !c.followed && c.after) {
      const bEl = c.before && 'shape' in c.before ? c.before as ElementRecord : undefined;
      const bAng = (bEl?.shape as { angle?: number } | undefined)?.angle ?? 0, bPts = bEl ? pointsOf(bEl, bAng) : null;
      let next: Record<string, PartRef> | undefined;
      for (let i = 0; i < pts.length; i++) {
        const { prefix, pt } = pts[i]!, oldPt = bPts?.[i]?.pt;
        if (oldPt && d2(oldPt, pt) <= 0.1) continue;
        if (oldPt) {
          const ids = idsFor(now.links, prefix);
          if (ids.some(x => datums.has(x))) {
            const exp = followAxes(oldPt, bAng, entries(ids));
            if (exp && d2(exp.at, pt) <= 2) continue;
          }
        }
        next ??= Object.fromEntries(Object.entries(now.links ?? {}));
        for (const k of Object.keys(next)) if (k === prefix || k.startsWith(`${prefix}.`)) delete next[k];
        Object.assign(next, axisLinks(prefix, findAxesAt(look, now.story, pt)));
      }
      if (next) tx.patch(id, { links: (Object.keys(next).length ? next : null) as Record<string, PartRef> });
      continue;
    }
    if (!datums.size) continue;
    const res = pts.map(({ prefix, pt }) => {
      const ids = idsFor(now.links, prefix);
      return ids.some(x => datums.has(x)) ? followAxes(pt, angle, entries(ids)) : null;
    });
    if (res.some(Boolean)) onFollow(now, res);
  }
}
