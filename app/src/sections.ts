/** Sections, elevations and isometrics as flat drawings on the screen. The part that works them out is fetched when the first one is opened. */
import { signal } from '@preact/signals';
import type { DeriveApi, ModuleHost, SessionApi, Store, ViewRecord, Watchable, Within } from './contracts';
import type { Picture } from './core/section';

export interface Sections {
  /** Fetches the part; for an isometric also the one that takes away what is hidden. False when that didn't work. */
  load(isometric?: boolean): Promise<boolean>;
  readonly ready: Watchable<boolean>;
  /** The picture on screen, up to date. Null in every other view, or until the part is there. */
  now(): Picture | null;
  /** What the mouse can point at while a section is on screen, also before its picture is there. */
  within(): Within | null;
}
export function createSections(store: Store, derive: DeriveApi, host: ModuleHost, session: SessionApi): Sections {
  let part: typeof import('./core/section') | null = null, loading: Promise<boolean> | null = null;
  let doc: typeof import('./sheet/hidden-doc') | null = null;
  const ready = signal(false);
  const loadPart = () => loading ??= import('./core/section').then(p => { part = p; return ready.value = true; }, e => { loading = null; console.error(e); return false; });
  const shown = () => { const v = session.view.value; return v.name === 'section' && session.stage.value.at === 'model' ? v.section ?? null : null; };
  const load = async (isometric?: boolean) => {
    if (isometric) try { doc ??= await import('./sheet/hidden-doc'); } catch (e) { console.error(e); return false; }
    return loadPart();
  };
  const now = () => {
    const id = shown(), v = id ? store.get(id) : undefined;
    if (v?.k === 'view') { if (doc) return doc.documentPicture({ store, derive, host }, v as ViewRecord); load(true); return null; }
    if (id && !part) load();
    return id && part ? part.pictureOf(store, derive, host, id, { showGrid: session.view.value.showGrid !== false }) : null;
  };
  return {
    load, ready, now,
    within() {
      const id = shown(), p = now();
      return id ? p ? { id, points: p.points, lines: p.lines, pointIds: p.pointIds, lineIds: p.lineIds, boxOf: p.boxOf, at: p.at } : { id, points: [], lines: [], at: () => null } : null;
    },
  };
}
