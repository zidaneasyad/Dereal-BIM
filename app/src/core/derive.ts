/**
 * Keeps the calculated model up to date. Every answer an element used is remembered beside its result.
 * After a change each of those questions is asked again; only an element that gets another answer is calculated again.
 * Results are never changed in place, so a draft starts from the same ones.
 */
import type { AbilityName, AnyRecord, Box, Built, CompositeRecord, Cut, DataRecord, Derived, DeriveApi, ElementRecord, HoleCut, Id, Issue, Joined, MaterialRecord, ModuleHost, Part, PartRef, Placed, PlanItem, ResolvedElement, Side, Store, StoryRecord, Strip, ViewRecord } from '../contracts';
import { band, loc, locate, track } from './geo/band';
import { boxOf, boxesTouch } from './geo/region';
import { dist } from './geo/vec';
import { type JointState, noJoints, updateJoints } from './joint/solve';
import { defaultsOf, layerOf, resolve } from './resolve';
import { isElement, same } from './store';
import { cutOfStory, storyAbove } from './stories';

/** A question and the answer that was used. */
interface Asked { readonly q: Question; readonly a: unknown }
type Question =
  | readonly ['story', Id] | readonly ['storyAbove', Id] | readonly ['storyOf', Id] | readonly ['viewOf', Id] | readonly ['material', Id] | readonly ['composite', Id] | readonly ['data', Id]
  | readonly ['of', Id, AbilityName] | readonly ['around', Box, AbilityName] | readonly ['linkedBy', Id, string | undefined]
  | readonly ['part', PartRef] | readonly ['clearRun', Id, Side, number] | readonly ['holes'] | readonly ['settled'];
/** calm: it only asked about the library, so it needs no second look while the library stays the same. */
interface Cell<T> { readonly v: T; readonly asked: readonly Asked[]; readonly calm: boolean; readonly issues: readonly Issue[] }
interface Entry {
  readonly rec: ElementRecord;
  readonly defaults: unknown;
  readonly el: ResolvedElement;
  readonly hidden: boolean;
  readonly place?: Cell<Placed> & { readonly el: ResolvedElement };
  readonly build?: Cell<Built> & { readonly el: ResolvedElement; readonly placed: Placed; readonly joined: Joined | null };
  readonly plan?: Cell<Derived['plans']> & { readonly build: Built; readonly el: ResolvedElement; readonly cut: Cut };
  readonly out?: Derived;
  readonly box?: Box;
}
interface ExtraPlan { readonly el: ResolvedElement; readonly built: Built; readonly z: number; readonly mode?: Cut['mode']; readonly items: readonly PlanItem[] }
interface State {
  readonly entries: Map<Id, Entry>;
  /** One set of joints per story: strips on other stories don't join. */
  readonly joints: Map<Id, JointState>;
  /** Everything that isn't an element, as it was last seen. */
  readonly library: Map<Id, AnyRecord>;
  readonly extraPlans: Map<string, ExtraPlan>;
}

const neutral = (id: Id): MaterialRecord => ({ k: 'material', id, name: id, priority: 0, hatch: 'none', colour: '#c8c8c8' });
const noStory = (id: Id): StoryRecord => ({ k: 'story', id, name: id, level: 0, height: 3500 });
const number = (id: Id) => Number(/\d+$/.exec(id)?.[0] ?? 0);
const byId = (a: Id, b: Id) => number(a) - number(b) || (a < b ? -1 : a > b ? 1 : 0);
const CROSS = new Set<AbilityName>(['pierces', 'underside', 'section', 'floorTop']);

export const createDerive = (store: Store, host: ModuleHost): DeriveApi => make(store, host, { entries: new Map(), joints: new Map(), library: new Map(), extraPlans: new Map() });

