/** What everything that sits in a host shares: its place, its problems, its commands and its tools. A module adds only what it looks like. */
import type { ArgValue, Ask, Built, CommandSpec, DeriveApi, ElementRecord, HoleShape, Id, Issue, Json, LayerRecord, ModelView, ModuleSpec, Piece, Placed, PlanItem, Prism, Pt, Refusal, ResolvedElement, SettingDef, Settings, Solid, ToolInput, ToolSpec, ToolStep, Tx, ZRange, StoryRecord } from '../../contracts';
import { ensureDefaults } from '../../library/start';
import { checkSet, idsOf, model } from '../command/list';
import { band } from '../geo/band';
import { boxOf } from '../geo/region';
import { type Fit, type Host, type Hold, type Local, type Seat, endAt, fitAt, freeAt, holdFor, holdOfFit, hostOf, localOf, seatOf, spanOf } from './holes';
import { elementsOf, nameOf, newIdFor, no, show, valueOf } from './transform';

type Run = readonly [number, number];

// ───────────── for the modules

export const positionSettings: readonly SettingDef[] = [
  { key: 'side', type: 'side', initial: 'left', group: 'position' },
  { key: 'hinge', type: 'end', initial: 'start', group: 'position' },
];
export const sizeSettings = (width: number, height: number, sill: number): SettingDef[] => [
  { key: 'sill', type: 'mm', initial: sill, min: -20000, max: 30000, group: 'position', rises: true },
  { key: 'width', type: 'mm', initial: width, min: 100, max: 20000, group: 'shape' },
  { key: 'height', type: 'mm', initial: height, min: 100, max: 20000, group: 'shape', rises: true },
];
export const frameSettings = (depthAt: string): SettingDef[] => [
  { key: 'frame', type: 'choice', choices: ['aluminium', 'wood'], initial: 'aluminium', group: 'build-up', pictured: {} },
  // 0 = the usual profile of that material.
  { key: 'frameWidth', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 500, group: 'build-up' },
  { key: 'frameDepth', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 1000, group: 'build-up' },
  { key: 'framePlace', type: 'choice', choices: ['opening side', 'centre', 'other side'], initial: depthAt, group: 'build-up' },
];
/** New parts start as "none", so what is in older files looks as it did. */
export const barsSetting: SettingDef = { key: 'bars', type: 'choice', choices: ['none', 'transom', 'cross', 'grid'], initial: 'none', group: 'build-up', pictured: {} };
export const handleSetting = (choices: readonly string[], closeUp: readonly [number, number, number], behind = false): SettingDef =>
  ({ key: 'handle', type: 'choice', choices, initial: 'none', group: 'build-up', pictured: { closeUp, behind } });
/** How far the sill sticks out on the outside. 0 = none. */
export const ledgeSetting: SettingDef = { key: 'ledge', type: 'mm', initial: 45, min: 0, max: 1000, group: 'build-up', pictured: { values: [[0, 'No sill'], [45, 'Sill'], [150, 'Deep sill']], closeUp: [0.5, -250, 700] } };
/** Whether the type mark is drawn beside it. */
export const markSetting: SettingDef = { key: 'mark', type: 'yes-no', initial: true, group: 'look' };
const PROFILES = { aluminium: [45, 100, 'm-aluminium'], wood: [60, 120, 'm-kusen-kayu'] } as const;

