import { signal } from '@preact/signals';
import type { ProjectStore, SaveState, Stamp, Store, StoredFile, SyncApi } from '../contracts';
import { sha256 } from './browser';
import { format } from './format';

const DAY = 86_400_000, HOUR = 3_600_000;
const isNotFound = (e: unknown) => e instanceof Error && e.name === 'NotFoundError';
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const stampText = (t: number) => { const d = new Date(t); return `${dayKey(t)} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`; };
const isProj = (f: StoredFile) => f.path.endsWith('.denah') && !f.path.startsWith('backups/');
const backupsIn = async (to: ProjectStore, base: string) =>
  (await to.list()).filter((f) => f.path.startsWith(`backups/${base} `)).sort((a, b) => b.stamp.modified - a.stamp.modified);

export interface BaseHashStore { get(p: string): string | null; set(p: string, h: string): void; remove?(p: string): void }
export function localBaseStore(key = 'bim-studio.synced'): BaseHashStore {
  const mem = new Map<string, string>();
  const all = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return Object.fromEntries(mem); } };
  const put = (o: Record<string, string>) => { try { localStorage.setItem(key, JSON.stringify(o)); } catch {} };
  return {
    get: (p) => mem.get(p) ?? all()[p] ?? null,
    set: (p, h) => { mem.set(p, h); put({ ...all(), [p]: h }); },
    remove: (p) => { mem.delete(p); const o = all(); delete o[p]; put(o); },
  };
}

/** Keeps the newest 20 backups, plus 1 per day for 30 days. Returns surplus files. */
export function pruneBackups(files: readonly StoredFile[], now: number): readonly StoredFile[] {
  const seen = new Set<string>(), cutoff = now - 30 * DAY;
  return [...files].sort((a, b) => b.stamp.modified - a.stamp.modified).filter((f, i) => {
    const d = dayKey(f.stamp.modified);
    if (i < 20 || (f.stamp.modified >= cutoff && !seen.has(d))) { seen.add(d); return false; }
    return true;
  });
}

/** Copies browser-only projects to Drive without deleting anything from the browser. */
export async function syncBrowserOnlyProjects(browser: ProjectStore, folder: ProjectStore, base: BaseHashStore): Promise<readonly string[]> {
  if (folder.state !== 'ready') return [];
  const [bList, fList] = await Promise.all([browser.list(), folder.list()]);
  const inFolder = new Set(fList.filter(isProj).map((f) => f.path)), copied: string[] = [];
  for (const f of bList.filter(isProj)) {
    if (inFolder.has(f.path)) continue;
    const r = await folder.write(f.path, (await browser.read(f.path)).bytes, null);
    if (r.ok) { if (r.stamp.hash) base.set(f.path, r.stamp.hash); copied.push(f.path); }
  }
  return copied;
}

const compare = (mine: string, theirs: string, synced: string | null) =>
  mine === theirs ? 'same' : synced === mine ? 'theirs' : synced === theirs ? 'mine' : 'conflict';

export interface ConflictInfo { readonly theirs: Stamp; readonly copyPath: string; readonly copyStamp: Stamp | null }
export type OpenSyncResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'ok'; readonly bytes: Uint8Array; readonly folderStamp: Stamp | null; readonly needsFolderSave: boolean }
  | { readonly kind: 'conflict'; readonly bytes: Uint8Array; readonly conflict: ConflictInfo };

