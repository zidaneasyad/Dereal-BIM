/** The whole model without a window: for tests, and for work on a file. */
import { createAiTools } from './ai/tools';
import type { Headless, Issue, ModuleAbout, ModuleSpec, OpenHeadless } from './contracts';
import { createCommands } from './core/command/run';
import { createDerive } from './core/derive';
import { findModules } from './core/module/find';
import { createHost } from './core/module/host';
import { createStore } from './core/store';
import { format } from './file/format';
import { emptyProject } from './library/start';

export const openHeadless = (text: string | null, modules: readonly ModuleSpec[] = findModules(), abouts?: ReadonlyMap<string, ModuleAbout>): ReturnType<OpenHeadless> => {
  const host = createHost(modules);
  let project = emptyProject('Untitled'), notes: readonly Issue[] = [];
  if (text !== null) {
    const r = format.read(text, host.modules);
    if (!r.ok) return { ok: false, reason: r.reason };
    ({ project, notes } = r);
  }
  const store = createStore(project, (k) => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const model: Headless = { store, derive, commands, host, ai: createAiTools({ store, derive, host, commands, ...(abouts && { abouts }) }), toText: () => format.write(store.project) };
  return { ok: true, notes, model };
};
