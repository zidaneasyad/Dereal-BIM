import type { AreaShape, Deg, EdgeChange, EditApi, ElementRecord, HoleShape, Id, Json, LayerRecord, Mm, ModuleSet, PartRef, PathShape, PointShape, Piece, Pt, Refusal, Ring, SettingDef, Settings, Shape, Store, Tx, Vec } from '../../contracts';
import { band } from '../geo/band';
import { copier } from '../group';
import { isElement } from '../store';

// ───────────── small tools every file in edit/ uses

export const no = (refused: Refusal['refused'], say: string): Refusal => ({ refused, say });
export const nameOf = (el: ElementRecord): string => el.label ?? el.id;
export const gap = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const plus = (a: Pt, v: Vec, k = 1): Pt => [a[0] + v[0] * k, a[1] + v[1] * k];
export const minus = (a: Pt, b: Pt): Vec => [a[0] - b[0], a[1] - b[1]];
export const show = (v: number): string => String(Math.round(v * 10) / 10);

/** The pieces of a path (open) or a ring (closed). */
export function piecesOf(r: Ring, closed: boolean): Piece[] {
  const n = closed ? r.pts.length : r.pts.length - 1;
  return Array.from({ length: n }, (_, i) => ({ a: r.pts[i]!, b: r.pts[(i + 1) % r.pts.length]!, turn: r.turns?.[i] ?? 0 }));
}
export const lengthOf = (s: PathShape): Mm => piecesOf(s, false).reduce((n, p) => n + band.length(p), 0);
export const elementsOf = (store: Store): ElementRecord[] => [...store.project.records.values()].filter(isElement);
export const layerOf = (el: ElementRecord, store: Store, modules: ModuleSet): LayerRecord | undefined =>
  store.get(el.layer ?? modules.get(el.k)?.defaultLayer ?? '') as LayerRecord | undefined;

/** A setting with the project default filled in. */
export function valueOf(tx: Pick<Tx, 'get'>, el: ElementRecord, def: SettingDef): Json {
  const own = el.set?.[def.key] ?? (tx.get(`d-${el.k}`) as { set?: Settings } | undefined)?.set?.[def.key] ?? def.initial;
  return def.per && !Array.isArray(own) ? [own, own] : own;
}
/** True for a setting that belongs to its own element alone: it can name another one, such as which runs through at an end, or a part of this one. */
export const pointsAway = (d: SettingDef): boolean =>
  d.byPart || d.type === 'element' || d.type === 'elements' || d.type === 'part' || (d.type === 'text' && d.per === 'end');

/** Rewrites the element ids inside the settings. f gives the new id; index is the end for a per-end setting. */
export function renameInSet(el: ElementRecord, modules: ModuleSet, f: (id: Id, end: number) => Id): Settings | null {
  const out: Record<string, Json> = {};
  for (const d of modules.get(el.k)?.settings ?? []) {
    const v = el.set?.[d.key];
    if (v === undefined || !pointsAway(d)) continue;
    const next = Array.isArray(v) ? v.map((x, i) => typeof x === 'string' ? f(x, i) : x) : typeof v === 'string' ? f(v, 0) : v;
    if (JSON.stringify(next) !== JSON.stringify(v)) out[d.key] = next;
  }
  return Object.keys(out).length ? out : null;
}

export const flipHold = (s: HoleShape): Partial<HoleShape> =>
  s.outline ? {} : s.hold === 'middle' ? { dist: -(s.dist ?? 0) } : { hold: s.hold === 'end' ? 'start' : 'end' };

/** Settings of an opening that name an end of its host, such as the hinge, when start and end swap. sides: left and right swap too. */
export function swapEnds(tx: Pick<Tx, 'get'>, el: ElementRecord, modules: ModuleSet, sides: boolean): Settings {
  const other: Record<string, string> = { start: 'end', end: 'start', left: 'right', right: 'left' };
  return Object.fromEntries((modules.get(el.k)?.settings ?? []).filter(d => !d.per && (d.type === 'end' || (sides && d.type === 'side'))).map(d => [d.key, other[String(valueOf(tx, el, d))]!]));
}

/** The same change seen from the other end of an edge of length L. */
export function turnRound(c: EdgeChange, L: Mm): EdgeChange {
  if ('slope' in c) return { slope: [c.slope[1], c.slope[0]] };
  if (!('steps' in c)) return c;
  return { steps: c.steps.map((s, i) => ({ s: i + 1 < c.steps.length ? L - c.steps[i + 1]!.s : 0, z: s.z })).reverse() };
}

