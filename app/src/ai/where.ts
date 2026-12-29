import type { Box, Candidate, CompositeRecord, DefaultsRecord, ElementRecord, FindQuery, Id, ModelView, PartRef, Piece, Pt, Region, Resolved, ResolvedElement, Side, Where, WhereApi } from '../contracts';
import type { band as bandFn } from '../core/geo/band';
import type { centroid as centroidFn, region as regionFn } from '../core/geo/region';
import type { inGroups as inGroupsFn } from '../core/group';

export interface SemanticWhereDeps {
  readonly band: typeof bandFn;
  readonly region: typeof regionFn;
  readonly centroid: typeof centroidFn;
  readonly inGroups: typeof inGroupsFn;
}

const err = (why: 'not-found' | 'ambiguous', say: string, candidates: readonly Candidate[] = []): { ok: false; why: 'not-found' | 'ambiguous'; say: string; candidates: readonly Candidate[] } =>
  ({ ok: false, why, say, candidates: candidates.slice(0, 8) });
const lost = (say: string) => err('not-found', say);
const FORMS = 'Use an id, label, room/axis name, [x, y], {on,from,dist}, {between:[a,b]}, {near}, {cross:[a,b]}, {at,plus}, or {find}.';
const isPt = (w: unknown): w is Pt => Array.isArray(w) && w.length === 2 && w.every(n => typeof n === 'number' && Number.isFinite(n));
const VALID_FIND = new Set(['kind', 'type', 'layer', 'story', 'label', 'thickness', 'set', 'inside', 'hasIssue']);
const NUM_OPS = new Set(['lt', 'gt', 'min', 'max']);
const fmtW = (w: unknown) => (w === undefined ? 'empty selector' : JSON.stringify(w));

function checkNumFilter(key: string, spec: unknown): string | null {
  if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) return null;
  for (const [op, val] of Object.entries(spec)) {
    if (!NUM_OPS.has(op)) return `Unknown filter operator "${op}" for "${key}". Use a value or { lt, gt, min, max } with numbers.`;
    if (typeof val !== 'number' || !Number.isFinite(val)) return `Filter operator "${op}" for "${key}" needs a finite number.`;
  }
  return null;
}

export function validateFind(q: unknown): string | null {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return 'find filter must be an object, such as { kind: "wall" }.';
  for (const [k, v] of Object.entries(q)) {
    if (!VALID_FIND.has(k)) return `Unknown find filter "${k}". Valid filters: ${[...VALID_FIND].join(', ')}.`;
    if (k === 'thickness') { const e = checkNumFilter('thickness', v); if (e) return e; }
    if (k === 'set') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return 'find "set" must be an object of setting names and values.';
      for (const [sk, sv] of Object.entries(v)) { const e = checkNumFilter(`set.${sk}`, sv); if (e) return e; }
    }
  }
  return null;
}

function matchValue(actual: unknown, want: unknown): boolean {
  if (want && typeof want === 'object' && !Array.isArray(want)) {
    if (typeof actual !== 'number' || !Number.isFinite(actual)) return false;
    const ops = want as Record<string, number>;
    if (ops.lt !== undefined && !(actual < ops.lt)) return false;
    if (ops.gt !== undefined && !(actual > ops.gt)) return false;
    if (ops.min !== undefined && !(actual >= ops.min)) return false;
    if (ops.max !== undefined && !(actual <= ops.max)) return false;
    return true;
  }
  return JSON.stringify(actual) === JSON.stringify(want);
}

const isFind = (w: unknown): w is FindQuery => !!w && typeof w === 'object' && 'find' in w;

const refOf = (text: string): PartRef => {
  const i = text.indexOf(':');
  return i < 0 ? { el: text } : { el: text.slice(0, i), part: text.slice(i + 1) };
};

const elements = (look: ModelView) => [...look.store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r);
const distPt = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boxIn = (b: Box, inB: Box) => b[0] >= inB[0] && b[1] >= inB[1] && b[2] <= inB[2] && b[3] <= inB[3];

