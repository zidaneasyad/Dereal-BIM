import { signal } from '@preact/signals';
import type { Attached, Mm, Within, CommandApi, CommandCall, DeriveApi, ElementRecord, Grip, Id, ModelView, ModuleHost, PartRef, Pt, Refusal, SessionApi, SettingDef, SnapHit, Store, ToolInput, ToolRunner, ToolSpec, ToolState, ToolStep, TrackerField, Vec } from '../../contracts';
import { looksOf } from '../looks';
import { createLook } from '../command/run';
import { type Host, fitAt, freeAt, hostAt, hostOf } from '../edit/holes';
import { attachedFor, besideLine, centreOf, ringOf, spotOf } from '../edit/stretch';
import { gap, minus, no, piecesOf, plus, valueOf } from '../edit/transform';
import { band } from '../geo/band';
import { sum } from '../num';
import { resolveTrace } from '../stories';
import { units } from '../units';
import { answers, CARRIES, sidesAt } from './grip';
import { hit } from './hit';
import { wandCall } from './wand';
import { markAt, markLines, sameMark, snap } from './snap';
import type { SnapMark } from '../../contracts';

export interface RunnerDeps {
  readonly store: Store;
  readonly derive: DeriveApi;
  readonly host: ModuleHost;
  readonly commands: CommandApi;
  readonly session: () => SessionApi | null;
  /** All tools: those of the modules and the shared ones. */
  readonly specs: readonly ToolSpec[];
  /** Nearest point of the background grid, when snapping to it is on. */
  readonly backdrop?: (p: Pt, radius: number) => Pt | null;
  /** What there is to point at while a section is on screen. */
  readonly within?: () => Within | null;
  /** Hover dwell before an alignment mark is placed. */
  readonly dwellMs?: number;
}

/** Pixels within which the pointer is caught. */
const CATCH = 10;
const POINTS: readonly SnapHit['kind'][] = ['end', 'corner', 'middle', 'centre', 'crossing'];
const FIRST: Partial<Record<TrackerField, number>> = { count: 3, radius: 500, distance: 500, height: 3000, width: 1000 };
const IDLE: ToolState = { tool: null, step: 0, prompt: '', tracker: [], snap: null, preview: null, refusal: null };
const deg = (v: Vec) => Math.atan2(v[1], v[0]) * 180 / Math.PI;
const dir = (a: number): Vec => {
  // Right angles stay exact, so a typed 90 gives the same x.
  const q = ((a / 90) % 4 + 4) % 4;
  return Number.isInteger(q) ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[q]! : [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)];
};
const half = (a: number) => { const r = ((a % 360) + 360) % 360; return r > 180 ? r - 360 : r; };

/** An opening goes round its positions: the other hinge first, then the other side. Null for anything else. */
export function nextWay(settings: readonly SettingDef[], is: (d: SettingDef) => unknown): Record<string, string> | null {
  const end = settings.find(d => d.type === 'end' && !d.per), side = settings.find(d => d.type === 'side' && !d.per);
  if (side && (!end || is(end) === 'end')) return { [side.key]: is(side) === 'left' ? 'right' : 'left', ...(end && { [end.key]: 'start' }) };
  return end ? { [end.key]: 'end' } : null;
}

