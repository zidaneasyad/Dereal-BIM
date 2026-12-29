import { signal } from '@preact/signals';
import type { ProjectStore, SaveState, Stamp, Store, StoredFile, SyncApi } from '../contracts';
import { sha256 } from './browser';
import { format } from './format';

const BROWSER_GAP = 300;
const FOLDER_GAP = 4000;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const KEEP_RECENT = 20;
const KEEP_DAYS = 30;
const BROWSER_BACKUPS = 10;
const SYNCED_KEY = 'bim-studio.synced';

const notFound = (e: unknown) => e instanceof Error && e.name === 'NotFoundError';
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const stampText = (t: number) => {
  const d = new Date(t);
  return `${dayKey(t)} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
};

export interface BaseHashStore {
  get(path: string): string | null;
  set(path: string, hash: string): void;
  remove?(path: string): void;
}

export function localBaseStore(key = SYNCED_KEY): BaseHashStore {
  const mem = new Map<string, string>();
  const readAll = (): Record<string, string> => {
    try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return Object.fromEntries(mem); }
  };
  const writeAll = (obj: Record<string, string>) => {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch { /* fallback to mem */ }
  };
  return {
    get: (p) => mem.get(p) ?? readAll()[p] ?? null,
    set(p, hash) { mem.set(p, hash); const all = readAll(); all[p] = hash; writeAll(all); },
    remove(p) { mem.delete(p); const all = readAll(); delete all[p]; writeAll(all); },
  };
}

/** Keeps the newest 20 backups, plus 1 per calendar day for the last 30 days. Returns files to delete. */
export function pruneBackups(files: readonly StoredFile[], now: number): readonly StoredFile[] {
  const sorted = [...files].sort((a, b) => b.stamp.modified - a.stamp.modified);
  const cutoff = now - KEEP_DAYS * DAY;
  const seen = new Set<string>();
  const drop: StoredFile[] = [];
  sorted.forEach((f, i) => {
    const day = dayKey(f.stamp.modified);
    if (i < KEEP_RECENT) { seen.add(day); return; }
    if (f.stamp.modified >= cutoff && !seen.has(day)) { seen.add(day); return; }
    drop.push(f);
  });
  return drop;
}

const isProject = (f: StoredFile) => f.path.endsWith('.denah') && !f.path.startsWith('backups/');

/** First connection: copies browser-only projects into the folder without removing anything from the browser. */
export async function syncBrowserOnlyProjects(browser: ProjectStore, folder: ProjectStore, base: BaseHashStore): Promise<readonly string[]> {
  if (folder.state !== 'ready') return [];
  const [bList, fList] = await Promise.all([browser.list(), folder.list()]);
  const inFolder = new Set(fList.filter(isProject).map((f) => f.path));
  const copied: string[] = [];
  for (const f of bList.filter(isProject)) {
    if (inFolder.has(f.path)) continue;
    const data = await browser.read(f.path);
    const r = await folder.write(f.path, data.bytes, null);
    if (r.ok) {
      if (r.stamp.hash) base.set(f.path, r.stamp.hash);
      copied.push(f.path);
    }
  }
  return copied;
}

export interface ConflictInfo {
  readonly theirs: Stamp;
  readonly copyPath: string;
  readonly copyStamp: Stamp | null;
}

export type OpenSyncResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'ok'; readonly bytes: Uint8Array; readonly folderStamp: Stamp | null; readonly needsFolderSave: boolean }
  | { readonly kind: 'conflict'; readonly bytes: Uint8Array; readonly conflict: ConflictInfo };

/** Picks the newer version when opening a project across browser and Drive folder. */
export async function resolveOnOpen(
  path: string,
  browser: ProjectStore,
  folder: ProjectStore | null,
  base: BaseHashStore,
  now = Date.now(),
): Promise<OpenSyncResult> {
  const bFile = await browser.read(path).catch(() => null);
  let folderReadError = '';
  const fFile = folder?.state === 'ready' ? await folder.read(path).catch((e) => {
    if (!notFound(e)) folderReadError = e instanceof Error ? e.message : String(e);
    return null;
  }) : null;
  if (!bFile && !fFile) return { kind: 'empty' };
  if (!bFile && fFile) {
    const hash = fFile.stamp.hash ?? await sha256(fFile.bytes);
    await browser.write(path, fFile.bytes, null);
    base.set(path, hash);
    return { kind: 'ok', bytes: fFile.bytes, folderStamp: fFile.stamp, needsFolderSave: false };
  }
  if (bFile && !fFile) {
    return { kind: 'ok', bytes: bFile.bytes, folderStamp: null, needsFolderSave: folder?.state === 'ready' && !folderReadError };
  }
  const bHash = bFile!.stamp.hash ?? await sha256(bFile!.bytes);
  const fHash = fFile!.stamp.hash ?? await sha256(fFile!.bytes);
  if (bHash === fHash) {
    base.set(path, fHash);
    return { kind: 'ok', bytes: bFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: false };
  }
  const synced = base.get(path);
  if (synced && synced === bHash) {
    await browser.write(path, fFile!.bytes, bFile!.stamp);
    base.set(path, fHash);
    return { kind: 'ok', bytes: fFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: false };
  }
  if (synced && synced === fHash) {
    return { kind: 'ok', bytes: bFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: true };
  }
  const baseName = path.replace(/\.denah$/, '');
  const copyPath = `${baseName} (dua versi, ${stampText(now)}).denah`;
  const r = await folder!.write(copyPath, bFile!.bytes, null);
  return {
    kind: 'conflict',
    bytes: bFile!.bytes,
    conflict: { theirs: fFile!.stamp, copyPath, copyStamp: r.ok ? r.stamp : null },
  };
}

export interface SyncOpts {
  folder?: ProjectStore | null;
  base?: BaseHashStore;
  initialFolder?: Stamp | null;
  initialConflict?: ConflictInfo | null;
  needsFolderSave?: boolean;
  folderGapMs?: number;
  backupEveryMs?: number;
  now?: () => number;
  onReload?: () => void;
}

export interface SyncController extends SyncApi {
  onConnect(): Promise<void>;
}

/** Saves the project to the browser immediately (300 ms) and to the Drive folder 4 s after the last edit. */
export function createSync(store: Store, browser: ProjectStore, path: string, opts: SyncOpts = {}): SyncController {
  const folder = opts.folder ?? null;
  const base = opts.base ?? localBaseStore();
  const folderGap = opts.folderGapMs ?? FOLDER_GAP;
  const backupEvery = opts.backupEveryMs ?? HOUR;
  const now = opts.now ?? Date.now;
  const baseName = path.replace(/\.denah$/, '');

  const state = signal<SaveState>({ at: 'saved' });
  let browserKnown: Stamp | null = null;
  let folderKnown: Stamp | null = opts.initialFolder ?? null;
  let browserTimer: ReturnType<typeof setTimeout> | undefined;
  let folderTimer: ReturnType<typeof setTimeout> | undefined;
  let browserLast = 0;
  let folderDirty = !!opts.needsFolderSave;
  let folderSaving = false;
  let folderError = '';
  let sessionBackedUp = false;
  let lastFolderBackup = 0;
  let lastBrowserBackup = 0;
  let left = false;

  let conflict: { target: 'browser' | 'folder'; theirs: Stamp; copyPath: string; copy: Stamp | null } | null = opts.initialConflict
    ? { target: 'folder', theirs: opts.initialConflict.theirs, copyPath: opts.initialConflict.copyPath, copy: opts.initialConflict.copyStamp }
    : null;

  const listBackupsIn = async (to: ProjectStore): Promise<readonly StoredFile[]> =>
    (await to.list()).filter((f) => f.path.startsWith(`backups/${baseName} `)).sort((a, b) => b.stamp.modified - a.stamp.modified);

  const backups = async (): Promise<readonly StoredFile[]> =>
    folder?.state === 'ready' ? listBackupsIn(folder).catch(() => listBackupsIn(browser)) : listBackupsIn(browser);

  const updateState = () => {
    if (conflict) {
      state.value = { at: 'two-versions', mine: conflict.copy ?? { modified: now(), size: 0 }, theirs: conflict.theirs, copyPath: conflict.copyPath };
    } else if (left) {
      state.value = { at: 'browser-only', why: 'Reopen the project to continue with the other version.' };
    } else if (!folder || folder.state === 'unavailable') {
      state.value = { at: 'browser-only', why: 'Connect a Google Drive folder in the project menu.' };
    } else if (folder.state === 'needs-permission') {
      state.value = { at: 'browser-only', why: folderError || 'Permission to the Google Drive folder is needed.', needsPermission: true };
    } else if (folderError) {
      state.value = { at: 'browser-only', why: folderError };
    } else if (folderSaving) {
      state.value = { at: 'saving' };
    } else if (folderTimer !== undefined || folderDirty) {
      state.value = { at: 'waiting' };
    } else {
      state.value = { at: 'saved' };
    }
  };

  async function keepBrowser(bytes: Uint8Array) {
    const all = await listBackupsIn(browser);
    const free = Array.from({ length: BROWSER_BACKUPS }, (_, i) => `backups/${baseName} ${i + 1}.denah`).find((p) => !all.some((f) => f.path === p));
    const oldest = all[all.length - 1];
    await browser.write(free ?? oldest!.path, bytes, free ? null : oldest!.stamp);
    lastBrowserBackup = now();
  }

  async function keepFolder(bytes: Uint8Array, force = false) {
    if (!folder || folder.state !== 'ready') return;
    if (!force && sessionBackedUp && now() - lastFolderBackup < backupEvery) return;
    const all = await listBackupsIn(folder).catch(() => [] as readonly StoredFile[]);
    const used = new Set(all.map((f) => f.path));
    const stem = `backups/${baseName} ${stampText(now())}`;
    let target = `${stem}.denah`;
    for (let i = 2; used.has(target); i++) target = `${stem}-${i}.denah`;
    const r = await folder.write(target, bytes, null);
    if (r.ok) {
      sessionBackedUp = true;
      lastFolderBackup = now();
      for (const old of pruneBackups([...all, { path: target, stamp: r.stamp }], now())) {
        await folder.drop(old.path).catch(() => {});
      }
    }
  }

  let browserChain: Promise<unknown> = (async () => {
    browserKnown = await browser.read(path).then((f) => f.stamp, () => null);
    lastBrowserBackup = (await listBackupsIn(browser))[0]?.stamp.modified ?? 0;
  })().catch(() => {});
  let folderChain: Promise<unknown> = (async () => {
    if (folder?.state === 'ready') {
      if (!folderKnown) folderKnown = await folder.read(path).then((f) => f.stamp, () => null);
      lastFolderBackup = (await listBackupsIn(folder).catch(() => []))[0]?.stamp.modified ?? 0;
    }
  })().catch(() => {});

  const qBrowser = <T>(job: () => Promise<T>): Promise<T> => { const p = browserChain.then(job); browserChain = p.catch(() => {}); return p; };
  const qFolder = <T>(job: () => Promise<T>): Promise<T> => { const p = folderChain.then(job); folderChain = p.catch(() => {}); return p; };
  const mine = () => format.zip(format.write(store.project));

  async function saveConflict(to: ProjectStore, bytes: Uint8Array) {
    const c = conflict!;
    const r = await to.write(c.copyPath, bytes, c.copy);
    if (r.ok) {
      c.copy = r.stamp;
      updateState();
    } else if (r.why === 'denied') {
      folderError = r.detail;
      updateState();
    } else {
      folderError = r.why === 'changed' ? 'The copy changed elsewhere.' : r.detail;
      updateState();
    }
  }

  async function saveBrowser() {
    try {
      if (left) { updateState(); return; }
      const bytes = await mine();
      if (conflict?.target === 'browser') return await saveConflict(browser, bytes);
      const hash = await sha256(bytes);
      if (browserKnown && hash === browserKnown.hash) return;
      if (browserKnown && now() - lastBrowserBackup >= 10 * 60_000) {
        const old = await browser.read(path).catch(() => null);
        if (old && old.stamp.hash === browserKnown.hash) await keepBrowser(old.bytes);
      }
      const r = await browser.write(path, bytes, browserKnown);
      if (r.ok) {
        browserKnown = r.stamp;
      } else if (r.why === 'changed') {
        conflict = { target: 'browser', theirs: r.now, copyPath: `${baseName} (dua versi, ${stampText(now())}).denah`, copy: null };
        await saveConflict(browser, bytes);
      }
    } catch { /* browser save failure does not stop folder save */ }
  }

  async function saveFolder() {
    if (!folder || left) { updateState(); return; }
    if (folder.state !== 'ready') { updateState(); return; }
    folderSaving = true;
    folderError = '';
    updateState();
    try {
      const bytes = await mine();
      if (conflict?.target === 'folder') {
        await saveConflict(folder, bytes);
        return;
      }
      const hash = await sha256(bytes);
      if (folderKnown && hash === folderKnown.hash) {
        folderDirty = folderTimer !== undefined;
        base.set(path, hash);
        return;
      }
      if (folderKnown && (!sessionBackedUp || now() - lastFolderBackup >= backupEvery)) {
        const old = await folder.read(path).catch(() => null);
        if (old && old.stamp.hash === folderKnown.hash) await keepFolder(old.bytes);
      }
      const r = await folder.write(path, bytes, folderKnown);
      if (r.ok) {
        folderKnown = r.stamp;
        folderDirty = folderTimer !== undefined;
        if (r.stamp.hash) base.set(path, r.stamp.hash);
        if (!sessionBackedUp) await keepFolder(bytes);
      } else if (r.why === 'changed') {
        const copyPath = `${baseName} (dua versi, ${stampText(now())}).denah`;
        conflict = { target: 'folder', theirs: r.now, copyPath, copy: null };
        await saveConflict(folder, bytes);
      } else {
        folderDirty = true;
        folderError = r.detail;
      }
    } catch (e) {
      folderDirty = true;
      folderError = e instanceof Error ? e.message : String(e);
    } finally {
      folderSaving = false;
      updateState();
    }
  }

  const flushBrowser = () => {
    clearTimeout(browserTimer);
    browserTimer = undefined;
    browserLast = now();
    return qBrowser(saveBrowser);
  };

  const flushFolder = () => {
    clearTimeout(folderTimer);
    folderTimer = undefined;
    return qFolder(saveFolder);
  };

  const scheduleFolder = () => {
    if (!folder || folder.state !== 'ready') return;
    clearTimeout(folderTimer);
    folderTimer = setTimeout(flushFolder, folderGap);
  };

  updateState();
  if (opts.needsFolderSave && folder?.state === 'ready' && !conflict) scheduleFolder();

  const api: SyncController = {
    state,
    changed() {
      if (browserTimer === undefined) {
        browserTimer = setTimeout(flushBrowser, Math.max(0, browserLast + BROWSER_GAP - now()));
      }
      folderDirty = true;
      if (folder?.state === 'ready') scheduleFolder();
      updateState();
    },
    async saveNow() {
      await flushBrowser();
      if (folder && folder.state === 'ready') await flushFolder();
      else updateState();
      return state.value;
    },
    onConnect: () => qFolder(async () => {
      if (!folder || folder.state !== 'ready') { updateState(); return; }
      await flushBrowser();
      await syncBrowserOnlyProjects(browser, folder, base);
      folderError = '';
      const bytes = await mine();
      const myHash = await sha256(bytes);
      let f: { readonly bytes: Uint8Array; readonly stamp: Stamp } | null = null;
      try { f = await folder.read(path); } catch (e) {
        if (!notFound(e)) {
          folderError = e instanceof Error ? e.message : String(e);
          updateState();
          return;
        }
      }
      if (!f) {
        folderKnown = null;
        folderDirty = true;
        await saveFolder();
        return;
      }
      const fHash = f.stamp.hash ?? await sha256(f.bytes);
      if (fHash === myHash) {
        folderKnown = f.stamp;
        folderDirty = false;
        base.set(path, myHash);
        updateState();
        return;
      }
      const synced = base.get(path);
      if (synced && synced === fHash) {
        folderKnown = f.stamp;
        folderDirty = true;
        await saveFolder();
        return;
      }
      if (synced && synced === myHash && store.rev === 0) {
        const b = await browser.read(path).catch(() => null);
        await browser.write(path, f.bytes, b?.stamp ?? null);
        base.set(path, fHash);
        folderKnown = f.stamp;
        folderDirty = false;
        updateState();
        opts.onReload?.();
        return;
      }
      const copyPath = `${baseName} (dua versi, ${stampText(now())}).denah`;
      conflict = { target: 'folder', theirs: f.stamp, copyPath, copy: null };
      await saveConflict(folder, bytes);
    }),
    choose: (which) => {
      const target = conflict?.target ?? 'browser';
      const run = target === 'folder' ? qFolder : qBrowser;
      return run(async () => {
        if (!conflict) return;
        const c = conflict;
        const to = c.target === 'folder' ? folder! : browser;
        const bytes = await mine();
        if (which === 'theirs') {
          if (c.target === 'folder') {
            await keepFolder(bytes, true);
            const theirs = await to.read(path);
            const b = await browser.read(path).catch(() => null);
            await browser.write(path, theirs.bytes, b?.stamp ?? null);
            if (theirs.stamp.hash) base.set(path, theirs.stamp.hash);
            await to.drop(c.copyPath).catch(() => {});
          } else {
            await keepBrowser(bytes);
          }
          conflict = null;
          left = true;
          folderDirty = false;
          updateState();
          opts.onReload?.();
          return;
        }
        const theirs = await to.read(path);
        if (c.target === 'folder') await keepFolder(theirs.bytes, true);
        else await keepBrowser(theirs.bytes);
        const r = await to.write(path, bytes, theirs.stamp);
        if (!r.ok) {
          if (r.why === 'denied') folderError = r.detail;
          else if (r.why === 'failed' || r.why === 'missing-folder') folderError = r.detail;
          updateState();
          return;
        }
        if (c.target === 'folder') {
          folderKnown = r.stamp;
          if (r.stamp.hash) base.set(path, r.stamp.hash);
          const b = await browser.read(path).catch(() => null);
          const br = await browser.write(path, bytes, b?.stamp ?? null);
          if (br.ok) browserKnown = br.stamp;
        } else {
          browserKnown = r.stamp;
        }
        await to.drop(c.copyPath).catch(() => {});
        conflict = null;
        folderDirty = false;
        folderError = '';
        updateState();
      });
    },
    backups,
  };

  store.onCommit(() => api.changed());
  if (typeof document !== 'undefined') {
    const flush = () => {
      if (browserTimer !== undefined) flushBrowser();
      if (folderTimer !== undefined) flushFolder();
    };
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }
  return api;
}
