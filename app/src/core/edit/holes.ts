/** Where an opening sits in its host: distances from the faces of what meets the host, room to fit, and moving it. */
import type { Derived, DeriveApi, ElementRecord, HoleShape, Id, Mm, ModelView, Piece, Pt, Refusal, Side, Tx, ZRange } from '../../contracts';
import { at, band, dirAt, loc, locate, track } from '../geo/band';
import { shown } from '../tool/hit';
import { nameOf, no, show } from './transform';

type Run = readonly [from: Mm, to: Mm];
/** The same question as Ask.clearRun, so a module and a command get the same answer. */
export type Clear = (side: Side, s: Mm) => Run | null;
export type Hold = NonNullable<HoleShape['hold']>;
export interface Host { readonly id: Id; readonly line: Piece; readonly L: Mm; readonly across: Run; readonly z: ZRange; readonly clear: Clear; readonly ends: Run }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** From the finished joints of a strip; anything else is free from end to end. */
function clearOf(d: Derived, L: Mm): Clear {
  const strip = d.placed.strip, slices = d.joined?.slices;
  if (!strip || !slices) return (_, s) => s >= 0 && s <= L ? [0, L] : null;
  const T = track(strip.axis), known = new Map<Side, [Mm, Mm][][]>();
  const spans = (side: Side) => {
    let all = known.get(side);
    if (all) return all;
    const t = side === 'left' ? strip.layers.at(-1)!.t1 : strip.layers[0]!.t0;
    known.set(side, all = slices.map(slice => {
      const out: [Mm, Mm][] = [];
      const found = slice.lines.flatMap(({ piece, open }) => {
        if (!open) return [];
        const on = [piece.a, piece.b, band.at(piece, band.length(piece) / 2, 0)].map(p => { locate(T, p[0], p[1]); return [loc.s, loc.t] as const; });
        return on.every(x => Math.abs(x[1] - t) < 0.1) ? [[Math.min(on[0]![0], on[1]![0]), Math.max(on[0]![0], on[1]![0])] as const] : [];
      }).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of found) { const last = out.at(-1); if (last && a <= last[1] + 0.1) last[1] = Math.max(last[1], b); else out.push([a, b]); }
      return out;
    }));
    return all;
  };
  return (side, s) => {
    let run: Run = [-Infinity, Infinity];
    for (const slice of spans(side)) {
      const here = slice.find(x => s >= x[0] - 0.05 && s <= x[1] + 0.05);
      if (!here) return null;
      run = [Math.max(run[0], here[0]), Math.min(run[1], here[1])];
    }
    return run[0] < run[1] ? run : null;
  };
}

/** How far from an end the free stretch is looked for. The first one is past almost every meeting wall, so one question is usually enough. */
const PROBES = [151, 311, 631, 1271, 71, 31, 11, 1];
/** The face of what meets the host at one end: distances count from there. from and to: only this part of the host. */
export function endAt(clear: Clear, end: boolean, to: Mm, from: Mm = 0): Mm {
  const first = (side: Side) => {
    for (const p of PROBES) { const r = p < to - from ? clear(side, end ? to - p : from + p) : null; if (r) return end ? r[1] : r[0]; }
    return end ? to : from;
  };
  return clamp(end ? Math.min(first('left'), first('right')) : Math.max(first('left'), first('right')), from, to);
}
export const endsOf = (clear: Clear, to: Mm, from: Mm = 0): Run => [endAt(clear, false, to, from), endAt(clear, true, to, from)];
/** The free stretch around s, clear on both sides of the host. */
export function freeAt(clear: Clear, L: Mm, s: Mm): Run | null {
  const a = clear('left', s), b = clear('right', s);
  return a && b ? [Math.max(a[0], b[0], 0), Math.min(a[1], b[1], L)] : null;
}
/** Where the record puts the opening, from edge to edge of its frame. */
export function spanOf(s: HoleShape, width: Mm, [e0, e1]: Run): Run {
  const dist = s.dist ?? 0, a = s.hold === 'end' ? e1 - dist - width : s.hold === 'middle' ? (e0 + e1 - width) / 2 + dist : e0 + dist;
  return [a, a + width];
}
/** The other way round: what to save so that it stays at [a, b]. */
export function holdFor([a, b]: Run, hold: Hold, [e0, e1]: Run): { readonly hold: Hold; readonly dist: Mm } {
  const dist = hold === 'end' ? e1 - b : hold === 'middle' ? (a + b - e0 - e1) / 2 : a - e0;
  return { hold: hold === 'nearer' ? 'start' : hold, dist };
}

