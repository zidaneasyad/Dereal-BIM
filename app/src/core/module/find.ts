import type { ModuleSpec } from '../../contracts';

/** Every folder under modules/ with an index.ts. There is no list to edit; a file without a proper default export is skipped. */
export function findModules(): readonly ModuleSpec[] {
  const found = import.meta.glob<{ readonly default?: ModuleSpec }>('/src/modules/*/index.ts', { eager: true });
  return Object.entries(found).flatMap(([path, m]) => {
    if (m.default?.kind && m.default.api === 1) return [m.default];
    console.error(`${path} is not a module and is skipped.`);
    return [];
  });
}
