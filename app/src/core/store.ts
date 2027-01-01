import type { AnyRecord, Author, Commit, ElementRecord, Id, Kind, ModuleSpec, PartMove, PartRef, Project, Store, Tx } from '../contracts';
import { deg, mm, pt } from './num';

/** What the store needs to know about a module. createStore(p, k => host.modules.get(k)). */
export type ModuleLookup = (kind: Kind) => Partial<Pick<ModuleSpec, 'links' | 'settings' | 'defaultLayer' | 'version'>> | undefined;
/** followed: ids changed only to follow the named edit. */
export type StoreCommit = Commit & { readonly followed: ReadonlySet<Id> };

type Changes = Map<Id, { before?: AnyRecord; after?: AnyRecord }>;
type Obj = Record<string, any>;

export const isElement = (r: AnyRecord | undefined): r is ElementRecord => !!r && 'shape' in r;

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((v, i) => same(v, (b as unknown[])[i]));
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every(k => same((a as Obj)[k], (b as Obj)[k]));
}

function freeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.values(v).forEach(freeze);
    Object.freeze(v);
  }
  return v;
}

/** Copy without the keys that are null or undefined; undefined when nothing is left. */
function clean(o: Obj): Obj | undefined {
  const e = Object.entries(o).filter(([, v]) => v != null);
  return e.length ? Object.fromEntries(e) : undefined;
}

/** Merge for edits: a key not given stays, null removes it. */
function merge(base: Obj, fields: Obj): Obj {
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(fields)) {
    if (v === null) delete out[k];
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

const deep = (v: any, f: (n: number) => number): any =>
  typeof v === 'number' ? f(v)
  : Array.isArray(v) ? v.map(x => deep(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)]))
  : v;

/** For settings that hold lengths and angles together. */
const fine = (v: number) => Math.round(v * 10000) / 10000 + 0;
const turnsOf = (t: readonly number[] | undefined) => {
  const r = t?.map(deg);
  return r?.some(v => v !== 0) ? r : undefined;
};
const ring = (r: Obj) => clean({ ...r, pts: r.pts.map(pt), turns: turnsOf(r.turns) })!;

function roundShape(s: Obj): Obj {
  return clean({
    ...s,
    pts: s.pts?.map(pt),
    turns: turnsOf(s.turns),
    // Zeros stay: for some elements no heights means another level than 0.
    heights: s.heights?.map(mm),
    at: s.at && pt(s.at),
    head: s.head && pt(s.head),
    angle: s.angle && deg(s.angle),
    dist: s.dist === undefined ? undefined : mm(s.dist),
    outline: s.outline && ring(s.outline),
    holes: s.holes?.length ? s.holes.map(ring) : undefined,
  })!;
}

function normalize(r: AnyRecord, get: (id: Id) => AnyRecord | undefined, lookup?: ModuleLookup): AnyRecord {
  const o = r as Obj;
  if (isElement(r)) {
    const spec = lookup?.(r.k);
    const defaults = (get(`d-${r.k}`) as Obj | undefined)?.set ?? {};
    const set: Obj = {};
    for (const [key, value] of Object.entries(r.set ?? {})) {
      const type = spec?.settings?.find(d => d.key === key)?.type;
      const v = deep(value, type === 'deg' || type === 'number' || type === 'count' ? deg : type === 'object' ? fine : mm);
      if (v !== null && !same(v, defaults[key])) set[key] = v;
    }
    return clean({
      ...o,
      layer: o.layer === spec?.defaultLayer ? undefined : o.layer,
      shape: roundShape(o.shape),
      links: o.links && clean(o.links),
      edges: o.edges && clean(deep(o.edges, mm)),
      set: clean(set),
    }) as unknown as AnyRecord;
  }
  const fix: Obj =
    r.k === 'story' ? { level: mm(r.level), height: mm(r.height), ...(r.cut !== undefined && { cut: mm(r.cut) }) }
    : r.k === 'guide' ? { at: pt(r.at), angle: deg(r.angle) }
    : r.k === 'composite' ? { skins: r.skins.map(s => ({ ...s, t: mm(s.t) })) }
    : r.k === 'view' ? { centre: pt(r.centre), crop: r.crop?.map(mm) }
    : r.k === 'sheet' ? { placed: r.placed.map(p => clean({ ...p, at: pt(p.at), size: pt(p.size), centre: p.centre && pt(p.centre) })) }
    : r.k === 'master' ? { margins: { left: mm(r.margins.left), right: mm(r.margins.right), top: mm(r.margins.top), bottom: mm(r.margins.bottom) }, area: r.area.map(mm), ...(r.size && { size: pt(r.size) }) }
    : {};
  return clean({ ...o, ...fix }) as unknown as AnyRecord;
}