function resolvedOf(el: ElementRecord, look: ModelView): ResolvedElement {
  const d = look.store.get(`d-${el.k}`) as DefaultsRecord | undefined;
  return { id: el.id, kind: el.k, shape: el.shape, type: el.type ?? d?.type, label: el.label, links: el.links ?? {}, edges: el.edges ?? {}, set: { ...(d?.set ?? {}), ...(el.set ?? {}) } };
}

function lineOf(id: Id, look: ModelView, last: boolean): Piece | null {
  let el = look.store.element(id);
  if (el?.shape.base === 'hole') el = look.store.element(el.shape.host);
  const s = el?.shape;
  if (s?.base !== 'path') return null;
  const i = last ? s.pts.length - 2 : 0;
  return { a: s.pts[i]!, b: s.pts[i + 1]!, turn: s.turns?.[i] ?? 0 };
}

function refLineOf(r: PartRef, look: ModelView): Piece | null {
  if (r.part) {
    const at = look.derive.of(r.el)?.built.parts.find(p => p.name === r.part)?.at;
    if (at && 'turn' in at) return at;
  }
  const ax = look.derive.of(r.el)?.placed.offers.axis?.pieces[0];
  return ax ?? lineOf(r.el, look, false);
}

function thickOf(el: ElementRecord, look: ModelView): number | null {
  const strip = look.derive.of(el.id)?.placed.strip;
  if (strip?.layers.length) return strip.layers.at(-1)!.t1 - strip.layers[0]!.t0;
  const r = resolvedOf(el, look);
  const c = r.type ? look.store.get(r.type) as CompositeRecord | undefined : undefined;
  if (c?.skins) return c.skins.reduce((n, s) => n + s.t, 0);
  return typeof r.set.thickness === 'number' ? r.set.thickness : null;
}