export interface OpenOpts { readonly host?: 'strip' | 'open'; readonly hostPrompt?: string; readonly atPrompt?: string }
export interface Spot { readonly span: Run; readonly holeS?: Run; readonly z: ZRange; readonly t: Run; readonly hostZ: ZRange; readonly line: Host['line']; readonly why: string | null }
const segsOf = (axis: readonly Piece[]) => {
  const lens = axis.map(band.length), starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return { lens, starts, total: lens.reduce((a, b) => a + b, 0), at: (s: number) => Math.max(0, lens.findIndex((_, k) => k === lens.length - 1 || s < starts[k]! + lens[k]!)) };
};
const zIn = (el: ResolvedElement, ask: Ask, hz: ZRange): ZRange => {
  const z0 = typeof el.set.sill === 'number' ? ask.story.level + el.set.sill : hz[0], h = el.set.height as number;
  return [z0, el.set.toTop || !h ? hz[1] : z0 + h];
};
/** Where it is and whether it fits. open: carrier has no strip joints. */
export function spotIn(el: ResolvedElement, ask: Ask, placed?: Placed, open = false): Spot {
  const shape = el.shape as HoleShape, h = ask.of(shape.host, 'hosting');
  if (!h?.axis.length) throw new Error('what it sits in is missing or has no straight or curved line');
  const { lens, starts, total, at } = segsOf(h.axis), width = el.set.width as number, low = ask.story.level, it = `This ${el.kind}`, mm = (v: number) => show(Math.ceil(v - 0.05));
  const z = placed?.hole?.fits ? placed.z : zIn(el, ask, h.z);
  if (h.axis.length > 1) {
    const whole = placed?.hole?.fits ? placed.hole.s! : spanOf(shape, width, [0, total]), k = at((whole[0] + whole[1]) / 2), a = starts[k]!, b = a + lens[k]!;
    const why = placed?.hole?.fits ? null : whole[0] < a - 0.05 || whole[1] > b + 0.05 ? `${it} crosses a corner. Move it onto one segment, or make it narrower.` : z[1] > h.z[1] + 0.05 ? `${it} is taller than what holds it. Make it lower.` : z[1] - z[0] < 1 ? `${it} has no height left.` : null;
    return { span: [whole[0] - a, whole[1] - a], holeS: whole, z, t: h.across, hostZ: h.z, line: h.axis[k]!, why };
  }
  const line = h.axis[0]!, L = lens[0]!, clear = open ? (_: 'left' | 'right', s: number) => (s >= 0 && s <= L ? [0, L] as Run : null) : (sd: 'left' | 'right', s: number) => ask.clearRun(shape.host, sd, s);
  if (placed?.hole?.fits) return { span: placed.hole.s!, z, t: h.across, hostZ: h.z, line, why: null };
  const span = spanOf(shape, width, [shape.hold === 'end' ? 0 : endAt(clear, false, L), shape.hold === 'end' || shape.hold === 'middle' ? endAt(clear, true, L) : L]), free = freeAt(clear, L, (span[0] + span[1]) / 2);
  const out = free ? Math.max(free[0] - span[0], span[1] - free[1]) : 0, room = free ? free[1] - free[0] : 0;
  const why = !free ? `${it} stands where another wall meets this one, or past the end. Move it along the wall.`
    : room < width - 0.05 ? `${it} is ${show(width)} wide and there is only ${show(Math.floor(room + 0.05))} between the walls here. Make it narrower, or move it.`
    : out > 0.05 ? `${it} runs ${mm(out)} past the free part of the wall. Move it ${mm(out)} back, or make it narrower.`
    : z[1] > h.z[1] + 0.05 ? `${it} reaches ${show(z[1] - low)} and the wall stops at ${show(h.z[1] - low)}. Make it lower, or the wall higher.`
    : z[0] < h.z[0] - 0.05 ? `${it} starts at ${show(z[0] - low)} and the wall only at ${show(h.z[0] - low)}. Raise it.`
    : z[1] - z[0] < 1 ? `${it} has no height left below the top of the wall. Lower its sill.` : null;
  return { span, z, t: h.across, hostZ: h.z, line, why };
}
export function placeIn(el: ResolvedElement, s: Spot, reach: readonly Pt[] = []): Placed {
  const l = localOf(s.line, s.span, 0), [x0, y0, x1, y1] = boxOf([l.along(s.t[0]), l.along(s.t[1])]), xs = reach.map(p => p[0]), ys = reach.map(p => p[1]);
  return { box: [Math.min(x0, ...xs), Math.min(y0, ...ys), Math.max(x1, ...xs), Math.max(y1, ...ys)], z: s.z, hole: { id: el.id, s: s.holeS ?? s.span, z: s.z, fits: !s.why }, offers: {} };
}
export function buildIn(el: ResolvedElement, s: Spot, volume: readonly Solid[]): Built {
  const mid = (s.t[0] + s.t[1]) / 2, l = localOf(s.line, s.span, mid), jamb = (u: number) => ({ a: l.p(u, s.t[0]), b: l.p(u, s.t[1]), turn: 0 }), c = (s.span[0] + s.span[1]) / 2;
  const middle = band.at(s.line, c, mid), issues: Issue[] = s.why ? [{ code: 'hole-does-not-fit', level: 'warning', els: [el.id], at: middle, say: s.why }] : [];
  return {
    offers: { volume }, issues,
    parts: [{ name: 'jamb.start', at: jamb(0) }, { name: 'jamb.end', at: jamb(l.w) }, { name: 'side.left', at: l.along(s.t[1]) }, { name: 'side.right', at: l.along(s.t[0]) }, { name: 'middle', at: middle }],
    handles: [{ name: 'middle', at: middle, kind: 'middle' }, { name: 'jamb.start', at: l.p(0, mid), kind: 'edge' }, { name: 'jamb.end', at: l.p(l.w, mid), kind: 'edge' }],
    quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: 'area', unit: 'm2', value: (s.span[1] - s.span[0]) * (s.z[1] - s.z[0]) / 1e6 }],
  };
}