/** Picks the newer side on open, or writes a second copy when both changed. */
export async function resolveOnOpen(path: string, browser: ProjectStore, folder: ProjectStore | null, base: BaseHashStore, now = Date.now()): Promise<OpenSyncResult> {
  const bFile = await browser.read(path).catch(() => null);
  let readErr = false;
  const fFile = folder?.state === 'ready' ? await folder.read(path).catch((e) => { if (!isNotFound(e)) readErr = true; return null; }) : null;
  if (!bFile && !fFile) return { kind: 'empty' };
  if (!bFile && fFile) {
    await browser.write(path, fFile.bytes, null);
    base.set(path, fFile.stamp.hash ?? await sha256(fFile.bytes));
    return { kind: 'ok', bytes: fFile.bytes, folderStamp: fFile.stamp, needsFolderSave: false };
  }
  if (bFile && !fFile) return { kind: 'ok', bytes: bFile.bytes, folderStamp: null, needsFolderSave: folder?.state === 'ready' && !readErr };
  const bHash = bFile!.stamp.hash ?? await sha256(bFile!.bytes), fHash = fFile!.stamp.hash ?? await sha256(fFile!.bytes);
  const res = compare(bHash, fHash, base.get(path));
  if (res === 'same') { base.set(path, fHash); return { kind: 'ok', bytes: bFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: false }; }
  if (res === 'theirs') {
    await browser.write(path, fFile!.bytes, bFile!.stamp);
    base.set(path, fHash);
    return { kind: 'ok', bytes: fFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: false };
  }
  if (res === 'mine') return { kind: 'ok', bytes: bFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: true };
  const copyPath = `${path.replace(/\.denah$/, '')} (dua versi, ${stampText(now)}).denah`;
  const r = await folder!.write(copyPath, bFile!.bytes, null);
  return { kind: 'conflict', bytes: bFile!.bytes, conflict: { theirs: fFile!.stamp, copyPath, copyStamp: r.ok ? r.stamp : null } };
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
export interface SyncController extends SyncApi { onConnect(): Promise<void> }

/** Saves to browser immediately (300 ms) and Drive folder 4 s after the last edit. */
export function createSync(store: Store, browser: ProjectStore, path: string, opts: SyncOpts = {}): SyncController {
  const folder = opts.folder ?? null, base = opts.base ?? localBaseStore();
  const folderGap = opts.folderGapMs ?? 4000, backupEvery = opts.backupEveryMs ?? HOUR, now = opts.now ?? Date.now;
  const stem = path.replace(/\.denah$/, ''), state = signal<SaveState>({ at: 'saved' });
  let bKnown: Stamp | null = null, fKnown: Stamp | null = opts.initialFolder ?? null;
  let bTimer: ReturnType<typeof setTimeout> | undefined, fTimer: ReturnType<typeof setTimeout> | undefined;
  let bLast = 0, fDirty = !!opts.needsFolderSave, fSaving = false, fErr = '', backed = false, fBack = 0, bBack = 0, left = false;
  let conflict: { target: 'browser' | 'folder'; theirs: Stamp; copyPath: string; copy: Stamp | null } | null = opts.initialConflict
    ? { target: 'folder', theirs: opts.initialConflict.theirs, copyPath: opts.initialConflict.copyPath, copy: opts.initialConflict.copyStamp } : null;

  const setState = () => {
    state.value = conflict ? { at: 'two-versions', mine: conflict.copy ?? { modified: now(), size: 0 }, theirs: conflict.theirs, copyPath: conflict.copyPath }
      : left ? { at: 'browser-only', why: 'Reopen to continue the other version.' }
      : !folder || folder.state === 'unavailable' ? { at: 'browser-only', why: 'Connect a Google Drive folder in the project menu.' }
      : folder.state === 'needs-permission' ? { at: 'browser-only', why: fErr || 'Drive permission needed.', needsPermission: true }
      : fErr ? { at: 'browser-only', why: fErr }
      : fSaving ? { at: 'saving' }
      : fTimer !== undefined || fDirty ? { at: 'waiting' }
      : { at: 'saved' };
  };

  const keepBrowser = async (bytes: Uint8Array) => {
    const all = await backupsIn(browser, stem);
    const free = Array.from({ length: 10 }, (_, i) => `backups/${stem} ${i + 1}.denah`).find((p) => !all.some((f) => f.path === p));
    const old = all.at(-1);
    await browser.write(free ?? old!.path, bytes, free ? null : old!.stamp);
    bBack = now();
  };

  const keepFolder = async (bytes: Uint8Array, force = false) => {
    if (!folder || folder.state !== 'ready' || (!force && backed && now() - fBack < backupEvery)) return;
    const all = await backupsIn(folder, stem).catch(() => [] as readonly StoredFile[]), used = new Set(all.map((f) => f.path));
    const root = `backups/${stem} ${stampText(now())}`;
    let p = `${root}.denah`;
    for (let i = 2; used.has(p); i++) p = `${root}-${i}.denah`;
    const r = await folder.write(p, bytes, null);
    if (r.ok) {
      backed = true; fBack = now();
      for (const old of pruneBackups([...all, { path: p, stamp: r.stamp }], now())) await folder.drop(old.path).catch(() => {});
    }
  };

  let bChain: Promise<unknown> = (async () => {
    bKnown = await browser.read(path).then((f) => f.stamp, () => null);
    bBack = (await backupsIn(browser, stem))[0]?.stamp.modified ?? 0;
  })().catch(() => {});
  let fChain: Promise<unknown> = (async () => {
    if (folder?.state === 'ready') {
      fKnown ??= await folder.read(path).then((f) => f.stamp, () => null);
      fBack = (await backupsIn(folder, stem).catch(() => []))[0]?.stamp.modified ?? 0;
    }
  })().catch(() => {});
  const qB = <T>(fn: () => Promise<T>) => { const p = bChain.then(fn); bChain = p.catch(() => {}); return p; };
  const qF = <T>(fn: () => Promise<T>) => { const p = fChain.then(fn); fChain = p.catch(() => {}); return p; };
  const bPut = async (bytes: Uint8Array, old?: Stamp | null) =>
    browser.write(path, bytes, old !== undefined ? old : (await browser.read(path).catch(() => null))?.stamp ?? null);
  const mine = () => format.zip(format.write(store.project));
  const copyName = () => `${stem} (dua versi, ${stampText(now())}).denah`;

  async function saveConflict(to: ProjectStore, bytes: Uint8Array) {
    const c = conflict!, r = await to.write(c.copyPath, bytes, c.copy);
    if (r.ok) c.copy = r.stamp;
    else fErr = r.why === 'changed' ? 'The copy changed elsewhere.' : r.detail;
    setState();
  }

  async function saveBrowser() {
    try {
      if (left) return;
      const bytes = await mine();
      if (conflict?.target === 'browser') return await saveConflict(browser, bytes);
      if (bKnown && (await sha256(bytes)) === bKnown.hash) return;
      if (bKnown && now() - bBack >= 600_000) {
        const old = await browser.read(path).catch(() => null);
        if (old && old.stamp.hash === bKnown.hash) await keepBrowser(old.bytes);
      }
      const r = await browser.write(path, bytes, bKnown);
      if (r.ok) bKnown = r.stamp;
      else if (r.why === 'changed') { conflict = { target: 'browser', theirs: r.now, copyPath: copyName(), copy: null }; await saveConflict(browser, bytes); }
    } catch {}
  }

  async function saveFolder() {
    if (!folder || left || folder.state !== 'ready') { setState(); return; }
    fSaving = true; fErr = ''; setState();
    try {
      const bytes = await mine();
      if (conflict?.target === 'folder') return await saveConflict(folder, bytes);
      const hash = await sha256(bytes);
      if (fKnown && hash === fKnown.hash) { fDirty = fTimer !== undefined; base.set(path, hash); return; }
      if (fKnown && (!backed || now() - fBack >= backupEvery)) {
        const old = await folder.read(path).catch(() => null);
        if (old && old.stamp.hash === fKnown.hash) await keepFolder(old.bytes);
      }
      const r = await folder.write(path, bytes, fKnown);
      if (r.ok) { fKnown = r.stamp; fDirty = fTimer !== undefined; if (r.stamp.hash) base.set(path, r.stamp.hash); if (!backed) await keepFolder(bytes); }
      else if (r.why === 'changed') { conflict = { target: 'folder', theirs: r.now, copyPath: copyName(), copy: null }; await saveConflict(folder, bytes); }
      else { fDirty = true; fErr = r.detail; }
    } catch (e) { fDirty = true; fErr = e instanceof Error ? e.message : String(e); }
    finally { fSaving = false; setState(); }
  }

  const flushB = () => { clearTimeout(bTimer); bTimer = undefined; bLast = now(); return qB(saveBrowser); };
  const flushF = () => { clearTimeout(fTimer); fTimer = undefined; return qF(saveFolder); };
  const schedF = () => { if (folder?.state === 'ready') { clearTimeout(fTimer); fTimer = setTimeout(flushF, folderGap); } };

  setState();
  if (opts.needsFolderSave && !conflict) schedF();

  const api: SyncController = {
    state,
    changed() {
      bTimer ??= setTimeout(flushB, Math.max(0, bLast + 300 - now()));
      fDirty = true; schedF(); setState();
    },
    async saveNow() { await flushB(); if (folder?.state === 'ready') await flushF(); else setState(); return state.value; },
    onConnect: () => qF(async () => {
      if (folder?.state !== 'ready') return setState();
      await flushB();
      await syncBrowserOnlyProjects(browser, folder, base);
      fErr = '';
      const bytes = await mine(), myHash = await sha256(bytes);
      let f: { readonly bytes: Uint8Array; readonly stamp: Stamp } | null = null;
      try { f = await folder.read(path); } catch (e) { if (!isNotFound(e)) { fErr = e instanceof Error ? e.message : String(e); return setState(); } }
      if (!f) { fKnown = null; fDirty = true; return saveFolder(); }
      const fHash = f.stamp.hash ?? await sha256(f.bytes), res = compare(myHash, fHash, base.get(path));
      if (res === 'same') { fKnown = f.stamp; fDirty = false; base.set(path, myHash); setState(); }
      else if (res === 'mine') { fKnown = f.stamp; fDirty = true; await saveFolder(); }
      else if (res === 'theirs' && store.rev === 0) {
        await bPut(f.bytes);
        base.set(path, fHash); fKnown = f.stamp; fDirty = false; setState(); opts.onReload?.();
      } else { conflict = { target: 'folder', theirs: f.stamp, copyPath: copyName(), copy: null }; await saveConflict(folder, bytes); }
    }),
    choose: (which) => (conflict?.target === 'folder' ? qF : qB)(async () => {
      if (!conflict) return;
      const c = conflict, isF = c.target === 'folder', to = isF ? folder! : browser, bytes = await mine();
      const backup = (b: Uint8Array) => isF ? keepFolder(b, true) : keepBrowser(b);
      if (which === 'theirs') {
        await backup(bytes);
        if (isF) {
          const th = await to.read(path);
          await bPut(th.bytes);
          if (th.stamp.hash) base.set(path, th.stamp.hash);
          await to.drop(c.copyPath).catch(() => {});
        }
        conflict = null; left = true; fDirty = false; setState(); opts.onReload?.(); return;
      }
      const th = await to.read(path);
      await backup(th.bytes);
      const r = await to.write(path, bytes, th.stamp);
      if (!r.ok) { if (r.why !== 'changed') fErr = r.detail; return setState(); }
      if (isF) {
        fKnown = r.stamp; if (r.stamp.hash) base.set(path, r.stamp.hash);
        const br = await bPut(bytes);
        if (br.ok) bKnown = br.stamp;
      } else bKnown = r.stamp;
      await to.drop(c.copyPath).catch(() => {});
      conflict = null; fDirty = false; fErr = ''; setState();
    }),
    backups: () => (folder?.state === 'ready' ? backupsIn(folder, stem).catch(() => backupsIn(browser, stem)) : backupsIn(browser, stem)),
  };

  store.onCommit(() => api.changed());
  if (typeof document !== 'undefined') {
    const flush = () => { if (bTimer !== undefined) flushB(); if (fTimer !== undefined) flushF(); };
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }
  return api;
}
