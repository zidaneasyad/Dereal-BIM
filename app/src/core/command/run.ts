import type { AnyRecord, ArgDef, ArgValue, ChangeBrief, CommandApi, CommandCall, CommandSpec, DeriveApi, EditApi, ElementBrief, ElementRecord, Id, Issue, Json, ModelView, ModuleHost, PartRef, Pt, Refusal, ResolvedArgs, RunOptions, RunResult, SessionApi, Store, Where, WhichEnd, WhichSide } from '../../contracts';
import { band } from '../geo/band';
import { region } from '../geo/region';
import { around, make, tidy } from '../group';
import { num } from '../num';
import { isElement, same, type StoreCommit } from '../store';
import { isPt, where } from '../where';
import { cutPiece, offset, split, trim } from '../edit/cut';
import { addCorner, chamferCorner, curveEdge, heightChange, removeCorner, roundCorner } from '../edit/corners';
import { resize, stretch } from '../edit/stretch';
import { createTransform, elementsOf, layerOf, lengthOf, nameOf, no, show } from '../edit/transform';
import { heightCommands } from '../edit/height';
import { sharedCommands } from './list';

/** Everything a command, a snap or a pick may read of one store. */
export function createLook(store: Store, derive: DeriveApi, host: ModuleHost): ModelView {
  const look: ModelView = {
    store, derive, num, modules: host.modules, geo: { ...band, ...region },
    edit: {
      ...createTransform(store, host.modules), stretch, split, trim, cutPiece, offset, addCorner, removeCorner, roundCorner, chamferCorner, heightChange,
      round: (tx, id, to, attached = true) => resize(tx, id, to, attached, look),
      curveEdge: (tx, edge, turn, attached) => curveEdge(tx, edge, turn, look, attached),
    } satisfies EditApi,
  };
  return look;
}

type Changes = Map<Id, { before?: AnyRecord; after?: AnyRecord; followed: boolean }>;
type Failed = Refusal & { readonly call: number };
interface Done { readonly draft: Store; readonly derive: DeriveApi; readonly changes: Changes; readonly fail: Failed | null }

