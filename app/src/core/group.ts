/** Groups: elements that act as one thing. A group can lie in another one. */
import type { AnyRecord, ElementRecord, GroupRecord, Id, Refusal, Store, Tx } from '../contracts';
import { isElement } from './store';

type Get = Pick<Store, 'get'>;
type Held = { readonly group?: Id } | undefined;

const groupAt = (s: Get, id: Id | undefined) => { const r = id ? s.get(id) : undefined; return r?.k === 'group' ? r as GroupRecord : undefined; };
/** Every group around an element, from the inside out. */
export function around(s: Get, id: Id): Id[] {
  const out: Id[] = [];
  for (let g = groupAt(s, (s.get(id) as Held)?.group); g && !out.includes(g.id); g = groupAt(s, g.group)) out.push(g.id);
  return out;
}
export const outer = (s: Get, id: Id): Id | undefined => around(s, id).at(-1);
const list = (s: Store): AnyRecord[] => [...s.project.records.values()];
/** All elements for which this is true of the groups around them. */
export const inGroups = (s: Store, fits: (groups: readonly Id[]) => boolean): ElementRecord[] => list(s).filter(isElement).filter(e => fits(around(s, e.id)));

/** These elements, with everything that is in a group with one of them. */
export function whole(s: Store, ids: readonly Id[]): readonly Id[] {
  const tops = new Set(ids.map(id => outer(s, id)));
  tops.delete(undefined);
  return tops.size ? [...new Set([...ids, ...inGroups(s, g => tops.has(g.at(-1))).map(e => e.id)])] : ids;
}

/** What a new group would hold: single elements, and groups of which every member is named. An opening goes with what it sits in. */
export function units(s: Store, ids: readonly Id[]): Id[] {
  const named = new Set(ids), partly = new Set(list(s).filter(isElement).flatMap(e => named.has(e.id) ? [] : around(s, e.id)));
  return [...new Set(ids.filter(id => s.element(id)?.shape.base !== 'hole').map(id => around(s, id).filter(g => !partly.has(g)).at(-1) ?? id))];
}
export function make(tx: Tx, s: Store, ids: readonly Id[]): Refusal | void {
  const all = units(s, ids), [up, ...more] = new Set(all.map(id => (s.get(id) as Held)?.group));
  if (all.length < 2) return { refused: 'bad-argument', say: all[0] && s.element(all[0]) ? 'A group needs at least two elements. Openings already belong to what they sit in.' : 'This already is one group.' };
  const id = tx.newId('gr');
  // Members of one group that are grouped again stay inside it.
  tx.add({ k: 'group', id, ...(up && !more.length && { group: up }) });
  for (const x of all) tx.patch(x, { group: id });
}
/** Lets go of the outermost groups only. */
export function release(tx: Tx, s: Store, ids: readonly Id[]): Refusal | void {
  const tops = new Set(ids.flatMap(id => outer(s, id) ?? []));
  if (!tops.size) return { refused: 'bad-argument', say: 'Nothing here is in a group.' };
  for (const r of list(s)) if (tops.has((r as Held)?.group ?? '')) tx.patch(r.id, { group: null } as object);
  tops.forEach(id => tx.remove(id));
}

/** The same groups again, for one set of copies. */
export function copier(tx: Tx): (group: Id | undefined) => Id | undefined {
  const made = new Map<Id, Id>();
  return function copy(group) {
    const g = groupAt(tx, group);
    if (!g || made.has(g.id)) return g && made.get(g.id);
    const id = tx.newId('gr');
    made.set(g.id, id);
    const up = copy(g.group);
    tx.add({ k: 'group', id, ...(up && { group: up }) });
    return id;
  };
}

/** A group with fewer than two members is gone; what is left moves to the group around it. */
export function tidy(tx: Tx, s: Store): void {
  const groups = list(s).filter(r => r.k === 'group');
  for (let again = true; again;) {
    again = false;
    const held = new Map<Id, Id[]>();
    for (const { id } of list(s)) { const g = (tx.get(id) as Held)?.group; if (g) held.set(g, [...(held.get(g) ?? []), id]); }
    for (const { id } of groups) {
      const g = groupAt(tx, id), own = held.get(id) ?? [];
      if (!g || own.length > 1) continue;
      for (const x of own) tx.patch(x, { group: groupAt(tx, g.group)?.id ?? null } as object);
      tx.remove(id);
      again = true;
      break;
    }
  }
}