export function createSemanticWhere({ band, region, centroid, inGroups }: SemanticWhereDeps): WhereApi {
  const midOf = (p: Piece) => band.at(p, band.length(p) / 2, 0);

  function anchorOf(el: ElementRecord, look: ModelView): Pt {
    const d = look.derive.of(el.id), rm = d?.built.offers.room;
    if (rm) return centroid(rm.region);
    const s = el.shape;
    if (s.base === 'point') return s.at;
    if (s.base === 'path') { const p = lineOf(el.id, look, false); return p ? midOf(p) : s.pts[0]!; }
    if (s.base === 'area') return s.outline.pts[0]!;
    const b = d?.placed.box;
    return b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [0, 0];
  }

  const cand = (el: ElementRecord, look: ModelView): Candidate => {
    const name = el.label ?? el.id, s = el.shape;
    const info = s.base === 'path' ? `${Math.round(band.length({ a: s.pts[0]!, b: s.pts[1]!, turn: s.turns?.[0] ?? 0 }))} mm` : el.k;
    return { ref: el.id, short: `${name} (${info})`, at: anchorOf(el, look) };
  };

  function distToPiece(p: Piece, q: Pt): number {
    const [s, t] = band.st(p, q), L = band.length(p);
    return Math.hypot(t, Math.max(0, -s, s - L));
  }

  function distToEl(el: ElementRecord, target: Pt, look: ModelView): number {
    const d = look.derive.of(el.id), l = refLineOf({ el: el.id }, look);
    if (l) return distToPiece(l, target);
    const b = d?.placed.box;
    if (!b) return distPt(anchorOf(el, look), target);
    return Math.hypot(Math.max(b[0] - target[0], 0, target[0] - b[2]), Math.max(b[1] - target[1], 0, target[1] - b[3]));
  }

  function roomOf(w: Where, look: ModelView): Region | null {
    const r = api.element(w, look);
    if (!r.ok) return null;
    return look.derive.of(r.value.el)?.built.offers.room?.region ?? null;
  }

  function probesOf(el: ElementRecord, look: ModelView): readonly (readonly [Pt, Pt])[] {
    const d = look.derive.of(el.id), l = d?.placed.strip?.axis ?? lineOf(el.id, look, false);
    if (!l) return [];
    const L = band.length(l), half = (thickOf(el, look) ?? 0) / 2 + 40;
    const off = d?.placed.strip?.layers;
    const tL = off ? off.at(-1)!.t1 + 30 : half, tR = off ? off[0]!.t0 - 30 : -half;
    return [0.15, 0.35, 0.5, 0.65, 0.85].map(k => [band.at(l, L * k, tL), band.at(l, L * k, tR)]);
  }

  function facesRoom(el: ElementRecord, rm: Region, look: ModelView, within = 50): boolean {
    const d = look.derive.of(el.id);
    const faces = d?.built.offers.faces;
    if (faces?.length) {
      for (const f of faces) {
        const L = band.length(f.line), sign = f.open === 'left' ? 1 : -1;
        for (const k of [0.2, 0.5, 0.8]) if (region.contains(rm, band.at(f.line, L * k, sign * 30))) return true;
      }
    }
    const pr = probesOf(el, look);
    if (pr.some(([a, b]) => region.contains(rm, a) || region.contains(rm, b))) return true;
    const edge = rm[0] ?? [];
    return edge.some(p => distToEl(el, midOf(p), look) <= within);
  }

  function touchesSeg(el: ElementRecord, a: Pt, b: Pt, look: ModelView): boolean {
    const seg: Piece = { a, b, turn: 0 }, l = refLineOf({ el: el.id }, look);
    if (l) return band.meet(l, seg, false).length > 0;
    const bx = look.derive.of(el.id)?.placed.box;
    if (!bx) return false;
    return [0, 0.25, 0.5, 0.75, 1].some(k => {
      const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
      return x >= bx[0] && x <= bx[2] && y >= bx[1] && y <= bx[3];
    });
  }

  function matchFind(q: FindQuery['find'], look: ModelView): ElementRecord[] {
    const recId = (k: string, v: string) => [...look.store.project.records.values()].find(r => r.k === k && (r.id === v || ('name' in r && String(r.name).toLowerCase() === v.toLowerCase())))?.id ?? v;
    const typeId = q.type ? recId('composite', q.type) : undefined;
    const layerId = q.layer ? recId('layer', q.layer) : undefined;
    const storyId = q.story ? recId('story', q.story) : undefined;
    return elements(look).filter(el => {
      if (q.kind && el.k !== q.kind) return false;
      const r = resolvedOf(el, look), defLayer = look.modules.get(el.k)?.defaultLayer;
      if (typeId && r.type !== typeId) return false;
      if (layerId && (el.layer ?? defLayer) !== layerId) return false;
      if (storyId && el.story !== storyId) return false;
      if (q.label && (el.label ?? '').toLowerCase() !== q.label.toLowerCase()) return false;
      if (q.thickness !== undefined) { const t = thickOf(el, look); if (t === null || !matchValue(t, q.thickness)) return false; }
      if (q.set) for (const [k, v] of Object.entries(q.set)) if (!matchValue(r.set[k], v)) return false;
      if (q.inside) { const b = look.derive.of(el.id)?.placed.box; if (!b || !boxIn(b, q.inside)) return false; }
      if (q.hasIssue !== undefined && (Boolean(look.derive.of(el.id)?.built.issues.length) !== q.hasIssue)) return false;
      return true;
    });
  }

  function matchString(raw: string, look: ModelView): { part?: string; list: Candidate[] } {
    const { el: name, part } = refOf(raw.trim());
    const byId = look.store.element(name);
    if (byId) return { part, list: [cand(byId, look)] };
    const low = name.toLowerCase();
    const byLabel = elements(look).filter(e => e.label?.toLowerCase() === low);
    if (byLabel.length) return { part, list: byLabel.map(e => cand(e, look)) };
    const words: Candidate[] = [];
    for (const mod of look.modules.values()) {
      if (!mod.words?.length) continue;
      const own = elements(look).filter(e => e.k === mod.kind).flatMap(e => {
        const d = look.derive.of(e.id);
        return d ? [{ el: resolvedOf(e, look), built: d.built }] : [];
      });
      for (const wd of mod.words) words.push(...wd.match(name, own));
    }
    return { part, list: words };
  }

  function matchElements(w: Where, look: ModelView): Resolved<readonly PartRef[]> {
    if (typeof w === 'string') {
      if (look.store.get(w)?.k === 'group') return { ok: true, value: inGroups(look.store, g => g.includes(w)).map(e => ({ el: e.id })) };
      const m = matchString(w, look);
      if (!m.list.length) return lost(`There is no element "${w}". ${FORMS}`);
      return { ok: true, value: m.list.map(c => ({ el: c.ref, ...(m.part && { part: m.part }) })) };
    }
    if (isFind(w)) {
      const bad = validateFind(w.find);
      if (bad) return lost(bad);
      return { ok: true, value: matchFind(w.find, look).map(e => ({ el: e.id })) };
    }
    if (w && typeof w === 'object' && 'between' in w) {
      const [aW, bW] = w.between, rmA = roomOf(aW, look), rmB = roomOf(bW, look);
      let hits: ElementRecord[];
      if (rmA && rmB) {
        hits = elements(look).filter(e => (!w.kind || e.k === w.kind) && e.shape.base === 'path' &&
          probesOf(e, look).some(([p, q]) => (region.contains(rmA, p) && region.contains(rmB, q)) || (region.contains(rmA, q) && region.contains(rmB, p))));
      } else {
        const pa = api.point(aW, look), pb = api.point(bW, look);
        if (!pa.ok) return pa;
        if (!pb.ok) return pb;
        hits = elements(look).filter(e => (!w.kind || e.k === w.kind) && touchesSeg(e, pa.value, pb.value, look));
      }
      if (!hits.length) return lost(`No ${w.kind ?? 'element'} sits between ${fmtW(aW)} and ${fmtW(bW)}.`);
      return { ok: true, value: hits.map(e => ({ el: e.id })) };
    }
    if (w && typeof w === 'object' && 'near' in w) {
      const rm = roomOf(w.near, look);
      const pool = elements(look).filter(e => (!w.kind || e.k === w.kind) && !(typeof w.near === 'string' && e.id === w.near));
      if (rm) {
        const nearRm = pool.filter(e => facesRoom(e, rm, look, w.within ?? 50));
        if (!nearRm.length) return lost(`No ${w.kind ?? 'element'} is next to ${fmtW(w.near)}.`);
        return { ok: true, value: nearRm.map(e => ({ el: e.id })) };
      }
      const tp = api.point(w.near, look);
      if (!tp.ok) return tp;
      const scored = pool.map(e => ({ e, d: distToEl(e, tp.value, look) })).sort((a, b) => a.d - b.d);
      const picked = w.within !== undefined ? scored.filter(x => x.d <= w.within!) : scored.length ? scored.filter(x => x.d <= scored[0]!.d + 1) : [];
      if (!picked.length) return lost(`Nothing found near ${fmtW(w.near)}.`);
      return { ok: true, value: picked.map(x => ({ el: x.e.id })) };
    }
    return lost(`${fmtW(w)} doesn't name elements. ${FORMS}`);
  }

  const api: WhereApi = {
    element(w, look) {
      const res = matchElements(w, look);
      if (!res.ok) return res;
      if (!res.value.length) return lost(`Nothing matched ${fmtW(w)}.`);
      if (res.value.length > 1) {
        const cands = res.value.map(r => cand(look.store.element(r.el)!, look));
        return err('ambiguous', `${res.value.length} elements match ${fmtW(w)}. Pick one by id or label: ${cands.slice(0, 8).map(c => c.short).join(', ')}.`, cands);
      }
      return { ok: true, value: res.value[0]! };
    },
    elements(w, look) {
      const out: PartRef[] = [];
      for (const one of Array.isArray(w) && !isPt(w) ? w as readonly Where[] : [w as Where]) {
        const r = matchElements(one, look);
        if (!r.ok) return r;
        out.push(...r.value);
      }
      return { ok: true, value: out };
    },
    point(w, look): Resolved<Pt> {
      if (isPt(w)) return { ok: true, value: w };
      if (w && typeof w === 'object' && 'on' in w) {
        const ref = api.element(w.on, look);
        if (!ref.ok) return ref;
        const line = refLineOf(ref.value, look);
        if (!line) return lost(`${JSON.stringify(w.on)} has no line to measure along.`);
        const L = band.length(line);
        if (w.dist === 'middle') return { ok: true, value: band.at(line, L / 2, 0) };
        const e = api.end(w.from, ref.value, look);
        if (!e.ok) return e;
        return { ok: true, value: band.at(line, e.value === 'start' ? w.dist : L - w.dist, 0) };
      }
      if (w && typeof w === 'object' && 'cross' in w) {
        const [aW, bW] = w.cross, aR = api.element(aW, look), bR = api.element(bW, look);
        if (!aR.ok) return aR;
        if (!bR.ok) return bR;
        const la = refLineOf(aR.value, look), lb = refLineOf(bR.value, look);
        if (!la || !lb) return lost('cross needs two elements with lines.');
        let pts = band.meet(la, lb, false);
        if (!pts.length) pts = band.meet(la, lb, true);
        if (!pts.length) return lost('Those two lines do not cross.');
        if (pts.length > 1) return err('ambiguous', `${pts.length} crossings found.`, pts.map((p, i) => ({ ref: `${i}`, short: `[${Math.round(p[0])}, ${Math.round(p[1])}]`, at: p })));
        return { ok: true, value: pts[0]! };
      }
      if (w && typeof w === 'object' && 'at' in w && 'plus' in w) {
        const base = api.point(w.at, look);
        if (!base.ok) return base;
        return { ok: true, value: [base.value[0] + w.plus[0], base.value[1] + w.plus[1]] };
      }
      const r = api.element(w, look);
      if (!r.ok) return r;
      const { el, part } = r.value, line = lineOf(el, look, part === 'end.end');
      if (line && part === 'end.start') return { ok: true, value: line.a };
      if (line && part === 'end.end') return { ok: true, value: line.b };
      if (line && part === 'middle') return { ok: true, value: midOf(line) };
      if (!part) return { ok: true, value: anchorOf(look.store.element(el)!, look) };
      const at = look.derive.of(el)?.built.parts.find(p => p.name === part)?.at;
      if (!at) return lost(`${JSON.stringify(w)} isn't one place. Name a part, such as "${el}:end.start".`);
      return { ok: true, value: isPt(at) ? at : midOf(at) };
    },
    side(w, of, look): Resolved<Side> {
      if (w === 'left' || w === 'right') return { ok: true, value: w };
      let el = look.store.element(of.el);
      if (el?.shape.base === 'hole') el = look.store.element(el.shape.host);
      if (w === 'outside' || w === 'inside') {
        const flip = Boolean(el && resolvedOf(el, look).set.flip);
        return { ok: true, value: (w === 'outside') !== flip ? 'left' : 'right' };
      }
      const toward = typeof w === 'object' && 'toward' in w, line = lineOf(of.el, look, false);
      if (typeof w !== 'object' || !line) return lost('Name the side as "left", "right", "outside", "inside", {"toward": ...}, or {"away": ...}.');
      const p = api.point(toward ? w.toward : w.away, look);
      if (!p.ok) return p;
      const t = band.st(line, p.value)[1];
      if (Math.abs(t) < 1) return err('ambiguous', 'That point lies directly on the line, so left and right cannot be told apart.');
      return { ok: true, value: (t > 0) === toward ? 'left' : 'right' };
    },
    end(w, of, look) {
      if (w === 'start' || w === 'end') return { ok: true, value: w };
      const a = lineOf(of.el, look, false), b = lineOf(of.el, look, true);
      if (typeof w !== 'object' || !a || !b) return lost('Name the end as "start", "end", {"near": ...}, or {"far": ...}.');
      const near = 'near' in w, target = near ? w.near : w.far;
      let dA: number, dB: number;
      const asEl = !isPt(target) ? api.element(target, look) : null;
      const refL = asEl?.ok ? refLineOf(asEl.value, look) : null;
      if (asEl?.ok && refL && !look.derive.of(asEl.value.el)?.built.offers.room) {
        dA = Math.abs(band.st(refL, a.a)[1]); dB = Math.abs(band.st(refL, b.b)[1]);
      } else {
        const p = api.point(target, look);
        if (!p.ok) return p;
        dA = distPt(a.a, p.value); dB = distPt(b.b, p.value);
      }
      if (Math.abs(dA - dB) < 1) return err('ambiguous', 'Both ends are equally close to that target.');
      return { ok: true, value: (dA < dB) === near ? 'start' : 'end' };
    },
  };
  return api;
}