export function createRunner({ store, derive, host, commands, session, specs, backdrop, within, dwellMs = 250 }: RunnerDeps): ToolRunner {
  const state = signal<ToolState>(IDLE);
  const look: ModelView = Object.defineProperties(createLook(store, derive, host), {
    within: { get: () => within?.() ?? null },
    story: { get: () => { const st = session()?.stage.value; if (st?.at === 'master') return st.master; const v = session()?.view.value; return v?.name === 'section' ? undefined : v?.story; } },
    traceStory: { get: () => { const v = session()?.view.value; return v?.name === 'plan' && v.traceOn ? resolveTrace(store, v.story, v.traceStory) : null; } },
  });
  let spec: ToolSpec | null = null;
  let step = 0, first = 0; // steps before "first" came with the start and can't be undone
  let points: Record<string, Pt | undefined> = {}, parts: Record<string, PartRef | undefined> = {}, numbers: Record<string, number | undefined> = {};
  let chain: Pt[] = [];
  let sides = new Set<Pt>(); // those of the chain that mean a whole wall, in a step with many points
  let attachedOver: Attached | undefined = undefined;
  let made: { rev: number; ids: readonly Id[] }[] = []; // what each click of a chain made
  let selection: readonly Id[] = [];
  let fixed: Partial<Record<TrackerField, number>> = {}, typing: string | null = null, active = 0;
  let pointer: Pt | null = null, held: SnapHit | null = null, lock: Vec | null = null;
  let rest: { at: Pt; as: Pt; r: number } | null = null; // after a repeat with a typed distance, a resting pointer keeps to the same side
  let grip: Grip | null = null, pointed: number | null = null; // where the tool was taken up, and what the pointer says to a question for a number
  let aside: Vec | null = null; // taken well beside the place that moves, such as a door beside its middle: it keeps that distance
  let caught: 'corner' | 'middle' | 'centre' | 'crossing' | 'edge' | undefined, caughtZ: number | undefined;
  /** Moving on three axes: the one an arrow key has locked, the height pointed at, whether the pointer runs upright, and the heights of the points already clicked. */
  let axis: 'x' | 'y' | 'z' | null = null, upTo: Mm | undefined, upright = false, holdsUp = false, zs: Record<string, Mm | undefined> = {};
  let moving = new Set<Id>(); // goes with the pointer, so it can't be snapped to
  let ctrlHeld = false, copyLatched = false, placed: CommandCall[] = [];
  const COPY_CMDS: readonly string[] = ['edit.move', 'edit.rotate', 'edit.mirror'];
  const canCopy = () => !!spec && (COPY_CMDS.includes(spec.command) || (spec.command === 'edit.stretch' && pulled(now())?.jamb === null));
  const isCopy = () => canCopy() && (ctrlHeld || copyLatched || placed.length > 0);
  let hoverMarks: SnapMark[] = [], dwellTimer: ReturnType<typeof setTimeout> | undefined, dwellAt: Pt | null = null, lastAlign: SnapHit | null = null;
  let own = false, refusal: Refusal | null = null, stopWatching: (() => void) | null = null, stopSnapWatch: (() => void) | null = null;
  const clearDwell = () => { if (dwellTimer !== undefined) { clearTimeout(dwellTimer); dwellTimer = undefined; } dwellAt = null; };
  const clearMarks = () => { clearDwell(); hoverMarks = []; lastAlign = null; };
  let shown: { key: string; rev: number; preview: DeriveApi | null; made: Id | undefined; same: boolean; refusal: Refusal | null } | null = null;
  let carrier: Host | null = null; // what an opening would sit in here
  let turned = 0, wanding = false;
  /** Values used last, so a tool starts with what I typed the time before. */
  const last = new Map<string, number>();

  const now = (): ToolStep | undefined => spec?.steps[step];
  const moves = () => spec?.command === 'edit.move' && now()?.key === 'to', inSection = () => !!within?.();
  /** Straight up or down from where it started, in 3D. */
  const rises = () => moves() && !inSection() && zs.from !== undefined && (axis ? axis === 'z' : holdsUp || (upright && !lock));
  /** The locked direction, in the plan or the section. */
  const way = (): Vec | null => (moves() && axis ? (axis === 'x' ? [1, 0] : axis === 'y' || inSection() ? [0, 1] : null) : lock);
  /** How much higher the place pointed at is. */
  function lift(): Mm {
    if (!moves() || inSection() || zs.from === undefined || upTo === undefined || still() || (axis && axis !== 'z')) return 0;
    const raw = upTo - zs.from, v = typed().length;
    return rises() ? (v === undefined ? raw : v * (raw < 0 ? -1 : 1)) : lock || Object.keys(typed()).length ? 0 : raw;
  }
  /** The module this tool belongs to. Shared tools, which change what is there, have none. */
  const owner = () => [...host.modules.values()].find(m => m.tools.includes(spec!));
  const radius = () => CATCH * (session()?.view.value.mmPerPixel ?? 10);
  const settings = (): ToolInput['settings'] => session()?.picked.value ?? { set: {} };
  /** Until the pointer has left the place where it took something, nothing moves. */
  const still = () => !!grip && !!rest;
  /** The place of a new node: measured from where it was taken. */
  const loose = (s: ToolStep | undefined) => (grip && s?.ask === 'point' && !s.from && !s.fields ? grip : null);
  const fieldsOf = (s: ToolStep | undefined): readonly TrackerField[] => {
    if (s?.corners && !chain.length) return [];
    const all: readonly TrackerField[] = s?.fields ?? (loose(s) ? ['length', 'angle'] : []), p = s?.from ? parts[s.from] : undefined, el = p && store.element(p.el);
    // An edge only moves sideways and an opening along its host, so there is no angle to ask for.
    return el && (el.shape.base === 'hole' || spotOf(el, p.part)?.at === 'edge' || ownLine(el, p.part)) ? all.filter(f => f !== 'angle') : all;
  };
  const read = (f: TrackerField, t: string): number | null =>
    f === 'angle' ? sum(t.replace('°', '')) : f === 'count' ? (n => n === null ? null : Math.round(n))(sum(t)) : units.parse(t, session()?.settings.get('units.length') ?? 'mm');
  /** Typed values, the one being typed included. */
  function typed(): Partial<Record<TrackerField, number>> {
    const f = fieldsOf(now())[active], v = f && typing ? read(f, typing) : null;
    return f && v !== null ? { ...fixed, [f]: v } : fixed;
  }

  /** A line the element works out itself, such as a ridge. It moves sideways like an edge. */
  const ownLine = (el: ElementRecord, part: string | undefined) => { const b = el.shape.base === 'area' && part ? derive.of(el.id)?.built : null, held = b?.handles.find(h => h.name === part)?.line; if (held) return held; const at = b?.handles.some(h => h.kind === 'edge' && h.name === part) && b.parts.find(x => x.name === part)?.at; return at && 'turn' in at ? at : null; };
  /** The edge a point step measures from, and how far the clicked part lies beside the drawn line. */
  function edgeOf(s: ToolStep): { el: ElementRecord; line: ReturnType<typeof piecesOf>[number]; t: number; all: boolean } | null {
    const p = s.from ? parts[s.from] : undefined, el = p && store.element(p.el), all = !!el && !p.part && grip?.id === p.el, spot = el ? spotOf(el, all ? grip!.part : p.part) : null, ring = el && spot?.at === 'edge' ? ringOf(el, spot.ring) : null;
    const own = el && !ring && ownLine(el, p!.part);
    if (own) return { el, line: own, t: 0, all };
    return el && ring && spot?.at === 'edge' ? { el, line: piecesOf(ring, el.shape.base === 'area')[spot.i]!, t: besideLine(look, el, p!.part), all } : null;
  }
  /** Where the tracker measures from. */
  function origin(s: ToolStep | undefined): Pt | null {
    if (s?.corners) return chain.at(-1) ?? null;
    if (!s?.from) return loose(s)?.at ?? null;
    const p = points[s.from], part = parts[s.from], el = part && store.element(part.el), spot = el ? spotOf(el, part.part) : null;
    if (!p && el && spot?.at === 'whole' && part?.part && !ownLine(el, part.part)) return derive.of(el.id)?.built.handles.find(h => h.name === part.part)?.at ?? (grip?.id === el.id ? grip.at : null);
    if (p || !el || !spot || spot.at === 'whole' || spot.at === 'edge') return p ?? null;
    if (spot.at === 'end') { const pts = (el.shape as { pts: readonly Pt[] }).pts; return spot.i ? pts.at(-1)! : pts[0]!; }
    return ringOf(el, spot.ring)!.pts[spot.i]!;
  }
  /** A step that asks only for an angle measures it from the step before: a turn, not a direction. */
  const turnFrom = (s: ToolStep | undefined): Pt | null => {
    if (s?.ask !== 'point' || s.fields?.length !== 1 || s.fields[0] !== 'angle') return null;
    return points[spec!.steps[step - 1]?.key ?? ''] ?? null;
  };

  /** An opening that is being pulled. */
  const pulled = (s: ToolStep | undefined) => { const p = s?.from ? parts[s.from] : undefined, el = p && store.element(p.el); return el?.shape.base === 'hole' && !el.shape.outline ? { el, jamb: p!.part === 'jamb.start' ? 0 : p!.part === 'jamb.end' ? 1 : null, span: derive.of(el.id)?.placed.hole?.s ?? [0, 0] } as const : null; };
  /** A step that asks for a place in a host: only what can carry an opening counts, and the point lies on its line. */
  const inHost = (s: ToolStep | undefined) => s?.ask === 'point' && (!!s.only || !!pulled(s));
  function aimHost(s: ToolStep): { at: Pt | null; snap: SnapHit | null } {
    const p = pulled(s), v = typed().distance, own = p && p.jamb !== null ? hostOf(derive, (p.el.shape as { host: Id }).host) : null;
    const story = p?.el.story ?? storyNow(), found = own ? { host: own, s: band.st(own.line, pointer!)[0] } : hostAt(look, pointer!, radius() * 1.5, story);
    carrier = found?.host ?? null;
    if (!found) return { at: null, snap: null };
    const { host: h } = found, on = (s: number) => band.at(h.line, s, (h.across[0] + h.across[1]) / 2), free = freeAt(h.clear, h.L, found.s);
    if (p && p.jamb !== null) { const from = p.span[p.jamb]!; return { at: on(v === undefined ? found.s : from + (found.s < from ? -v : v)), snap: null }; }
    const mid = free && (free[0] + free[1]) / 2;
    if (v === undefined && (session()?.snapOn.value ?? true)) {
      if (mid !== null && Math.abs(found.s - mid) <= radius()) return { at: on(mid), snap: { at: on(mid), kind: 'middle' } };
      if (hoverMarks.length) {
        let best: { s: number; d: number; origin: Pt; label?: string } | null = null;
        for (const m of markLines(hoverMarks, null)) for (const pt of band.meet(h.line, m.line, true)) {
          const s0 = band.st(h.line, pt)[0], d = Math.abs(found.s - s0);
          if (s0 >= 0 && s0 <= h.L && d <= radius() && (!best || d < best.d)) best = { s: s0, d, origin: m.origin, ...(m.label && { label: m.label }) };
        }
        if (best) return { at: on(best.s), snap: { at: on(best.s), kind: 'crossing', guide: { a: best.origin, b: on(best.s), turn: 0 }, ...(best.label && { label: best.label }) } };
      }
    }
    if (!p) return { at: on(found.s), snap: null };
    const [a, b] = fitAt(h, found.s, p.span[1] - p.span[0], { step: 10, ...(v !== undefined && { dist: v }) }).span;
    return { at: on((a + b) / 2), snap: null };
  }
  /** From the frame of the opening in the preview to the closer meeting wall, or how far a jamb has moved. */
  function besideHost(s: ToolStep, at: Pt | null): number {
    const p = pulled(s), h = carrier && hostOf(shown?.preview ?? derive, carrier.id), id = p?.el.id ?? shown?.made;
    if (p && p.jamb !== null) return h && at ? Math.abs(band.st(h.line, at)[0] - p.span[p.jamb]!) : 0;
    const span = id && (shown?.preview ?? derive).of(id)?.placed.hole?.s, free = h && span && freeAt(h.clear, h.L, (span[0] + span[1]) / 2);
    return span && free ? Math.max(0, Math.min(span[0] - free[0], free[1] - span[1])) : 0;
  }

  /** The selection goes with the pointer only at the last point. Before that, such as at the centre of a turn, its own corners and sides are caught. */
  function carry() {
    if (!spec || !COPY_CMDS.includes(spec.command)) return;
    if (spec.steps.slice(step + 1).some(s => s.ask === 'point')) moving = new Set();
    else if (!moving.size) moving = new Set(selection);
  }

  /** The snap marker and the point a click would give. Typed values always win. */
  function aim(): { at: Pt | null; snap: SnapHit | null } {
    carry();
    const s = now();
    if (!pointer || s?.ask !== 'point') return { at: pointer, snap: null };
    if (inHost(s)) return aimHost(s);
    // After a place in a host only the side of the pointer counts.
    if (inHost(spec!.steps[0]) && !s.fields) return { at: pointer, snap: null };
    if (rises()) return { at: points.from!, snap: { at: points.from!, kind: 'locked', label: 'Up and down' } };
    const lock = way(), from = origin(s), r = radius(), on = !still() && (session()?.snapOn.value ?? true), ways = grip?.what === 'node' && CARRIES.includes(spec!.command) ? sidesAt(store.element(grip.id)!, grip.part) : [], many = !!spec!.steps[0]!.many, prev = !many && chain.length > 1 ? minus(chain.at(-1)!, chain.at(-2)!) : null, L = prev && Math.hypot(...prev);
    const vName = session()?.view.value.name, in3dMeasure = spec!.id === 'measure' && (vName === '3d' || vName === 'iso');
    let found: SnapHit | null;
    if (in3dMeasure) {
      if (lock && from) {
        const t = (pointer[0] - from[0]) * lock[0] + (pointer[1] - from[1]) * lock[1], q = plus(from, lock, t);
        found = { at: q, kind: 'locked', guide: { a: from, b: q, turn: 0 } };
      } else found = null;
      if (on && !lock && chain.length > 1 && gap(pointer, chain[0]!) <= r) found = { at: chain[0]!, kind: 'end' };
    } else {
      found = snap.find(pointer, r, from, look, { on, lockDirection: lock, skip: isCopy() ? [] : [...moving], after: shown?.preview ?? null, lastDirection: prev && L ? [prev[0] / L, prev[1] / L] : null, ...(ways.length && { along: ways }), ...(hoverMarks.length && { marks: hoverMarks }), prefer: lastAlign });
      if (on && !lock && !many) {
        // The first point of a chain can be clicked to close it, also before anything is there.
        if (chain.length > 1 && gap(pointer, chain[0]!) <= r && !(found && POINTS.includes(found.kind) && gap(pointer, found.at) < gap(pointer, chain[0]!))) found = { at: chain[0]!, kind: 'end' };
        // Along a direction, the place straight above or beside the first point is caught, so the last corner closes square.
        const ray = found && from && !found.of && chain.length > 2 && found.guide ? minus(found.at, from) : null, far = ray ? Math.hypot(...ray) : 0;
        if (ray && far > r) for (const i of [0, 1] as const) {
          const u = ray[i] / far, off = chain[0]![i] - found!.at[i];
          if (Math.abs(u) < 0.5 || Math.abs(off) > r) continue;
          const at = plus(found!.at, ray, off / u / far);
          found = { at, kind: 'guide', guide: { a: chain[0]!, b: at, turn: 0 } };
          break;
        }
        // A caught point holds until the pointer is clearly gone, or another point is clearly closer.
        const realPoint = found && POINTS.includes(found.kind) && !!found.of;
        const away = held ? gap(pointer, held.at) : Infinity;
        if (held && away <= r * 1.5 && !(realPoint && !held.of) && !(found && POINTS.includes(found.kind) && gap(pointer, found.at) < away / 2)) found = held;
        held = found && POINTS.includes(found.kind) ? found : null;
        if (!found) { const b = backdrop?.(pointer, r); if (b) found = { at: b, kind: 'guide' }; }
      }
    }
    // A corner, middle, centre, crossing or edge seen in 3D holds, also when the plan of this storey has nothing there.
    if (caught && on) {
      if (!lock) {
        if (caught !== 'edge' && !(found?.of && POINTS.includes(found.kind))) found = { at: pointer, kind: caught };
        else if (caught === 'edge' && !found) found = { at: pointer, kind: 'edge' };
      } else if (from && caught !== 'edge' && !found?.lookAt) {
        const at = plus(from, lock, (pointer[0] - from[0]) * lock[0] + (pointer[1] - from[1]) * lock[1]);
        found = { at, kind: 'locked', lookAt: pointer, guides: [{ a: from, b: at, turn: 0 }, ...(gap(pointer, at) > 1 ? [{ a: pointer, b: at, turn: 0 }] : [])] };
      }
    }
    lastAlign = found && !found.of && found.kind !== 'edge' && found.kind !== 'crossing' ? found : null;
    let at = found?.at ?? pointer;
    const v = typed(), side = edgeOf(s), turned = turnFrom(s);
    if (side && fieldsOf(s).includes('distance')) {
      const [along, t] = band.st(side.line, at), by = v.distance === undefined ? t - side.t : v.distance * (t - side.t < 0 ? -1 : 1);
      // All sides at once: measured in the middle of this one, where no other side is closer.
      if (v.distance !== undefined || side.all) at = band.at(side.line, side.all ? band.length(side.line) / 2 : along, side.t + by);
    } else if (from) {
      const d = minus(at, from), far = Math.hypot(...d);
      const long = v.length ?? v.distance, across = v.width ?? v.x, up = v.height ?? v.y;
      const a = v.angle === undefined ? null : v.angle + (turned ? deg(minus(turned, from)) : 0);
      if (a !== null) at = plus(from, dir(a), long ?? (turned ? Math.max(far, 1) : Math.max(0, d[0] * dir(a)[0] + d[1] * dir(a)[1])));
      else if (long !== undefined) at = far > 1e-6 ? plus(from, d, long / far) : plus(from, [1, 0], long);
      if (across !== undefined) at = [from[0] + across * (v.width !== undefined && d[0] < 0 ? -1 : 1), at[1]];
      if (up !== undefined) at = [at[0], from[1] + up * (v.height !== undefined && d[1] < 0 ? -1 : 1)];
    } else at = [v.x ?? at[0], v.y ?? at[1]];
    return { at, snap: Object.keys(v).length && gap(at, found?.at ?? pointer) > 0.05 ? null : found };
  }

  function measure(f: TrackerField, s: ToolStep, at: Pt | null): number {
    const v = typed()[f];
    if (v !== undefined) return v;
    if (s.ask === 'number') return pointed ?? (grip && !rest && pointer && (f === 'radius' || f === 'distance') ? Math.max(1, round(gap(pointer, grip.at))) : grip?.value ?? start(s, f));
    if (inHost(s)) return besideHost(s, at);
    if (!at) return 0;
    const from = origin(s), side = edgeOf(s), turned = turnFrom(s), up = f === 'length' ? lift() : 0;
    if (up) return Math.hypot(up, ...minus(at, from ?? at));
    if (f === 'radius') {
      const before = spec!.steps.slice(0, step).map(x => points[x.key]).filter(x => x !== undefined), a = side?.line.a ?? before.at(-2), b = side?.line.b ?? before.at(-1), t = a && b ? band.turnThrough(a, b, at) : 0;
      if (!a && b) return gap(b, at);
      return a && b && Math.abs(t) > 0.5 ? gap(centreOf({ a, b, turn: t }), a) : 0;
    }
    if (side) return Math.abs(band.st(side.line, at)[1] - side.t);
    const d = minus(at, from ?? [0, 0]);
    return f === 'angle' ? half(deg(d) - (turned && from ? deg(minus(turned, from)) : 0)) : f === 'x' ? d[0] : f === 'y' ? d[1] : f === 'width' ? Math.abs(d[0]) : f === 'height' ? Math.abs(d[1]) : Math.hypot(...d);
  }
  /** To a number that is easy to read at this zoom. */
  const round = (v: number) => { const step = radius() > 300 ? 100 : radius() > 60 ? 10 : 1; return Math.round(v / step) * step; };
  /** What a number step begins with: the value used last, or the element's own. */
  function start(s: ToolStep, f: TrackerField): number {
    const kept = last.get(`${spec!.command}.${s.key}`), part = Object.values(parts)[0], el = part && store.element(part.el), def = el && host.modules.get(el.k)?.settings.find(d => d.key === f);
    const v = def && valueOf(store, el, def);
    return typeof v === 'number' ? v : kept ?? FIRST[f] ?? 0;
  }

  /** The element or part under the pointer that this step accepts. */
  function pick(s: ToolStep): PartRef | null {
    if (!pointer) return null;
    const among = s.key === 'part' && selection.length ? selection : 'all';
    for (const h of hit.at(pointer, radius(), look, among)) {
      const el = store.element(h.id)!, want = s.only?.part, base = el.shape.base;
      if ((s.only?.base && !s.only.base.includes(base)) || (s.only?.offers && ![look.derive.of(h.id)?.placed.offers, look.derive.of(h.id)?.built.offers].some(o => o?.[s.only!.offers!])) || Object.values(parts).some(p => p?.el === h.id)) continue;
      if (s.ask === 'element') return { el: h.id };
      if (base === 'hole') { if (want) continue; return { el: h.id, part: h.what === 'handle' ? h.part! : 'middle' }; }
      const spot = spotOf(el, h.part);
      if (want === 'end' || want === 'corner') {
        if (spot?.at === 'end' || spot?.at === 'corner') return { el: h.id, part: h.part! };
        if (base !== 'path') continue;
        const pts = (el.shape as { pts: readonly Pt[] }).pts;
        return { el: h.id, part: gap(pointer, pts[0]!) < gap(pointer, pts.at(-1)!) ? 'end.start' : 'end.end' };
      }
      if (want === 'edge' && spot?.at !== 'edge') { if (base === 'path' && spotOf(el, undefined)?.at === 'edge') return { el: h.id }; continue; }
      if (spot && spot.at !== 'whole') return { el: h.id, ...(h.part && { part: h.part }) };
    }
    return null;
  }

  /** In a step with many points: a point of something, the wall under the pointer, or null beside everything. */
  function mark(): { readonly at: Pt; readonly side: boolean } | null {
    const { at, snap: s } = aim();
    if (!at || !pointer) return null;
    // The middle of a wall says nothing about which measure is wanted.
    if (s && POINTS.includes(s.kind) && !(s.kind === 'middle' && s.of && derive.of(s.of.el)?.placed.strip)) return { at, side: false };
    const wall = hit.at(pointer, radius(), look, 'all').some(h => derive.of(h.id)?.placed.strip);
    return wall ? { at: pointer, side: true } : s ? { at, side: false } : null;
  }
  /** On the first corner of an outline again, or on the last one. */
  const closes = (at: Pt) => chain.length > 0 && Math.min(now()?.open ? Infinity : gap(at, chain[0]!), gap(at, chain.at(-1)!)) < 1;
  /** Corners needed before it can be finished. */
  const least = () => (now()?.open ? 2 : 3);
  const tells = (at: Pt | null) => (at && now()?.corners && chain.length && !closes(at) ? spec?.tells?.(known(at), at, look) ?? null : null);
  /** One wall is already two points. */
  const enough = () => chain.length > 1 || sides.size > 0;
  const toNext = () => { step++; held = null; lock = null; clearTyping(); show(); };

  /** Where a clicked point lies along the chosen line, for steps that need a distance instead of a place. */
  function along(key: string, at: Pt): Record<string, number> {
    const el = parts.part && store.element(parts.part.el);
    return el?.shape.base === 'path' ? { [`${key}.along`]: band.st(piecesOf(el.shape, false)[0]!, at)[0] } : {};
  }
  /** Everything known, with the step in progress filled from the pointer. */
  function known(at: Pt | null): ToolInput {
    const s = now(), v = typed(), n = { ...numbers }, p = { ...parts };
    for (const f of fieldsOf(s)) if (v[f] !== undefined) n[f] = v[f];
    if (s?.ask === 'point' && at) Object.assign(n, along(s.key, at));
    if (s?.ask === 'number') { delete n[s.fields?.[0] ?? '']; n[s.key] = measure(s.fields![0]!, s, at); }
    if ((s?.ask === 'part' || s?.ask === 'element') && !p[s.key]) p[s.key] = pick(s) ?? undefined;
    if (s?.only && inHost(s) && at && carrier) p[s.key] = { el: carrier.id };
    const elId = p.part?.el ?? p.el?.el ?? grip?.id ?? selection[0];
    const attached: Attached = attachedOver !== undefined ? attachedOver : elId ? attachedFor(store, elId, !!session()?.suspended.value) : false;
    const baseSet = settings(), set = canCopy() ? { ...baseSet, set: { ...baseSet.set, keep: isCopy() } } : baseSet;
    const up = lift();
    return { points, parts: p, numbers: n, chain, sides: [...sides], settings: set, story: storyNow(), selection, attached, ...(up && { up }) };
  }
  function storyNow(): Id { const st = session()?.stage.value; if (st?.at === 'master') return st.master; const v = session()?.view.value; return (v?.name === 'section' && v.section) || v?.story || [...store.project.records.values()].find(r => r.k === 'story')?.id || ''; }

  /** Ctrl+R while placing. */
  const turn = (calls: readonly CommandCall[] | null) => (turned && calls ? calls.map(c => ({ ...c, args: { ...c.args, turn: turned } })) : calls);
  const takes = (arg: string) => !!commands.specs.get(spec?.command ?? '')?.args.some(a => a.name === arg);
  function wandHere(): CommandCall | null {
    const own = owner();
    return pointer && own ? wandCall(look, pointer, radius(), storyNow(), { command: spec!.command, kind: own.kind, area: own.base === 'area', closes: takes('close'), turns: takes('turns'), typed: takes('type'), stands: takes('on'), settings: settings() }) : null;
  }
  /** The wand's own picture. Where it would do nothing, nothing is said. */
  function showWand(): void {
    const call = wandHere(), r = call && commands.preview([call]);
    shown = null;
    state.value = { tool: spec!.id, step, prompt: '', tracker: [], snap: null, preview: r?.result.ok ? r.derive : null, refusal, ...(pointer && { cursor: pointer }) };
  }

  function show(): void {
    const s = now();
    if (!spec || !s) return;
    if (wanding) return showWand();
    const { at, snap: marker } = aim(), typedNow = typed();
    const rawCalls = !s.many && (pointer || s.ask === 'number') ? spec.calls(known(at), s.ask === 'point' && !(s.corners && at && closes(at)) ? at : null) : null;
    const liveCalls = turn(rawCalls && mapSectionDatumMove(rawCalls));
    const calls: readonly CommandCall[] | null = placed.length ? (liveCalls ? [...placed, ...liveCalls] : placed) : liveCalls;
    const key = calls ? JSON.stringify(calls) : '';
    // The same question at the same state of the drawing has the same answer.
    if (shown?.key !== key || shown.rev !== store.rev) {
      const r = calls && commands.preview(calls), quiet = r && !r.result.ok && r.result.refused === 'zero-size';
      if (moving.size && r?.result.ok) for (const x of [...r.result.changed, ...r.result.followed]) if (r.derive.of(x.id)?.placed !== derive.of(x.id)?.placed) moving.add(x.id);
      shown = { key, rev: store.rev, preview: r?.result.ok ? r.derive : null, made: r?.result.ok ? r.result.created[0]?.id : undefined, same: !!r?.result.ok && !!r.result.note, refusal: r && !r.result.ok && !quiet ? r.result : null };
    }
    state.value = {
      tool: spec.id, step, prompt: s.prompt, snap: marker, ...((spec.steps[0]!.many || s.corners) && { marks: [...chain] }), ...(hoverMarks.length && { hoverMarks: [...hoverMarks] }),
      ...axisNow(marker), ...(isCopy() && { copying: true }), ...(placed.length && { copyCount: placed.length }), ...(pointer && { cursor: pointer }),
      preview: shown.preview, refusal: refusal ?? shown.refusal, ...(spec.tells && { says: tells(at)?.say ?? '' }),
      tracker: fieldsOf(s).map((field, i) => ({ field, value: measure(field, s, at), fixed: fixed[field] !== undefined || (i === active && !!typing && typedNow[field] !== undefined), typing: i === active ? typing : null })),
    };
  }

  function axisNow(marker: SnapHit | null): Pick<ToolState, 'axes' | 'axis' | 'heights'> {
    const up = inSection() ? 'z' : 'y', kind = marker?.kind, name = !moves() ? null : rises() ? 'z' : axis ?? (lock ? (Math.abs(lock[1]) < 1e-3 ? 'x' : Math.abs(lock[0]) < 1e-3 ? up : null) : kind === 'horizontal' ? 'x' : kind === 'vertical' ? up : null);
    return { ...((moves() || spec?.command === 'edit.rotate') && { axes: true }), ...(name && { axis: { name, locked: !!axis || !!lock || holdsUp } }), ...(moves() && points.from && { from: points.from }), ...(moves() && zs.from !== undefined && { heights: [zs.from, zs.from + lift()] }) };
  }

  // At most one preview per frame: the first move shows at once, more of them wait for the next frame.
  let waiting = false, again = false;
  const frame: (f: () => void) => void = typeof requestAnimationFrame === 'function' ? f => { requestAnimationFrame(f); } : f => f();
  function soon(): void {
    if (waiting) { again = true; return; }
    waiting = true;
    show();
    frame(() => { waiting = false; if (again) { again = false; soon(); } });
  }

  const clearTyping = () => { fixed = {}; typing = null; active = 0; };
  function mapSectionDatumMove(calls: readonly CommandCall[]): readonly CommandCall[] {
    const w = within?.();
    if (!w) return calls;
    const looks = looksOf(store, host, w.id);
    if (!looks) return calls;
    const L = band.length(looks.line) || 1, ux = (looks.line.b[0] - looks.line.a[0]) / L, uy = (looks.line.b[1] - looks.line.a[1]) / L;
    return calls.map(c => {
      if (c.cmd !== 'edit.move' || !Array.isArray(c.args.by) || !Array.isArray(c.args.els)) return c;
      const ids = (c.args.els as readonly unknown[]).map(x => typeof x === 'string' ? x : (x as { el?: Id })?.el).filter((x): x is Id => !!x);
      // What belongs to the section itself moves in it.
      if (!ids.length || ids.every(id => store.element(id)?.story === w.id)) return c;
      const [dx, dz] = c.args.by as unknown as Pt, { settle: _, ...args } = c.args;
      if (!ids.every(id => !!derive.of(id)?.placed.offers.datum)) return { ...c, args: { ...args, by: [dx * ux, dx * uy], ...(Math.abs(dz) > 0.01 && { up: dz }) } };
      return { ...c, args: { ...args, by: [dx * ux, dx * uy] } };
    });
  }
  function commitPlaced(extra?: readonly CommandCall[]): boolean {
    const batch = mapSectionDatumMove(extra?.length ? [...placed, ...extra] : placed);
    if (!batch.length) return true;
    placed = [];
    own = true;
    const r = commands.run(batch, { by: 'user' });
    own = false;
    if (!r.ok) { refusal = r; return false; }
    return true;
  }
  function stop(): void {
    if (placed.length) commitPlaced();
    stopWatching?.(); stopSnapWatch?.();
    stopWatching = stopSnapWatch = null; spec = null; shown = null; refusal = null; held = null; lock = null; axis = null; upTo = undefined; upright = holdsUp = false; zs = {}; rest = null; grip = null; aside = null; pointed = null; caught = undefined; moving = new Set(); attachedOver = undefined;
    ctrlHeld = false; copyLatched = false; placed = []; turned = 0; wanding = false;
    chain = []; sides = new Set(); made = [];
    clearMarks();
    clearTyping();
    state.value = IDLE;
  }
  /** Back to the first question, with the same tool. */
  function restart(): void {
    const kept = Object.fromEntries(spec!.steps.slice(0, first).map(s => [s.key, parts[s.key]]));
    step = first; points = {}; zs = {}; axis = null; parts = kept; numbers = {}; chain = []; sides = new Set(); made = []; held = null; lock = null;
    clearMarks();
    clearTyping();
    show();
  }

  function finish(input: ToolInput): void {
    const raw = turn(spec!.calls(input, null));
    const calls = raw && mapSectionDatumMove(raw);
    if (!calls?.length) {
      if (!spec!.command) return;
      refusal = no('bad-argument', 'Something is still missing. Click or type it first.'); return show();
    }
    own = true;
    // One operation, one group. A chain keeps the same group while it grows.
    const together = owner() && session()?.settings.get('workspace.autoGroup');
    const r = commands.run(calls, { by: 'user', ...(together && { group: made.flatMap(m => m.ids) }) });
    own = false;
    if (!r.ok) {
      // The click didn't work out: stay at the same question and say why.
      refusal = r;
      const s = now();
      if (s) { delete points[s.key]; delete parts[s.key]; delete numbers[s.key]; for (const f of s.fields ?? []) delete numbers[f]; }
      // A tool without questions stays until Esc or a click, so its answer can be read.
      return s ? show() : void (state.value = { ...IDLE, tool: spec!.id, refusal: r });
    }
    const s = now(), end = s && points[s.key];
    if (spec!.then === 'chain' && s?.from && end) {
      chain.push(end);
      made.push({ rev: r.rev, ids: r.created.map(c => c.id) });
      if (chain.length > 3 && gap(end, chain[0]!) < 0.1) return restart();
      points = { [s.from]: end };
      held = null; lock = null;
      clearMarks();
      clearTyping();
      return show();
    }
    if (spec!.then === 'finish' || grip) return stop();
    const lead = spec!.steps[0]!, typedLast = fixed;
    if ((lead.ask === 'part' || lead.ask === 'element') && parts[lead.key]) {
      const side = s && edgeOf(s);
      if (side && end && pointer && typedLast.distance !== undefined) {
        const [along, t] = band.st(side.line, end);
        rest = { at: pointer, as: band.at(side.line, along, 2 * t - side.t), r: radius() * 2 };
        pointer = rest.as;
      }
      const next = r.created[0] ? { el: r.created[0].id } : parts[lead.key];
      points = {}; numbers = {}; parts = { [lead.key]: next };
      if (selection.length && r.created[0]) selection = [r.created[0].id];
      step = 1; held = null; typing = null; active = 0; fixed = typedLast;
      clearMarks();
      return show();
    }
    restart();
  }

  function click(keys?: { readonly ctrl?: boolean }): void {
    const s = now();
    if (!spec) return;
    if (!s) return stop();
    refusal = null;
    if (wanding) {
      const call = wandHere();
      if (!call) return;
      own = true;
      const r = commands.run([call], { by: 'user' });
      own = false;
      if (!r.ok) refusal = r;
      return show();
    }
    // Clicked again where it was taken: nothing was meant.
    show();
    const ctrl = keys?.ctrl ?? ctrlHeld;
    if (!placed.length && grip && (shown?.same || (still() && spec.command === 'edit.move')) && !Object.keys(typed()).length) return stop();
    if (s.many) {
      const m = mark(), last = chain.at(-1);
      if (enough() && (!m || (last && gap(last, m.at) <= radius() / 2))) return toNext();
      if (!m) refusal = no('not-found', `There is nothing to measure here. ${s.prompt}`);
      else if (!chain.some(p => gap(p, m.at) < 1)) { chain.push(m.at); if (m.side) sides.add(m.at); }
      return show();
    }
    const { at } = aim();
    if (s.corners) {
      if (!at) return;
      if (!spec.command) {
        if (chain.length > 2 && gap(at, chain[0]!) < 1) { chain.push(chain[0]!); held = null; lock = null; rest = null; clearTyping(); return show(); }
        if (chain.length && gap(at, chain.at(-1)!) < 1) return show();
        chain.push(at); held = null; lock = null; rest = null; clearTyping(); return show();
      }
      const ends = tells(at)?.ends;
      if (!closes(at)) { chain.push(at); if (ends) return finish(known(null)); held = null; lock = null; rest = null; clearTyping(); return show(); }
      return chain.length >= least() ? finish(known(null)) : show();
    }
    if (canCopy() && step === spec.steps.length - 1 && s.ask === 'point' && at && (ctrl || placed.length > 0)) {
      const v = typed(), n = { ...numbers, ...along(s.key, at) };
      for (const f of fieldsOf(s)) if (v[f] !== undefined) n[f] = v[f];
      const one = spec.calls({ ...known(at), points: { ...points, [s.key]: at }, numbers: n, settings: { ...settings(), set: { ...settings().set, keep: true } } }, null);
      const okOne = !!one?.length && (() => { const pr = commands.preview([...placed, ...one]); return pr.result.ok && !pr.result.note; })();
      if (ctrl) {
        if (okOne) { placed.push(...one!); held = null; lock = null; rest = null; clearMarks(); clearTyping(); }
        return show();
      }
      commitPlaced(okOne ? one! : undefined);
      return stop();
    }
    if (s.ask === 'point') {
      if (!at) { if (inHost(s)) { refusal = no('not-found', `There is nothing here it can sit in. ${s.prompt}`); show(); } return; }
      const v = typed();
      points[s.key] = at;
      zs[s.key] = upTo;
      if (s.only && carrier) parts[s.key] = { el: carrier.id };
      Object.assign(numbers, along(s.key, at));
      for (const f of fieldsOf(s)) if (v[f] !== undefined) numbers[f] = v[f];
      fixed = v;
      if (spec.then === 'chain' && !s.from) chain = [at];
    } else if (s.ask === 'number') {
      const f = s.fields![0]!, v = measure(f, s, at);
      numbers[s.key] = v;
      last.set(`${spec.command}.${s.key}`, v);
    } else {
      const p = pick(s);
      if (!p) { refusal = no('not-found', `Nothing here fits. ${s.prompt}`); return show(); }
      parts[s.key] = p;
    }
    if (step < spec.steps.length - 1) { step++; held = null; lock = null; clearDwell(); clearTyping(); return show(); }
    finish({ ...known(at), points: { ...points }, parts: { ...parts }, numbers: { ...numbers } });
  }

  function back(): void {
    if (hoverMarks.length) { clearMarks(); return show(); }
    if (placed.length) { commitPlaced(); return stop(); }
    if (typing !== null || Object.keys(fixed).length) { clearTyping(); return show(); }
    if ((spec!.then === 'chain' || now()?.many || (spec!.id === 'measure' && chain.length)) && chain.length) return restart();
    if (now()?.corners && chain.length > (grip ? 1 : 0)) { chain.pop(); return show(); }
    if (step <= first) return stop();
    step--;
    const s = now()!;
    delete points[s.key]; delete parts[s.key]; delete numbers[s.key]; delete numbers[`${s.key}.along`];
    for (const f of s.fields ?? []) delete numbers[f];
    held = null; lock = null;
    show();
  }

  store.onCommit(() => {
    if (!spec || own) return;
    // An undo from outside takes the last wall of a chain away: go back to where it began.
    while (made.length && made.at(-1)!.ids.some(id => !store.get(id))) { made.pop(); chain.pop(); }
    const from = now()?.from;
    if (chain.length && from) points = { [from]: chain.at(-1)! };
    if (Object.values(parts).some(p => p && !store.get(p.el))) return stop();
    show();
  });

  const runner: ToolRunner = {
    state,
    turn(by) {
      if (!spec || !takes('turn')) return false;
      turned = (turned + by + 360) % 360;
      show();
      return true;
    },
    swap(to) {
      const next = specs.find(s => s.id === to);
      if (!spec || !next) return false;
      const lead = spec.steps[0]!, clicked = lead.corners || lead.many ? [...chain] : spec.steps.slice(0, step).flatMap(s => (s.ask === 'point' && points[s.key] ? [points[s.key]!] : []));
      const corners = !!next.steps[0]?.corners, other = next.steps.findIndex(s => s.ask !== 'point'), places = other < 0 ? next.steps.length : other;
      // At least one click stays to be made.
      const n = corners ? clicked.length : Math.min(clicked.length, other < 0 ? places - 1 : places);
      if (clicked.length && !n) return false;
      const kept = { ...parts };
      runner.start(next);
      const carried = clicked.slice(0, n);
      if (corners) chain = carried;
      else if (n) {
        carried.forEach((p, i) => { const key = next.steps[i]!.key; points[key] = p; parts[key] = kept[key]; });
        step = n;
        if (next.then === 'chain') chain = [carried[0]!];
      }
      show();
      return true;
    },
    wand(on) {
      if (!spec || (on && !takes('path'))) return false;
      wanding = on;
      refusal = null;
      show();
      return true;
    },
    start(tool, preset = {}, at) {
      stop();
      spec = typeof tool === 'string' ? specs.find(s => s.id === tool) ?? null : tool;
      if (!spec) return;
      const asked = at && answers(spec, at);
      points = { ...asked?.points, ...preset.points }; parts = { ...asked?.parts, ...preset.parts }; chain = [...asked?.chain ?? []]; numbers = { ...preset.numbers }; attachedOver = preset.attached;
      copyLatched = settings().set.keep === true; ctrlHeld = false; placed = [];
      // A change made for one sort of shape is meant for the one that was clicked, not for everything that is selected with it.
      selection = preset.selection ?? (at && commands.specs.get(spec.command)?.on ? [at.id] : session()?.selection.value ?? []);
      const given = (s: ToolStep) => points[s.key] || parts[s.key] || numbers[s.key] !== undefined || (s.optional && selection.length > 0);
      for (step = 0; step < spec.steps.length && given(spec.steps[step]!); step++);
      first = step;
      if (at) {
        grip = at;
        if (!inSection()) zs = { from: at.z };
        pointer = at.at;
        aside = gap(at.at, at.by) > radius() ? minus(at.at, at.by) : null;
        rest = { at: aside ? at.at : at.by, as: at.at, r: radius() * 0.4 };
        // A copy leaves the original where it is, so that can be snapped to.
        if (CARRIES.includes(spec.command) && !copyLatched) moving = new Set(COPY_CMDS.includes(spec.command) ? selection : [at.id]);
      }
      if (step === spec.steps.length) return finish(known(null));
      let ready = false;
      stopWatching = session()?.picked.subscribe(() => { if (ready && spec) show(); }) ?? null;
      stopSnapWatch = session()?.snapOn.subscribe(on => { if (!on) { clearMarks(); if (ready && spec) show(); } }) ?? null;
      ready = true;
      show();
    },
    move(p, { shift, value, caught: seen, z, up, upright: runs }) {
      if (!spec) return;
      if (wanding) { pointer = p; refusal = null; return soon(); }
      pointed = value ?? null;
      caught = seen;
      caughtZ = z;
      upTo = up;
      upright = !!runs;
      if (upright) rest = null;
      if (!shift) holdsUp = false;
      else if (upright && !axis && !lock) holdsUp = true;
      if (aside && !seen && !upright) p = plus(p, aside);
      const s = now(), from = origin(s);
      if (shift && !lock && !holdsUp && from) {
        const at = state.value.snap?.at ?? pointer ?? p, d = minus(at, from), L = Math.hypot(...d);
        if (L > 1) lock = [d[0] / L, d[1] / L];
      } else if (!shift) lock = null;
      if (rest && gap(p, rest.at) > rest.r) rest = null;
      pointer = rest?.as ?? p;
      refusal = null;
      const canDwell = s?.ask === 'point' || (spec.id === 'edit.height' && !!caught && caught !== 'edge');
      if (canDwell && !still() && (session()?.snapOn.value ?? true)) {
        if (!dwellAt || gap(pointer, dwellAt) > radius() * 0.4) {
          clearDwell();
          dwellAt = pointer;
          dwellTimer = setTimeout(() => {
            dwellTimer = undefined;
            if (!spec || !pointer || !(session()?.snapOn.value ?? true)) return;
            const m = caught && caught !== 'edge'
              ? { what: 'point' as const, at: pointer, ...(caughtZ !== undefined && { z: caughtZ }) }
              : markAt(pointer, radius(), look, [...moving]);
            if (!m) return;
            const i = hoverMarks.findIndex(x => sameMark(x, m));
            if (i >= 0) hoverMarks.splice(i, 1);
            else { hoverMarks.push(m); if (hoverMarks.length > 3) hoverMarks.shift(); }
            show();
          }, dwellMs);
        }
      } else clearDwell();
      soon();
    },
    click,
    setCtrl(down, tap) {
      ctrlHeld = down;
      if (!down && tap && canCopy()) copyLatched = !copyLatched;
      if (spec) show();
    },
    key(k) {
      const s = now();
      if (!spec) return;
      if (!s) return stop();
      const fields = fieldsOf(s);
      refusal = null;
      if (k === 'Escape') return back();
      if (k.startsWith('Arrow')) {
        const to = ({ ArrowRight: 'x', ArrowLeft: 'y', ArrowUp: 'z' } as Record<string, 'x' | 'y' | 'z' | undefined>)[k], name = session()?.view.value.name;
        if (!to) return;
        if (spec.command === 'edit.rotate') { if (to !== 'z') refusal = no('not-for-this-element', 'These can only turn around the upright axis. Give a beam, column or roof a slope instead.'); return show(); }
        if (!moves()) return;
        if (to === 'z' && name === 'plan') refusal = no('not-for-this-element', 'In the plan things move along X and Y. Open 3D or a section to move them up.');
        else if (to === 'y' && inSection()) refusal = no('not-for-this-element', 'In a section things move along it or up and down.');
        else { axis = axis === to ? null : to; rest = null; lock = null; holdsUp = false; held = null; clearTyping(); }
        return show();
      }
      if (k === 'Enter') {
        if (typing && read(fields[active]!, typing) === null) { refusal = no('bad-argument', `"${typing}" isn't a number. Type something like 3000 or 3000/2.`); return show(); }
        if (!spec.command) {
          if (typing !== null || Object.keys(fixed).length) return click();
          return;
        }
        if (typing !== null || Object.keys(fixed).length || s.ask === 'number') return click();
        if (s.many && enough()) return toNext();
        if (s.corners) return chain.length >= least() ? finish(known(null)) : undefined;
        if (spec.then === 'chain' && chain.length) return restart();
        return step > first ? click() : stop();
      }
      if (k === 'Backspace') {
        if (typing) { typing = typing.slice(0, -1) || null; return show(); }
        if (placed.length) { placed.pop(); return show(); }
        if (s.corners) {
          if (!spec.command) { if (chain.length > (grip ? 1 : 0)) { chain.pop(); return show(); } return; }
          return back();
        }
        if (s.many) { const p = chain.pop(); if (p) sides.delete(p); return show(); }
        const m = made.at(-1);
        if (m && m.rev === store.rev) return void store.undo();
        return step > first || Object.keys(fixed).length ? back() : undefined;
      }
      if (k === ' ') {
        // Turns the preview round, for tools whose element has a flip setting.
        const own = owner(), set = settings();
        const put = (more: ToolInput['settings']['set']) => { session()?.setPicked({ ...set, set: { ...set.set, ...more } }); show(); };
        if (own?.settings.some(d => d.key === 'flip')) return put({ flip: !set.set.flip });
        const next = own && nextWay(own.settings, d => valueOf(store, { k: own.kind, set: set.set } as ElementRecord, d));
        return next ? put(next) : undefined;
      }
      if (!fields.length) return;
      if (k === 'Tab') {
        fixed = { ...typed() };
        active = (active + 1) % fields.length;
        typing = '';
        return show();
      }
      if (/^[\d.,+\-*/]$/.test(k) || (typing && /^[cm]$/i.test(k))) {
        const { [fields[active]!]: _, ...rest } = fixed;
        fixed = rest;
        typing = (typing ?? '') + k.toLowerCase();
        show();
      }
    },
  };
  return runner;
}
