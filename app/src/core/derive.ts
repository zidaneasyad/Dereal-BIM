/**
 * Keeps the calculated model up to date. Every answer an element used is remembered beside its result.
 * Only elements whose inputs, library records, joints, hosts, links, or nearby offerers changed are checked again.
 * Results and shared index buckets are never mutated in place (copy-on-write on drafts), so a draft shares cleanly with its parent.
 */
import type { AbilityName, AnyRecord, Box, Built, CompositeRecord, Cut, DataRecord, Derived, DeriveApi, ElementRecord, HoleCut, Id, Issue, Joined, MaterialRecord, ModuleHost, Part, PartRef, Piece, Placed, PlanItem, Pt, Region, ResolvedElement, Solid, Side, Store, StoryRecord, Strip, ViewRecord } from '../contracts';
import { datumOnStory } from '../abilities/datum';
import { areas } from './geo/areas';
import { band, loc, locate, track } from './geo/band';
import { boxOf, boxesTouch, inLoop } from './geo/region';
import { dist } from './geo/vec';
import { type JointState, noJoints, updateJoints } from './joint/solve';
import { type Body, bodyOf, leftOf, meets, planOf, quantitiesOf } from './overlap';
import { defaultsOf, layerOf, resolve } from './resolve';
import { isElement, same } from './store';
import { cutOfStory, storyAbove } from './stories';

/** A question and the answer that was used. */
interface Asked { readonly q: Question; readonly a: unknown }
type Question =
  | readonly ['story', Id] | readonly ['storyAbove', Id] | readonly ['storyOf', Id] | readonly ['viewOf', Id] | readonly ['material', Id] | readonly ['composite', Id] | readonly ['data', Id]
  | readonly ['of', Id, AbilityName] | readonly ['around', Box, AbilityName] | readonly ['linkedBy', Id, string | undefined]
  | readonly ['part', PartRef] | readonly ['clearRun', Id, Side, number] | readonly ['holes'] | readonly ['settled'];

/** Registered reverse dependencies for one stage of one element. */
interface StageReg {
  readonly el: readonly Id[];
  readonly lib: readonly string[];
  readonly linked: readonly Id[];
  readonly around: readonly (readonly [Box, AbilityName])[];
}
const emptyReg: StageReg = { el: [], lib: [], linked: [], around: [] };

/** calm: it only asked about the library, so it needs no second look while those library items stay the same. */
interface Cell<T> { readonly v: T; readonly asked: readonly Asked[]; readonly calm: boolean; readonly issues: readonly Issue[]; readonly reg: StageReg }
interface Entry {
  readonly rec: ElementRecord;
  readonly layerKey: string;
  readonly defaults: unknown;
  readonly el: ResolvedElement;
  readonly hidden: boolean;
  readonly place?: Cell<Placed> & { readonly el: ResolvedElement };
  readonly build?: Cell<Built> & { readonly el: ResolvedElement; readonly placed: Placed; readonly joined: Joined | null };
  readonly plan?: Cell<Derived['plans']> & { readonly build: Built; readonly el: ResolvedElement; readonly cut: Cut };
  readonly out?: Derived;
  /** What others see: out, without the room that stronger bodies take. */
  readonly shown?: Derived;
  readonly shownOf?: Derived;
  readonly box?: Box;
  /** Currently indexed offer box & abilities in State.offerGrid. */
  readonly offerBox?: Box;
  readonly offerAbs?: readonly AbilityName[];
}
interface ExtraPlan { readonly el: ResolvedElement; readonly built: Built; readonly z: number; readonly mode?: Cut['mode']; readonly items: readonly PlanItem[] }

interface SpatialGrid {
  readonly cells: Map<number, Set<Id>>;
  readonly big: Set<Id>;
}
/** What is left of a body, and what that was worked out from. */
interface Left { readonly own: Body; readonly by: readonly Body[]; readonly solids: readonly Solid[]; readonly lost: ReadonlyMap<Id, number> }
interface State {
  entries: Map<Id, Entry>;
  bodies: Map<Id, Body>;
  left: Map<Id, Left>;
  /** One set of joints per story: strips on other stories don't join. */
  joints: Map<Id, JointState>;
  /** Everything that isn't an element, as it was last seen. */
  library: Map<Id, AnyRecord>;
  extraPlans: Map<string, ExtraPlan>;
  /** Reverse dependencies: target id -> elements asking about it. */
  depEl: Map<Id, Set<Id>>;
  depLib: Map<string, Set<Id>>;
  depLinked: Map<Id, Set<Id>>;
  /** Hosted holes per host element, sorted by byId. */
  hosted: Map<Id, Id[]>;
  /** Incoming links per target element. */
  named: Map<Id, { readonly id: Id; readonly link: string }[]>;
  /** Insertion order of elements in store.project.records. */
  order: Map<Id, number>;
  nextOrder: number;
  /** Elements that currently have >= 1 issue. */
  withIssues: Set<Id>;
  /** Spatial index of visible offerers by ability. */
  offerGrid: Map<AbilityName, SpatialGrid>;
  /** Spatial index of elements with active `around` queries by ability. */
  aroundAskers: Map<AbilityName, SpatialGrid>;
  /** Visible joining element ids per story (only those with a valid strip). */
  joinedIds: Map<Id, Set<Id>>;
}

const inRegion = (r: Region, p: Pt) => r.reduce((is, l) => is !== inLoop(l, p[0], p[1]), false);
const ringPts = (r: Region): Pt[][] => r.map(loop => {
  const out: Pt[] = [];
  for (const p of loop) {
    if (!p.turn) { out.push(p.a); continue; }
    const n = Math.max(1, Math.ceil(Math.abs(p.turn) / 10)), L = band.length(p);
    for (let i = 0; i < n; i++) out.push(band.at(p, L * i / n, 0));
  }
  return out;
});
function clipPiece(p: Piece, mask: Region, keep: 'inside' | 'outside'): Piece[] {
  const L = band.length(p);
  if (L < 0.05) return [];
  const ts: number[] = [0, L];
  for (const loop of mask) for (const e of loop) for (const q of band.meet(p, e, false)) {
    const [s] = band.st(p, q);
    if (s > 0.05 && s < L - 0.05) ts.push(s);
  }
  ts.sort((a, b) => a - b);
  const out: Piece[] = [], want = keep === 'inside';
  for (let i = 0; i + 1 < ts.length; i++) {
    const a = ts[i]!, b = ts[i + 1]!;
    if (b - a < 0.05) continue;
    const mid = band.at(p, (a + b) / 2, 0);
    if (inRegion(mask, mid) !== want) continue;
    const pa = band.at(p, a, 0), pb = band.at(p, b, 0);
    out.push({ a: pa, b: pb, turn: p.turn * ((b - a) / L) });
  }
  return out;
}
function clipItems(items: readonly PlanItem[], mask: Region, keep: 'inside' | 'outside'): PlanItem[] {
  const mPts = ringPts(mask), want = keep === 'inside', out: PlanItem[] = [];
  for (const i of items) {
    if (i.t === 'fill') {
      const regs = areas([ringPts(i.region), mPts], ([n0, n1]) => n0 !== 0 && (want ? n1 !== 0 : n1 === 0));
      for (const r of regs) out.push({ ...i, region: r });
    } else if (i.t === 'line') {
      if (i.paper) { if (inRegion(mask, i.paper) === want) out.push(i); continue; }
      const pieces = i.pieces.flatMap(p => clipPiece(p, mask, keep));
      if (pieces.length) out.push({ ...i, pieces });
    } else {
      if (inRegion(mask, i.paper ?? i.at) === want) out.push(i);
    }
  }
  return out;
}