export function hostOf(derive: DeriveApi, id: Id): Host | null {
  const d = derive.of(id), h = d?.placed.offers.hosting;
  if (!d || h?.axis.length !== 1) return null;
  const line = h.axis[0]!, L = band.length(line), clear = clearOf(d, L);
  return { id, line, L, across: h.across, z: h.z, clear, ends: endsOf(clear, L) };
}
/** The host under a point, or the closest one within reach beside it. */
export function hostAt(look: Pick<ModelView, 'store' | 'derive' | 'modules'>, p: Pt, reach: Mm, story: Id): { readonly host: Host; readonly s: Mm } | null {
  let best: { id: Id; s: Mm; d: number } | null = null;
  for (const el of shown(look as ModelView, 'all')) {
    const h = el.story === story ? look.derive.of(el.id)?.placed.offers.hosting : undefined;
    if (h?.axis.length !== 1) continue;
    const [s, t] = band.st(h.axis[0]!, p), [t0, t1] = h.across, out = Math.max(t0 - t, t - t1, 0);
    if (s < 0 || s > band.length(h.axis[0]!) || out > reach) continue;
    const d = out * 1000 + Math.abs(t - (t0 + t1) / 2);
    if (!best || d < best.d) best = { id: el.id, s, d };
  }
  const host = best && hostOf(look.derive, best.id);
  return host && { host, s: best!.s };
}

export interface Fit { readonly span: Run; readonly free: Run; /** Which face of the free stretch is closer. */ readonly side: 'start' | 'end' }
/**
 * An opening with its middle near s. It stops at the walls that meet the host instead of running into them.
 * dist: exactly this far from the closer one. step: round the distance to this.
 */
export function fitAt(h: Host, s: Mm, width: Mm, { dist, step = 0 }: { readonly dist?: Mm; readonly step?: Mm } = {}): Fit {
  const free = freeAt(h.clear, h.L, s) ?? h.ends, [r0, r1] = free, side = s - r0 <= r1 - s ? 'start' : 'end', room = r1 - r0 - width;
  const even = (v: Mm) => step ? Math.round(v / step) * step : v, centred = Math.abs(s - (r0 + r1) / 2) < 0.05;
  let a: Mm;
  if (dist !== undefined) a = side === 'start' ? r0 + dist : r1 - dist - width;
  else if (centred || room < 0) a = r0 + room / 2;
  else a = side === 'start' ? r0 + clamp(even(s - width / 2 - r0), 0, room) : r1 - width - clamp(even(r1 - s - width / 2), 0, room);
  return { span: [a, a + width], free, side };
}
/** What stands in the middle of the whole host stays there; everything else is held from the closer side. */
export function holdOfFit(h: Host, f: Fit, typed: boolean): Hold {
  const whole = Math.abs(f.free[0] - h.ends[0]) < 0.05 && Math.abs(f.free[1] - h.ends[1]) < 0.05;
  return !typed && whole && Math.abs(f.span[0] + f.span[1] - f.free[0] - f.free[1]) < 0.05 ? 'middle' : f.side;
}

export interface Seat { readonly el: ElementRecord; readonly shape: HoleShape; readonly host: Host; readonly span: Run; readonly free: Run }
/** An opening as it stands now. */
export function seatOf(look: Pick<ModelView, 'store' | 'derive'>, id: Id): Seat | null {
  const el = look.store.element(id), span = look.derive.of(id)?.placed.hole?.s, host = el?.shape.base === 'hole' && span ? hostOf(look.derive, el.shape.host) : null;
  return host && span ? { el: el!, shape: el!.shape as HoleShape, host, span, free: freeAt(host.clear, host.L, (span[0] + span[1]) / 2) ?? host.ends } : null;
}
/** What the panel shows: the distance to the wall it is measured from, also when that wall meets the host halfway. */
export function heldAt(look: Pick<ModelView, 'store' | 'derive'>, id: Id): { readonly hold: Hold; readonly dist: Mm } | null {
  const s = seatOf(look, id);
  return s && holdFor(s.span, s.shape.hold ?? 'start', s.free);
}

