import type { Json, PersonalSettingsFile, ProjectStore } from '../contracts';

const eq = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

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
    if (raw?.settings !== 1 || !raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) return null;
    for (const v of Object.values(raw.values) as Record<string, unknown>[]) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.at !== 'number' || !Number.isFinite(v.at) || !('v' in v)) return null;
    }
    return raw as PersonalSettingsFile;
  } catch { return null; }
}

export function mergePersonalSettings(local: PersonalSettingsFile, remote: PersonalSettingsFile) {
  const values: Record<string, { readonly v: Json; readonly at: number }> = { ...remote.values };
  let localChanged = false, remoteChanged = false;
  for (const [k, b] of Object.entries(remote.values)) {
    const a = local.values[k];
    if (!a || b.at > a.at) localChanged = true;
  }
  for (const [k, a] of Object.entries(local.values)) {
    const b = remote.values[k];
    if (!b || a.at > b.at || (a.at === b.at && !eq(a.v, b.v))) { values[k] = a; remoteChanged = true; }
    else if (a.at === b.at) values[k] = a;
  }
  return { merged: { settings: 1 as const, values }, localChanged, remoteChanged };
}

async function saveDamagedCopy(to: ProjectStore, bytes: Uint8Array) {
  const day = dateOf(Date.now());
  for (let i = 1; i <= 50; i++) {
    const target = `settings.damaged-${day}${i > 1 ? `-${i}` : ''}.json`;
    const r = await to.write(target, bytes, null);
    if (r.ok || r.why !== 'changed') return;
  }
}

export async function syncSettingsFile(
  to: ProjectStore,
  getLocal: () => PersonalSettingsFile,
  applyLocal: (next: PersonalSettingsFile) => void,
): Promise<void> {
  if (to.state !== 'ready') return;
  const encode = (f: PersonalSettingsFile) => enc.encode(JSON.stringify(f, null, 2) + '\n');
  for (let i = 0; i < 2; i++) {
    let res: Awaited<ReturnType<ProjectStore['read']>>;
    try { res = await to.read(SETTINGS_PATH); }
    catch (e) { if (notFound(e)) await to.write(SETTINGS_PATH, encode(getLocal()), null); return; }
    const parsed = parsePersonalSettings(res.bytes);
    if (!parsed) {
      await saveDamagedCopy(to, res.bytes);
      await to.write(SETTINGS_PATH, encode(getLocal()), res.stamp);
      return;
    }
    const { merged, localChanged, remoteChanged } = mergePersonalSettings(getLocal(), parsed);
    if (localChanged) applyLocal(merged);
    if (!remoteChanged) return;
    const r = await to.write(SETTINGS_PATH, encode(merged), res.stamp);
    if (r.ok || r.why !== 'changed') return;
  }
}