export interface Frame { readonly w: number; readonly t: Run; readonly mat: Id; /** 1 when it opens to the left of the host. */ readonly to: 1 | -1; /** The face of the frame on the side it opens to. */ readonly front: number; readonly local: Local }
export function frameIn(el: ResolvedElement, s: Spot): Frame {
  const [w0, d0, mat] = PROFILES[el.set.frame as keyof typeof PROFILES], w = Math.min((el.set.frameWidth as number) || w0, (s.span[1] - s.span[0]) / 3), d = (el.set.frameDepth as number) || d0;
  const to = el.set.side === 'left' ? 1 : -1, [t0, t1] = s.t, where = el.set.framePlace, mid = (t0 + t1) / 2;
  const left = where === 'centre' ? mid - d / 2 : (where === 'opening side') === (to > 0) ? t1 - d : t0, t: Run = [left, left + d], front = to > 0 ? t[1] : t[0];
  return { w, t, mat, to, front, local: localOf(s.line, s.span, (t[0] + t[1]) / 2) };
}
/** Jambs and head; with a sill also the piece at the bottom. */
export function frameSolids(f: Frame, z: ZRange, bottom: boolean): Solid[] {
  const { w, t, mat, local: l } = f, bar = (u0: number, u1: number, z0: number, z1: number): Solid => ({ solid: 'prism', region: [l.box(u0, u1, t[0], t[1])], z: [z0, z1], mat }), low = z[0] + (bottom ? w : 0);
  return [bar(0, w, low, z[1] - w), bar(l.w - w, l.w, low, z[1] - w), bar(0, l.w, z[1] - w, z[1]), ...(bottom ? [bar(0, l.w, z[0], low)] : [])];
}

/** One piece of a pane: along the frame and in height. */
export type Rect = readonly [u0: number, u1: number, z0: number, z1: number];
/** Glazing bars inside a pane of glass. */
export function barsIn(kind: string, [u0, u1, z0, z1]: Rect): Rect[] {
  const b = 15, across = (f: number): Rect => { const z = z0 + (z1 - z0) * f; return [u0, u1, z - b, z + b]; }, up: Rect = [(u0 + u1) / 2 - b, (u0 + u1) / 2 + b, z0, z1];
  return kind === 'transom' ? [across(0.72)] : kind === 'cross' ? [up, across(0.5)] : kind === 'grid' ? [up, across(1 / 3), across(2 / 3)] : [];
}
/** A handle on a face at t, standing out to the side "out" (1 or -1). It reaches from u toward "dir". z: its middle. */
export function handleSolids(l: Local, kind: string, u: number, dir: number, t: number, out: number, z: number): Prism[] {
  const box = (a: number, b: number, from: number, to: number, z0: number, z1: number): Prism & { readonly solid: 'prism' } =>
    ({ solid: 'prism', region: [l.box(u + Math.min(a * dir, b * dir), u + Math.max(a * dir, b * dir), t + Math.min(from * out, to * out), t + Math.max(from * out, to * out))], z: [z + z0, z + z1], mat: 'm-aluminium' });
  if (kind === 'lever') return [box(-14, 14, 0, 45, -14, 14), box(-14, 130, 35, 55, -10, 10)];
  if (kind === 'knob') return [box(-12, 12, 0, 30, -12, 12), box(-28, 28, 30, 70, -28, 28)];
  return kind === 'bar' ? [box(-14, 14, 0, 55, -260, -235), box(-14, 14, 0, 55, 235, 260), box(-16, 16, 55, 85, -350, 350)] : [];
}
/** From where to where each pane runs between the frame and the posts. */
export function panes(W: number, w: number, n: number): { readonly from: number; readonly to: number }[] {
  const each = Math.max(1, (W - (n + 1) * w) / n);
  return Array.from({ length: n }, (_, i) => { const from = w + i * (each + w); return { from, to: from + each }; });
}