/** Every reference an element holds to another one, rewritten by f. A null answer drops that reference. */
function refs(el: ElementRecord, f: (ref: PartRef, where: 'link' | 'host' | 'on' | 'follow', name: string) => PartRef | null): ElementRecord | null {
  const out: Obj = { ...el };
  const shape: Obj = { ...el.shape };
  let changed = false, gone = false;
  const visit = (ref: PartRef, where: 'link' | 'host' | 'on' | 'follow', name = '') => {
    const next = f(ref, where, name);
    if (next !== ref) changed = true;
    return next;
  };
  if (shape.host) {
    const n = visit({ el: shape.host }, 'host');
    if (n) shape.host = n.el; else gone = true;
  }
  if (shape.also) {
    const n = visit({ el: shape.also }, 'host');
    if (n) shape.also = n.el; else gone = true;
  }
  if (shape.on) {
    const n = visit(shape.on, 'on');
    if (n) shape.on = n; else gone = true;
  }
  if (el.links) out.links = clean(Object.fromEntries(Object.entries(el.links).map(([name, ref]) => [name, visit(ref, 'link', name)])));
  if (el.edges) out.edges = clean(Object.fromEntries(Object.entries(el.edges).map(([part, change]) => {
    if (!('follow' in change)) return [part, change];
    const n = visit({ el: change.follow }, 'follow');
    return [part, n && (n.el === change.follow ? change : { follow: n.el })];
  })));
  if (gone) return null;
  if (!changed) return el;
  out.shape = shape;
  return clean(out) as unknown as ElementRecord;
}

