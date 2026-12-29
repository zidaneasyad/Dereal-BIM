import type { DefaultsRecord, Id, ModelView, PartRef, Piece, Pt, Resolved, Side, Where, WhereApi } from '../contracts';
import { band } from './geo/band';
import { inGroups } from './group';

const lost = (say: string): { ok: false; why: 'not-found'; say: string; candidates: [] } => ({ ok: false, why: 'not-found', say, candidates: [] });
const FORMS = 'Use an id like "w12", an id with a part like "w12:end.start", or a point [x, y].';
export const isPt = (w: unknown): w is Pt => Array.isArray(w) && w.length === 2 && w.every(n => typeof n === 'number' && Number.isFinite(n));

export const refOf = (text: string): PartRef => {
  const i = text.indexOf(':');
  return i < 0 ? { el: text } : { el: text.slice(0, i), part: text.slice(i + 1) };
};
export const textOf = (r: PartRef): string => r.part ? `${r.el}:${r.part}` : r.el;

/** The first or last piece of a path, or null when the element isn't one. */
function lineOf(id: Id, look: ModelView, last: boolean): Piece | null {
  let el = look.store.element(id);
  if (el?.shape.base === 'hole') el = look.store.element(el.shape.host);
  const s = el?.shape;
  if (s?.base !== 'path') return null;
  const i = last ? s.pts.length - 2 : 0;
  return { a: s.pts[i]!, b: s.pts[i + 1]!, turn: s.turns?.[i] ?? 0 };
}

/** Fast baseline resolver: ids, "id:part", groups, points, and basic side/end words. Semantic queries load lazily via setWhere. */
const basic: WhereApi = {
  element(w, look) {
    if (typeof w !== 'string') return lost(`${JSON.stringify(w)} doesn't name one element. ${FORMS}`);
    const r = refOf(w);
    return look.store.element(r.el) ? { ok: true, value: r } : lost(`There is no element ${r.el}. ${FORMS}`);
  },
  elements(w, look) {
    const out: PartRef[] = [];
    for (const one of Array.isArray(w) && !isPt(w) ? w as readonly Where[] : [w as Where]) {
      if (typeof one === 'string' && look.store.get(one)?.k === 'group') { out.push(...inGroups(look.store, g => g.includes(one)).map(e => ({ el: e.id }))); continue; }
      const r = basic.element(one, look);
      if (!r.ok) return r;
      out.push(r.value);
    }
    return { ok: true, value: out };
  },
  point(w, look): Resolved<Pt> {
    if (isPt(w)) return { ok: true, value: w };
    const r = basic.element(w, look);
    if (!r.ok) return lost(`${JSON.stringify(w)} isn't a place. ${FORMS}`);
    const { el, part } = r.value, line = lineOf(el, look, part === 'end.end');
    if (line && part === 'end.start') return { ok: true, value: line.a };
    if (line && part === 'end.end') return { ok: true, value: line.b };
    const s = look.store.element(el)!.shape;
    if (!part && s.base === 'point') return { ok: true, value: s.at };
    const at = look.derive.of(el)?.built.parts.find(p => p.name === part)?.at;
    if (!at) return lost(`${w} isn't one place. Name a part, such as "${el}:end.start".`);
    return { ok: true, value: isPt(at) ? at : band.at(at as Piece, band.length(at as Piece) / 2, 0) };
  },
  side(w, of, look): Resolved<Side> {
    if (w === 'left' || w === 'right') return { ok: true, value: w };
    if (w === 'outside' || w === 'inside') {
      let el = look.store.element(of.el);
      if (el?.shape.base === 'hole') el = look.store.element(el.shape.host);
      const d = el ? look.store.get(`d-${el.k}`) as DefaultsRecord | undefined : undefined;
      const flip = Boolean(el && (el.set?.flip ?? d?.set?.flip));
      return { ok: true, value: (w === 'outside') !== flip ? 'left' : 'right' };
    }
    const toward = typeof w === 'object' && 'toward' in w, line = lineOf(of.el, look, false);
    if (typeof w !== 'object' || !line) return lost('Name the side as "left", "right", or as {"toward": [x, y]}.');
    const p = basic.point(toward ? w.toward : (w as { away: Where }).away, look);
    if (!p.ok) return p;
    return { ok: true, value: (band.st(line, p.value)[1] >= 0) === toward ? 'left' : 'right' };
  },
  end(w, of, look) {
    if (w === 'start' || w === 'end') return { ok: true, value: w };
    const a = lineOf(of.el, look, false), b = lineOf(of.el, look, true);
    if (typeof w !== 'object' || !a || !b) return lost('Name the end as "start", "end", or as {"near": [x, y]}.');
    const near = 'near' in w, p = basic.point(near ? w.near : w.far, look);
    if (!p.ok) return p;
    const d = (q: Pt) => Math.hypot(q[0] - p.value[0], q[1] - p.value[1]);
    return { ok: true, value: (d(a.a) <= d(b.b)) === near ? 'start' : 'end' };
  },
};

let active: WhereApi = basic;
export const setWhere = (next: WhereApi): void => { active = next; };

export const where: WhereApi = {
  element: (w, look) => active.element(w, look),
  elements: (w, look) => active.elements(w, look),
  point: (w, look) => active.point(w, look),
  side: (w, of, look) => active.side(w, of, look),
  end: (w, of, look) => active.end(w, of, look),
};
