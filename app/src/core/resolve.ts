import type { DefaultsRecord, EdgeChange, ElementRecord, Json, LayerRecord, ModuleHost, ModuleSpec, PartRef, ResolvedElement, Settings, Store } from '../contracts';

const noLinks: { readonly [name: string]: PartRef } = {}, noEdges: { readonly [part: string]: EdgeChange } = {};

/** What the module itself starts with. A setting per end or per side may give one value for both. */
const starting = new WeakMap<ModuleSpec, Settings>();
export function initial(spec: ModuleSpec): Settings {
  let set = starting.get(spec);
  if (!set) starting.set(spec, set = Object.fromEntries(spec.settings.map(d => [d.key, d.per && !Array.isArray(d.initial) ? [d.initial, d.initial] as Json : d.initial])));
  return set;
}
/** The project's own copy of the defaults of this kind: always "d-<kind>". */
export function defaultsOf(store: Store, kind: string): DefaultsRecord | undefined {
  const r = store.get(`d-${kind}`);
  return r?.k === 'defaults' ? r as DefaultsRecord : undefined;
}
export const layerOf = (store: Store, host: ModuleHost, el: ElementRecord): LayerRecord | undefined => {
  const r = store.get(el.layer ?? host.modules.get(el.k)?.defaultLayer ?? '');
  return r?.k === 'layer' ? r as LayerRecord : undefined;
};

/** Element settings on top of the project defaults on top of the module's own. */
export function resolve(store: Store, host: ModuleHost, el: ElementRecord): ResolvedElement {
  const spec = host.modules.get(el.k), defaults = defaultsOf(store, el.k), type = el.type ?? defaults?.type ?? spec?.typeFrom?.first;
  return {
    id: el.id, kind: el.k, shape: el.shape, ...(type && { type }), ...(el.label && { label: el.label }), links: el.links ?? noLinks, edges: el.edges ?? noEdges,
    set: { ...(spec && initial(spec)), ...defaults?.set, ...el.set },
  };
}
