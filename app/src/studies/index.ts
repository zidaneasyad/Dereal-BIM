/** Auto-discovered, lazy-loaded studies (schedules). Zero cost while no schedule is open. */
import type { ModelView, Settings, StudyResult, StudySpec } from '../contracts';

export interface StudyMeta {
  readonly id: string;
  readonly name: string;
}

const NAMES: Readonly<Record<string, string>> = {
  'door-schedule': 'Door schedule',
  'window-schedule': 'Window schedule',
  'room-schedule': 'Room schedule',
};

const loaders = import.meta.glob<{ readonly default: StudySpec }>('./*/index.ts');
const loaded = new Map<string, StudySpec>();

const idFromPath = (p: string) => p.split('/')[1] ?? p;

export const STUDY_LIST: readonly StudyMeta[] = Object.keys(loaders)
  .map(idFromPath)
  .sort((a, b) => {
    const order = ['door-schedule', 'window-schedule', 'room-schedule'];
    return (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)) || a.localeCompare(b);
  })
  .map(id => ({ id, name: NAMES[id] ?? id }));

export function getStudySync(id: string): StudySpec | null {
  return loaded.get(id) ?? null;
}

export async function loadStudy(id: string): Promise<StudySpec | null> {
  const hit = loaded.get(id);
  if (hit) return hit;
  const path = `./${id}/index.ts`, fn = loaders[path];
  if (!fn) return null;
  const mod = await fn();
  loaded.set(id, mod.default);
  return mod.default;
}

export async function runStudy(id: string, look: ModelView, set: Settings = {}): Promise<StudyResult | null> {
  const spec = await loadStudy(id);
  return spec ? spec.run(look, set) : null;
}