function make(store: Store, host: ModuleHost, state: State): DeriveApi {
  const { entries, joints, library, extraPlans } = state;
  let rev = -1, found: readonly Issue[] | null = null;
  const touched = new Map<Id, Box | null>();
  // Valid during one update.
  let hosted = new Map<Id, Id[]>(), named = new Map<Id, { readonly id: Id; readonly link: string }[]>(), settled = new Map<Id, readonly HoleCut[]>(), byOffer = new Map<AbilityName, Id[]>();
  let joined = false, sameLibrary = false;
  const ready = { place: new Set<Id>(), build: new Set<Id>(), plan: new Set<Id>() }, busy = { place: new Set<Id>(), build: new Set<Id>(), plan: new Set<Id>() };
  const empty = Object.freeze([]) as readonly [];

  // ───────────── questions

  function answer(q: Question, me: Id, issues?: Issue[]): unknown {
    switch (q[0]) {
      case 'story': { const r = store.get(q[1]); return r?.k === 'story' ? r : noStory(q[1]); }
      case 'storyAbove': return storyAbove(store, q[1]);
      case 'storyOf': { const r = store.get(q[1]); return r?.k === 'story' ? r as StoryRecord : null; }
      case 'viewOf': { const r = store.get(q[1]); return r?.k === 'view' ? r as ViewRecord : null; }
      case 'material': { const r = store.get(q[1]); return r?.k === 'material' ? r : neutral(q[1]); }
      case 'composite': { const r = store.get(q[1]); return r?.k === 'composite' ? r as CompositeRecord : null; }
      case 'data': { const r = store.get(q[1]); return r?.k === 'data' && (r as DataRecord).for === entries.get(me)?.rec.k ? r : null; }
      case 'of': return offer(q[1], q[2], me, issues);
      case 'around': {
        const story = entries.get(me)!.rec.story, cross = CROSS.has(q[2]), out: unknown[] = [];
        for (const id of byOffer.get(q[2]) ?? empty) {
          const e = entries.get(id);
          if (id === me || !e || e.hidden || (!cross && e.rec.story !== story)) continue;
          const p = placed(id);
          if (!p || !boxesTouch(p.box, q[1])) continue;
          const value = offer(id, q[2], me, issues);
          if (value != null) out.push({ id, value });
        }
        return out;
      }
      case 'linkedBy': { const all = named.get(q[1]); return !all ? empty : q[2] === undefined ? all : all.filter(l => l.link.split('.')[0] === q[2] || l.link === q[2]); }
      case 'part': {
        if (!entries.has(q[1].el) || q[1].part === undefined) return null;
        const found = built(q[1].el, me, issues)?.parts.find(p => p.name === q[1].part);
        if (!found) return null;
        const z = found.z ?? placed(q[1].el, me, issues)?.z;
        return z ? { ...found, z } : found;
      }
      case 'clearRun': return clearRun(q[1], q[2], q[3]);
      case 'holes': return holesIn(me);
      case 'settled': { const s = entries.get(me)!.el.shape; return s.base === 'hole' ? holesIn(s.host).find(h => h.id === me) ?? null : null; }
    }
  }
  function offer(id: Id, ability: AbilityName, me: Id, issues?: Issue[]): unknown {
    const e = entries.get(id);
    if (!e) return null;
    const p = placed(id, me, issues);
    if (!p) return null;
    if (p.offers[ability] !== undefined) return p.offers[ability];
    return host.modules.get(e.rec.k)?.offers.includes(ability) ? built(id, me, issues)?.offers[ability] ?? null : null;
  }
  const circle = (me: Id | undefined, id: Id, issues?: Issue[]): null => {
    if (me && issues && !issues.some(i => i.code === 'circle')) issues.push({ code: 'circle', level: 'warning', els: [me, id], say: `${me} and ${id} depend on each other, so that link is ignored.` });
    return null;
  };

  /** Free stretch of the face on this side, over the full height of the strip. */
  function clearRun(id: Id, side: Side, s: number): readonly [number, number] | null {
    const e = entries.get(id), strip = e && placed(id)?.strip;
    if (!strip) return null;
    const J = joined ? joints.get(e.rec.story)?.results.get(id)?.joined : null;
    if (J) return freeRun(strip, J, side, s);
    const L = track(strip.axis).L;
    return s >= 0 && s <= L ? [0, L] : null;
  }

  /** Holes in this element. Where two overlap, the one with the lower number cuts. */
  function holesIn(id: Id): readonly HoleCut[] {
    let list = settled.get(id);
    if (list) return list;
    settled.set(id, empty);
    const out: HoleCut[] = [];
    for (const h of hosted.get(id) ?? []) {
      // A door on a hidden layer isn't drawn, but its hole stays: the wall is the same in every combination.
      const cut = placed(h)?.hole;
      if (!cut) continue;
      const hit = cut.fits && cut.s && out.some(o => o.fits && o.s && o.s[0] < cut.s![1] && cut.s![0] < o.s[1] && o.z[0] < cut.z[1] && cut.z[0] < o.z[1]);
      out.push(hit ? { ...cut, fits: false } : cut);
    }
    settled.set(id, list = out);
    return list;
  }

  function askFor(me: Id, asked: Asked[], issues: Issue[], stage: 'place' | 'build') {
    const ask = <T>(q: Question): T => {
      const a = answer(q, me, issues);
      asked.push({ q, a });
      return a as T;
    };
    return {
      get story() { return ask<StoryRecord>(['story', entries.get(me)!.rec.story]); },
      get storyAbove() { return ask<StoryRecord | null>(['storyAbove', entries.get(me)!.rec.story]); },
      material: (id: Id) => ask<MaterialRecord>(['material', id]),
      composite: (id: Id) => ask<CompositeRecord | null>(['composite', id]),
      of: <A extends AbilityName>(id: Id, ability: A) => ask<any>(['of', id, ability]),
      around: <A extends AbilityName>(box: Box, ability: A) => ask<any>(['around', box, ability]),
      linkedBy: (id: Id, link?: string) => ask<readonly { id: Id; link: string }[]>(['linkedBy', id, link]),
      data: (id: Id) => ask<any>(['data', id]),
      storyOf: (id: Id) => ask<StoryRecord | null>(['storyOf', id]),
      viewOf: (id: Id) => ask<ViewRecord | null>(['viewOf', id]),
      part: (ref: PartRef) => ask<Part | null>(['part', ref]),
      clearRun: (id: Id, side: Side, s: number) => ask<readonly [number, number] | null>(['clearRun', id, side, s]),
      holes: () => stage === 'build' ? ask<readonly HoleCut[]>(['holes']) : empty,
    };
  }
  const LIBRARY = new Set(['story', 'storyAbove', 'storyOf', 'viewOf', 'material', 'composite', 'data']);
  const isCalm = (asked: readonly Asked[]) => asked.every(({ q, a }) => LIBRARY.has(q[0]) || (q[0] === 'holes' && !(a as readonly HoleCut[]).length));
  const fresh = (c: Cell<unknown>, me: Id) => (c.calm && sameLibrary && !hosted.has(me)) || c.asked.every(({ q, a }) => same(answer(q, me), a));

  // ───────────── the three steps of one element

  function step<T>(name: keyof typeof ready, id: Id, me: Id | undefined, issues: Issue[] | undefined, run: () => T | null, now: () => T | null): T | null {
    if (ready[name].has(id)) return now();
    if (busy[name].has(id)) return circle(me, id, issues);
    busy[name].add(id);
    try { return run(); } finally { busy[name].delete(id); ready[name].add(id); }
  }

  function placed(id: Id, me?: Id, issues?: Issue[]): Placed | null {
    return step('place', id, me, issues, () => {
      const e = entries.get(id)!, old = e.place;
      if (old && old.el === e.el && fresh(old, id)) return old.v;
      const asked: Asked[] = [], own: Issue[] = [], v = keep(host.place(e.el, askFor(id, asked, own, 'place')), old?.v);
      entries.set(id, { ...entries.get(id)!, place: { v, asked, calm: isCalm(asked), issues: own, el: e.el } });
      return v;
    }, () => entries.get(id)?.place?.v ?? null);
  }

  function built(id: Id, me?: Id, issues?: Issue[]): Built | null {
    const kind = entries.get(id)?.rec.k;
    if (!joined && kind && host.modules.get(kind)?.joins) return circle(me, id, issues);
    return step('build', id, me, issues, () => {
      let p = placed(id, me, issues);
      if (!p) return null;
      const asked: Asked[] = [], own: Issue[] = [], e = entries.get(id)!, old = e.build;
      const J = e.hidden ? null : joints.get(e.rec.story)?.results.get(id)?.joined ?? null;
      if (p.hole) {
        // Another hole may have been there first.
        const hole = answer(['settled'], id) as HoleCut | null, first = p.hole;
        asked.push({ q: ['settled'], a: hole });
        if (hole && hole !== first) p = old && same(old.placed, { ...p, hole }) ? old.placed : { ...p, hole };
        if (hole && !hole.fits) own.push(first.fits
          ? { code: 'holes-overlap', level: 'warning', els: [id], say: `${id} overlaps another opening in the same element, so it isn't cut.` }
          : { code: 'hole-does-not-fit', level: 'warning', els: [id], say: `${id} doesn't fit here, so it isn't cut.` });
      }
      if (old && old.el === e.el && old.placed === p && old.joined === J && fresh(old, id)) return old.v;
      const raw = host.build(e.el, p, J, askFor(id, asked, own, 'build')), v = keep(raw, old?.v);
      entries.set(id, { ...entries.get(id)!, build: { v, asked, calm: isCalm(asked), issues: own.filter(i => !raw.issues.some(r => r.code === i.code)), el: e.el, placed: p, joined: J } });
      return v;
    }, () => entries.get(id)?.build?.v ?? null);
  }

  function drawn(id: Id): void {
    step('plan', id, undefined, undefined, () => {
      const v = built(id);
      if (!v) return null;
      const e = entries.get(id)!, b = e.build!, old = e.plan, story = answer(['story', e.rec.story], id) as StoryRecord, cut = cutOfStory(story);
      let plan = old;
      if (!old || old.el !== e.el || old.build !== v || old.cut.z !== cut.z || old.cut.mode !== cut.mode || e.out?.placed !== b.placed || e.out.joined !== b.joined || !fresh(old, id)) {
        const asked: Asked[] = [], own: Issue[] = [], failed = v.issues.find(i => i.code === 'module-failed' || i.code === 'module-missing');
        const items: readonly PlanItem[] = failed ? host.placeholder(e.rec, failed.say).plan : host.plan(e.el, b.placed, b.joined, cut, askFor(id, asked, own, 'build'));
        if (!failed && items.some(i => i.t === 'line' && i.pen === 'placeholder')) own.push({ code: 'module-failed', level: 'error', els: [id], say: `The drawing of ${id} failed, so only its base shape is shown.` });
        const plans = [{ cut, items }];
        plan = { v: old && same(old.v, plans) ? old.v : plans, asked, calm: isCalm(asked), issues: own, build: v, el: e.el, cut };
      }
      if (plan === old && e.out && e.out.placed === b.placed && e.out.joined === b.joined && e.out.built === v) return plan!.v;
      const out: Derived = { id, placed: b.placed, joined: b.joined, built: v, plans: plan!.v };
      if (!touched.has(id)) touched.set(id, e.box ?? null);
      entries.set(id, { ...entries.get(id)!, plan: plan!, out, box: e.plan?.v === plan!.v && e.out?.placed.box === b.placed.box ? e.box! : drawBox(b.placed.box, plan!.v) });
      return plan!.v;
    }, () => null);
  }

  // ───────────── update

  function sync(): void {
    if (rev === store.rev) return;
    rev = store.rev;
    found = null;
    for (const s of Object.values(ready)) s.clear();
    settled = new Map();
    joined = false;
    const drop = (id: Id, e: Entry) => {
      if (!e.out) return;
      if (!touched.has(id)) touched.set(id, e.box ?? null);
      const { out, box, plan, ...rest } = e;
      entries.set(id, rest);
    };

    // 1. What is there, with its settings.
    hosted = new Map();
    named = new Map();
    let count = 0, others = 0;
    sameLibrary = true;
    const dirtyStories = new Set<Id>();
    const kinds = new Map<string, unknown>(), hiddenLayers = new Map<string, boolean>(), records = store.project.records;
    for (const [id, rec] of records) {
      if (!isElement(rec)) {
        others++;
        if (library.get(id) !== rec) { library.set(id, rec); sameLibrary = false; }
        continue;
      }
      count++;
      if (!kinds.has(rec.k)) kinds.set(rec.k, defaultsOf(store, rec.k));
      const defaults = kinds.get(rec.k), old = entries.get(id), layer = rec.layer ?? `/${rec.k}`;
      let hidden = hiddenLayers.get(layer);
      if (hidden === undefined) hiddenLayers.set(layer, hidden = !!layerOf(store, host, rec)?.hidden);
      if (!old || old.rec !== rec || old.defaults !== defaults || old.hidden !== hidden) {
        dirtyStories.add(rec.story);
        if (old && old.rec.story !== rec.story) dirtyStories.add(old.rec.story);
        entries.set(id, { ...old, rec, defaults, hidden, el: old && old.rec === rec && old.defaults === defaults ? old.el : resolve(store, host, rec) });
      }
      if (rec.shape.base === 'hole') { const l = hosted.get(rec.shape.host); if (l) l.push(id); else hosted.set(rec.shape.host, [id]); }
      for (const link in rec.links) { const to = rec.links[link]!.el, l = named.get(to); if (l) l.push({ id, link }); else named.set(to, [{ id, link }]); }
    }
    if (others < library.size) { sameLibrary = false; for (const id of library.keys()) if (!records.has(id)) library.delete(id); }
    if (!sameLibrary) extraPlans.clear();
    if (count < entries.size) for (const [id, e] of entries) if (!records.has(id)) { dirtyStories.add(e.rec.story); drop(id, e); entries.delete(id); }
    for (const l of hosted.values()) l.sort(byId);
    // A hole goes out of sight together with its host.
    for (const [host, holes] of hosted) if (entries.get(host)?.hidden) for (const h of holes) { const e = entries.get(h)!; if (!e.hidden) { dirtyStories.add(e.rec.story); entries.set(h, { ...e, hidden: true }); } }
    byOffer = new Map();
    for (const [id, e] of entries) {
      if (e.hidden) continue;
      for (const ab of host.modules.get(e.rec.k)?.offers ?? empty) {
        const list = byOffer.get(ab);
        if (list) list.push(id); else byOffer.set(ab, [id]);
      }
    }

    const calmOnOther = (id: Id, e: Entry) => sameLibrary && !dirtyStories.has(e.rec.story) && !!e.out && !!e.place?.calm && !!e.build?.calm && !!e.plan?.calm && !hosted.has(id);

    // 2. Position of everything that joins, then the joints (only on stories that changed, or when library changed).
    if (!sameLibrary || dirtyStories.size) {
      const strips = new Map<Id, Strip[]>();
      for (const [id, e] of [...entries]) {
        if (e.hidden || !host.modules.get(e.rec.k)?.joins || (sameLibrary && !dirtyStories.has(e.rec.story))) continue;
        const strip = placed(id)?.strip;
        if (!strip?.layers.length || !(dist(strip.axis.a, strip.axis.b) > 0)) continue;
        const l = strips.get(e.rec.story);
        if (l) l.push(strip); else strips.set(e.rec.story, [strip]);
      }
      const checkStories = sameLibrary ? dirtyStories : new Set([...strips.keys(), ...joints.keys()]);
      for (const story of checkStories) {
        const now = strips.get(story) ?? [], old = joints.get(story) ?? noJoints, ids = new Set(now.map(s => s.id));
        const put = now.filter(s => old.bars.get(s.id)?.strip !== s), gone = [...old.bars.keys()].filter(id => !ids.has(id));
        if (put.length || gone.length) joints.set(story, updateJoints(old, put, gone).state);
      }
    }
    joined = true;

    // 3. Everything else that is visible.
    for (const [id, e] of [...entries]) if (e.hidden) drop(id, e); else if (!calmOnOther(id, e)) drawn(id);
  }

  return {
    of(id) { sync(); return entries.get(id)?.out ?? null; },
    takeChanged() {
      sync();
      const list = [...touched].map(([id, before]) => ({ id, before, after: entries.get(id)?.box ?? null })).filter(c => c.before || c.after);
      touched.clear();
      return list;
    },
    onDraft(draft) { sync(); return make(draft, host, { entries: new Map(entries), joints: new Map(joints), library: new Map(library), extraPlans: new Map() }); },
    planOn(id, targetStoryId) {
      sync();
      const e = entries.get(id), target = store.get(targetStoryId);
      if (!e || e.hidden || !e.out || e.rec.story === targetStoryId || target?.k !== 'story') return empty;
      if (!e.out.built.offers.volume?.length) return empty;
      const ts = target as StoryRecord, ownStory = answer(['story', e.rec.story], id) as StoryRecord, tc = cutOfStory(ts);
      const next = storyAbove(store, targetStoryId), ceil = next ? next.level : ts.level + ts.height, p = e.out.placed;
      const risesThrough = p.z[0] < tc.z && p.z[1] > tc.z;
      const isAbove = ownStory.level > ts.level && p.z[0] >= tc.z && p.z[0] <= ceil + 1200;
      const isBelow = tc.mode === 'top' && ownStory.level < ts.level && p.z[1] >= ts.level - 500;
      const isFoundAbove = tc.mode === 'down' && ownStory.level > ts.level && p.z[0] <= ts.level + ts.height + 100;
      if (!risesThrough && !isAbove && !isBelow && !isFoundAbove) return empty;
      const key = `${id}@${targetStoryId}`, old = extraPlans.get(key);
      if (old && old.el === e.el && old.built === e.out.built && old.z === tc.z && old.mode === tc.mode) return old.items;
      const asked: Asked[] = [], own: Issue[] = [], raw = host.plan(e.el, e.out.placed, e.out.joined, { ...tc, otherStory: true }, askFor(id, asked, own, 'build'));
      let items: readonly PlanItem[] = raw;
      if (isBelow) items = raw.flatMap((i): PlanItem[] => (i.t === 'line' ? [{ ...i, pen: 'below', over: undefined }] : []));
      else if (isAbove && !risesThrough) items = raw.filter(i => i.t === 'line' && i.pen === 'above');
      extraPlans.set(key, { el: e.el, built: e.out.built, z: tc.z, mode: tc.mode, items });
      return items;
    },
    issues() {
      sync();
      if (found) return found;
      const seen = new Set<string>(), all: Issue[] = [];
      for (const [id, e] of entries) {
        if (!e.out) continue;
        for (const i of [...e.place!.issues, ...e.build!.issues, ...e.plan!.issues, ...e.build!.v.issues, ...joints.get(e.rec.story)?.results.get(id)?.issues ?? []]) {
          const key = `${i.code}/${i.els.join()}/${i.say}`;
          if (!seen.has(key)) { seen.add(key); all.push(i); }
        }
      }
      return found = all;
    },
  };
}

