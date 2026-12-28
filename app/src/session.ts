import { signal } from '@preact/signals';
import type { Id, OpenResult, SessionApi, Settings, SettingsApi, Stage, SyncApi, ToolInput, ViewState } from './contracts';

/** Where I was: what filled the canvas and how I looked at it. note: what the screen wants back with it. */
export interface Place { readonly stage: Stage; readonly view: ViewState; readonly note: Settings }
export interface Session extends SessionApi {
  /** Remembers this place. Called just before a jump, never for panning or zooming. */
  mark(note: Settings): void;
  /** Goes to the previous place. Null when there is none. */
  back(): Place | null;
}

const KEEP = 40;

export function createSession(settings: SettingsApi, files: SyncApi, open: (path: string) => Promise<OpenResult>): Session {
  const selection = signal<readonly Id[]>([]);
  const view = signal<ViewState>({
    name: 'plan', centre: [0, 0], mmPerPixel: 13, story: '', scale: 50,
    turn3d: { around: 238, up: 32 }, turnIso: { around: 225, up: 35.264 },
  });
  const stage = signal<Stage>({ at: 'model' });
  const snapOn = signal(true);
  const picked = signal<ToolInput['settings'] | null>(null);
  const past: Place[] = [];

  return {
    selection, view, stage, snapOn, picked, settings, files, open,
    select(ids, how) {
      const old = selection.value;
      const next = how === 'replace' ? ids
        : how === 'add' ? [...old, ...ids.filter((i) => !old.includes(i))]
        : [...old.filter((i) => !ids.includes(i)), ...ids.filter((i) => !old.includes(i))];
      if (next.length !== old.length || next.some((id, i) => id !== old[i])) selection.value = [...next];
    },
    setView(v) { view.value = { ...view.value, ...v }; },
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
