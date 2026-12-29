import { signal, type Signal } from '@preact/signals';
import type { Json, PersonalSettingsFile, ProjectStore, Refusal, SceneRecord, SettingInfo, SettingKey, SettingKeys, SettingsApi, Store } from '../contracts';
import { mm } from '../core/num';
import { same } from '../core/store';

/** localStorage key of the personal settings, a PersonalSettingsFile. */
export const SETTINGS_KEY = 'bim-studio.settings';

const SETTINGS_PATH = 'settings.json';
const enc = new TextEncoder();
const dec = new TextDecoder();
const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const notFound = (e: unknown) => e instanceof Error && e.name === 'NotFoundError';

export function parsePersonalSettings(bytes: Uint8Array): PersonalSettingsFile | null {
  try {
    const raw = JSON.parse(dec.decode(bytes));
    if (!raw || raw.settings !== 1 || !raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) return null;
    for (const v of Object.values(raw.values)) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || typeof (v as { at?: unknown }).at !== 'number' || !Number.isFinite((v as { at: number }).at) || !('v' in v)) {
        return null;
      }
    }
    return raw as PersonalSettingsFile;
  } catch {
    return null;
  }
}

export function mergePersonalSettings(local: PersonalSettingsFile, remote: PersonalSettingsFile): {
  merged: PersonalSettingsFile;
  localChanged: boolean;
  remoteChanged: boolean;
} {
  const values: Record<string, { readonly v: Json; readonly at: number }> = {};
  const keys = new Set([...Object.keys(local.values), ...Object.keys(remote.values)]);
  let localChanged = false;
  let remoteChanged = false;
  for (const k of keys) {
    const a = local.values[k];
    const b = remote.values[k];
    if (a && !b) { values[k] = a; remoteChanged = true; }
    else if (!a && b) { values[k] = b; localChanged = true; }
    else if (a && b) {
      if (b.at > a.at) { values[k] = b; localChanged = true; }
      else {
        values[k] = a;
        if (a.at > b.at || !same(a.v, b.v)) remoteChanged = true;
      }
    }
  }
  return { merged: { settings: 1, values }, localChanged, remoteChanged };
}

const def = (key: SettingKey, type: SettingInfo['type'], initial: Json, more?: Partial<SettingInfo>): SettingInfo =>
  ({ key, scope: key.startsWith('scene.') ? 'project' : 'personal', type, initial, ...more });
const choice = (key: SettingKey, initial: Json, choices: readonly Json[]) => def(key, 'choice', initial, { choices });

const defs: readonly SettingInfo[] = [
  choice('theme', 'system', ['light', 'dark', 'system']),
  def('workspace.docks', 'settings', {}),
  def('workspace.panelSide', 'side', 'right', { choices: ['left', 'right'] }),
  choice('workspace.size', 'normal', ['compact', 'normal']),
  def('workspace.autoGroup', 'yes-no', true),
  choice('units.length', 'mm', ['mm', 'cm', 'm']),
  choice('units.decimals', 0, [0, 1, 2, 3]),
  choice('backdrop.look', 'dots', ['off', 'dots', 'lines']),
  def('backdrop.spacing', 'mm', 1000, { min: 10, max: 100000 }),
  def('backdrop.strength', 'number', 0.5, { min: 0, max: 1 }),
  def('backdrop.snap', 'yes-no', false),
  choice('scene.sky', 'soft', ['plain', 'soft', 'colour']),
  def('scene.skyColour', 'text', '#d3e0ec'),
  def('scene.ground', 'yes-no', true),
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

  const scene = () => (store.get('scene') as SceneRecord | undefined)?.set ?? {};
  const get = <K extends SettingKey>(key: K): SettingKeys[K] => {
    const d = info(key)!;
    const v = d.scope === 'project' ? scene()[key] : file.values[key]?.v;
    return (v !== undefined && !check(d, v) ? v : d.initial) as SettingKeys[K];
  };

  const watched = new Map<SettingKey, Signal<any>>();
  const refresh = () => watched.forEach((s, key) => { s.value = get(key); });
  store.onCommit(c => { if (c.changes.has('scene')) refresh(); });

  async function saveDamagedCopy(to: ProjectStore, bytes: Uint8Array) {
    const day = dateOf(Date.now());
    for (let i = 1; i <= 50; i++) {
      const target = `settings.damaged-${day}${i > 1 ? `-${i}` : ''}.json`;
      const r = await to.write(target, bytes, null);
      if (r.ok) return;
      if (r.why !== 'changed') return;
    }
  }

  async function syncRemote(to: ProjectStore) {
    if (to.state !== 'ready') return;
    const encode = (f: PersonalSettingsFile) => enc.encode(JSON.stringify(f, null, 2) + '\n');
    let res: Awaited<ReturnType<ProjectStore['read']>>;
    try {
      res = await to.read(SETTINGS_PATH);
    } catch (e) {
      if (notFound(e)) await to.write(SETTINGS_PATH, encode(file), null);
      return;
    }
    const parsed = parsePersonalSettings(res.bytes);
    if (!parsed) {
      await saveDamagedCopy(to, res.bytes);
      await to.write(SETTINGS_PATH, encode(file), res.stamp);
      return;
    }
    const { merged, localChanged, remoteChanged } = mergePersonalSettings(file, parsed);
    if (localChanged) {
      file = merged;
      saveLocal();
      refresh();
    }
    if (remoteChanged) {
      const r = await to.write(SETTINGS_PATH, encode(merged), res.stamp);
      if (!r.ok && r.why === 'changed') {
        const again = await to.read(SETTINGS_PATH).catch(() => null);
        const reparsed = again ? parsePersonalSettings(again.bytes) : null;
        if (again && reparsed) {
          const m2 = mergePersonalSettings(file, reparsed);
          if (m2.localChanged) { file = m2.merged; saveLocal(); refresh(); }
          if (m2.remoteChanged) await to.write(SETTINGS_PATH, encode(m2.merged), again.stamp);
        }
      }
    }
  }

  const queueSync = (to: ProjectStore) => {
    const p = remoteChain.then(() => syncRemote(to));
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
      const v = d.type === 'mm' && typeof value === 'number' ? mm(value) : value as Json;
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
