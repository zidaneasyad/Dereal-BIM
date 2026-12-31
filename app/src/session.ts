import { batch, signal } from '@preact/signals';
import type { Id, OpenResult, SessionApi, Settings, SettingsApi, Stage, Store, SyncApi, ToolInput, ViewState } from './contracts';
import { outer, whole } from './core/group';

/** Where I was: what filled the canvas and how I looked at it. note: what the screen wants back with it. */
export interface Place { readonly stage: Stage; readonly view: ViewState; readonly note: Settings }
export interface Session extends SessionApi {
  /** Remembers this place. Called just before a jump, never for panning or zooming. */
  mark(note: Settings): void;
  /** Another member of the selected group was clicked. */
  point(id: Id): void;
  /** After elements or groups changed: drops what is gone and brings in new members. */
  refresh(): void;
  /** Goes to the previous place. Null when there is none. */
  back(): Place | null;
}

const KEEP = 40;

export function createSession(settings: SettingsApi, files: SyncApi, open: (path: string) => Promise<OpenResult>, store?: Store): Session {
  const selection = signal<readonly Id[]>([]);
  const view = signal<ViewState>({
    name: 'plan', centre: [0, 0], mmPerPixel: 13, story: '', scale: 50,
    turn3d: { around: 238, up: 32 }, turnIso: { around: 225, up: 35.264 },
  });
  const stage = signal<Stage>({ at: 'model' });
  const snapOn = signal(true);
  const picked = signal<ToolInput['settings'] | null>(null);
  const suspended = signal(false);
  /** Where each view of the model was left: plan, 3D and isometric keep their own camera. */
  const cameras: Partial<Record<string, Pick<ViewState, 'centre' | 'mmPerPixel'> & { centreZ?: number | undefined }>> = {};
  const past: Place[] = [];
  /** What I clicked or boxed myself, without the members that came along, and the last single click. */
  let named: readonly Id[] = [], last: Id | undefined;
  const topOf = (id: Id | undefined) => (store && id ? outer(store, id) : undefined);
  const grow = (ids: readonly Id[]) => (store && !suspended.value ? whole(store, ids) : ids);
  const put = (next: readonly Id[]) => { const old = selection.value; if (next.length !== old.length || next.some((id, i) => id !== old[i])) selection.value = [...next]; };

  return {
    selection, view, stage, snapOn, picked, suspended, settings, files, open,
    select(own, how) {
      const old = selection.value, ids = grow(own);
      const next = how === 'replace' ? ids
        : how === 'add' ? [...old, ...ids.filter((i) => !old.includes(i))]
        : [...old.filter((i) => !ids.includes(i)), ...ids.filter((i) => !old.includes(i))];
      named = [...named.filter((i) => !ids.includes(i) && next.includes(i)), ...own.filter((i) => next.includes(i))];
      last = own.length === 1 ? own[0] : undefined;
      put(next);
    },
    point(id) {
      const g = topOf(id);
      named = [...named.filter((i) => i !== id && (!g || topOf(i) !== g)), id];
      last = id;
    },
    refresh() {
      const left = selection.value.filter((id) => store?.get(id));
      named = named.filter((id) => left.includes(id));
      if (!named.length) named = left;
      put(grow(left));
    },
    suspendGroups(on) {
      if (on === suspended.value) return;
      const g = topOf(last);
      named = on ? named.filter((i) => i === last || !g || topOf(i) !== g) : selection.value;
      batch(() => { suspended.value = on; put(grow(named)); });
    },
    setView(v) {
      const kept = v.name && v.name !== view.value.name && !v.centre ? cameras[v.name] : undefined, next = { ...view.value, ...kept, ...v } as ViewState;
      view.value = next;
      if (stage.value.at === 'model') cameras[next.name] = { centre: next.centre, centreZ: next.centreZ, mmPerPixel: next.mmPerPixel };
    },
    setStage(s) { stage.value = s; },
    setSnap(on) { snapOn.value = on; },
    setPicked(p) { picked.value = p; },
    mark(note) {
      const last = past.at(-1);
      if (last?.view === view.value && last.stage === stage.value) return;
      past.push({ stage: stage.value, view: view.value, note });
      if (past.length > KEEP) past.shift();
    },
    back() {
      const p = past.pop();
      if (!p) return null;
      stage.value = p.stage;
      view.value = p.view;
      return p;
    },
  };
}