const neutral = (id: Id): MaterialRecord => ({ k: 'material', id, name: id, priority: 0, hatch: 'none', colour: '#c8c8c8' });
const noStory = (id: Id): StoryRecord => ({ k: 'story', id, name: id, level: 0, height: 3500 });
const number = (id: Id) => Number(/\d+$/.exec(id)?.[0] ?? 0);
const byId = (a: Id, b: Id) => number(a) - number(b) || (a < b ? -1 : a > b ? 1 : 0);
const CROSS = new Set<AbilityName>(['pierces', 'underside', 'section', 'floorTop']);
const LIBRARY = new Set(['story', 'storyAbove', 'storyOf', 'viewOf', 'material', 'composite', 'data']);
const STORIES_KEY = '@stories';
const CELL = 4000;
const MAX_CELLS = 64;
const ROW = 2097152;
const cellKey = (cx: number, cy: number) => cx * ROW + cy;
const finiteBox = (b: Box) => Number.isFinite(b[0]) && Number.isFinite(b[1]) && Number.isFinite(b[2]) && Number.isFinite(b[3]);
const sameBox = (a: Box | undefined, b: Box | undefined) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);

const emptyState = (): State => ({
  entries: new Map(),
  bodies: new Map(),
  left: new Map(),
  joints: new Map(),
  library: new Map(),
  extraPlans: new Map(),
  depEl: new Map(),
  depLib: new Map(),
  depLinked: new Map(),
  hosted: new Map(),
  named: new Map(),
  order: new Map(),
  nextOrder: 0,
  withIssues: new Set(),
  offerGrid: new Map(),
  aroundAskers: new Map(),
  joinedIds: new Map(),
});

export const createDerive = (store: Store, host: ModuleHost): DeriveApi => make(store, host, emptyState());

/** What an opening sits in: one element, or two for one that turns a corner. */
const hostsOf = (r: ElementRecord): readonly Id[] => r.shape.base !== 'hole' ? [] : r.shape.also ? [r.shape.host, r.shape.also] : [r.shape.host];