/** The new result, with every part that didn't change replaced by the old one. An asker of that part then has nothing to do. */
function keep<T extends object>(now: T, old: T | undefined): T {
  if (!old || now === old) return now;
  if (same(now, old)) return old;
  if (!Object.keys((now as { offers?: object }).offers ?? { x: 1 }).length) return now;
  const out = { ...now } as Record<string, unknown>, was = old as Record<string, unknown>;
  for (const k in out) {
    const a = out[k], b = was[k];
    if (same(a, b)) out[k] = b;
    else if (k === 'offers') out[k] = keep(a as object, b as object | undefined);
  }
  return out as T;
}

/** Where the face on each side is in the open air, per slice: remembered with the finished joint. */
const faceSpans = new WeakMap<Strip, { readonly J: Joined; readonly sides: Map<Side, readonly (readonly (readonly [number, number])[])[]> }>();
/** Free stretch of the face on this side around s, over the full height of the strip. */
export function freeRun(strip: Strip, J: Joined, side: Side, s: number): readonly [number, number] | null {
  let known = faceSpans.get(strip);
  if (known?.J !== J) faceSpans.set(strip, known = { J, sides: new Map() });
  let all = known.sides.get(side);
  if (!all) {
    const T = track(strip.axis), t = side === 'left' ? strip.layers.at(-1)!.t1 : strip.layers[0]!.t0;
    known.sides.set(side, all = J.slices.map(slice => {
      const out: [number, number][] = [], found = slice.lines.flatMap(({ piece, open }) => {
        if (!open) return [];
        const m = band.at(piece, band.length(piece) / 2, 0), on = [piece.a, piece.b, m].map(p => { locate(T, p[0], p[1]); return [loc.s, loc.t] as const; });
        return on.every(x => Math.abs(x[1] - t) < 0.1) ? [[Math.min(on[0]![0], on[1]![0]), Math.max(on[0]![0], on[1]![0])] as const] : [];
      }).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of found) { const last = out.at(-1); if (last && a <= last[1] + 0.1) last[1] = Math.max(last[1], b); else out.push([a, b]); }
      return out;
    }));
  }
  let from = -Infinity, to = Infinity;
  for (const slice of all) {
    const here = slice.find(x => s >= x[0] - 0.05 && s <= x[1] + 0.05);
    if (!here) return null;
    from = Math.max(from, here[0]); to = Math.min(to, here[1]);
  }
  return from < to ? [from, to] : null;
}

/** Everything that is painted, so the canvas knows which area to redraw. */
function drawBox(own: Box, plans: Derived['plans']): Box {
  let [x0, y0, x1, y1] = own;
  for (const { items } of plans) for (const i of items) {
    const b = i.t === 'line' ? boxOf(i.pieces) : i.t === 'fill' ? boxOf(i.region.flat()) : [i.at[0], i.at[1], i.at[0], i.at[1]] as const;
    x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
  }
  return [x0, y0, x1, y1];
}