/** The gap in the host, seen from above. Clicking it takes the opening, not the floor. */
export function gapItem(s: Spot, mat: Id): PlanItem {
  return { t: 'fill', region: [localOf(s.line, s.span, 0).strip(s.t[0], s.t[1])], fill: 'white', mat };
}
/** The drawing for this cut: as given when it goes through, dashed beside the wall when it is higher, thin when lower, in the problem pen when it doesn't fit. */
export function drawIn(el: ResolvedElement, s: Spot, fits: boolean, cut: number, items: () => PlanItem[]): PlanItem[] {
  return [...bodyIn(s, fits, cut, items), ...markIn(el, s)];
}
/** The type mark, on the side it doesn't open to. Keeps its size and distance on paper. */
function markIn(el: ResolvedElement, s: Spot): PlanItem[] {
  if (!el.set.mark || !el.label) return [];
  const k = el.set.side === 'left' ? -1 : 1, t = k < 0 ? s.t[0] : s.t[1], c = (s.span[0] + s.span[1]) / 2, at = band.at(s.line, c, t), d = band.directionAt(s.line, c), size = 2;
  return [{ t: 'text', at: [at[0] - d[1] * k * 3.2, at[1] + d[0] * k * 3.2 - size * 0.35], text: el.label, size, angle: 0, align: 'centre', paper: at }];
}
function bodyIn(s: Spot, fits: boolean, cut: number, items: () => PlanItem[]): PlanItem[] {
  const around = (by: number) => localOf(s.line, s.span, 0).strip(s.t[0] - by, s.t[1] + by);
  if (!fits) return [{ t: 'line', pieces: around(0), pen: 'problem' }, ...items().flatMap((i): PlanItem[] => i.t === 'line' && i.when !== 'merged' ? [{ t: 'line', pieces: i.pieces, pen: 'problem' }] : [])];
  // Just outside the wall, where its own heavy line doesn't cover it.
  if (s.z[0] > cut) return [{ t: 'line', pieces: around(50), pen: 'above' }];
  if (s.z[1] <= cut) return [{ t: 'line', pieces: around(0), pen: 'below' }];
  return items();
}

// ───────────── commands

const failed = (r: object): r is Refusal => 'refused' in r;
type Args = Record<string, any>;