export function createStore(project: Project, lookup?: ModuleLookup, ephemeral = false): Store {
  const records = new Map(project.records);
  if (!ephemeral) records.forEach(freeze);
  let header = project.header;
  let next = header.next;
  let rev = 0;
  const done: StoreCommit[] = [], undone: StoreCommit[] = [];
  const listeners = new Set<(c: Commit) => void>();
  const txs = new WeakMap<Tx, { title: string; by: Author; over: Map<Id, AnyRecord | undefined>; followed: Set<Id> }>();

  function publish(title: string, by: Author, changes: Changes, followed: ReadonlySet<Id> = new Set()): StoreCommit {
    for (const [id, c] of changes) c.after ? records.set(id, c.after) : records.delete(id);
    const c: StoreCommit = { rev: ++rev, title, by, changes, followed };
    listeners.forEach(fn => fn(c));
    return c;
  }

  function step(from: StoreCommit[], to: StoreCommit[], back: boolean): Commit | null {
    const c = from.pop();
    if (!c) return null;
    to.push(c);
    if (!back) return publish(c.title, c.by, c.changes as Changes, c.followed);
    return publish(c.title, c.by, new Map([...c.changes].map(([id, x]) => [id, { before: x.after, after: x.before }])), c.followed);
  }

  const store: Store = {
    get rev() { return rev; },
    get project() { return { header: next === header.next ? header : (header = { ...header, next }), records, keptLines: project.keptLines }; },
    get: id => records.get(id),
    element: id => { const r = records.get(id); return isElement(r) ? r : undefined; },

    begin(title, by) {
      const over = new Map<Id, AnyRecord | undefined>();
      const followed = new Set<Id>();
      let following = false;
      const get = (id: Id) => over.has(id) ? over.get(id) : records.get(id);
      const write = (id: Id, r: AnyRecord | undefined) => {
        if (!following) followed.delete(id);
        else if (!over.has(id)) followed.add(id);
        over.set(id, r);
      };
      const need = (id: Id): any => {
        const r = get(id);
        if (!r) throw new Error(`No record ${id}`);
        return r;
      };
      const tx: Tx = {
        get,
        element: id => { const r = get(id); return isElement(r) ? r : undefined; },
        newId(prefix) {
          let id = prefix + next++;
          while (get(id)) id = prefix + next++;
          return id;
        },
        add(r) {
          if (get(r.id)) throw new Error(`Id ${r.id} exists`);
          write(r.id, r);
        },
        patchSettings(id, set) {
          const r = need(id);
          write(id, clean({ ...r, set: merge(r.set ?? {}, set) }) as unknown as AnyRecord);
        },
        patch(id, fields) { write(id, merge(need(id), fields) as AnyRecord); },
        patchShape(id, fields) {
          const r = need(id);
          write(id, { ...r, shape: merge(r.shape, fields) });
        },
        put(r) { write(r.id, r); },
        remove(id) { need(id); write(id, undefined); },
        remap(map: readonly PartMove[]) {
          const move = (ref: PartRef): PartRef => {
            const exact = map.find(m => m.from.el === ref.el && m.from.part === ref.part);
            if (exact) return exact.to;
            const whole = map.find(m => m.from.el === ref.el && m.from.part === undefined);
            return whole ? { ...ref, el: whole.to.el } : ref;
          };
          for (const id of new Set([...records.keys(), ...over.keys()])) {
            const r = get(id);
            if (!isElement(r)) continue;
            const n = refs(r, move);
            if (n && n !== r) write(id, n);
          }
        },
        following(fn) {
          const was = following;
          following = true;
          try { fn(); } finally { following = was; }
        },
      };
      txs.set(tx, { title, by, over, followed });
      return tx;
    },

    commit(tx) {
      const t = txs.get(tx);
      if (!t) throw new Error('This transaction is not open');
      txs.delete(tx);
      const { over, followed } = t;
      const get = (id: Id) => over.has(id) ? over.get(id) : records.get(id);

      // Links are cleaned after elements have gone, until nothing more falls.
      const gone = new Set([...over].filter(([id, r]) => !r && isElement(records.get(id))).map(([id]) => id));
      for (let again = gone.size > 0; again;) {
        again = false;
        for (const id of new Set([...records.keys(), ...over.keys()])) {
          const r = get(id);
          if (!isElement(r)) continue;
          const n = refs(r, (ref, where, name) => {
            if (!gone.has(ref.el)) return ref;
            if (where !== 'link') return null;
            const def = lookup?.(r.k)?.links?.find(l => l.name === name.split('.')[0]);
            return def?.whenGone === 'delete' ? { el: '' } : null;
          });
          if (n === r) continue;
          const falls = !n || Object.values(n.links ?? {}).some(l => l.el === '');
          if (!over.has(id)) followed.add(id);
          over.set(id, falls ? undefined : n);
          if (falls) { gone.add(id); again = true; }
        }
      }

      const changes: Changes = new Map();
      for (const [id, raw] of over) {
        const before = records.get(id);
        const after = raw && (ephemeral ? normalize(raw, get, lookup) : freeze(normalize(raw, get, lookup)));
        if (same(before, after)) continue;
        changes.set(id, { before, after });
        if (isElement(after) && !header.modules[after.k]) {
          header = { ...header, modules: { ...header.modules, [after.k]: lookup?.(after.k)?.version ?? 1 } };
        }
      }
      if (!changes.size) return { rev, title: t.title, by: t.by, changes, followed: new Set<Id>() } as StoreCommit;
      const c = publish(t.title, t.by, changes, followed);
      done.push(c);
      undone.length = 0;
      return c;
    },

    undo: () => step(done, undone, true),
    redo: () => step(undone, done, false),
    draft: () => createStore({ header: { ...header, next }, records, keptLines: project.keptLines }, lookup, true),
    onCommit(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
  return store;
}