/** Auto anchor for an element drawn on a master paper of size [W, H]. */
export function autoAnchor(p: readonly [number, number], b: readonly [number, number, number, number], span: boolean): readonly ['left' | 'center' | 'right' | 'both', 'bottom' | 'middle' | 'top' | 'both'] {
  const ax = (lo: number, hi: number, L: number, a: string, c: string, r: string) =>
    span && lo <= L * 0.25 && hi >= L * 0.75 ? 'both' : (lo + hi) / 2 < L / 3 ? a : (lo + hi) / 2 > L * 2 / 3 ? r : c;
  return [ax(b[0], b[2], p[0], 'left', 'center', 'right'), ax(b[1], b[3], p[1], 'bottom', 'middle', 'top')] as any;
}
const MP: Record<string, readonly [number, number]> = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
export const masterPaperOf = (m: { readonly paper?: string; readonly portrait?: boolean; readonly size?: readonly [number, number] }): readonly [number, number] =>
  m.paper === 'custom' && m.size ? m.size : (([a, b]) => m.portrait ? [b, a] as const : [a, b] as const)(MP[m.paper ?? 'A3'] ?? [420, 297]);

export const newIdFor = (tx: Tx, el: ElementRecord, modules: ModuleSet): Id => tx.newId(modules.get(el.k)?.idPrefix ?? el.id.replace(/\d+$/, ''));

// ───────────── move, rotate, mirror, multiply

interface Motion { readonly to: (p: Pt) => Pt; readonly turn: Deg; readonly mirror?: Deg; readonly by?: Vec; readonly up?: Mm }

const moving = (by: Vec, up?: Mm): Motion => ({ to: p => plus(p, by), turn: 0, by, ...(up && { up }) });
/** All of an element up or down: the settings that carry it, the heights of its points, and what its edges were given. Null when it has none of these. */
function raised(tx: Pick<Tx, 'get'>, el: ElementRecord, modules: ModuleSet, up: Mm): { readonly set: Settings; readonly shape: Shape; readonly edges?: ElementRecord['edges'] } | null {
  const defs = modules.get(el.k)?.settings ?? [], on = (key: string) => { const d = defs.find(x => x.key === key); return !!d && valueOf(tx, el, d) === true; };
  // A height that runs up to the next floor keeps doing so, and the distance to that floor only counts while it is linked.
  const keys = defs.filter(d => d.rises && d.group === 'position' && !d.zero && (d.key !== 'topOffset' || on('linkTop')));
  if (!keys.length) return null;
  const shape = el.shape.base === 'path' && el.shape.heights ? { ...el.shape, heights: el.shape.heights.map(z => z + up) } : el.shape;
  const edges = el.edges && Object.fromEntries(Object.entries(el.edges).map(([part, c]) => [part, 'slope' in c ? { slope: [c.slope[0] + up, c.slope[1] + up] as const } : 'steps' in c ? { steps: c.steps.map(s => ({ ...s, z: s.z + up })) } : c]));
  return { set: { ...el.set, ...Object.fromEntries(keys.map(d => [d.key, valueOf(tx, el, d) as number + up])) }, shape, ...(edges && { edges }) };
}
function turning(c: Pt, by: Deg): Motion {
  // Quarter turns stay exact.
  const r = by * Math.PI / 180, q = ((by / 90) % 4 + 4) % 4;
  const [cos, sin] = Number.isInteger(q) ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[q]! : [Math.cos(r), Math.sin(r)];
  return { to: p => { const x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]; }, turn: by };
}
function mirroring(a: Pt, b: Pt): Motion {
  const L = gap(a, b), u: Vec = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return { to: p => { const v = minus(p, a), k = 2 * (v[0] * u[0] + v[1] * u[1]); return [a[0] + k * u[0] - v[0], a[1] + k * u[1] - v[1]]; }, turn: 0, mirror: 2 * Math.atan2(u[1], u[0]) * 180 / Math.PI };
}

