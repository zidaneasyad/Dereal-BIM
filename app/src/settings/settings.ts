import { signal, type Signal } from '@preact/signals';
import type { Json, PersonalSettingsFile, ProjectStore, Refusal, SceneRecord, SettingInfo, SettingKey, SettingKeys, SettingsApi, Store } from '../contracts';
import { mm } from '../core/num';
import { same } from '../core/store';
import { BLUE } from '../themes/accent';
import { THEMES } from '../themes/list';

/** localStorage key of the personal settings, a PersonalSettingsFile. */
export const SETTINGS_KEY = 'bim-studio.settings';

const def = (key: SettingKey, type: SettingInfo['type'], initial: Json, more?: Partial<SettingInfo>): SettingInfo =>
  ({ key, scope: key.startsWith('scene.') ? 'project' : 'personal', type, initial, ...more });
const choice = (key: SettingKey, initial: Json, choices: readonly Json[]) => def(key, 'choice', initial, { choices });

const defs: readonly SettingInfo[] = [
  choice('theme', 'light', ['light', 'dark', 'surprise', ...Object.keys(THEMES)]),
  def('accent', 'text', BLUE),
  def('workspace.docks', 'settings', {}),
  def('workspace.panelSide', 'side', 'left', { choices: ['left', 'right'] }),
  choice('workspace.size', 'normal', ['compact', 'normal']),
  def('workspace.autoGroup', 'yes-no', true),
  def('motion.on', 'yes-no', true),
  choice('motion.light', 'alive', ['alive', 'quiet', 'off']),
  choice('motion.waves', 'own', ['own', 'dusk', 'grey']),
  choice('units.length', 'mm', ['mm', 'cm', 'm']),
  choice('units.decimals', 0, [0, 1, 2, 3]),
  choice('backdrop.look', 'dots', ['off', 'dots', 'lines']),
  def('backdrop.spacing', 'mm', 1000, { min: 10, max: 100000 }),
  def('backdrop.strength', 'number', 0.5, { min: 0, max: 1 }),
  def('backdrop.snap', 'yes-no', false),
  choice('scene.sky', 'soft', ['plain', 'soft', 'colour']),
  def('scene.skyColour', 'text', '#d3e0ec'),
  choice('scene.ground', 'solid', ['solid', 'see-through', 'off']),
  def('scene.groundColour', 'text', '#e6e6e1'),
  def('scene.groundLevel', 'mm', -300, { min: -100000, max: 100000 }),
  def('scene.shadows', 'yes-no', true),
];
const info = (key: SettingKey) => defs.find(d => d.key === key);

function check(d: SettingInfo, v: unknown): Refusal | void {
  const bad = (say: string, refused: Refusal['refused'] = 'bad-argument'): Refusal => ({ refused, say: `${d.key} ${say}` });
  if (d.choices) return d.choices.includes(v as Json) ? undefined : bad(`must be one of ${d.choices.join(', ')}.`);
  if (d.type === 'yes-no') return typeof v === 'boolean' ? undefined : bad('must be true or false.');
  if (d.type === 'text') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? undefined : bad('must be a colour like #aabbcc.');
  if (d.type === 'settings') return v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => x === 'open' || x === 'closed') ? undefined : bad('must say open or closed per dock.');
  if (typeof v !== 'number' || !Number.isFinite(v)) return bad('must be a number.');
  if (v < d.min! || v > d.max!) return bad(`must be from ${d.min} to ${d.max}.`, 'out-of-range');
}

export interface SyncedSettingsApi extends SettingsApi {
  syncWith(store: ProjectStore): Promise<void>;
}

export function createSettings(store: Store): SyncedSettingsApi {
  let file: PersonalSettingsFile = { settings: 1, values: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (saved?.settings === 1 && saved.values && typeof saved.values === 'object') file = saved;
  } catch { /* no storage or damaged: defaults */ }

  let remoteStore: ProjectStore | null = null;
  let remoteChain: Promise<unknown> = Promise.resolve();

  const saveLocal = () => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(file)); } catch { /* kept for this window only */ }
  };

  const normalize = (key: SettingKey, v: unknown): unknown =>
    key === 'scene.ground' && typeof v === 'boolean' ? (v ? 'solid' : 'off') : v;
  const scene = () => (store.get('scene') as SceneRecord | undefined)?.set ?? {};
  const get = <K extends SettingKey>(key: K): SettingKeys[K] => {
    const d = info(key)!;
    const v = normalize(key, d.scope === 'project' ? scene()[key] : file.values[key]?.v);
    return (v !== undefined && !check(d, v) ? v : d.initial) as SettingKeys[K];
  };

  const watched = new Map<SettingKey, Signal<any>>();
  const refresh = () => watched.forEach((s, key) => { s.value = get(key); });
  store.onCommit(c => { if (c.changes.has('scene')) refresh(); });

  const queueSync = (to: ProjectStore) => {
    const p = remoteChain.then(async () => {
      if (to.state !== 'ready') return;
      const { syncSettingsFile } = await import('../file/settings-sync');
      await syncSettingsFile(to, () => file, (next) => { file = next; saveLocal(); refresh(); });
    });
    remoteChain = p.catch(() => {});
    return p;
  };

  /** undefined = back to the default. */
  function put(key: SettingKey, value: Json | undefined) {
    if (info(key)!.scope === 'project') {
      const tx = store.begin(`Setting ${key}`, 'user');
      const set: Record<string, Json> = { ...scene() };
      if (value === undefined || same(value, info(key)!.initial)) delete set[key];
      else set[key] = value;
      if (Object.keys(set).length) tx.put({ k: 'scene', id: 'scene', set });
      else if (tx.get('scene')) tx.remove('scene');
      store.commit(tx);
    } else {
      // A reset is stored too, with its time, so that the newest wins when two computers merge.
      file = { settings: 1, values: { ...file.values, [key]: { v: value ?? info(key)!.initial, at: Date.now() } } };
      saveLocal();
      refresh();
      if (remoteStore?.state === 'ready') queueSync(remoteStore);
    }
  }

  return {
    defs,
    get,
    set(key, value) {
      const d = info(key);
      if (!d) return { refused: 'not-found', say: `There is no setting ${key}.` };
      const raw = normalize(key, value);
      const v = d.type === 'mm' && typeof raw === 'number' ? mm(raw) : raw as Json;
      const no = check(d, v);
      if (no) return no;
      put(key, v);
    },
    reset(key) { if (info(key)) put(key, undefined); },
    watch(key) {
      let s = watched.get(key);
      if (!s) watched.set(key, s = signal(get(key)));
      return s;
    },
    syncWith(to) {
      remoteStore = to;
      return queueSync(to);
    },
  };
}