/** Pulling "middle" moves an opening along its host or to another one; pulling a jamb makes it wider or narrower. */
export function pullHole(tx: Tx, el: ElementRecord, part: string | undefined, to: Pt, look: ModelView): Refusal | void {
  const now = seatOf(look, el.id), jamb = part === 'jamb.start' || part === 'jamb.end';
  if (!now) return no('not-for-this-element', `${nameOf(el)} has no host it can move along.`);
  const [a, b] = now.span;
  if (jamb) {
    const s = band.st(now.host.line, to)[0], span: Run = part === 'jamb.start' ? [s, b] : [a, s], width = span[1] - span[0];
    const def = look.modules.get(el.k)?.settings.find(d => d.key === 'width');
    if (!def) return no('not-for-this-element', `${nameOf(el)} has no width to change.`);
    if (width < (def.min ?? 1) || width > (def.max ?? Infinity)) return no('out-of-range', `The width of ${nameOf(el)} must be from ${show(def.min ?? 1)} to ${show(def.max ?? 1e5)}.`);
    tx.patchSettings(el.id, { width });
    return tx.patchShape(el.id, holdFor(span, now.shape.hold ?? 'start', now.host.ends));
  }
  const goal = hostAt(look, to, 1, el.story), host = goal?.host ?? now.host, f = fitAt(host, goal?.s ?? band.st(host.line, to)[0], b - a);
  tx.patchShape(el.id, { host: host.id, ...holdFor(f.span, holdOfFit(host, f, false), host.ends) });
}

// ───────────── drawing in a host

export interface Local {
  /** Width of the straight frame: the same as the opening, or its chord in a curve. */
  readonly w: Mm;
  /** u along the frame from the start jamb, t across the host as everywhere. At the two jambs a point follows the cut of a curved host. */
  p(u: Mm, t: Mm): Pt;
  /** Four sides, material on the left. */
  box(u0: Mm, u1: Mm, t0: Mm, t1: Mm): Piece[];
  /** Along the host itself, so curved in a curve; more = longer at both ends. */
  along(t: Mm, more?: Mm): Piece;
  /** The outline between two such lines. */
  strip(t0: Mm, t1: Mm, more?: Mm): Piece[];
}
/** ref: the t where the frame touches both jambs exactly. */
export function localOf(line: Piece, [a, b]: Run, ref: Mm): Local {
  const T = track(line), A = at(T, a, ref), B = at(T, b, ref), w = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, d = [(B[0] - A[0]) / w, (B[1] - A[1]) / w] as const;
  const p = (u: Mm, t: Mm): Pt => {
    if (!T.arc || (u > 0 && u < w)) return [A[0] + d[0] * u - d[1] * (t - ref), A[1] + d[1] * u + d[0] * (t - ref)];
    const e = dirAt(T, u <= 0 ? a : b), k = (t - ref) / (e[0] * d[0] + e[1] * d[1]), from = u <= 0 ? A : B;
    return [from[0] - e[1] * k, from[1] + e[0] * k];
  };
  const box = (u0: Mm, u1: Mm, t0: Mm, t1: Mm): Piece[] => {
    const c = [p(u0, t0), p(u1, t0), p(u1, t1), p(u0, t1)];
    return c.map((q, i) => ({ a: q, b: c[(i + 1) % 4]!, turn: 0 }));
  };
  const along = (t: Mm, more = 0): Piece => ({ a: at(T, a - more, t), b: at(T, b + more, t), turn: line.turn * (b - a + 2 * more) / (T.L || 1) });
  const strip = (t0: Mm, t1: Mm, more = 0): Piece[] => { const r = along(t0, more), l = band.reverse(along(t1, more)); return [r, { a: r.b, b: l.a, turn: 0 }, l, { a: l.b, b: r.a, turn: 0 }]; };
  return { w, p, box, along, strip };
}