/** The type mark: the same size and make has the same one, "P1". */
export const typeMark = (K: string, settings: readonly SettingDef[], prefix: string): NonNullable<ModuleSpec['typeMark']> => {
  const sizing = settings.filter(d => d.group === 'shape' || d.group === 'build-up');
  return (store, set, others) => {
    const key = (s: Settings | undefined) => JSON.stringify(sizing.map(d => valueOf(store, { k: K, set: s } as ElementRecord, d)));
    const used = others.flatMap(e => e.label?.startsWith(prefix) ? Number(/^\d+$/.exec(e.label.slice(prefix.length))?.[0] ?? 0) : []);
    return others.find(e => e.label && key(e.set) === key(set))?.label ?? `${prefix}${Math.max(0, ...used) + 1}`;
  };
};
function resolveHost(derive: DeriveApi, id: Id, mode: 'strip' | 'open') {
  const d = derive.of(id), h = d?.placed.offers.hosting;
  return d && h?.axis.length && (mode === 'strip') === !!d.placed.strip ? { id, axis: h.axis, ...segsOf(h.axis), across: h.across, z: h.z, cells: h.cells, single: h.axis.length === 1 ? hostOf(derive, id) : null } : null;
}
const nearSeg = (axis: readonly Piece[], p: Pt) => axis.reduce((best, line, k) => {
  const [u, t] = band.st(line, p), c = Math.max(0, Math.min(band.length(line), u)), d = Math.hypot(t, u - c);
  return d < best.d ? { k, u: c, d } : best;
}, { k: 0, u: 0, d: Infinity });
export function openingCommands(spec: Pick<ModuleSpec, 'kind' | 'settings' | 'idPrefix' | 'labelPrefix' | 'defaultLayer'>, opts: OpenOpts = {}): CommandSpec[] {
  const K = spec.kind, mode = opts.host ?? 'strip', has = (key: string) => spec.settings.some(d => d.key === key), def = (key: string) => spec.settings.find(d => d.key === key)!;
  const seatAny = (look: ModelView, id: Id): Seat | null => {
    const one = seatOf(look, id);
    if (one) return one;
    const el = look.store.element(id), span = look.derive.of(id)?.placed.hole?.s, rh = el?.shape.base === 'hole' ? resolveHost(look.derive, el.shape.host, mode) : null;
    if (!el || !span || !rh) return null;
    const k = rh.at((span[0] + span[1]) / 2), a = rh.starts[k]!, b = a + rh.lens[k]!;
    return { el, shape: el.shape as HoleShape, host: { id: rh.id, line: rh.axis[k]!, L: rh.total, across: rh.across, z: rh.z, clear: (_, s) => (s >= a && s <= b ? [a, b] : null), ends: [0, rh.total] }, span, free: [a, b] };
  };
  const each = (go: (s: Seat, tx: Tx, a: Args, look: ModelView) => Refusal | void) => (tx: Tx, a: Args, look: ModelView): Refusal | void => {
    for (const id of idsOf(a.els)) {
      const el = tx.element(id)!;
      if (el.k !== K) return no('not-for-this-element', `${nameOf(el)} isn't ${/^[aeiou]/.test(K) ? 'an' : 'a'} ${K}.`);
      const s = seatAny(look, id), r = s ? go(s, tx, a, look) : no('not-for-this-element', `${nameOf(el)} has no host it sits in.`);
      if (r) return r;
    }
  };
  const swap = (key: string, x: string, y: string) => (tx: Tx, a: Args): Refusal | void => {
    for (const id of idsOf(a.els)) {
      const el = tx.element(id)!;
      if (el.k !== K) return no('not-for-this-element', `${nameOf(el)} isn't a ${K}.`);
      tx.patchSettings(id, { [key]: valueOf(tx, el, def(key)) === x ? y : x });
    }
  };
  /** n places with the same distance between them and to the walls at both sides. */
  const spread = ([r0, r1]: Run, width: number, n: number): Run[] | Refusal => {
    const space = (r1 - r0 - n * width) / (n + 1);
    if (n < 1 || n > 200) return no('out-of-range', 'count must be from 1 to 200.');
    return space < 0 ? no('out-of-range', `${n} times ${show(width)} doesn't fit in ${show(r1 - r0)}. There is room for ${Math.floor((r1 - r0) / width)}.`)
      : Array.from({ length: n }, (_, i) => { const a = r0 + space * (i + 1) + width * i; return [a, a + width]; });
  };
  const put = (h: Host, span: Run, free: Run) => { const f: Fit = { span, free, side: span[0] - free[0] <= free[1] - span[1] ? 'start' : 'end' }; return { host: h.id, ...holdFor(span, holdOfFit(h, f, false), h.ends) }; };

  return [
    ...(has('side') ? [model(`${K}.flip`, 'els:elements', swap('side', 'left', 'right'))] : []),
    ...(has('hinge') ? [model(`${K}.hinge`, 'els:elements', swap('hinge', 'start', 'end'))] : []),
    model(`${K}.centre`, 'els:elements', each((s, tx) => {
      const m = (s.free[0] + s.free[1]) / 2, w = (s.span[1] - s.span[0]) / 2;
      tx.patchShape(s.el.id, put(s.host, [m - w, m + w], s.free));
    })),
    /**
     * at: near this point of the host. dist: exactly this far from the closer meeting wall. toward: a point on the side it opens to, near the hinge.
     * Without at: hold and dist count from the walls at the ends of the host. count: several with equal distances between the meeting walls.
     */
    model(`${K}.place`, 'host:element at?:point dist?:mm hold?:choice=nearer|start|end|middle toward?:point count?:count step?:mm layer?:layer label?:text set?:settings', (tx, a, look) => {
      const rh = resolveHost(look.derive, a.host.el, mode), host = look.store.element(a.host.el)!, given = { ...(a.set ?? {}) as Settings } as Record<string, Json>, bad = checkSet({ ...spec, kind: K } as ModuleSpec, given);
      if (bad) return bad;
      if (!rh) return no('not-for-this-element', `${nameOf(host)} can't hold ${/^[aeiou]/.test(K) ? 'an' : 'a'} ${K}. ${opts.hostPrompt ?? 'Choose a wall.'}`);
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is ${layer.hidden ? 'hidden' : 'locked'}. ${layer.hidden ? 'Show' : 'Unlock'} it, or use another layer.`);
      ensureDefaults(tx, { kind: K, settings: spec.settings });
      const seg = a.at && !rh.single ? nearSeg(rh.axis, a.at) : { k: 0, u: 0 }, s = a.at ? (rh.single ? band.st(rh.single.line, a.at)[0] : rh.starts[seg.k]! + seg.u) : null;
      // In a grid it takes the place of a panel: a door from the floor up, a window the panel at its own height.
      const level = (look.store.get(host.story) as StoryRecord).level, own = (key: string) => valueOf(tx, { k: K, set: given } as ElementRecord, def(key)) as number, tall = has('sill') && has('height');
      const sill = tall ? level + own('sill') : 0, here = s === null || a.count !== undefined || a.dist !== undefined || !tall ? [] : (rh.cells ?? []).filter(c => s >= c.s[0] && s <= c.s[1]).sort((x, y) => x.z[0] - y.z[0]);
      const floor = sill <= rh.z[0] + 1, cell = floor ? here.find(c => c.z[1] - rh.z[0] >= 1800) ?? here.at(-1) : here.find(c => sill + own('height') / 2 < c.z[1]) ?? here.at(-1);
      if (cell) Object.assign(given, { width: cell.s[1] - cell.s[0], height: cell.z[1] - (floor ? rh.z[0] : cell.z[0]), sill: (floor ? rh.z[0] : cell.z[0]) - level });
      const width = own('width');
      const segRun: Run = [rh.starts[seg.k]!, rh.starts[seg.k]! + rh.lens[seg.k]!], freeAtS = (at: number): Run => (rh.single ? freeAt(rh.single.clear, rh.single.L, at) ?? rh.single.ends : segRun);
      const h: Host = rh.single ?? { id: rh.id, line: rh.axis[seg.k]!, L: rh.total, across: rh.across, z: rh.z, clear: () => segRun, ends: [0, rh.total] };
      let spans: Run[], shapes: Omit<HoleShape, 'base'>[];
      if (a.count !== undefined) { const free = freeAtS(s ?? h.L / 2), r = spread(free, width, a.count); if (failed(r)) return r; spans = r; shapes = r.map(x => put(h, x, free)); }
      else if (s !== null) { const f = fitAt(h, cell ? (cell.s[0] + cell.s[1]) / 2 : s, width, { dist: a.dist, step: a.step }); spans = [f.span]; shapes = [{ host: h.id, ...holdFor(f.span, a.hold && a.hold !== 'nearer' ? a.hold : holdOfFit(h, f, a.dist !== undefined), h.ends) }]; }
      else { const sh = { host: h.id, hold: (a.hold && a.hold !== 'nearer' ? a.hold : 'start') as Hold, dist: a.dist ?? 0 }; spans = [spanOf({ ...sh, base: 'hole' }, width, h.ends)]; shapes = [sh]; }
      const set: Record<string, Json> = { ...given }, label = a.label ?? typeMark(K, spec.settings, spec.labelPrefix)(tx, given, elementsOf(look.store).filter(e => e.k === K));
      if (a.toward) {
        const m = spans.reduce((n, x) => n + x[0] + x[1], 0) / spans.length / 2, k = rh.single ? 0 : rh.at(m), [u, t] = band.st(rh.axis[k]!, a.toward);
        if (has('side')) set.side = t > (h.across[0] + h.across[1]) / 2 ? 'left' : 'right';
        if (has('hinge')) set.hinge = u < m - (rh.starts[k] ?? 0) ? 'start' : 'end';
      }
      for (const sh of shapes) tx.add({ k: K, id: tx.newId(spec.idPrefix), story: host.story, label, ...(a.layer && { layer: a.layer }), shape: { ...sh, base: 'hole' }, set });
    }),
    // The distance counts from the wall that meets the host on that side, also halfway along it.
    model(`${K}.hold`, 'els:elements hold?:choice=nearer|start|end|middle dist?:mm', each((s, tx, a) => {
      const w = s.span[1] - s.span[0], [r0, r1] = s.free, hold: Hold = a.hold === 'nearer' ? (s.span[0] - r0 <= r1 - s.span[1] ? 'start' : 'end') : a.hold ?? s.shape.hold ?? 'start';
      const from = a.dist === undefined ? s.span[0] : hold === 'end' ? r1 - a.dist - w : hold === 'middle' ? (r0 + r1 - w) / 2 + a.dist : r0 + a.dist;
      tx.patchShape(s.el.id, holdFor([from, from + w], hold, s.host.ends));
    })),
    model(`${K}.repeat`, 'els:elements count:count', each((s, tx, a, look) => {
      const r = spread(s.free, s.span[1] - s.span[0], a.count);
      if (failed(r)) return r;
      r.forEach((x, i) => {
        const shape = put(s.host, x, s.free);
        if (i) tx.add({ ...s.el, id: newIdFor(tx, s.el, look.modules), shape: { ...shape, base: 'hole' } }); else tx.patchShape(s.el.id, shape);
      });
    })),
  ];
}

// ───────────── tools

/** turns: a second click says which way it opens. */
export function openingTools(K: string, turns: boolean, opts: OpenOpts = {}): ToolSpec[] {
  const prompt = opts.atPrompt ?? 'Point at a wall. Type the distance to the wall beside it';
  const at: ToolStep = { key: 'at', ask: 'point', only: { base: ['path'] }, fields: ['distance'], prompt };
  const calls: ToolSpec['calls'] = (k: ToolInput, cursor) => {
    const host = k.parts.at?.el, p = k.points.at ?? cursor, toward = k.points.at && turns ? k.points.side ?? cursor : null, { set, layer } = k.settings, { distance, count } = k.numbers;
    if (!host || !p) return null;
    const args: Record<string, ArgValue | undefined> = {
      host, at: p, set, ...(layer && { layer }), ...(count !== undefined ? { count } : { step: 10, ...(distance !== undefined && { dist: distance }) }), ...(toward && { toward }),
    };
    return [{ cmd: `${K}.place`, args: args as Record<string, ArgValue> }];
  };
  const tool = (mode: string, steps: readonly ToolStep[], own = calls): ToolSpec => ({ id: `${K}.${mode.replace(/ /g, '-')}`, command: `${K}.place`, mode, then: 'again', steps, calls: own });
  const quick = tool('one click', [at], (k, c) => calls({ ...k, points: { at: k.points.at ?? c ?? undefined } }, null));
  return [
    ...(turns ? [tool('place', [at, { key: 'side', ask: 'point', prompt: 'Which way does it open? Click on that side, near the hinge' }])] : []),
    quick,
    tool('row', [{ key: 'at', ask: 'point', only: { base: ['path'] }, prompt: prompt.split('.')[0]! }, { key: 'count', ask: 'number', fields: ['count'], prompt: 'How many, with equal distances?' }], (k, c) => calls({ ...k, points: { at: k.points.at ?? c ?? undefined }, numbers: { count: k.numbers.count ?? 3 } }, null)),
  ];
}

export const openingMenu = (kind: string, setting: string) => ({
  contextMenu: [
    { label: 'Flip side', cmd: `${kind}.flip` },
    { label: 'Swap hinge', cmd: `${kind}.hinge` },
    { label: 'Centre', cmd: `${kind}.centre` },
    { label: 'Type', picker: { setting } },
  ],
  onHostMenu: { label: `Add ${kind} here`, cmd: `${kind}.place`, requiresStrip: true as const },
});

