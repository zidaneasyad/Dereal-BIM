import type { ElementRecord, Id, ModuleHost, Store } from '../contracts';
import type { Looks } from '../abilities/looks';
import { resolve } from './resolve';

/** Where this element looks at the building from, also when its layer is hidden. Null for anything else. */
export function looksOf(store: Store, host: ModuleHost, id: Id): Looks | null {
  const el = store.element(id), spec = el && host.modules.get(el.k);
  return el && spec?.offers.includes('looks') ? spec.place(resolve(store, host, el), null as never).offers.looks ?? null : null;
}
/** Every element that looks at the building. */
export const allLooks = (store: Store, host: ModuleHost): readonly { readonly id: Id; readonly looks: Looks }[] =>
  [...store.project.records.values()].flatMap(r => { const looks = 'shape' in r ? looksOf(store, host, (r as ElementRecord).id) : null; return looks ? [{ id: r.id, looks }] : []; });
