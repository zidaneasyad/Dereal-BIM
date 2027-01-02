/** Every call into a module goes through here. A module that fails gives a placeholder and can't stop the drawing. */
import type { Built, ElementRecord, Id, IssueCode, Kind, ModuleHost, ModuleSpec, Piece, Placed, PlanItem, Pt, Ring, Shape } from '../../contracts';
import { boxOf } from '../geo/region';
import { painted, withPaint } from '../paint';

export function piecesOf(r: Ring, closed: boolean): Piece[] {
  const n = closed ? r.pts.length : r.pts.length - 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => ({ a: r.pts[i]!, b: r.pts[(i + 1) % r.pts.length]!, turn: r.turns?.[i] ?? 0 }));
}
function outline(s: Shape): Piece[] {
  if (s.base === 'path') return piecesOf(s, false);
  if (s.base === 'area') return [s.outline, ...s.holes ?? []].flatMap(r => piecesOf(r, true));
  if (s.base === 'hole') return s.outline ? piecesOf(s.outline, true) : [];
  const [x, y] = s.at;
  return [{ a: [x - 100, y], b: [x + 100, y], turn: 0 }, { a: [x, y - 100], b: [x, y + 100], turn: 0 }];
}

/** False as soon as one number inside isn't finite. */
function finite(v: unknown): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (!v || typeof v !== 'object') return true;
  // Plain loops: this runs over every body of every element that changed.
  const all: readonly unknown[] = Array.isArray(v) ? v : Object.values(v);
  for (let i = 0; i < all.length; i++) { const x = all[i]; if (typeof x === 'number' ? !Number.isFinite(x) : x && typeof x === 'object' && !finite(x)) return false; }
  return true;
}

export function createHost(specs: readonly ModuleSpec[]): ModuleHost {
  const modules = new Map(specs.map(s => [s.kind, withPaint(s)])), off = new Map<Kind, string>(), failures = new Map<Kind, number>();

  function guard<T>(kind: Kind, step: string, run: (m: ModuleSpec) => T): { readonly ok: T } | { readonly why: string } {
    const m = modules.get(kind), stopped = off.get(kind);
    if (!m || stopped) return { why: stopped ?? `This app has no tool for "${kind}".` };
    try {
      const ok = run(m);
      if (finite(ok)) return { ok };
      throw new Error('a number is not finite');
    } catch (e) {
      const why = `"${kind}" failed while working out ${step}: ${e instanceof Error ? e.message : e}.`, n = (failures.get(kind) ?? 0) + 1;
      failures.set(kind, n);
      if (n >= 3) off.set(kind, `${why} It failed three times and is off until the app is reloaded.`);
      return { why };
    }
  }
  const standPlan = (kind: Kind, shape: Shape): PlanItem[] => {
    const pieces = outline(shape);
    if (!pieces.length) return [];
    const [x0, y0, x1, y1] = boxOf(pieces);
    return [{ t: 'line', pieces, pen: 'placeholder' }, { t: 'text', at: [(x0 + x1) / 2, (y0 + y1) / 2], text: kind, size: 2.5, angle: 0, align: 'centre' }];
  };
  const standIn = (kind: Kind, id: Id, shape: Shape, why: string): Built => {
    const code: IssueCode = modules.has(kind) ? 'module-failed' : 'module-missing', at: Pt | undefined = outline(shape)[0]?.a;
    return { offers: {}, parts: [], handles: [], quantities: [], issues: [{ code, level: 'error', els: [id], ...(at && { at }), say: why }] };
  };

  /** Without a position the other two steps aren't tried. */
  const lost = new WeakMap<Placed, string>();
  return {
    modules, off,
    place(el, ask): Placed {
      const r = guard(el.kind, 'its position', m => m.place(el, ask));
      if ('ok' in r) return r.ok;
      const pieces = outline(el.shape), placed: Placed = { box: pieces.length ? boxOf(pieces) : [0, 0, 0, 0], z: [0, 0], offers: {} };
      lost.set(placed, r.why);
      return placed;
    },
    build(el, placed, joined, ask) {
      const why = lost.get(placed), r = why ? { why } : guard(el.kind, 'its shape', m => m.build(el, placed, joined, ask));
      if (!('ok' in r)) return standIn(el.kind, el.id, el.shape, r.why);
      const { volume } = r.ok.offers, own = volume && painted(volume, el, placed);
      return own === volume ? r.ok : { ...r.ok, offers: { ...r.ok.offers, volume: own } };
    },
    plan(el, placed, joined, cut, ask) {
      const why = lost.get(placed), r = why ? { why } : guard(el.kind, 'its drawing', m => m.plan(el, placed, joined, cut, ask));
      return 'ok' in r ? r.ok : standPlan(el.kind, el.shape);
    },
    placeholder: (el: ElementRecord, why) => ({ built: standIn(el.k, el.id, el.shape, why), plan: standPlan(el.k, el.shape) }),
  };
}
