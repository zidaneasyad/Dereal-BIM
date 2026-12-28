import { signal } from '@preact/signals';
import type { ProjectStore, SaveState, Stamp, Store, StoredFile, SyncApi } from '../contracts';
import { sha256 } from './browser';
import { format } from './format';

const GAP = 300, BACKUP_EVERY = 10 * 60_000, BACKUPS = 10;

/** Saves the project to `to` at `path` after every commit. One sync per opened project. */
export function createSync(store: Store, to: ProjectStore, path: string): SyncApi {
  const state = signal<SaveState>({ at: 'saved' });
  const base = path.replace(/\.denah$/, '');
  let known: Stamp | null = null;
  let lastBackup = 0, lastStart = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let conflict: { theirs: Stamp; copyPath: string; copy: Stamp | null } | null = null;
  let left = false; // the user chose the other version; this window must not overwrite it

  const backups = async (): Promise<readonly StoredFile[]> =>
    (await to.list()).filter(f => f.path.startsWith(`backups/${base} `)).sort((a, b) => b.stamp.modified - a.stamp.modified);

  /** Ten numbered places; the oldest is written over, because a ProjectStore cannot delete. */
  async function keep(bytes: Uint8Array) {
    const all = await backups();
    const free = Array.from({ length: BACKUPS }, (_, i) => `backups/${base} ${i + 1}.denah`).find(p => !all.some(f => f.path === p));
    const oldest = all[all.length - 1];
    await to.write(free ?? oldest!.path, bytes, free ? null : oldest!.stamp);
    lastBackup = Date.now();
  }

  let chain: Promise<unknown> = (async () => {
    known = await to.read(path).then(f => f.stamp, () => null);
    lastBackup = (await backups())[0]?.stamp.modified ?? 0;
  })().catch(() => {});

  const mine = () => format.zip(format.write(store.project));

  async function twoVersions(bytes: Uint8Array) {
    const c = conflict!;
    const r = await to.write(c.copyPath, bytes, c.copy);
    if (r.ok) c.copy = r.stamp;
    state.value = r.ok
      ? { at: 'two-versions', mine: r.stamp, theirs: c.theirs, copyPath: c.copyPath }
      : { at: 'browser-only', why: r.why === 'changed' ? 'The copy changed elsewhere.' : r.detail };
  }

  async function save() {
    try {
      if (left) {
        state.value = { at: 'browser-only', why: 'Reopen the project to continue with the other version.' };
        return;
      }
      const bytes = await mine();
      if (conflict) return await twoVersions(bytes);
      if (known && (await sha256(bytes)) === known.hash) {
        state.value = { at: 'saved' };
        return;
      }
      state.value = { at: 'saving' };
      if (known && Date.now() - lastBackup >= BACKUP_EVERY) {
        const old = await to.read(path).catch(() => null);
        if (old && old.stamp.hash === known.hash) await keep(old.bytes);
      }
      const r = await to.write(path, bytes, known);
      if (r.ok) {
        known = r.stamp;
        state.value = { at: timer === undefined ? 'saved' : 'waiting' };
      } else if (r.why === 'changed') {
        const when = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.');
        conflict = { theirs: r.now, copyPath: `${base} (dua versi, ${when}).denah`, copy: null };
        await twoVersions(bytes);
      } else state.value = { at: 'browser-only', why: r.detail };
    } catch (e) {
      state.value = { at: 'browser-only', why: String(e) };
    }
  }

  const queue = <T>(job: () => Promise<T>): Promise<T> => {
    const p = chain.then(job);
    chain = p.catch(() => {});
    return p;
  };

  const run = () => {
    clearTimeout(timer);
    timer = undefined;
    lastStart = Date.now();
    return queue(save).then(() => state.value);
  };

  const api: SyncApi = {
    state,
    changed() {
      if (timer !== undefined) return;
      if (state.value.at === 'saved') state.value = { at: 'waiting' };
      timer = setTimeout(run, Math.max(0, lastStart + GAP - Date.now()));
    },
    saveNow: run,
    choose: which => queue(async () => {
      if (!conflict) return;
      const bytes = await mine();
      if (which === 'theirs') {
        await keep(bytes);
        conflict = null;
        left = true;
        state.value = { at: 'saved' };
        return;
      }
      const theirs = await to.read(path);
      await keep(theirs.bytes);
      const r = await to.write(path, bytes, theirs.stamp);
      if (!r.ok) return;
      known = r.stamp;
      conflict = null;
      state.value = { at: 'saved' };
    }),
    backups,
  };

  store.onCommit(() => api.changed());
  if (typeof document !== 'undefined') {
    const flush = () => { if (timer !== undefined) run(); };
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }
  return api;
}
