import type { ModuleSpec, OpenHeadless } from './contracts';
import { createAiTools, type AiCore } from './ai/tools';
import { createSemanticWhere } from './ai/where';
import { modelBox } from './core/command/list';
import { createCommands, createLook } from './core/command/run';
import { createDerive } from './core/derive';
import { band } from './core/geo/band';
import { centroid, region } from './core/geo/region';
import { inGroups } from './core/group';
import { findModules } from './core/module/find';
import { createHost } from './core/module/host';
import { resolve } from './core/resolve';
import { createStore } from './core/store';
import { setWhere } from './core/where';
import { format } from './file/format';
import { emptyProject, styles } from './library/start';

const semanticWhere = createSemanticWhere({ band, region, centroid, inGroups });
setWhere(semanticWhere);

export const aiCore: AiCore = { createLook, modelBox, band, region, centroid, inGroups, resolve, setWhere, where: semanticWhere, defaultStyle: styles[0]! };
export const allModules = (): readonly ModuleSpec[] => findModules();

export const openHeadless = (text: string | null, modules: readonly ModuleSpec[] = allModules(), opts?: { readonly singleShot?: boolean }): ReturnType<OpenHeadless> => {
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
  const ai = createAiTools({ store, derive, host, commands, core: aiCore, singleShot: opts?.singleShot });
  return {
    ok: true,
    notes,
    model: { store, derive, commands, ai, host, toText: () => format.write(store.project) },
  };
};