export const human = (cmd: string): string => {
  const t = cmd.replace(/^.*\./, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const SHAPES = { path: 'elements drawn as a line', area: 'elements with an outline', point: 'single objects', hole: 'openings' } as const;

type Value = Json | Pt | readonly Pt[] | PartRef | readonly PartRef[];
function resolveArg(d: ArgDef, v: unknown, args: Record<string, any>, look: ModelView): { value: Value } | Refusal {
  const bad = (say: string, code: Refusal['refused'] = 'bad-argument') => no(code, `${d.name} ${say}`);
  const from = (r: { ok: true; value: any } | { ok: false; why: 'not-found' | 'ambiguous'; say: string; candidates: any }): { value: Value } | Refusal =>
    r.ok ? { value: r.value } : { refused: r.why, say: r.say, candidates: r.candidates };
  switch (d.type) {
    case 'mm': case 'deg': case 'number': case 'count':
      if (typeof v !== 'number' || !Number.isFinite(v)) return bad('must be a number.');
      if (d.type === 'count' && !Number.isInteger(v)) return bad('must be a whole number.');
      if (v < (d.min ?? -Infinity) || v > (d.max ?? Infinity)) return bad(`must be from ${d.min ?? 'any'} to ${d.max ?? 'any'}.`, 'out-of-range');
      return { value: v };
    case 'choice': return d.choices!.includes(v as string) ? { value: v as string } : bad(`must be one of: ${d.choices!.join(', ')}.`);
    case 'yes-no': return typeof v === 'boolean' ? { value: v } : bad('must be true or false.');
    case 'text': return typeof v === 'string' ? { value: v } : bad('must be text.');
    case 'element': case 'part': return from(where.element(v as Where, look));
    case 'elements': {
      const r = where.elements(v as Where, look);
      return r.ok && !r.value.length ? bad('is empty. Select or name at least one element.') : from(r);
    }
    case 'point': return from(where.point(v as Where, look));
    case 'points': {
      const out: Pt[] = [];
      if (!Array.isArray(v) || isPt(v)) return bad('must be a list of points, such as [[0, 0], [3000, 0]].');
      for (const w of v) { const r = where.point(w, look); if (!r.ok) return from(r); out.push(r.value); }
      return { value: out };
    }
    case 'side': case 'end': {
      const of = args.part ?? args.el;
      if (!of) return bad('needs an element to refer to.');
      return from(d.type === 'side' ? where.side(v as WhichSide, of, look) : where.end(v as WhichEnd, of, look));
    }
    case 'layer': case 'material': case 'composite': case 'story': {
      const r = [...look.store.project.records.values()].find(x => x.k === d.type && (x.id === v || ('name' in x && x.name === v)));
      // Notes drawn in a section, on a master layout, or on a saved 3D/iso view use that record as their story.
      if (!r && d.type === 'story' && (look.modules.get(look.store.element(String(v))?.k ?? '')?.offers.includes('looks') || ['master', 'view'].includes(look.store.get(String(v))?.k ?? ''))) return { value: v as Id };
      return r ? { value: r.id } : no('not-found', `There is no ${d.type} ${JSON.stringify(v)}.`);
    }
    case 'settings': return v && typeof v === 'object' && !Array.isArray(v) ? { value: v as Json } : bad('must be a list of names and values.');
    default: return { value: v as Json };
  }
}

/** Names become ids, points and sides, or a refusal says which argument is wrong. */
function resolveArgs(spec: CommandSpec, given: { readonly [k: string]: ArgValue }, look: ModelView): { readonly args: ResolvedArgs } | Refusal {
  const args: Record<string, any> = {};
  const extra = Object.keys(given).find(k => given[k] !== undefined && !spec.args.some(d => d.name === k));
  if (extra) return no('bad-argument', `${spec.name} has no argument "${extra}". It takes: ${spec.args.map(d => d.name + (d.optional ? '?' : '')).join(', ') || 'nothing'}.`);
  for (const d of spec.args) {
    const v = given[d.name];
    if (v === undefined && !d.optional) return no('bad-argument', `${spec.name} needs "${d.name}".`);
    if (v === undefined) continue;
    if (v === null && (d.optional || d.type === 'object')) { args[d.name] = null; continue; }
    const r = resolveArg(d, v, args, look);
    if ('refused' in r) return r;
    args[d.name] = r.value;
  }
  if (spec.scope !== 'model') return { args };
  // Only an AI sends these: a side or an end by meaning inside the settings, {"toward": "Bath"} or {"near": "axis 3"}.
  const by: PartRef | undefined = args.host ?? [args.el, args.part, args.els].flat().find(Boolean);
  for (const [k, v] of Object.entries((args.set ?? {}) as Record<string, any>)) {
    if (!by || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const type = ['toward', 'away'].some(w => w in v) ? 'side' : ['near', 'far'].some(w => w in v) ? 'end' : null;
    if (!type) continue;
    const r = resolveArg({ name: k, type }, v, { el: by }, look);
    if ('refused' in r) return r;
    args.set = { ...args.set, [k]: r.value };
  }
  const way = args.outside && typeof args.outside === 'object' && (['toward', 'away'] as const).find(w => w in args.outside && !isPt(args.outside[w]));
  if (way) {
    const r = resolveArg({ name: 'outside', type: 'point' }, args.outside[way], args, look);
    if ('refused' in r) return r;
    args.outside = { [way]: r.value };
  }
  // The elements that would change: right shape, open layer, module present.
  const refs: PartRef[] = [args.els, args.el, args.part].flat().filter(Boolean);
  for (const id of new Set(refs.map(r => r.el))) {
    const el = look.store.element(id)!, layer = layerOf(el, look.store, look.modules);
    if (layer?.locked) return no('locked', `${nameOf(el)} is on the locked layer ${layer.name}. Unlock the layer first.`);
    if (!look.modules.has(el.k) && spec.name !== 'edit.delete') return no('module-off', `The tool for ${nameOf(el)} (${el.k}) isn't available, so it can only be selected or deleted.`);
    if (spec.on && !spec.on.includes(el.shape.base)) return no('not-for-this-element', `${human(spec.name)} doesn't work on ${nameOf(el)}. It works on ${spec.on.map(b => SHAPES[b]).join(' and ')}.`);
  }
  return { args };
}

const leaf = (v: unknown) => !v || typeof v !== 'object' || (Array.isArray(v) && v.every(x => typeof x !== 'object' || x === null));
/** Old and new value of every field that differs, with paths such as "pts.1" or "height". */
function diff(a: any, b: any, path = ''): [string, Json, Json][] {
  if (same(a, b)) return [];
  if (leaf(a) && leaf(b)) return [[path, a ?? null, b ?? null]];
  return [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].flatMap(k => diff(a?.[k], b?.[k], path === '' && (k === 'shape' || k === 'set') ? '' : path ? `${path}.${k}` : k));
}
function brief(el: ElementRecord, store: Store): ElementBrief {
  const s = el.shape, type = el.type && store.get(el.type);
  const size = s.base === 'path' ? `${show(lengthOf(s))} long` : s.base === 'area' ? `${s.outline.pts.length} corners` : s.base === 'hole' ? `in ${s.host}` : `at ${show(s.at[0])}, ${show(s.at[1])}`;
  return { id: el.id, kind: el.k, label: nameOf(el), short: [size, type && 'name' in type && type.name].filter(Boolean).join(', ') };
}
const key = (i: Issue) => `${i.code} ${i.els.join(' ')}`;
const without = (a: readonly Issue[], b: readonly Issue[]) => { const k = new Set(b.map(key)); return a.filter(i => !k.has(key(i))); };

/**
 * extra: more commands, for example the file commands of app.ts; one with a known name replaces it.
 * setStyle: how view.open and view.style change the drawing style, which isn't part of the session.
 */
export function createCommands(store: Store, derive: DeriveApi, host: ModuleHost, session: () => SessionApi | null, extra: readonly CommandSpec[] = [], setStyle: (id: Id) => void = () => {}): CommandApi {
  const specs = new Map<string, CommandSpec>();
  const base = createLook(store, derive, host);
  const changedAt = new Map<Id, number>();
  store.onCommit(c => { for (const id of c.changes.keys()) changedAt.set(id, c.rev); });

  /** The one way a command is worked out: always on a draft. Preview shows it, run copies it over. */
  function exec(calls: readonly CommandCall[], earlier?: readonly Id[]): Done {
    const draft = store.draft(), own = derive.onDraft(draft), look = createLook(draft, own, host), changes: Changes = new Map();
    const done = (fail: Failed | null): Done => ({ draft, derive: own, changes, fail });
    const take = (c: StoreCommit) => {
      for (const [id, x] of c.changes) {
        const was = changes.get(id), followed = c.followed.has(id);
        changes.set(id, { before: was ? was.before : x.before, after: x.after, followed: was ? was.followed && followed : followed });
      }
    };
    for (const [call, { cmd, args }] of calls.entries()) {
      const spec = specs.get(cmd);
      if (!spec) return done({ call, ...no('unknown-command', `There is no command ${cmd}.`) });
      if (spec.scope !== 'model' || !spec.run) return done({ call, ...no('bad-argument', `${cmd} doesn't change the drawing, so it can't be combined with other commands. Send it on its own.`) });
      try {
        const r = resolveArgs(spec, args, look);
        if ('refused' in r) return done({ call, ...r });
        const tx = draft.begin(human(cmd), 'user'), refused = spec.run(tx, r.args, look);
        if (refused) return done({ call, ...refused });
        take(draft.commit(tx) as StoreCommit);
      } catch (e) {
        return done({ call, ...no('failed', `${human(cmd)} failed: ${e instanceof Error ? e.message : e}. Nothing was changed.`) });
      }
    }
    // Floors that follow walls, and the like. Bounded loop handles cascades without hanging on cycles.
    let pending: Changes = new Map(changes);
    for (let pass = 0; pass < 4 && pending.size; pass++) {
      if (![...pending.values()].some(c => [c.before, c.after].some(r => r && (isElement(r) || r.k === 'composite' || r.k === 'defaults' || r.k === 'story')))) break;
      const tx = draft.begin('follow', 'user');
      for (const m of host.modules.values()) if (m.follow) {
        try { m.follow(tx, look, pending); } catch (e) { console.error(e); }
      }
      const c = draft.commit(tx) as StoreCommit;
      if (!c.changes.size) break;
      take(c);
      const next: Changes = new Map();
      for (const [id, x] of c.changes) {
        next.set(id, { before: x.before, after: x.after, followed: c.followed.has(id) });
      }
      pending = next;
    }
    if (earlier) {
      const made = [...changes].flatMap(([id, c]) => !c.before && !c.followed && isElement(c.after) && c.after.shape.base !== 'hole' ? [id] : []), old = earlier.filter(id => draft.get(id));
      const tx = draft.begin('group', 'user'), group = old.map(id => around(draft, id)[0]).find(Boolean);
      if (group) for (const id of made) tx.patch(id, { group });
      else if (made.length) make(tx, draft, [...old, ...made]);
      take(draft.commit(tx) as StoreCommit);
    }
    const groupIn = (r?: AnyRecord) => (r as ElementRecord | undefined)?.group;
    if ([...changes.values()].some(c => groupIn(c.before) !== groupIn(c.after))) {
      const tx = draft.begin('group', 'user');
      tx.following(() => tidy(tx, draft));
      take(draft.commit(tx) as StoreCommit);
    }
    // New elements get the next free number of their kind.
    const fresh = [...changes.values()].flatMap(c => !c.before && isElement(c.after) && !c.after.label && host.modules.get(c.after.k)?.labelPrefix ? [c.after] : []);
    if (fresh.length) {
      const last = new Map<string, number>(), tx = draft.begin('label', 'user');
      for (const e of elementsOf(draft)) { const m = /^(.*?)-?(\d+)$/.exec(e.label ?? ''); if (m) last.set(m[1]!, Math.max(last.get(m[1]!) ?? 0, Number(m[2]))); }
      for (const e of fresh) {
        const p = host.modules.get(e.k)!.labelPrefix.replace(/-$/, ''), n = (last.get(p) ?? 0) + 1;
        last.set(p, n);
        tx.patch(e.id, { label: `${p}-${String(n).padStart(3, '0')}` });
      }
      take(draft.commit(tx) as StoreCommit);
    }
    // What is named by its type gets another name with another size, unless I named it myself.
    const resized = new Map([...changes].flatMap(([id, c]) => c.before && isElement(c.before) && isElement(c.after) && c.after.label && c.after.label === c.before.label && c.after.set !== c.before.set
      && host.modules.get(c.after.k)?.typeMark && /^\d+$/.test(c.after.label.slice(host.modules.get(c.after.k)!.labelPrefix.length)) ? [[id, c.after] as const] : []));
    if (resized.size) {
      const tx = draft.begin('label', 'user');
      for (const [id, e] of [...resized]) {
        const others = elementsOf(draft).flatMap(o => (o.k === e.k && !resized.has(o.id) ? [tx.element(o.id)!] : [])), next = host.modules.get(e.k)!.typeMark!(draft, e.set ?? {}, others);
        resized.delete(id);
        if (next !== e.label && others.some(o => o.label === next || o.label === e.label)) tx.patch(id, { label: next });
      }
      take(draft.commit(tx) as StoreCommit);
    }
    return done(null);
  }

  function report(d: Done, rev: number, dry: boolean): RunResult {
    if (d.fail) return { ok: false, rev, ...d.fail };
    const created: ElementBrief[] = [], changed: ChangeBrief[] = [], followed: ChangeBrief[] = [], removed: Id[] = [];
    for (const [id, c] of d.changes) {
      if (!c.after) { if (c.before) removed.push(id); }
      else if (!c.before) { if (isElement(c.after)) created.push(brief(c.after, d.draft)); else changed.push({ id, fields: [] }); }
      else { const fields = diff(c.before, c.after); if (fields.length) (c.followed ? followed : changed).push({ id, fields }); }
    }
    const before = derive.issues(), after = d.derive.issues();
    const nothing = !created.length && !changed.length && !followed.length && !removed.length;
    // What sits in two hosts goes with either one. That is said, so it never just vanishes.
    const lost = [...d.changes.values()].flatMap(c => {
      const e = !c.after && c.before && isElement(c.before) ? c.before : null;
      return e?.shape.base === 'hole' && e.shape.also && [e.shape.host, e.shape.also].some(h => removed.includes(h)) ? [nameOf(e)] : [];
    });
    return { ok: true, rev, dry, created, changed, followed, removed, newIssues: without(after, before), solved: without(before, after), ...(nothing && { note: 'Nothing changed: everything already was like this.' }), ...(lost.length && { note: `${lost.join(' and ')} needs both its walls, so it was deleted with the one that went. Undo brings both back.` }) };
  }

  const run = (calls: readonly CommandCall[], options: RunOptions): RunResult => {
    if (!calls.length) return { ok: false, rev: store.rev, call: 0, ...no('bad-argument', 'There is no command to run.') };
    const d = exec(calls, options.group);
    if (!d.fail && options.basedOn !== undefined) {
      const late = [...d.changes.keys()].filter(id => (changedAt.get(id) ?? 0) > options.basedOn!);
      if (late.length) return { ok: false, rev: store.rev, call: 0, ...no('changed-meanwhile', `${late.join(', ')} changed since you last read the drawing. Read it again, then retry.`) };
    }
    const answer = report(d, store.rev, !!options.dry);
    if (!answer.ok || options.dry) return answer;
    const tx = store.begin(options.title ?? human(calls[0]!.cmd), options.by);
    // Ids used on the draft count as used here too.
    for (let i = d.draft.project.header.next - store.project.header.next; i > 0; i--) tx.newId('#');
    for (const [id, c] of d.changes) {
      const write = () => { if (c.after) tx.put(c.after as any); else if (c.before) tx.remove(id); };
      if (c.followed) tx.following(write); else write();
    }
    return { ...answer, rev: store.commit(tx).rev };
  };

  const api: CommandApi = {
    specs, run,
    preview(calls) { const d = exec(calls); return { result: report(d, store.rev, true), derive: d.derive }; },
    async send(calls, options) {
      const [first] = calls, spec = first && specs.get(first.cmd);
      if (!spec || spec.scope === 'model') return run(calls, options);
      const fail = (r: Refusal): RunResult => ({ ok: false, rev: store.rev, call: 0, ...r });
      if (calls.length > 1) return fail(no('bad-argument', `${spec.name} must be sent on its own.`));
      if (options.by === 'ai' && spec.ai === 'no') return fail(no('only-by-user', `Only the user can start ${spec.name}.`));
      const app = session();
      if (!app || !spec.runSession) return fail(no('failed', `${spec.name} needs an open window.`));
      const r = resolveArgs(spec, first.args, base);
      if ('refused' in r) return fail(r);
      const refused = await spec.runSession(r.args, app);
      return refused ? fail(refused) : { ok: true, rev: store.rev, dry: false, created: [], changed: [], followed: [], removed: [], newIssues: [], solved: [] };
    },
  };
  for (const c of [...sharedCommands({ look: base, run, setStyle }), ...heightCommands, ...[...host.modules.values()].flatMap(m => m.commands), ...extra]) specs.set(c.name, c);
  return api;
}
