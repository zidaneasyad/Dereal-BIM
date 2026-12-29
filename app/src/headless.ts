import type { ModuleSpec, OpenHeadless } from './contracts';
import { createAiTools } from './ai/tools';
import { createCommands } from './core/command/run';
import { createDerive } from './core/derive';
import { findModules } from './core/module/find';
import { createHost } from './core/module/host';
import { createStore } from './core/store';
import { format } from './file/format';
import { emptyProject } from './library/start';

export const allModules = (): readonly ModuleSpec[] => findModules();

export const openHeadless: OpenHeadless = (text, modules = allModules()) => {
  const host = createHost(modules);
  let project = emptyProject('Untitled'), notes: readonly import('./contracts').Issue[] = [];
  if (text !== null) {
    const r = format.read(text, host.modules);
    if (!r.ok) return { ok: false, reason: r.reason };
    project = r.project;
    notes = r.notes;
  }
  const store = createStore(project, k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const ai = createAiTools({ store, derive, host, commands });
  return {
    ok: true,
    notes,
    model: { store, derive, commands, ai, host, toText: () => format.write(store.project) },
  };
};