/** Mirroring and turning the direction round both change the sign of a turn, so together the value stays. */
function moveRing(r: Ring, m: Motion): Ring {
  const pts = r.pts.map(m.to), n = pts.length;
  if (m.mirror === undefined) return { ...r, pts };
  return { ...r, pts: pts.reverse(), ...(r.turns && { turns: r.turns.map((_, i) => r.turns![(2 * n - 2 - i) % n] ?? 0) }) };
}
/** Names of parts in another order: in every setting that is kept by part name, and in the changes on single edges. */
export function renameParts(el: ElementRecord, modules: ModuleSet, f: <T>(byPart: { readonly [part: string]: T }) => { readonly [part: string]: T }): Pick<ElementRecord, 'set' | 'edges'> {
  const own = (modules.get(el.k)?.settings ?? []).filter(d => d.byPart && el.set?.[d.key]).map(d => [d.key, f(el.set![d.key] as { [part: string]: Json })]);
  return { ...(own.length && { set: { ...el.set, ...Object.fromEntries(own) } }), ...(el.edges && { edges: f(el.edges) }) };
}
/** A mirrored ring runs the other way round, so its corners and edges are counted from the other end. */
const mirrorParts = (s: AreaShape) => <T,>(byPart: { readonly [part: string]: T }) => Object.fromEntries(Object.entries(byPart).map(([part, v]) => {
  const [, hole, h, what, i] = /^(hole\.(\d+)\.)?(corner|edge)\.(\d+)$/.exec(part) ?? [], n = (h ? s.holes?.[Number(h)] : s.outline)?.pts.length;
  return [what && n ? `${hole ?? ''}${what}.${(2 * n - (what === 'edge' ? 2 : 1) - Number(i)) % n}` : part, v];
}));
function moveShape(s: Shape, m: Motion): Shape {
  if (s.base === 'path') {
    if (m.mirror === undefined) return { ...s, pts: s.pts.map(m.to) };
    return { ...s, pts: s.pts.map(m.to).reverse(), ...(s.turns && { turns: [...s.turns].reverse() }), ...(s.heights && { heights: [...s.heights].reverse() }) };
  }
  if (s.base === 'area') return { ...s, outline: moveRing(s.outline, m), ...(s.holes && { holes: s.holes.map(h => moveRing(h, m)) }) };
  if (s.base === 'point') return { ...s, at: m.to(s.at), ...(s.head && { head: m.to(s.head) }), angle: m.mirror === undefined ? (s.angle ?? 0) + m.turn : m.mirror - (s.angle ?? 0) };
  return s.outline ? { ...s, outline: moveRing(s.outline, m) } : m.mirror === undefined || s.also ? s : { ...s, ...flipHold(s) };
}
export const shiftShape = (s: Shape, by: Vec): Shape => moveShape(s, moving(by));