function make(store: Store, host: ModuleHost, state: State): DeriveApi {
  let owned = new WeakSet<object>();
  let rev = -1, found: readonly Issue[] | null = null;
  const touched = new Map<Id, Box | null>();

  // Copy-on-write helpers so drafts share untouched buckets safely.
  const ownMap = <K, V>(m: Map<K, V>): Map<K, V> => {
    if (owned.has(m)) return m;
    const c = new Map(m);
    owned.add(c);
    return c;
  };
  const ownSetObj = <T>(s: Set<T>): Set<T> => {
    if (owned.has(s)) return s;
    const c = new Set(s);
    owned.add(c);
    return c;
  };
  const addToSetMap = (mapKey: 'depEl' | 'depLib' | 'depLinked' | 'joinedIds', key: string, val: Id) => {
    const m = (state[mapKey] = ownMap(state[mapKey]));
    let s = m.get(key);
    if (!s) { s = new Set(); owned.add(s); m.set(key, s); }
    else if (!owned.has(s)) { s = new Set(s); owned.add(s); m.set(key, s); }
    s.add(val);
  };
  const delFromSetMap = (mapKey: 'depEl' | 'depLib' | 'depLinked' | 'joinedIds', key: string, val: Id) => {
    const cur = state[mapKey].get(key);
    if (!cur || !cur.has(val)) return;
    const m = (state[mapKey] = ownMap(state[mapKey]));
    if (cur.size === 1) { m.delete(key); return; }
    const s = ownSetObj(cur);
    s.delete(val);
    m.set(key, s);
  };
  const ownGrid = (mapKey: 'offerGrid' | 'aroundAskers', ab: AbilityName, create: boolean): SpatialGrid | undefined => {
    const m = state[mapKey];
    let g = m.get(ab);
    if (!g) {
      if (!create) return undefined;
      state[mapKey] = ownMap(m);
      g = { cells: new Map(), big: new Set() };
      owned.add(g); owned.add(g.cells); owned.add(g.big);
      state[mapKey].set(ab, g);
      return g;
    }
    if (!owned.has(g)) {
      state[mapKey] = ownMap(m);
      g = { cells: new Map(g.cells), big: new Set(g.big) };
      owned.add(g); owned.add(g.cells); owned.add(g.big);
      state[mapKey].set(ab, g);
    }
    return g;
  };
  const forCells = (b: Box, fn: (key: number) => void): boolean => {
    if (!finiteBox(b)) return false;
    const x0 = Math.floor(b[0] / CELL), y0 = Math.floor(b[1] / CELL), x1 = Math.floor(b[2] / CELL), y1 = Math.floor(b[3] / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) return false;
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) fn(cellKey(cx, cy));
    return true;
  };
  const gridAdd = (mapKey: 'offerGrid' | 'aroundAskers', ab: AbilityName, b: Box, id: Id) => {
    const g = ownGrid(mapKey, ab, true)!;
    const fits = forCells(b, key => {
      let s = g.cells.get(key);
      if (!s) { s = new Set(); owned.add(s); g.cells.set(key, s); }
      else if (!owned.has(s)) { s = new Set(s); owned.add(s); g.cells.set(key, s); }
      s.add(id);
    });
    if (!fits) g.big.add(id);
  };
  const gridDel = (mapKey: 'offerGrid' | 'aroundAskers', ab: AbilityName, b: Box, id: Id) => {
    if (!state[mapKey].has(ab)) return;
    const g = ownGrid(mapKey, ab, false)!;
    const fits = forCells(b, key => {
      const cur = g.cells.get(key);
      if (!cur || !cur.has(id)) return;
      if (cur.size === 1) { g.cells.delete(key); return; }
      const s = ownSetObj(cur);
      s.delete(id);
      g.cells.set(key, s);
    });
    if (!fits) g.big.delete(id);
  };
  const ensureOfferGrid = (ab: AbilityName) => {
    if (state.offerGrid.has(ab)) return;
    ownGrid('offerGrid', ab, true);
    for (const [eid, e] of state.entries) {
      if (e.offerBox && e.offerAbs?.includes(ab)) gridAdd('offerGrid', ab, e.offerBox, eid);
    }
  };
  const gridQuery = (mapKey: 'offerGrid' | 'aroundAskers', ab: AbilityName, b: Box, out: Set<Id>) => {
    if (mapKey === 'offerGrid') ensureOfferGrid(ab);
    const g = state[mapKey].get(ab);
    if (!g) return;
    for (const id of g.big) out.add(id);
    const fits = forCells(b, key => {
      const s = g.cells.get(key);
      if (s) for (const id of s) out.add(id);
    });
    if (!fits) {
      for (const s of g.cells.values()) for (const id of s) out.add(id);
    }
  };
  const unregStage = (id: Id, reg: StageReg | undefined) => {
    if (!reg) return;
    for (const t of reg.el) delFromSetMap('depEl', t, id);
    for (const t of reg.lib) delFromSetMap('depLib', t, id);
    for (const t of reg.linked) delFromSetMap('depLinked', t, id);
    for (const [b, ab] of reg.around) gridDel('aroundAskers', ab, b, id);
  };
  const regStage = (id: Id, reg: StageReg) => {
    for (const t of reg.el) addToSetMap('depEl', t, id);
    for (const t of reg.lib) addToSetMap('depLib', t, id);
    for (const t of reg.linked) addToSetMap('depLinked', t, id);
    for (const [b, ab] of reg.around) gridAdd('aroundAskers', ab, b, id);
  };
  const sameReg = (a: StageReg, b: StageReg) =>
    a === b || (
      a.el.length === b.el.length && a.lib.length === b.lib.length && a.linked.length === b.linked.length && a.around.length === b.around.length &&
      a.el.every((x, i) => x === b.el[i]) && a.lib.every((x, i) => x === b.lib[i]) && a.linked.every((x, i) => x === b.linked[i]) &&
      a.around.every((x, i) => x[1] === b.around[i]![1] && sameBox(x[0], b.around[i]![0]))
    );
  const regFromAsked = (asked: readonly Asked[], extraLib?: string): StageReg => {
    const elS = new Set<Id>(), libS = new Set<string>(), linkedS = new Set<Id>(), around: (readonly [Box, AbilityName])[] = [];
    if (extraLib) libS.add(extraLib);
    for (const { q } of asked) {
      switch (q[0]) {
        case 'story': case 'storyOf': case 'viewOf': case 'material': case 'composite': case 'data': libS.add(q[1]); break;
        case 'storyAbove': libS.add(STORIES_KEY); break;
        case 'of': elS.add(q[1]); break;
        case 'part': elS.add(q[1].el); break;
        case 'clearRun': elS.add(q[1]); break;
        case 'linkedBy': linkedS.add(q[1]); break;
        case 'around': around.push([q[1], q[2]]); break;
        default: break;
      }
    }
    return elS.size || libS.size || linkedS.size || around.length
      ? { el: [...elS], lib: [...libS], linked: [...linkedS], around }
      : emptyReg;
  };
  const unregOffers = (id: Id, e: Entry) => {
    if (!e.offerBox || !e.offerAbs) return;
    for (const ab of e.offerAbs) gridDel('offerGrid', ab, e.offerBox, id);
  };
  const setEntry = (id: Id, e: Entry) => {
    state.entries = ownMap(state.entries);
    state.entries.set(id, e);
  };
  const syncOfferIndex = (id: Id, box: Box | undefined, visible: boolean) => {
    const e = state.entries.get(id);
    if (!e) return;
    const abs = visible && box ? (host.modules.get(e.rec.k)?.offers ?? empty) : empty;
    const wantBox = abs.length ? box : undefined;
    const wantAbs = abs.length ? abs : undefined;
    if (sameBox(e.offerBox, wantBox) && e.offerAbs === wantAbs) return;
    unregOffers(id, e);
    if (wantBox && wantAbs) for (const ab of wantAbs) if (ab === 'planCut' || state.offerGrid.has(ab)) gridAdd('offerGrid', ab, wantBox, id);
    setEntry(id, { ...e, offerBox: wantBox, offerAbs: wantAbs });
  };
  const syncIssues = (id: Id) => {
    const e = state.entries.get(id);
    const has = !!e?.out && (
      e.place!.issues.length > 0 ||
      e.build!.issues.length > 0 ||
      e.plan!.issues.length > 0 ||
      e.build!.v.issues.length > 0 ||
      (state.joints.get(joinKey(e.rec))?.results.get(id)?.issues.length ?? 0) > 0
    );
    if (has) {
      if (!state.withIssues.has(id)) { state.withIssues = ownSetObj(state.withIssues); state.withIssues.add(id); }
    } else if (state.withIssues.has(id)) {
      state.withIssues = ownSetObj(state.withIssues);
      state.withIssues.delete(id);
    }
  };
  const addHostHole = (hostId: Id, holeId: Id) => {
    state.hosted = ownMap(state.hosted);
    const cur = state.hosted.get(hostId);
    const next = cur ? (cur.includes(holeId) ? cur : [...cur, holeId].sort(byId)) : [holeId];
    if (next !== cur) state.hosted.set(hostId, next);
  };
  const delHostHole = (hostId: Id, holeId: Id) => {
    const cur = state.hosted.get(hostId);
    if (!cur || !cur.includes(holeId)) return;
    state.hosted = ownMap(state.hosted);
    const next = cur.filter(x => x !== holeId);
    if (next.length) state.hosted.set(hostId, next); else state.hosted.delete(hostId);
  };
  const addNamed = (to: Id, id: Id, link: string) => {
    state.named = ownMap(state.named);
    const cur = state.named.get(to);
    state.named.set(to, cur ? [...cur, { id, link }] : [{ id, link }]);
  };
  const delNamed = (to: Id, id: Id, link: string) => {
    const cur = state.named.get(to);
    if (!cur) return;
    const next = cur.filter(x => !(x.id === id && x.link === link));
    if (next.length === cur.length) return;
    state.named = ownMap(state.named);
    if (next.length) state.named.set(to, next); else state.named.delete(to);
  };

  // Valid during one update.
  let settled = new Map<Id, readonly HoleCut[]>();
  let joined = false;
  let dirty = new Set<Id>();
  let pendingOffers = new Map<AbilityName, Set<Id>>();
  let deferUnjoined = new Set<Id>();
  let hitsUnjoined = false;
  let inStep3 = false;
  let reopenCount = new Map<Id, number>();
  let queue: Id[] = [];
  const ready = { place: new Set<Id>(), build: new Set<Id>(), plan: new Set<Id>() };
  const busy = { place: new Set<Id>(), build: new Set<Id>(), plan: new Set<Id>() };
  const empty = Object.freeze([]) as readonly [];

  const markDirty = (id: Id, reopen = false) => {
    if (!state.entries.has(id)) return;
    if (!dirty.has(id)) dirty.add(id);
    if (reopen && inStep3 && (ready.place.has(id) || ready.build.has(id) || ready.plan.has(id))) {
      const c = reopenCount.get(id) ?? 0;
      if (c < 2) {
        reopenCount.set(id, c + 1);
        ready.place.delete(id);
        ready.build.delete(id);
        ready.plan.delete(id);
        queue.push(id);
      }
    }
  };
  const markAround = (box: Box | undefined, abs: readonly AbilityName[] | undefined, reopen = false, skipId?: Id) => {
    if (!box || !abs?.length) return;
    if (abs.includes('planCut')) {
      for (const [eid, e] of state.entries) if (eid !== skipId && e.box && boxesTouch(e.box, box) && !e.place?.v.offers.planCut) markDirty(eid, reopen);
    }
    if (!state.aroundAskers.size) return;
    let cand: Set<Id> | null = null;
    for (const ab of abs) {
      if (!state.aroundAskers.has(ab)) continue;
      if (!cand) cand = new Set();
      gridQuery('aroundAskers', ab, box, cand);
    }
    if (cand) for (const id of cand) if (id !== skipId) markDirty(id, reopen);
  };
  const markDeps = (id: Id, reopen = false) => {
    const deps = state.depEl.get(id);
    if (deps) for (const d of deps) markDirty(d, reopen);
  };
  const markHostAndHoles = (hostId: Id, reopen = false) => {
    markDirty(hostId, reopen);
    const holes = state.hosted.get(hostId);
    if (holes) for (const h of holes) markDirty(h, reopen);
  };

  // ───────────── questions

  function answer(q: Question, me: Id, issues?: Issue[]): unknown {
    switch (q[0]) {
      case 'story': { const r = store.get(q[1]); return r?.k === 'story' ? r : noStory(q[1]); }
      case 'storyAbove': return storyAbove(store, q[1]);
      case 'storyOf': { const r = store.get(q[1]); return r?.k === 'story' ? r as StoryRecord : null; }
      case 'viewOf': { const r = store.get(q[1]); return r?.k === 'view' ? r as ViewRecord : null; }
      case 'material': { const r = store.get(q[1]); return r?.k === 'material' ? r : neutral(q[1]); }
      case 'composite': { const r = store.get(q[1]); return r?.k === 'composite' ? r as CompositeRecord : null; }
      case 'data': { const r = store.get(q[1]); return r?.k === 'data' && (r as DataRecord).for === state.entries.get(me)?.rec.k ? r : null; }
      case 'of': return offer(q[1], q[2], me, issues);
      case 'around': {
        const story = state.entries.get(me)!.rec.story, cross = CROSS.has(q[2]), ab = q[2];
        const cand = new Set<Id>();
        gridQuery('offerGrid', ab, q[1], cand);
        const pend = pendingOffers.get(ab);
        if (pend && pend.size) {
          for (const pid of [...pend]) {
            const pe = state.entries.get(pid);
            if (!pe || pe.hidden || (!cross && pe.rec.story !== story)) continue;
            cand.add(pid);
          }
        }
        if (!cand.size) return [];
        const sorted = cand.size <= 1 ? cand : [...cand].sort((a, b) => (state.order.get(a) ?? 0) - (state.order.get(b) ?? 0));
        const out: unknown[] = [];
        for (const id of sorted) {
          const e = state.entries.get(id);
          if (id === me || !e || e.hidden || (!cross && e.rec.story !== story)) continue;
          const p = placed(id);
          if (!p || !boxesTouch(p.box, q[1])) continue;
          const value = offer(id, ab, me, issues);
          if (value != null) out.push({ id, value });
        }
        return out;
      }
      case 'linkedBy': {
        const all = state.named.get(q[1]);
        if (!all || !all.length) return empty;
        const ordered = all.length > 1 ? [...all].sort((a, b) => (state.order.get(a.id) ?? 0) - (state.order.get(b.id) ?? 0)) : all;
        return q[2] === undefined ? ordered : ordered.filter(l => l.link.split('.')[0] === q[2] || l.link === q[2]);
      }
      case 'part': {
        if (!state.entries.has(q[1].el) || q[1].part === undefined) return null;
        const foundPart = built(q[1].el, me, issues)?.parts.find(p => p.name === q[1].part);
        if (!foundPart) return null;
        const z = foundPart.z ?? placed(q[1].el, me, issues)?.z;
        return z ? { ...foundPart, z } : foundPart;
      }
      case 'clearRun': {
        if (!joined) hitsUnjoined = true;
        return clearRun(q[1], q[2], q[3]);
      }
      case 'holes': return holesIn(me);
      case 'settled': { const s = state.entries.get(me)!.el.shape; return s.base === 'hole' ? holesIn(s.host).find(h => h.id === me) ?? null : null; }
    }
  }
  function offer(id: Id, ability: AbilityName, me: Id, issues?: Issue[]): unknown {
    const e = state.entries.get(id);
    if (!e) return null;
    const p = placed(id, me, issues);
    if (!p) return null;
    if (p.offers[ability] !== undefined) return p.offers[ability];
    return host.modules.get(e.rec.k)?.offers.includes(ability) ? built(id, me, issues)?.offers[ability] ?? null : null;
  }
  /** Strips join on one story; what joins only with its own kind has joints of its own there. */
  const joinKey = (r: ElementRecord) => (host.modules.get(r.k)?.joins === 'own' ? `${r.story}|${r.k}` : r.story);
  const circle = (me: Id | undefined, id: Id, issues?: Issue[]): null => {
    if (me && issues && !issues.some(i => i.code === 'circle')) issues.push({ code: 'circle', level: 'warning', els: [me, id], say: `${me} and ${id} depend on each other, so that link is ignored.` });
    return null;
  };

  /** Free stretch of the face on this side, over the full height of the strip. */
  function clearRun(id: Id, side: Side, s: number): readonly [number, number] | null {
    const e = state.entries.get(id), strip = e && placed(id)?.strip;
    if (!strip) return null;
    const J = joined ? state.joints.get(joinKey(e.rec))?.results.get(id)?.joined : null;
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
    for (const h of state.hosted.get(id) ?? []) {
      const p = placed(h), s = state.entries.get(h)?.el.shape, cut = s?.base === 'hole' && s.also === id ? p?.also : p?.hole;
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
      get story() { return ask<StoryRecord>(['story', state.entries.get(me)!.rec.story]); },
      get storyAbove() { return ask<StoryRecord | null>(['storyAbove', state.entries.get(me)!.rec.story]); },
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
  const isCalm = (asked: readonly Asked[]) => asked.every(({ q, a }) => LIBRARY.has(q[0]) || (q[0] === 'holes' && !(a as readonly HoleCut[]).length));
  const fresh = (c: Cell<unknown>, me: Id) => c.asked.every(({ q, a }) => same(answer(q, me), a));

  // ───────────── the three steps of one element

  function step<T>(name: keyof typeof ready, id: Id, me: Id | undefined, issues: Issue[] | undefined, run: () => T | null, now: () => T | null): T | null {
    if (ready[name].has(id)) return now();
    if (busy[name].has(id)) return circle(me, id, issues);
    busy[name].add(id);
    try { return run(); } finally { busy[name].delete(id); ready[name].add(id); }
  }

  function placed(id: Id, me?: Id, issues?: Issue[]): Placed | null {
    const e0 = state.entries.get(id);
    if (!e0) return null;
    if (!dirty.has(id) && e0.place && e0.place.el === e0.el) {
      ready.place.add(id);
      return e0.place.v;
    }
    return step('place', id, me, issues, () => {
      const e = state.entries.get(id)!, old = e.place;
      const prevUnjoined = hitsUnjoined;
      hitsUnjoined = false;
      if (old && old.el === e.el && fresh(old, id)) {
        if (!joined && hitsUnjoined) deferUnjoined.add(id);
        hitsUnjoined = prevUnjoined || hitsUnjoined;
        for (const ab of host.modules.get(e.rec.k)?.offers ?? empty) pendingOffers.get(ab)?.delete(id);
        syncOfferIndex(id, old.v.box, !e.hidden);
        return old.v;
      }
      const asked: Asked[] = [], own: Issue[] = [], v = keep(host.place(e.el, askFor(id, asked, own, 'place')), old?.v);
      const reg = regFromAsked(asked);
      if (!old || !sameReg(old.reg, reg)) {
        if (old) unregStage(id, old.reg);
        regStage(id, reg);
      }
      if (!joined && hitsUnjoined) deferUnjoined.add(id);
      hitsUnjoined = prevUnjoined || hitsUnjoined;
      setEntry(id, { ...state.entries.get(id)!, place: { v, asked, calm: isCalm(asked), issues: own, el: e.el, reg } });
      for (const ab of host.modules.get(e.rec.k)?.offers ?? empty) pendingOffers.get(ab)?.delete(id);
      const oldOfferBox = e.offerBox;
      const abs = host.modules.get(e.rec.k)?.offers ?? empty;
      syncOfferIndex(id, v.box, !e.hidden);
      if (v !== old?.v) {
        if (abs.length) {
          markAround(oldOfferBox, abs, true, id);
          markAround(v.box, abs, true, id);
        }
        markDeps(id, true);
        for (const h of hostsOf(e.rec)) markHostAndHoles(h, true);
      } else if (!sameBox(oldOfferBox, v.box) && abs.length) {
        markAround(oldOfferBox, abs, true, id);
        markAround(v.box, abs, true, id);
      }
      return v;
    }, () => state.entries.get(id)?.place?.v ?? null);
  }

  function built(id: Id, me?: Id, issues?: Issue[]): Built | null {
    const e0 = state.entries.get(id);
    if (!e0) return null;
    const kind = e0.rec.k;
    if (!joined && host.modules.get(kind)?.joins) {
      hitsUnjoined = true;
      return circle(me, id, issues);
    }
    if (!dirty.has(id) && e0.build && e0.build.el === e0.el && e0.place && e0.build.placed === e0.place.v) {
      ready.build.add(id);
      return e0.build.v;
    }
    return step('build', id, me, issues, () => {
      let p = placed(id, me, issues);
      if (!p) return null;
      const asked: Asked[] = [], own: Issue[] = [], e = state.entries.get(id)!, old = e.build;
      const J = e.hidden ? null : state.joints.get(joinKey(e.rec))?.results.get(id)?.joined ?? null;
      if (p.hole) {
        const hole = answer(['settled'], id) as HoleCut | null, first = p.hole;
        asked.push({ q: ['settled'], a: hole });
        if (hole && hole !== first) p = old && same(old.placed, { ...p, hole }) ? old.placed : { ...p, hole };
        if (hole && !hole.fits) own.push(first.fits
          ? { code: 'holes-overlap', level: 'warning', els: [id], say: `${id} overlaps another opening in the same element, so it isn't cut.` }
          : { code: 'hole-does-not-fit', level: 'warning', els: [id], say: `${id} doesn't fit here, so it isn't cut.` });
      }
      if (old && old.el === e.el && old.placed === p && old.joined === J && fresh(old, id)) return old.v;
      const raw = host.build(e.el, p, J, askFor(id, asked, own, 'build')), v = keep(raw, old?.v);
      const reg = regFromAsked(asked);
      if (!old || !sameReg(old.reg, reg)) {
        if (old) unregStage(id, old.reg);
        regStage(id, reg);
      }
      setEntry(id, { ...state.entries.get(id)!, build: { v, asked, calm: isCalm(asked), issues: own.filter(i => !raw.issues.some(r => r.code === i.code)), el: e.el, placed: p, joined: J, reg } });
      if (v !== old?.v) {
        markDeps(id, true);
        const abs = host.modules.get(e.rec.k)?.offers ?? empty;
        const buildAbs = abs.length && v.offers !== old?.v.offers ? abs.filter(ab => p.offers[ab] === undefined) : empty;
        if (buildAbs.length) markAround(p.box, buildAbs, true, id);
      }
      return v;
    }, () => state.entries.get(id)?.build?.v ?? null);
  }

  function drawn(id: Id): void {
    step('plan', id, undefined, undefined, () => {
      const v = built(id);
      if (!v) return null;
      const e = state.entries.get(id)!, b = e.build!, old = e.plan, story = answer(['story', e.rec.story], id) as StoryRecord, cut = cutOfStory(story);
      const rawAround = !b.placed.offers.planCut && state.offerGrid.has('planCut')
        ? (answer(['around', b.placed.box, 'planCut'], id) as readonly { readonly id: Id; readonly value: Cut }[])
        : (empty as readonly { readonly id: Id; readonly value: Cut }[]);
      const cutList = rawAround.flatMap(({ id: cid, value: c }) => {
        const ce = state.entries.get(cid);
        return ce && !ce.hidden && ce.rec.story === e.rec.story && c?.area ? [{ cid, cut: c }] : [];
      });
      const cutKey = cutList.map(x => `${x.cid}:${x.cut.z}:${JSON.stringify(x.cut.area)}`).join('|');
      const oldCutKey = (old as { cutKey?: string } | undefined)?.cutKey ?? '';
      let plan = old;
      if (!old || old.el !== e.el || old.build !== v || old.cut.z !== cut.z || old.cut.mode !== cut.mode || oldCutKey !== cutKey || e.out?.placed !== b.placed || e.out.joined !== b.joined || !fresh(old, id)) {
        const asked: Asked[] = [], own: Issue[] = [], failed = v.issues.find(i => i.code === 'module-failed' || i.code === 'module-missing');
        if (!b.placed.offers.planCut && state.offerGrid.has('planCut')) asked.push({ q: ['around', b.placed.box, 'planCut'], a: rawAround });
        let items: readonly PlanItem[] = failed ? host.placeholder(e.rec, failed.say).plan : host.plan(e.el, b.placed, b.joined, cut, askFor(id, asked, own, 'build'));
        if (!failed && cutList.length) {
          let outside: PlanItem[] = [...items];
          for (const { cut: c } of cutList) outside = clipItems(outside, c.area!, 'outside');
          const inside: PlanItem[] = [];
          for (const { cut: c } of cutList) {
            const alt = host.plan(e.el, b.placed, b.joined, c, askFor(id, asked, own, 'build'));
            inside.push(...clipItems(alt, c.area!, 'inside'));
          }
          items = [...outside, ...inside];
        }
        if (!failed && items.some(i => i.t === 'line' && i.pen === 'placeholder')) own.push({ code: 'module-failed', level: 'error', els: [id], say: `The drawing of ${id} failed, so only its base shape is shown.` });
        const plans = [{ cut, items }];
        const reg = regFromAsked(asked, e.rec.story);
        if (!old || !sameReg(old.reg, reg)) {
          if (old) unregStage(id, old.reg);
          regStage(id, reg);
        }
        plan = { v: old && same(old.v, plans) ? old.v : plans, asked, calm: isCalm(asked), issues: own, build: v, el: e.el, cut, reg, ...(cutKey && { cutKey }) } as typeof old;
      }
      if (plan === old && e.out && e.out.placed === b.placed && e.out.joined === b.joined && e.out.built === v) {
        syncIssues(id);
        return plan!.v;
      }
      const out: Derived = { id, placed: b.placed, joined: b.joined, built: v, plans: plan!.v };
      if (!touched.has(id)) touched.set(id, e.box ?? null);
      setEntry(id, { ...state.entries.get(id)!, plan: plan!, out, box: e.plan?.v === plan!.v && e.out?.placed.box === b.placed.box ? e.box! : drawBox(b.placed.box, plan!.v) });
      syncIssues(id);
      return plan!.v;
    }, () => null);
  }

  const drop = (id: Id, e: Entry) => {
    if (!e.out) return;
    if (!touched.has(id)) touched.set(id, e.box ?? null);
    const { out, shown, box, ...rest } = e;
    setEntry(id, rest);
    syncIssues(id);
  };

  // ───────────── update

  function sync(): void {
    if (rev === store.rev) return;
    rev = store.rev;
    found = null;
    for (const s of Object.values(ready)) s.clear();
    settled = new Map();
    joined = false;
    dirty = new Set();
    pendingOffers = new Map();
    deferUnjoined = new Set();
    hitsUnjoined = false;
    inStep3 = false;
    reopenCount = new Map();
    queue = [];

    // 1. Detect changed library items & elements; keep indices in sync incrementally.
    const changedLib = new Set<string>();
    const changedLayers = new Set<string>();
    const changedDefaults = new Set<string>();
    let sameLibrary = true;
    let count = 0, others = 0;
    let prevOrder = -1, outOfOrder = false, sawNew = false;
    const records = store.project.records;

    // First pass: check non-elements quickly if any? Single pass is faster, just track elements whose defaults/layer changed later.
    const defaultsCache = new Map<string, unknown>();
    const layerHiddenCache = new Map<string, boolean>();

    const checkDefaults = (k: string) => {
      let d = defaultsCache.get(k);
      if (d === undefined && !defaultsCache.has(k)) { d = defaultsOf(store, k); defaultsCache.set(k, d); }
      return d;
    };
    const checkLayerHidden = (rec: ElementRecord, layerKey: string) => {
      let h = layerHiddenCache.get(layerKey);
      if (h === undefined) { h = !!layerOf(store, host, rec)?.hidden; layerHiddenCache.set(layerKey, h); }
      return h;
    };

    const touchedElements = new Set<Id>();
    const goneStrips = new Map<Id, Id[]>();
    const addGoneStrip = (story: Id, id: Id) => {
      let l = goneStrips.get(story);
      if (!l) goneStrips.set(story, l = []);
      l.push(id);
    };
    const hostDirty = new Set<Id>();
    const linkDirty = new Set<Id>();

    for (const [id, rec] of records) {
      if (!isElement(rec)) {
        others++;
        const prev = state.library.get(id);
        if (prev !== rec) {
          state.library = ownMap(state.library);
          state.library.set(id, rec);
          sameLibrary = false;
          changedLib.add(id);
          if (rec.k === 'story' || prev?.k === 'story') changedLib.add(STORIES_KEY);
          if (rec.k === 'layer' || prev?.k === 'layer') changedLayers.add(id);
          if (rec.k === 'defaults' || prev?.k === 'defaults') changedDefaults.add(id.slice(2));
        }
        continue;
      }
      count++;
      const old = state.entries.get(id);
      if (!old) {
        // Brand new element
        const layerKey = rec.layer ?? host.modules.get(rec.k)?.defaultLayer ?? '';
        const defaults = checkDefaults(rec.k);
        const hidden = checkLayerHidden(rec, layerKey);
        const el = resolve(store, host, rec);
        setEntry(id, { rec, layerKey, defaults, el, hidden });
        state.order = ownMap(state.order);
        state.order.set(id, state.nextOrder++);
        sawNew = true;
        for (const h of hostsOf(rec)) { addHostHole(h, id); hostDirty.add(h); }
        for (const link in rec.links) { const to = rec.links[link]!.el; addNamed(to, id, link); linkDirty.add(to); }
        touchedElements.add(id);
        dirty.add(id);
        markDeps(id);
        continue;
      }
      if (sawNew) outOfOrder = true;
      const o = state.order.get(id);
      if (o === undefined || o <= prevOrder) outOfOrder = true; else prevOrder = o;

      if (old.rec === rec) {
        continue;
      }
      // Element record itself changed.
      const layerKey = rec.layer ?? host.modules.get(rec.k)?.defaultLayer ?? '';
      const defaults = checkDefaults(rec.k);
      const hidden = checkLayerHidden(rec, layerKey);
      const el = old.rec === rec && old.defaults === defaults ? old.el : resolve(store, host, rec);

      // Maintain hosted & named deltas
      const was = hostsOf(old.rec), is = hostsOf(rec);
      for (const h of was) if (!is.includes(h)) delHostHole(h, id);
      for (const h of is) if (!was.includes(h)) addHostHole(h, id);
      for (const h of new Set([...was, ...is])) hostDirty.add(h);
      if (old.rec.links !== rec.links) {
        for (const link in old.rec.links) {
          const to = old.rec.links[link]!.el;
          if (rec.links?.[link]?.el !== to) { delNamed(to, id, link); linkDirty.add(to); }
        }
        for (const link in rec.links) {
          const to = rec.links[link]!.el;
          if (old.rec.links?.[link]?.el !== to) { addNamed(to, id, link); linkDirty.add(to); }
        }
      }
      // If moved story or hidden or changed kind, unregister old offer & strip from old story.
      const oldStory = old.rec.story;
      if (oldStory !== rec.story || hidden !== old.hidden || old.rec.k !== rec.k) {
        if (state.joinedIds.get(joinKey(old.rec))?.has(id)) {
          addGoneStrip(joinKey(old.rec), id);
          delFromSetMap('joinedIds', joinKey(old.rec), id);
        }
        if (old.offerBox && old.offerAbs) {
          markAround(old.offerBox, old.offerAbs);
          unregOffers(id, old);
          setEntry(id, { ...old, rec, layerKey, defaults, el, hidden, offerBox: undefined, offerAbs: undefined });
        } else {
          setEntry(id, { ...old, rec, layerKey, defaults, el, hidden });
        }
      } else {
        setEntry(id, { ...old, rec, layerKey, defaults, el, hidden });
      }
      touchedElements.add(id);
      dirty.add(id);
      markDeps(id);
    }

    // Deleted library items
    if (others < state.library.size) {
      sameLibrary = false;
      state.library = ownMap(state.library);
      for (const [id, prev] of [...state.library]) {
        if (records.has(id)) continue;
        state.library.delete(id);
        changedLib.add(id);
        if (prev.k === 'story') changedLib.add(STORIES_KEY);
        if (prev.k === 'layer') changedLayers.add(id);
        if (prev.k === 'defaults') changedDefaults.add(id.slice(2));
      }
    }
    if (!sameLibrary && state.extraPlans.size) { state.extraPlans = new Map(); owned.add(state.extraPlans); }

    // If any layer or defaults changed (note: a layer/defaults record might appear after some elements in the map), check all elements once.
    if (changedLayers.size || changedDefaults.size) {
      for (const [id, e] of state.entries) {
        if (touchedElements.has(id) || !records.has(id)) continue;
        const defChanged = changedDefaults.has(e.rec.k);
        const layChanged = changedLayers.has(e.layerKey);
        if (!defChanged && !layChanged) continue;
        const defaults = defChanged ? checkDefaults(e.rec.k) : e.defaults;
        const hidden = layChanged ? checkLayerHidden(e.rec, e.layerKey) : e.hidden;
        if (defaults === e.defaults && hidden === e.hidden) continue;
        const el = defaults !== e.defaults ? resolve(store, host, e.rec) : e.el;
        if (hidden !== e.hidden) {
          if (hidden && state.joinedIds.get(joinKey(e.rec))?.has(id)) {
            addGoneStrip(joinKey(e.rec), id);
            delFromSetMap('joinedIds', joinKey(e.rec), id);
          }
          if (e.offerBox && e.offerAbs) {
            markAround(e.offerBox, e.offerAbs);
            if (hidden) unregOffers(id, e);
          }
          setEntry(id, { ...e, defaults, hidden, el, ...(hidden ? { offerBox: undefined, offerAbs: undefined } : {}) });
        } else {
          setEntry(id, { ...e, defaults, hidden, el });
        }
        touchedElements.add(id);
        dirty.add(id);
        markDeps(id);
      }
    }

    // Deleted elements
    if (count < state.entries.size) {
      state.entries = ownMap(state.entries);
      state.order = ownMap(state.order);
      for (const [id, e] of [...state.entries]) {
        if (records.has(id)) continue;
        if (e.offerBox && e.offerAbs) { markAround(e.offerBox, e.offerAbs); unregOffers(id, e); }
        if (e.place) unregStage(id, e.place.reg);
        if (e.build) unregStage(id, e.build.reg);
        if (e.plan) unregStage(id, e.plan.reg);
        if (state.joinedIds.get(joinKey(e.rec))?.has(id)) {
          addGoneStrip(joinKey(e.rec), id);
          delFromSetMap('joinedIds', joinKey(e.rec), id);
        }
        for (const h of hostsOf(e.rec)) { delHostHole(h, id); hostDirty.add(h); }
        for (const link in e.rec.links) { const to = e.rec.links[link]!.el; delNamed(to, id, link); linkDirty.add(to); }
        markDeps(id);
        if (e.out && !touched.has(id)) touched.set(id, e.box ?? null);
        state.entries.delete(id);
        state.order.delete(id);
        if (state.withIssues.has(id)) { state.withIssues = ownSetObj(state.withIssues); state.withIssues.delete(id); }
      }
    }

    // Re-index order only if an element was inserted out of order (e.g. undo re-inserting a deleted record).
    if (outOfOrder) {
      state.order = new Map();
      owned.add(state.order);
      let i = 0;
      for (const [id, rec] of records) if (isElement(rec)) state.order.set(id, i++);
      state.nextOrder = i;
    }

    // Propagate host/hole hidden state (a hole goes out of sight together with its host).
    if (hostDirty.size || changedLayers.size) {
      const checkHosts = changedLayers.size ? state.hosted.keys() : hostDirty;
      for (const hId of checkHosts) {
        const hostHidden = !!state.entries.get(hId)?.hidden;
        if (!hostHidden) continue;
        for (const holeId of state.hosted.get(hId) ?? empty) {
          const he = state.entries.get(holeId);
          if (he && !he.hidden) {
            if (he.offerBox && he.offerAbs) { markAround(he.offerBox, he.offerAbs); unregOffers(holeId, he); }
            setEntry(holeId, { ...he, hidden: true, offerBox: undefined, offerAbs: undefined });
            dirty.add(holeId);
            markDeps(holeId);
          }
        }
      }
    }
    // Wait: if a host became unhidden, its holes' own layer hidden state was already set above!
    if (changedLayers.size) {
      for (const [hId, holes] of state.hosted) {
        if (state.entries.get(hId)?.hidden) continue;
        for (const holeId of holes) {
          const he = state.entries.get(holeId);
          if (!he) continue;
          const ownHidden = checkLayerHidden(he.rec, he.layerKey);
          if (he.hidden !== ownHidden) {
            setEntry(holeId, { ...he, hidden: ownHidden });
            dirty.add(holeId);
            markDeps(holeId);
          }
        }
      }
    }

    // Seed dirty from library dependencies, hosted/host changes, and linkedBy changes.
    for (const k of changedLib) {
      const deps = state.depLib.get(k);
      if (deps) for (const d of deps) markDirty(d);
    }
    for (const hId of hostDirty) markHostAndHoles(hId);
    for (const to of linkDirty) {
      const deps = state.depLinked.get(to);
      if (deps) for (const d of deps) markDirty(d);
    }

    // Mark dirty offerers whose placement hasn't been checked yet so `around` finds them even if new or moved.
    for (const id of dirty) {
      const e = state.entries.get(id);
      if (!e || e.hidden) continue;
      for (const ab of host.modules.get(e.rec.k)?.offers ?? empty) {
        let s = pendingOffers.get(ab);
        if (!s) pendingOffers.set(ab, s = new Set());
        s.add(id);
      }
    }

    // 2. Position of dirty joining elements and non-hole offerers, then update joints only for changed/gone strips.
    const putByStory = new Map<Id, Strip[]>();
    const stripChangedStories = new Set<Id>(goneStrips.keys());
    // The set itself, not a copy: a roof that is placed here wakes up the walls under it, and their strips count too.
    for (const id of dirty) {
      const e = state.entries.get(id);
      if (!e) continue;
      if (e.hidden) continue;
      const spec = host.modules.get(e.rec.k);
      const isJoin = !!spec?.joins;
      const isOfferer = (spec?.offers.length ?? 0) > 0 && e.rec.shape.base !== 'hole';
      if (!isJoin && !isOfferer) continue;
      const p = placed(id);
      if (!isJoin) continue;
      const strip = p?.strip ?? p?.bar;
      const valid = !!strip?.layers.length && dist(strip.axis.a, strip.axis.b) > 0;
      const story = joinKey(e.rec);
      if (valid) {
        const oldBar = state.joints.get(story)?.bars.get(id);
        if (!oldBar || oldBar.strip !== strip) {
          let l = putByStory.get(story);
          if (!l) putByStory.set(story, l = []);
          l.push(strip!);
          stripChangedStories.add(story);
        }
        if (!state.joinedIds.get(story)?.has(id)) addToSetMap('joinedIds', story, id);
      } else if (state.joinedIds.get(story)?.has(id)) {
        addGoneStrip(story, id);
        delFromSetMap('joinedIds', story, id);
        stripChangedStories.add(story);
      }
    }

    for (const story of stripChangedStories) {
      const put = putByStory.get(story) ?? [];
      const gone = goneStrips.get(story) ?? [];
      if (!put.length && !gone.length) continue;
      const old = state.joints.get(story) ?? noJoints;
      const res = updateJoints(old, put, gone, story.includes('|'));
      state.joints = ownMap(state.joints);
      state.joints.set(story, res.state);
      for (const jid of res.changed) {
        markDirty(jid);
        markDeps(jid);
        syncIssues(jid);
      }
    }
    joined = true;

    // Any element that queried clearRun or unjoined built during Step 2 needs a fresh pass now that joints are solved.
    for (const id of deferUnjoined) {
      ready.place.delete(id);
      ready.build.delete(id);
      markDirty(id);
    }
    // Reset ready sets for Step 3? No, keep elements placed cleanly in Step 2, just clear any newly dirtied ones!
    for (const id of dirty) {
      if (!deferUnjoined.has(id)) {
        ready.build.delete(id);
        ready.plan.delete(id);
      }
    }

    // Also: elements that are dirty and were hidden should be dropped immediately.
    // 3. Draw ONLY dirty elements (plus any transitive dependents woken up while running).
    inStep3 = true;
    queue = [...dirty];
    for (let qi = 0; qi < queue.length; qi++) {
      const id = queue[qi]!;
      const e = state.entries.get(id);
      if (!e) continue;
      if (e.hidden) {
        if (e.offerBox && e.offerAbs) { markAround(e.offerBox, e.offerAbs, true); unregOffers(id, e); setEntry(id, { ...e, offerBox: undefined, offerAbs: undefined }); }
        drop(id, e);
        continue;
      }
      drawn(id);
    }
    inStep3 = false;
    pendingOffers.clear();
    settleBodies(queue, [...changedLib].some(k => state.library.get(k)?.k === 'material'));
  }

  // ───────────── one place, one material
  const strength = (mat: Id) => (state.library.get(mat) as MaterialRecord | undefined)?.priority ?? 0;
  /** ids: everything that was looked at. Only what changed, and what lies or lay in its way, is cut again. */
  function settleBodies(ids: readonly Id[], all: boolean): void {
    const again = new Set<Id>(), moved: Body[] = [];
    const put = (id: Id, now: Body | undefined) => {
      const was = state.bodies.get(id);
      again.add(id);
      if (was === now) return;
      state.bodies = ownMap(state.bodies);
      if (now) state.bodies.set(id, now); else state.bodies.delete(id);
      if (was) moved.push(was);
      if (now) moved.push(now);
    };
    for (const id of new Set(ids)) {
      const e = state.entries.get(id), spec = e && host.modules.get(e.rec.k), solids = e?.out?.built.offers.volume, was = state.bodies.get(id);
      if (!e || !spec?.cuts || !solids?.length) { if (was) put(id, undefined); continue; }
      const net = spec.joins ? joinKey(e.rec) : null, now = bodyOf(id, solids, net);
      put(id, was && was.solids === solids && was.net === net ? was : now);
    }
    for (const id of state.bodies.keys()) if (!state.entries.has(id)) put(id, undefined);
    if (all) for (const id of state.bodies.keys()) again.add(id);
    else if (moved.length) for (const [id, b] of state.bodies) if (!again.has(id) && moved.some(m => meets(m, b))) again.add(id);
    for (const id of again) {
      const own = state.bodies.get(id), e = state.entries.get(id);
      if (!own || !e?.out) { if (state.left.has(id)) { state.left = ownMap(state.left); state.left.delete(id); } if (e?.shown) { const { shown, ...rest } = e; setEntry(id, rest); } continue; }
      const by: Body[] = [], old = state.left.get(id);
      for (const o of state.bodies.values()) if (meets(own, o)) by.push(o);
      let left = old;
      if (all || !old || old.own !== own || old.by.length !== by.length || old.by.some((o, i) => o !== by[i])) {
        const now = by.length ? leftOf(own, by, strength) : { solids: own.solids, lost: new Map<Id, number>() };
        left = { own, by, lost: now.lost, solids: old && same(old.solids, now.solids) ? old.solids : now.solids };
        state.left = ownMap(state.left);
        state.left.set(id, left);
      }
      if (left === old && e.shown && e.shown.placed === e.out.placed && e.shownOf === e.out && !all) continue;
      const plans = by.length ? e.out.plans.map(p => { const items = (p.cut.mode ?? 'cut') !== 'cut' ? p.items : planOf(p.items, own, by, p.cut.z, strength); return items === p.items ? p : { ...p, items }; }) : e.out.plans;
      const cut = left!.solids !== own.solids, redrawn = plans.some((p, i) => p !== e.out!.plans[i]);
      if (!cut && !redrawn) { if (e.shown) { if (!touched.has(id)) touched.set(id, e.box ?? null); const { shown, ...rest } = e; setEntry(id, rest); } continue; }
      const { built } = e.out, shown: Derived = { ...e.out, ...(redrawn && { plans }), ...(cut && { whole: own.solids, built: { ...built, offers: { ...built.offers, volume: left!.solids }, quantities: quantitiesOf(built.quantities, left!.lost) } }) };
      if (e.shown && e.shownOf === e.out && same(e.shown, shown)) continue;
      if (!touched.has(id)) touched.set(id, e.box ?? null);
      setEntry(id, { ...e, shown, shownOf: e.out });
    }
  }

  return {
    of(id) { sync(); const e = state.entries.get(id); return e?.shown ?? e?.out ?? null; },
    takeChanged() {
      sync();
      const list = [...touched].map(([id, before]) => ({ id, before, after: state.entries.get(id)?.box ?? null })).filter(c => c.before || c.after);
      touched.clear();
      return list;
    },
    onDraft(draft) {
      sync();
      // Detach ownership on both parent and draft so neither mutates shared maps/sets.
      owned = new WeakSet();
      return make(draft, host, { ...state, extraPlans: new Map() });
    },
    planOn(id, targetStoryId) {
      sync();
      const e = state.entries.get(id), target = store.get(targetStoryId);
      if (!e || e.hidden || !e.out || e.rec.story === targetStoryId || target?.k !== 'story') return empty;
      const datum = e.out.placed.offers.datum;
      if (datum) return datumOnStory(datum, e.rec.story, targetStoryId) ? (e.out.plans[0]?.items ?? empty) : empty;
      if (!e.out.built.offers.volume?.length) return empty;
      const ts = target as StoryRecord, ownStory = answer(['story', e.rec.story], id) as StoryRecord, tc = cutOfStory(ts);
      const next = storyAbove(store, targetStoryId), ceil = next ? next.level : ts.level + ts.height, p = e.out.placed;
      const cutHits: Cut[] = [];
      if (!p.offers.planCut && state.offerGrid.has('planCut')) {
        const cand = new Set<Id>();
        gridQuery('offerGrid', 'planCut', p.box, cand);
        for (const cid of cand) {
          const ce = state.entries.get(cid);
          const c = ce && !ce.hidden && ce.rec.story === targetStoryId ? ce.place?.v.offers.planCut : undefined;
          if (c?.area && boxesTouch(ce!.place!.v.box, p.box) && p.z[0] <= c.z && p.z[1] >= c.z) cutHits.push(c);
        }
      }
      const risesThrough = p.z[0] < tc.z && p.z[1] > tc.z;
      const isAbove = ownStory.level > ts.level && p.z[0] >= tc.z && p.z[0] <= ceil + 1200;
      const isBelow = tc.mode === 'top' && ownStory.level < ts.level && p.z[1] >= ts.level - 500;
      const isFoundAbove = tc.mode === 'down' && ownStory.level > ts.level && p.z[0] <= ts.level + ts.height + 100;
      if (!risesThrough && !isAbove && !isBelow && !isFoundAbove && !cutHits.length) return empty;
      const key = `${id}@${targetStoryId}`, old = state.extraPlans.get(key);
      if (!cutHits.length && old && old.el === e.el && old.built === e.out.built && old.z === tc.z && old.mode === tc.mode) return old.items;
      const asked: Asked[] = [], own: Issue[] = [];
      let items: readonly PlanItem[] = [];
      if (risesThrough || isAbove || isBelow || isFoundAbove) {
        const raw = host.plan(e.el, e.out.placed, e.out.joined, { ...tc, otherStory: true }, askFor(id, asked, own, 'build'));
        items = isBelow ? raw.flatMap((i): PlanItem[] => (i.t === 'line' ? [{ ...i, pen: 'below', over: undefined }] : []))
          : isAbove && !risesThrough ? raw.filter(i => i.t === 'line' && i.pen === 'above')
          : raw;
      }
      if (cutHits.length) {
        let outside: PlanItem[] = [...items];
        for (const c of cutHits) outside = clipItems(outside, c.area!, 'outside');
        const inside: PlanItem[] = [];
        for (const c of cutHits) {
          const alt = host.plan(e.el, e.out.placed, e.out.joined, { ...c, otherStory: true }, askFor(id, asked, own, 'build'));
          inside.push(...clipItems(alt, c.area!, 'inside'));
        }
        items = [...outside, ...inside];
      }
      state.extraPlans = ownMap(state.extraPlans);
      state.extraPlans.set(key, { el: e.el, built: e.out.built, z: tc.z, mode: tc.mode, items });
      return items;
    },
    issues() {
      sync();
      if (found) return found;
      const ids = [...state.withIssues].sort((a, b) => (state.order.get(a) ?? 0) - (state.order.get(b) ?? 0));
      const seen = new Set<string>(), all: Issue[] = [];
      for (const id of ids) {
        const e = state.entries.get(id);
        if (!e?.out) continue;
        for (const i of [...e.place!.issues, ...e.build!.issues, ...e.plan!.issues, ...e.build!.v.issues, ...state.joints.get(joinKey(e.rec))?.results.get(id)?.issues ?? []]) {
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
