import { batch, computed, effect, signal, Signal, type ReadonlySignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { App } from '../app-types';
import type { AnyRecord, ArgValue, CommandCall, DataRecord, Deg, ElementRecord, Grip, Id, LayerComboRecord, LayerRecord, MasterRecord, Mm, PublisherRecord, RunResult, SettingKey, SettingKeys, SheetRecord, StoryRecord, TransferPart, ViewRecord, ViewState, Watchable } from '../contracts';
import { outer } from '../core/group';
import { allLooks } from '../core/looks';
import { sum } from '../core/num';
import { units } from '../core/units';
import { masterHooks } from '../draw/hooks';
import { tint, wear } from '../themes/now';
import { moves } from './motion';
import type { Session } from '../session';

/** Set once by start(), before the first render. */
export let app: App;
export let session: Session;

// ───────────── what the interface itself remembers

export interface Menu {
  readonly id: string;
  readonly by: Element;
  /** down, up: from a dock. field: under a field of the panel. side: beside the panel. */
  readonly place: 'down' | 'up' | 'field' | 'side';
  readonly width?: number;
  readonly body: () => ComponentChildren;
  /** The list takes the arrow keys and letters. Not while a tool is running behind it. */
  readonly keys: boolean;
}
export const menu = signal<Menu | null>(null);
export const gear = signal(false);
/** Pipette and syringe: shared state for the dock buttons, Alt/Ctrl+Alt shortcuts, right-click menu, and live chip. */
export const transferMode = signal<'pick' | 'apply' | null>(null);
export const altMode = signal<'pick' | 'apply' | null>(null);
export const transferParts = signal<readonly TransferPart[]>(['size', 'material', 'look', 'layer']);
export const transferHover = signal<Id | null>(null);
export const lastTransferMode = signal<'pick' | 'apply'>('pick');
export const activeTransfer = computed<'pick' | 'apply' | null>(() => {
  if (onSheet.value) return null;
  if (altMode.value) return altMode.value;
  return transferMode.value;
});
/** The cut of the 3D view goes with the pointer until the next click. */
export const cutting = signal(false);
/** The selected cut of the 3D view. */
export const cutChosen = signal<number | null>(null);
/** The page of the library that is open, after the pages that led to it. It shares the seat of the settings, so everything that closes those closes it. */
/** pick:<kind> shows its types and parts by picture. */
export type Page = 'composites' | 'materials' | 'import' | `pick:${string}` | `scheme:${string}` | Id;
export const pages = signal<readonly Page[]>([]);
export const inLibrary = computed(() => gear.value && pages.value.length > 0);
export const openLibrary = (page: Page) => batch(() => { menu.value = null; pages.value = [page]; gear.value = true; });
/** Leaves the seat to the settings. */
export const closeLibrary = () => { pages.value = []; };
effect(() => { if (!gear.value) pages.value = []; });
/** The one line that says why something didn't happen. */
export const say = signal('');
export const size = signal<readonly [w: number, h: number]>([innerWidth, innerHeight]);
/** Where a selected element was clicked a second time, and the action that runs from there. tool: its id. */
export const palette = signal<{ readonly grip: Grip; readonly now: string; readonly tool: string } | null>(null);
/** First corner of a box selection. */
export const boxFrom = signal<readonly [number, number] | null>(null);
/** The saved view that was opened last and is still on screen. */
export const openView = signal<Id | null>(null);
/** The sheet we jumped from when editing a placed view, for the "Back to A-101" button. */
export const fromSheet = signal<Id | null>(null);
/** Frame key to select (and briefly glow) as soon as its sheet opens. */
export const pendingFrame = signal<string | null>(null);
/** One-click next likely action shown quietly in the status bar after certain edits. */
export const nextAct = signal<{ readonly label: string; readonly run: () => void } | null>(null);
let fitStage: (() => void) | null = null;
export const zoomFit = () => fitStage?.();
export const registerFit = (fn: () => void) => { fitStage = fn; };
/** The publisher set currently open in the navigator ('ready' = unsaved default). */
export const activePublisher = signal<Id | 'ready' | null>(null);
/** Whether the Home page is showing. Reloading inside an open project returns to that project. */
const OPEN_KEY = 'bim-studio.open';
export const atHome = signal((() => { try { return !sessionStorage.getItem(OPEN_KEY); } catch { return true; } })());
export function enterDrawing() {
  try { sessionStorage.setItem(OPEN_KEY, '1'); } catch {}
  atHome.value = false;
}
export async function goHome() {
  batch(() => { menu.value = null; palette.value = null; gear.value = false; fromSheet.value = null; nextAct.value = null; say.value = ''; });
  if (!app.isEmpty()) {
    await Promise.all([app.files.saveNow(), app.saveThumb()]);
  }
  try { sessionStorage.removeItem(OPEN_KEY); } catch {}
  atHome.value = true;
}
/** The layer combination applied last. */
const lastCombo = signal<Id | null>(null);

export function toggleMenu(m: Omit<Menu, 'keys'> & { keys?: boolean }) {
  menu.value = menu.value?.id === m.id ? null : { keys: true, ...m };
}

// ───────────── signals from what the app gives

const cache = new WeakMap<object, Signal<any>>();
/** A Watchable as a signal, so that only the readers of a changed value render. */
export function live<T>(w: Watchable<T>): ReadonlySignal<T> {
  if (w instanceof Signal) return w;
  let s = cache.get(w);
  if (!s) {
    cache.set(w, s = signal(w.value));
    w.subscribe((v) => { s!.value = v; });
  }
  return s;
}
export const setting = <K extends SettingKey>(key: K): SettingKeys[K] => live(app.session.settings.watch(key)).value;

/** Goes up with every commit. Reading it makes a part follow the model. */
export const rev = signal(0);
export const undoable = signal(0);
export const redoable = signal(0);
let stepping = false;

export const toolId = computed(() => live(app.tools.state).value.tool);
export const viewName = computed(() => live(session.view).value.name);
export const scale = computed(() => live(session.view).value.scale);
export const storyId = computed(() => live(session.view).value.story);
export const onSheet = computed(() => { const s = live(session.stage).value; return s.at === 'sheet' ? s.sheet : null; });
export const onMaster = computed(() => { const s = live(session.stage).value; return s.at === 'master' ? s.master : null; });
export const onSchedule = computed(() => { const s = live(session.stage).value; return s.at === 'schedule' ? s.study : null; });
export const openSchedule = (study: string) => {
  leave();
  keepPlan();
  batch(() => { activePublisher.value = null; openView.value = null; session.setStage({ at: 'schedule', study }); });
};
export const BUILTIN_MASTER_ID: Id = 'm-default';
const DEFAULT_MASTER: MasterRecord = { k: 'master', id: BUILTIN_MASTER_ID, name: 'Built-in', order: 0, paper: 'A3', margins: { left: 20, right: 10, top: 10, bottom: 10 }, area: [25, 39, 380, 243] };
const masterRecords = records<MasterRecord>('master');
export const masters = computed(() => {
  const list = [...masterRecords.value].sort(byOrder);
  return list.some((m) => m.id === BUILTIN_MASTER_ID) ? list : [DEFAULT_MASTER, ...list];
});
export const openMaster = (id: Id) => {
  leave();
  keepPlan();
  masterHooks.clear?.();
  for (let i = 0; i < 99 && app.tools.state.value.tool; i++) app.tools.key('Escape');
  batch(() => { menu.value = null; palette.value = null; activePublisher.value = null; openView.value = null; session.select([], 'replace'); session.setStage({ at: 'master', master: id }); });
};
/** The section or elevation on screen. */
export const inSection = computed(() => { const v = live(session.view).value; return v.name === 'section' && !onSheet.value ? v.section ?? null : null; });
/** A flat drawing of the model is on screen: the plan, a section or an elevation. */
export const inPlan = computed(() => (viewName.value === 'plan' || viewName.value === 'section' || !!onMaster.value) && !onSheet.value && !onSchedule.value);
export const sections = computed(() => {
  rev.value;
  return allLooks(app.store, app.host).map(({ id, looks }) => {
    const el = app.store.element(id);
    return { id, name: looks.title, kind: (el?.set?.marker === 'elevation' ? 'elevation' : 'section') as 'section' | 'elevation', rawName: String(el?.set?.name ?? '') };
  });
});
export const selected = computed(() => {
  rev.value;
  return live(session.selection).value.flatMap((id) => app.store.element(id) ?? []);
});
/** The one whole group that is selected. Openings in it may be selected too. */
export const group = computed(() => {
  const els = selected.value.filter((e) => e.shape.base !== 'hole'), g = !live(session.suspended).value && els[0] && outer(app.store, els[0].id);
  return g && els.every((e) => outer(app.store, e.id) === g) ? g : null;
});

function records<T extends AnyRecord>(k: string) {
  return computed(() => { rev.value; return [...app.store.project.records.values()].filter((r) => r.k === k) as unknown as T[]; });
}
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
export const layers = records<LayerRecord>('layer');
export const combos = records<LayerComboRecord>('combo');
export const stories = records<StoryRecord>('story');
export const publishers = records<PublisherRecord>('publisher');
const viewRecords = records<ViewRecord>('view'), sheetRecords = records<SheetRecord>('sheet');
export const views = computed(() => [...viewRecords.value].sort(byOrder));
export const sheets = computed(() => [...sheetRecords.value].sort(byOrder));

/** The combination on screen, and whether layers were changed by hand since. Always a named one. */
export const combo = computed(() => {
  const off = layers.value.filter((l) => l.hidden).map((l) => l.id), shut = layers.value.filter((l) => l.locked).map((l) => l.id);
  const same = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every((x) => b.includes(x));
  const fits = (c: LayerComboRecord) => same(c.hidden, off) && same(c.locked, shut);
  const last = combos.value.find((c) => c.id === lastCombo.value);
  const is = last && fits(last) ? last : combos.value.find(fits);
  return { is: is ?? last ?? combos.value[0], changed: !is };
});

// ───────────── doing things

export const has = (cmd: string) => app.commands.specs.has(cmd);
/** The pictures on materials, by what they hold. */
export const pictures = computed(() => { rev.value; return new Map(dataFor('picture').map((r) => [r.name!, String(r.set.data)] as const)); });
/** What was read from files for one kind of element, or the pictures. */
export const dataFor = (what: string) => [...app.store.project.records.values()].filter((r): r is DataRecord => r.k === 'data' && (r as DataRecord).for === what);
export const call = (cmd: string, args: { readonly [arg: string]: ArgValue } = {}): CommandCall => ({ cmd, args });

/** What the AI button shows. The link itself is fetched after a click on it. */
export const aiOpen = signal(false), aiNow = signal({ at: 'off' as 'off' | 'waiting' | 'ask' | 'on' | 'lost', name: '', paired: false, working: false, /** Between two steps. */ calm: false });
/** For the pixel light. part: how much of the sheets is made, null = not known, false = not publishing. */
export const news = signal<{ readonly k: 'save' | 'trouble' | 'ai' } | null>(null), publishing = signal<number | null | false>(false);
/** Model commands finish before this returns, so the screen answers in the same frame. */
export function run(...calls: CommandCall[]): RunResult | null {
  say.value = '';
  nextAct.value = null;
  if (!calls.length) return null;
  const tell = (r: RunResult) => { if (!r.ok) { say.value = r.say; news.value = { k: 'trouble' }; } else if (r.note && r.removed.length) say.value = r.note; return r; };
  if (app.commands.specs.get(calls[0]!.cmd)?.scope === 'model') return tell(app.commands.run(calls, { by: 'user' }));
  app.commands.send(calls, { by: 'user' }).then(tell, (e) => { say.value = String(e?.message ?? e); });
  return null;
}
export function step(back: boolean) {
  stepping = true;
  say.value = '';
  nextAct.value = null;
  try {
    // While placing copies, going back takes the last copy, not what I did before.
    if (back && app.tools.state.value.copyCount) return app.tools.key('Backspace');
    const c = back ? app.store.undo() : app.store.redo();
    if (c) batch(() => { undoable.value = Math.max(0, undoable.value + (back ? -1 : 1)); redoable.value = Math.max(0, redoable.value + (back ? 1 : -1)); });
    else (back ? undoable : redoable).value = 0;
  } finally { stepping = false; }
}
export function applyCombo(id: Id) {
  lastCombo.value = id;
  run(call('layer.combination', { do: 'apply', name: id }));
}
/** The combination and view that belong to this place, for the way back. */
const note = () => ({ combo: combo.value.is?.id ?? null, view: openView.value, style: app.style.value.id });

/** Before a jump: remembers where I am. */
export const leave = () => session.mark(note());
export function goBack() {
  const now = note(), p = session.back();
  if (!p) return;
  batch(() => {
    openView.value = p.note.view as Id | null;
    if (p.note.combo && p.note.combo !== now.combo) applyCombo(p.note.combo as Id);
    toPlanWhenGone();
    if (p.note.style && p.note.style !== now.style && has('view.style')) run(call('view.style', { style: p.note.style }));
  });
}
/** The place in the model before a layout was opened. On a layout the view counts in mm of paper. */
export let modelView: ViewState | null = null;
/** What was on screen before, for the plan. The camera of another view stays with that view. */
const forPlan = (): Partial<ViewState> => { if (!modelView || modelView.name === 'plan') return modelView ?? {}; const { centre: _, centreZ: __, mmPerPixel: ___, ...rest } = modelView; return rest; };
const keepPlan = () => { if (!onSheet.value && !onMaster.value && !onSchedule.value && viewName.value !== 'section') modelView = session.view.value; };
/** The section on screen was deleted: back to the plan. */
function toPlanWhenGone() {
  const v = session.view.value;
  if (v.name === 'section' && !app.store.get(v.section ?? '')) session.setView({ ...forPlan(), name: 'plan', section: undefined });
}
/** Opens a section, an elevation, or an isometric as a flat drawing. The first time its part is fetched before anything changes on screen. */
export async function openSection(id: Id, fit: () => void = () => fitStage?.(), backToSheet: Id | null = null) {
  menu.value = null; palette.value = null;
  const iso = app.store.get(id)?.k === 'view' ? app.store.get(id) as ViewRecord : null;
  for (let i = 0; i < 99 && app.tools.state.value.tool; i++) app.tools.key('Escape');
  if (!await app.sections.load(!!iso)) { say.value = 'Sections could not be loaded. Check the connection and try again.'; return; }
  if (inSection.value !== id) leave();
  keepPlan();
  batch(() => { openView.value = null; activePublisher.value = null; session.setStage({ at: 'model' }); session.setView({ ...(onSheet.value && modelView), name: 'section', section: id, ...(iso && { scale: iso.scale }) }); fromSheet.value = backToSheet; if (iso) openView.value = id; session.select([], 'replace'); });
  fit();
}
export function openSaved(r: ViewRecord | SheetRecord, backToSheet?: Id | null) {
  leave();
  keepPlan();
  for (let i = 0; i < 99 && app.tools.state.value.tool; i++) app.tools.key('Escape');
  batch(() => {
    menu.value = null; palette.value = null; activePublisher.value = null; nextAct.value = null;
    if (r.k === 'view') {
      fromSheet.value = backToSheet ?? null;
      openView.value = r.id; lastCombo.value = r.combo; run(call('view.open', { view: r.id }));
    } else {
      fromSheet.value = null;
      openView.value = null; run(call('sheet.open', { sheet: r.id }));
    }
  });
}
/** Switches from a layout back to the last floor plan, stopping any active tool. */
export function returnToPlan() {
  leave();
  for (let i = 0; i < 99 && app.tools.state.value.tool; i++) app.tools.key('Escape');
  batch(() => {
    menu.value = null; palette.value = null; activePublisher.value = null; openView.value = null; nextAct.value = null; say.value = '';
    if (onSheet.value || onMaster.value || onSchedule.value) session.setStage({ at: 'model' });
    session.setView({ ...forPlan(), name: 'plan', section: undefined });
  });
}

// ───────────── numbers

/** Whole metres say too little: with 0 decimals, metres show 2. */
export const show = (v: Mm) => {
  const u = setting('units.length'), d = setting('units.decimals');
  return units.show(v, u, u === 'm' && !d ? 2 : d);
};
export const parse = (t: string) => units.parse(t, setting('units.length'));
export const showDeg = (v: Deg) => String(Math.round(v * 100) / 100);
export const parseDeg = (t: string) => sum(t.replace('°', ''));

/** "endFinish" becomes "End finish". */
export const human = (t: string) => {
  const s = t.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[-_.]/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const labelOf = (el: ElementRecord) => el.label ?? el.id;

export const isOpen = (dock: string) => setting('workspace.docks')[dock] !== 'closed';
export function fold(dock: string) {
  const s = session.settings;
  s.set('workspace.docks', { ...s.get('workspace.docks'), [dock]: isOpen(dock) ? 'closed' : 'open' });
}

export function start(a: App) {
  app = a;
  session = a.session as Session;
  a.store.onCommit((c) => batch(() => {
    // A corner that was added, rounded or chamfered makes new pieces of what is selected; they belong to the selection too.
    if (/Corner$/.test(palette.value?.tool ?? '')) session.select([...c.changes].flatMap(([id, x]) => (!x.before && a.store.element(id) ? [id] : [])), 'add');
    if (!stepping) {
      undoable.value++; redoable.value = 0;
      const addedLooks = [...c.changes].filter(([, x]) => !x.before && x.after && 'shape' in x.after && a.host.modules.get(x.after.k)?.offers.includes('looks'));
      if (addedLooks.length === 1) {
        const id = addedLooks[0]![0];
        const title = allLooks(a.store, a.host).find((l) => l.id === id)?.looks.title;
        if (title) nextAct.value = { label: `Open ${title}`, run: () => { nextAct.value = null; openSection(id, () => fitStage?.()); } };
      }
    }
    const groupIn = (r?: AnyRecord) => (r as ElementRecord | undefined)?.group;
    if ([...c.changes.values()].some((x) => !x.after || groupIn(x.before) !== groupIn(x.after))) {
      session.refresh();
      if (openView.value && !a.store.get(openView.value)) openView.value = null;
      if (fromSheet.value && !a.store.get(fromSheet.value)) fromSheet.value = null;
      if (activePublisher.value && activePublisher.value !== 'ready' && !a.store.get(activePublisher.value)) activePublisher.value = null;
      if (!a.store.get(session.view.value.story) && stories.value[0]) session.setView({ story: stories.value[0].id });
    }
    toPlanWhenGone();
    rev.value++;
  }));
  effect(() => {
    tint(setting('accent'));
    document.documentElement.dataset.waves = setting('motion.waves');
  });
  effect(() => {
    void wear(setting('theme'));
  });
  effect(() => {
    document.documentElement.dataset.size = setting('workspace.size');
    document.documentElement.classList.toggle('mv', moves());
    document.body.classList.toggle('v3', !inPlan.value && !onSheet.value);
  });
  // The palette lives as long as an action that was started from its spot.
  effect(() => { if (palette.value && palette.value.tool !== toolId.value) palette.value = null; });
  // Any quiet notice goes away once I move to another view, storey, layout or Home.
  let lastPlace = '';
  effect(() => {
    const place = `${atHome.value ? 'H' : ''}|${onSheet.value ?? ''}|${viewName.value}|${inSection.value ?? ''}|${storyId.value}`;
    if (lastPlace && place !== lastPlace) { say.value = ''; nextAct.value = null; }
    lastPlace = place;
  });
  if (!a.store.get(session.view.value.story) && stories.value[0]) session.setView({ story: stories.value[0].id });
}