export function createTransform(store: Store, modules: ModuleSet): Pick<EditApi, 'move' | 'rotate' | 'mirror' | 'multiply'> {
  /** What a hole does when it is moved without its host: it slides along. */
  function slide(tx: Tx, el: ElementRecord, s: HoleShape, m: Motion): HoleShape | Refusal {
    const carrier = tx.element(s.host), on = carrier ? nameOf(carrier) : s.host;
    if (s.also) return no('not-for-this-element', `${nameOf(el)} sits in the corner of two walls. Move the walls, or drag it to another corner.`);
    if (!m.by) return no('not-for-this-element', `${nameOf(el)} sits in ${on} and turns with it. Select ${on} instead, or move ${nameOf(el)} along it.`);
    const host = carrier?.shape;
    if (host?.base !== 'path') return s.outline ? moveShape(s, m) as HoleShape : s;
    const first = piecesOf(host, false)[0]!, L = band.length(first), u = band.directionAt(first, s.hold === 'end' ? L - (s.dist ?? 0) : s.hold === 'middle' ? L / 2 + (s.dist ?? 0) : s.dist ?? 0);
    const along = m.by[0] * u[0] + m.by[1] * u[1], dist = (s.dist ?? 0) + (s.hold === 'end' ? -along : along);
    if (s.hold !== 'middle' && (dist < 0 || dist > lengthOf(host))) return no('out-of-range', `${nameOf(el)} would leave ${on}. It can move ${show(s.dist ?? 0)} toward the end that holds it.`);
    return { ...s, dist };
  }

  function apply(tx: Tx, ids: readonly Id[], motions: readonly Motion[], keep: boolean): Refusal | void {
    const named = new Set(ids);
    const all = [...named, ...elementsOf(store).filter(e => e.shape.base === 'hole' && named.has(e.shape.host) && (!e.shape.also || named.has(e.shape.also)) && !named.has(e.id)).map(e => e.id)];
    const els = all.map(id => tx.element(id)!), lifts = motions.some(m => m.up);
    if (lifts && !els.some(el => raised(tx, el, modules, 0))) return no('not-for-this-element', `${nameOf(els[0]!)} has no height of its own, so it can't go up or down.`);
    for (const el of els) if ('on' in el.shape && el.shape.on) return no('not-for-this-element', `${nameOf(el)} lies on a face of ${el.shape.on.el}, which can't be changed in the plan yet.`);
    for (const m of motions) {
      const ids2 = new Map<Id, Id>(keep ? els.map(el => [el.id, newIdFor(tx, el, modules)]) : []);
      const to = (id: Id) => ids2.get(id) ?? id, groupOf = copier(tx);
      for (const own of els) {
        const el = m.up ? { ...own, ...raised(tx, own, modules, m.up) } : own;
        const alone = el.shape.base === 'hole' && !all.includes(el.shape.host);
        const shape = alone ? slide(tx, el, el.shape as HoleShape, m) : moveShape(el.shape, m);
        if ('refused' in shape) return shape;
        const named = m.mirror !== undefined && el.shape.base === 'area' ? renameParts(el, modules, mirrorParts(el.shape)) : {};
        const set: Record<string, Json> = { ...(named.set ?? el.set), ...(keep && renameInSet(el, modules, to)), ...(m.mirror !== undefined && el.shape.base === 'hole' && swapEnds(tx, el, modules, false)) };
        let edges = named.edges ?? el.edges;
        if (m.mirror !== undefined && el.shape.base === 'path') {
          for (const d of modules.get(el.k)?.settings ?? []) {
            const v = set[d.key];
            if (d.per === 'end' && Array.isArray(v)) set[d.key] = [...v].reverse();
          }
          const L = lengthOf(el.shape);
          edges = edges && Object.fromEntries(Object.entries(edges).map(([part, c]) => [part, turnRound(c, L)]));
        }
        const { label, group: old, ...rest } = el, group = keep ? groupOf(old) : old;
        // The label of an opening is its type mark, so a copy has the same one.
        const next: ElementRecord = { ...rest, ...((!keep || el.shape.base === 'hole') && label !== undefined && { label }), ...(group && { group }), id: to(el.id), shape: shape.base === 'hole' ? { ...shape, ...(shape.also && { also: to(shape.also) }), host: to(shape.host) } : shape, set, ...(edges && { edges }),
          ...(el.links && { links: Object.fromEntries(Object.entries(el.links).map(([n, r]): [string, PartRef] => [n, { ...r, el: to(r.el) }])) }) };
        if (keep) tx.add(next);
        else {
          tx.patchShape(el.id, next.shape as object);
          tx.patchSettings(el.id, set);
          if (edges) tx.patch(el.id, { edges });
        }
      }
    }
  }

  return {
    move(tx, ids, by, keep, up, look) {
      const el = look && ids.length === 1 && gap(by, [0, 0]) > 0.1 ? tx.element(ids[0]!) : undefined, s = el?.shape;
      const rest = s?.base === 'point' && modules.get(el!.k)?.settle?.(el!, plus(s.at, by), look!);
      if (!rest) return apply(tx, ids, [moving(by, up)], keep);
      const m = turning((s as PointShape).at, rest.angle - ((s as PointShape).angle ?? 0)), d = minus(rest.at, (s as PointShape).at);
      return apply(tx, ids, [{ ...m, to: p => plus(m.to(p), d), ...(up && { up }) }], keep);
    },
    rotate: (tx, ids, centre, by, keep) => apply(tx, ids, [turning(centre, by)], keep),
    mirror(tx, ids, a, b, keep) {
      if (gap(a, b) < 0.1) return no('zero-size', 'The two points of the mirror line are the same. Click the second one further away.');
      return apply(tx, ids, [mirroring(a, b)], keep);
    },
    multiply(tx, ids, how) {
      const many = how.way === 'grid' ? how.count[0] * how.count[1] : how.count;
      const whole = (how.way === 'grid' ? how.count : [how.count]).every(n => Number.isInteger(n) && n >= 1);
      if (!whole || many < 2 || many * ids.length > 2000) return no('out-of-range', 'The number counts the original too: use 2 or more, and at most 2000 elements in total.');
      const n = many - 1, seq = (k: number) => Array.from({ length: k }, (_, i) => i);
      const still = (v: Vec) => Math.hypot(v[0], v[1]) < 0.1;
      if (how.way === 'row') {
        if (still(how.by)) return no('zero-size', 'The spacing is zero, so the copies would lie on top of each other. Give a distance.');
        return apply(tx, ids, seq(n).map(i => moving([how.by[0] * (i + 1) / (how.spacing === 'total' ? n : 1), how.by[1] * (i + 1) / (how.spacing === 'total' ? n : 1)])), true);
      }
      if (how.way === 'grid') {
        const [u, v] = how.by, [cu, cv] = how.count;
        if ((cu > 1 && still(u)) || (cv > 1 && still(v))) return no('zero-size', 'One spacing of the grid is zero. Give both distances.');
        return apply(tx, ids, seq(cu).flatMap(i => seq(cv).map(j => [i, j] as const)).filter(([i, j]) => i || j).map(([i, j]) => moving([u[0] * i + v[0] * j, u[1] * i + v[1] * j])), true);
      }
      if (Math.abs(how.angle) < 0.001) return no('zero-size', 'The angle is zero, so the copies would lie on top of each other. Give an angle.');
      // A full circle shares its first and last place.
      const step = how.spacing === 'each' ? how.angle : how.angle / (Math.abs(how.angle) >= 360 ? many : n);
      return apply(tx, ids, seq(n).map(i => turning(how.centre, step * (i + 1))), true);
    },
  };
}
