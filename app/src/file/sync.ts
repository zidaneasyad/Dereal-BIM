import { signal } from '@preact/signals';
import type { AnyRecord, Project, ProjectStore, SaveState, Stamp, Store, StoredFile, SyncApi } from '../contracts';
import { same } from '../core/store';
import { emptyProject } from '../library/start';
import { sha256 } from './browser';
import { EXT, OLD_EXT, format, isValidLogoData } from './format';

const DAY = 86_400_000, HOUR = 3_600_000;
const isNotFound = (e: unknown) => e instanceof Error && e.name === 'NotFoundError';
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const stampText = (t: number) => { const d = new Date(t); return `${dayKey(t)} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`; };
const isProj = (f: StoredFile) => f.path.endsWith(EXT) && !f.path.startsWith('backups/');
const BACKUP_TAIL = /^(\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}(?:-\d+)?|10|[1-9])\.dbim$/;
export const isBackupOf = (p: string, base: string) => p.startsWith(`backups/${base} `) && BACKUP_TAIL.test(p.slice(base.length + 9));
export const baseKey = (folder: ProjectStore | null | undefined, path: string) => {
  const id = (folder as { readonly id?: string } | null | undefined)?.id;
  return id ? `${id}:${path}` : path;
};
const backupsIn = async (to: ProjectStore, base: string) =>
  (await to.list()).filter((f) => isBackupOf(f.path, base)).sort((a, b) => b.stamp.modified - a.stamp.modified);
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const folderErrOf = (f: ProjectStore | null) => (f as { readonly error?: string } | null)?.error ?? '';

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
    if (r.ok) { if (r.stamp.hash) base.set(baseKey(folder, f.path), r.stamp.hash); copied.push(f.path); }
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
  const key = baseKey(folder, path);
  if (!bFile && !fFile) return { kind: 'empty' };
  if (!bFile && fFile) {
    await browser.write(path, fFile.bytes, null);
    base.set(key, fFile.stamp.hash ?? await sha256(fFile.bytes));
    return { kind: 'ok', bytes: fFile.bytes, folderStamp: fFile.stamp, needsFolderSave: false };
  }
  if (bFile && !fFile) return { kind: 'ok', bytes: bFile.bytes, folderStamp: null, needsFolderSave: folder?.state === 'ready' && !readErr };
  const bHash = bFile!.stamp.hash ?? await sha256(bFile!.bytes), fHash = fFile!.stamp.hash ?? await sha256(fFile!.bytes);
  const res = compare(bHash, fHash, base.get(key));
  if (res === 'same') { base.set(key, fHash); return { kind: 'ok', bytes: bFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: false }; }
  if (res === 'theirs') {
    await browser.write(path, fFile!.bytes, bFile!.stamp);
    base.set(key, fHash);
    return { kind: 'ok', bytes: fFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: false };
  }
  if (res === 'mine') return { kind: 'ok', bytes: bFile!.bytes, folderStamp: fFile!.stamp, needsFolderSave: true };
  const copyPath = `${path.slice(0, -EXT.length)} (dua versi, ${stampText(now)})${EXT}`;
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
  onSaved?: () => void;
}
export interface SyncController extends SyncApi {
  attachFolder(folder: ProjectStore): void;
  reconcile(): Promise<void>;
  onConnect(): Promise<void>;
}

/** Saves to browser immediately (300 ms) and Drive folder 4 s after the last edit. */
export function createSync(store: Store, browser: ProjectStore, path: string, opts: SyncOpts = {}): SyncController {
  let folder: ProjectStore | null = opts.folder ?? null;
  const base = opts.base ?? localBaseStore();
  const folderGap = opts.folderGapMs ?? 4000, backupEvery = opts.backupEveryMs ?? HOUR, now = opts.now ?? Date.now;
  const stem = path.slice(0, -EXT.length), state = signal<SaveState>({ at: 'browser-only', why: 'Checking Google Drive folder.' });
  let bKnown: Stamp | null = null, fKnown: Stamp | null = opts.initialFolder ?? null, fVerified = opts.initialFolder != null;
  let bTimer: ReturnType<typeof setTimeout> | undefined, fTimer: ReturnType<typeof setTimeout> | undefined;
  let bLast = 0, bErr = '', fDirty = !!opts.needsFolderSave, fSaving = false, fErr = folderErrOf(folder);
  let backed = false, fBack = 0, bBack = 0, left = false;
  let conflict: { target: 'browser' | 'folder'; theirs: Stamp; copyPath: string; copy: Stamp | null; error?: string } | null = opts.initialConflict
    ? { target: 'folder', theirs: opts.initialConflict.theirs, copyPath: opts.initialConflict.copyPath, copy: opts.initialConflict.copyStamp } : null;

  const key = () => baseKey(folder, path);
  const setState = () => {
    state.value = bErr ? { at: 'browser-only', why: `Not saved: ${bErr}`, failed: true }
      : conflict ? { at: 'two-versions', mine: conflict.copy ?? { modified: now(), size: 0 }, theirs: conflict.theirs, copyPath: conflict.copyPath, ...(conflict.error && { error: conflict.error }) }
      : left ? { at: 'browser-only', why: 'Reopen to continue the other version.' }
      : !folder || folder.state === 'unavailable' ? { at: 'browser-only', why: 'Connect a Google Drive folder in the project menu.' }
      : folder.state === 'needs-permission' ? { at: 'browser-only', why: fErr || 'Drive permission needed.', needsPermission: true }
      : fErr ? { at: 'browser-only', why: fErr }
      : fSaving ? { at: 'saving' }
      : fTimer !== undefined || fDirty ? { at: 'waiting' }
      : !fVerified ? { at: 'browser-only', why: folderErrOf(folder) || 'Not yet checked with Google Drive.' }
      : { at: 'saved' };
  };

  type BkRes = { ok: true } | { ok: false; detail: string };
  const verifyWritten = async (to: ProjectStore, p: string, bytes: Uint8Array): Promise<boolean> => {
    try { const r = await to.read(p); return r.bytes.length === bytes.length && (await sha256(r.bytes)) === (await sha256(bytes)); }
    catch { return false; }
  };

  const keepBrowser = async (bytes: Uint8Array): Promise<BkRes> => {
    try {
      const all = await backupsIn(browser, stem);
      const free = Array.from({ length: 10 }, (_, i) => `backups/${stem} ${i + 1}${EXT}`).find((p) => !all.some((f) => f.path === p));
      const old = all.at(-1), target = free ?? old!.path;
      const r = await browser.write(target, bytes, free ? null : old!.stamp);
      if (!r.ok) return { ok: false, detail: r.why === 'changed' ? 'Backup file changed.' : r.detail };
      if (!(await verifyWritten(browser, target, bytes))) return { ok: false, detail: 'Backup could not be verified.' };
      bBack = now();
      return { ok: true };
    } catch (e) { return { ok: false, detail: errMsg(e) }; }
  };

  const keepFolder = async (bytes: Uint8Array, force = false): Promise<BkRes> => {
    if (!folder || folder.state !== 'ready') return { ok: false, detail: 'Drive folder not ready.' };
    if (!force && backed && now() - fBack < backupEvery) return { ok: true };
    try {
      const all = await backupsIn(folder, stem), used = new Set(all.map((f) => f.path));
      const root = `backups/${stem} ${stampText(now())}`;
      let p = `${root}${EXT}`;
      for (let i = 2; used.has(p); i++) p = `${root}-${i}${EXT}`;
      const r = await folder.write(p, bytes, null);
      if (!r.ok) return { ok: false, detail: r.why === 'changed' ? 'Backup file changed.' : r.detail };
      if (!(await verifyWritten(folder, p, bytes))) return { ok: false, detail: 'Backup could not be verified.' };
      backed = true; fBack = now();
      for (const old of pruneBackups([...all, { path: p, stamp: r.stamp }], now())) await folder.drop(old.path).catch(() => {});
      return { ok: true };
    } catch (e) { return { ok: false, detail: errMsg(e) }; }
  };

  let bChain: Promise<unknown> = (async () => {
    bKnown = await browser.read(path).then((f) => f.stamp, () => null);
    bBack = (await backupsIn(browser, stem))[0]?.stamp.modified ?? 0;
  })().catch(() => {});
  let fChain: Promise<unknown> = (async () => {
    if (folder?.state === 'ready') fBack = (await backupsIn(folder, stem).catch(() => []))[0]?.stamp.modified ?? 0;
  })().catch(() => {});
  const qB = <T>(fn: () => Promise<T>) => { const p = bChain.then(fn); bChain = p.catch(() => {}); return p; };
  const qF = <T>(fn: () => Promise<T>) => { const p = fChain.then(fn); fChain = p.catch(() => {}); return p; };
  /** Refuses when another window saved this project meanwhile. */
  const bPut = async (bytes: Uint8Array) => { const r = await browser.write(path, bytes, bKnown); if (r.ok) bKnown = r.stamp; return r; };
  const mine = () => format.zip(format.write(store.project));
  const copyName = () => `${stem} (dua versi, ${stampText(now())})${EXT}`;

  async function saveConflict(to: ProjectStore, bytes: Uint8Array) {
    const c = conflict!, r = await to.write(c.copyPath, bytes, c.copy);
    if (r.ok) { c.copy = r.stamp; delete c.error; }
    else { const msg = r.why === 'changed' ? 'The copy changed elsewhere.' : r.detail; c.error = msg; if (to === folder) fErr = msg; }
    setState();
  }

  async function saveBrowser() {
    try {
      if (left) return;
      const bytes = await mine();
      if (conflict?.target === 'browser') return await saveConflict(browser, bytes);
      if (bKnown && (await sha256(bytes)) === bKnown.hash) { bErr = ''; setState(); return; }
      if (bKnown && now() - bBack >= 600_000) {
        const old = await browser.read(path).catch(() => null);
        if (old && old.stamp.hash === bKnown.hash) await keepBrowser(old.bytes);
      }
      const r = await browser.write(path, bytes, bKnown);
      if (r.ok) { bKnown = r.stamp; bErr = ''; setState(); opts.onSaved?.(); }
      else if (r.why === 'changed') { bErr = ''; conflict = { target: 'browser', theirs: r.now, copyPath: copyName(), copy: null }; await saveConflict(browser, bytes); }
      else { bErr = r.detail; setState(); }
    } catch (e) { bErr = errMsg(e); setState(); }
  }

  async function readDriveFile() {
    if (!folder || folder.state !== 'ready') return { kind: 'unavailable' as const };
    try { return { kind: 'ok' as const, file: await folder.read(path) }; }
    catch (e) { if (isNotFound(e)) return { kind: 'missing' as const }; return { kind: 'err' as const, detail: errMsg(e) }; }
  }

  async function saveFolder() {
    if (!folder || left || folder.state !== 'ready') { setState(); return; }
    fSaving = true; fErr = ''; setState();
    try {
      const bytes = await mine();
      if (conflict?.target === 'folder') return await saveConflict(folder, bytes);
      const hash = await sha256(bytes);
      // Never adopt a Drive file without comparing it against the last synced hash.
      if (!fVerified) {
        const res = await readDriveFile();
        if (res.kind === 'err') { fDirty = true; fErr = res.detail; return; }
        if (res.kind === 'unavailable') return;
        if (res.kind === 'missing') { fKnown = null; }
        else {
          const fHash = res.file.stamp.hash ?? await sha256(res.file.bytes);
          const cmp = compare(hash, fHash, base.get(key()));
          if (cmp === 'same') { fKnown = res.file.stamp; fVerified = true; fDirty = fTimer !== undefined; base.set(key(), fHash); return; }
          if (cmp === 'mine') { fKnown = res.file.stamp; fVerified = true; }
          else { conflict = { target: 'folder', theirs: res.file.stamp, copyPath: copyName(), copy: null }; await saveConflict(folder, bytes); return; }
        }
      }
      if (fKnown && hash === fKnown.hash) { fDirty = fTimer !== undefined; base.set(key(), hash); return; }
      if (fKnown && (!backed || now() - fBack >= backupEvery)) {
        const old = await folder.read(path).catch(() => null);
        if (old && old.stamp.hash === fKnown.hash) await keepFolder(old.bytes);
      }
      const r = await folder.write(path, bytes, fKnown);
      if (r.ok) {
        fKnown = r.stamp; fVerified = true; fDirty = fTimer !== undefined;
        if (r.stamp.hash) base.set(key(), r.stamp.hash);
        if (!backed) await keepFolder(bytes);
      } else if (r.why === 'changed') {
        conflict = { target: 'folder', theirs: r.now, copyPath: copyName(), copy: null };
        await saveConflict(folder, bytes);
      } else { fDirty = true; fErr = r.detail; }
    } catch (e) { fDirty = true; fErr = errMsg(e); }
    finally { fSaving = false; setState(); }
  }

  const flushB = () => { clearTimeout(bTimer); bTimer = undefined; bLast = now(); return qB(saveBrowser); };
  const flushF = () => { clearTimeout(fTimer); fTimer = undefined; return qF(saveFolder); };
  const schedF = () => { if (folder?.state === 'ready') { clearTimeout(fTimer); fTimer = setTimeout(flushF, folderGap); } };

  const runReconcile = async (createIfMissing: boolean) => {
    if (!folder || folder.state !== 'ready') return setState();
    const fe = folderErrOf(folder);
    if (fe) { fErr = fe; fVerified = false; return setState(); }
    fErr = '';
    await bChain;
    const res = await readDriveFile();
    if (res.kind === 'err') { fErr = res.detail; fVerified = false; return setState(); }
    if (res.kind === 'unavailable') return setState();
    if (res.kind === 'missing') {
      fKnown = null;
      if (createIfMissing || bKnown !== null || store.rev > 0) { fDirty = true; await saveFolder(); }
      else { fVerified = false; setState(); }
      return;
    }
    const bytes = await mine(), myHash = await sha256(bytes);
    const f = res.file, fHash = f.stamp.hash ?? await sha256(f.bytes);
    const cmp = compare(myHash, fHash, base.get(key()));
    if (cmp === 'same') { fKnown = f.stamp; fVerified = true; fDirty = false; base.set(key(), myHash); setState(); }
    else if (cmp === 'mine') { fKnown = f.stamp; fVerified = true; fDirty = true; await saveFolder(); }
    // Never opened on this computer, or unchanged here since the last time: the one in Drive is the one to open.
    else if (store.rev === 0 && (cmp === 'theirs' || bKnown === null)) {
      const br = await bPut(f.bytes);
      if (!br.ok) { fErr = br.why === 'changed' ? 'This project is also open in another window.' : br.detail; fVerified = false; return setState(); }
      base.set(key(), fHash); fKnown = f.stamp; fVerified = true; fDirty = false;
      if (store.rev === 0) { setState(); opts.onReload?.(); return; }
      // I drew something in that very moment.
      conflict = { target: 'folder', theirs: f.stamp, copyPath: copyName(), copy: null };
      await saveConflict(folder, await mine());
    } else { conflict = { target: 'folder', theirs: f.stamp, copyPath: copyName(), copy: null }; await saveConflict(folder, bytes); }
  };

  setState();
  if (opts.needsFolderSave && !conflict) schedF();

  const api: SyncController = {
    state,
    changed() {
      bTimer ??= setTimeout(flushB, Math.max(0, bLast + 300 - now()));
      fDirty = true; schedF(); setState();
    },
    async saveNow() { await flushB(); if (folder?.state === 'ready') await flushF(); else setState(); return state.value; },
    attachFolder(next) {
      folder = next;
      fKnown = null; fVerified = false; fErr = folderErrOf(next);
      setState();
    },
    reconcile: () => qF(() => runReconcile(false)),
    onConnect: () => qF(async () => {
      if (!folder || folder.state !== 'ready') return setState();
      await flushB();
      const fe = folderErrOf(folder);
      if (fe) { fErr = fe; fVerified = false; return setState(); }
      await syncBrowserOnlyProjects(browser, folder, base).catch(() => {});
      await runReconcile(true);
    }),
    choose: (which) => (conflict?.target === 'folder' ? qF : qB)(async () => {
      if (!conflict) return;
      const c = conflict, isF = c.target === 'folder', to = isF ? folder! : browser, bytes = await mine();
      const backup = (b: Uint8Array) => (isF ? keepFolder(b, true) : keepBrowser(b));
      if (which === 'theirs') {
        const bk = await backup(bytes);
        if (!bk.ok) { c.error = `Could not back up your version (${bk.detail}). Both versions were kept.`; return setState(); }
        if (isF) {
          const th = await to.read(path).catch((e) => ({ err: errMsg(e) }));
          if ('err' in th) { c.error = `Could not read the other version (${th.err}). Both versions were kept.`; return setState(); }
          const br = await bPut(th.bytes);
          if (!br.ok) { c.error = `Could not save the other version (${br.why === 'changed' ? 'changed elsewhere' : br.detail}). Both versions were kept.`; return setState(); }
          if (th.stamp.hash) base.set(key(), th.stamp.hash);
          await to.drop(c.copyPath).catch(() => {});
        }
        conflict = null; left = true; fDirty = false; setState(); opts.onReload?.(); return;
      }
      const th = await to.read(path).catch((e) => ({ err: errMsg(e) }));
      if ('err' in th) { c.error = `Could not read the other version (${th.err}). Both versions were kept.`; return setState(); }
      const bk = await backup(th.bytes);
      if (!bk.ok) { c.error = `Could not back up the other version (${bk.detail}). Both versions were kept.`; return setState(); }
      const r = await to.write(path, bytes, th.stamp);
      if (!r.ok) { c.error = r.why === 'changed' ? 'The other version changed again. Try once more.' : r.detail; if (isF && r.why !== 'changed') fErr = r.detail; return setState(); }
      if (isF) {
        fKnown = r.stamp; fVerified = true; if (r.stamp.hash) base.set(key(), r.stamp.hash);
        const br = await bPut(bytes);
        if (br.ok) { bKnown = br.stamp; bErr = ''; } else bErr = br.why === 'changed' ? 'Browser copy changed elsewhere.' : br.detail;
      } else { bKnown = r.stamp; bErr = ''; }
      await to.drop(c.copyPath).catch(() => {});
      conflict = null; fDirty = false; fErr = ''; setState();
    }),
    backups: () => (folder?.state === 'ready' ? backupsIn(folder, stem).catch(() => backupsIn(browser, stem)) : backupsIn(browser, stem)),
  };

  store.onCommit(() => api.changed());
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const flush = () => { if (bTimer !== undefined) flushB(); if (fTimer !== undefined) flushF(); };
    const retry = () => {
      if (left || conflict) return;
      if (bErr) flushB();
      if (folder?.state !== 'ready') return;
      if (fDirty) flushF(); else if (fErr || !fVerified) api.reconcile();
    };
    addEventListener('pagehide', flush);
    addEventListener('focus', retry);
    addEventListener('online', retry);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }
  return api;
}

/** Renames a project safely: refuses to drop the old Drive file unless it still equals what was last synced. */
export async function renameProject(o: {
  oldPath: string; newPath: string; bytes: Uint8Array;
  sync: SyncController; browser: ProjectStore; folder: ProjectStore | null; base: BaseHashStore;
}): Promise<{ ok: true } | { ok: false; say: string }> {
  const { oldPath, newPath, bytes, sync, browser, folder, base } = o;
  if (sync.state.value.at === 'two-versions') return { ok: false, say: 'Resolve the two versions before renaming.' };
  const st = await sync.saveNow();
  if (st.at === 'two-versions') return { ok: false, say: 'This project changed in Drive. Resolve the two versions before renaming.' };
  if (st.at === 'browser-only' && st.failed) return { ok: false, say: 'Could not save this project before renaming. Nothing changed.' };
  const fReady = folder?.state === 'ready', oldKey = baseKey(folder, oldPath), synced = fReady ? base.get(oldKey) : null;
  if (fReady) {
    if (st.at !== 'saved') return { ok: false, say: 'Could not save to Drive before renaming. Nothing changed.' };
    if (!synced) return { ok: false, say: 'This project is not synced with Drive yet. Nothing changed.' };
    const check = await folder!.read(oldPath).catch(() => null);
    if (!check || (check.stamp.hash ?? await sha256(check.bytes)) !== synced) {
      return { ok: false, say: 'This project changed in Drive meanwhile. Nothing changed.' };
    }
  }
  const rb = await browser.write(newPath, bytes, null);
  if (!rb.ok) return { ok: false, say: 'The new name could not be saved. Nothing changed.' };
  if (fReady) {
    const rf = await folder!.write(newPath, bytes, null);
    if (!rf.ok) { await browser.drop(newPath).catch(() => {}); return { ok: false, say: 'The new name could not be saved to Drive. Nothing changed.' }; }
    const again = await folder!.read(oldPath).catch(() => null);
    if (!again || (again.stamp.hash ?? await sha256(again.bytes)) !== synced) {
      await folder!.drop(newPath).catch(() => {}); await browser.drop(newPath).catch(() => {});
      return { ok: false, say: 'This project changed in Drive meanwhile. Nothing changed.' };
    }
    if (rf.stamp.hash) base.set(baseKey(folder, newPath), rf.stamp.hash);
  }
  const oldBase = oldPath.slice(0, -EXT.length), newBase = newPath.slice(0, -EXT.length);
  const moveBackups = async (s: ProjectStore) => {
    if (s.state !== 'ready') return;
    for (const f of await backupsIn(s, oldBase).catch(() => [])) {
      const target = `backups/${newBase} ${f.path.slice(oldBase.length + 9)}`;
      const d = await s.read(f.path).catch(() => null);
      if (d) { const w = await s.write(target, d.bytes, null); if (w.ok) await s.drop(f.path).catch(() => {}); }
    }
  };
  await moveBackups(browser);
  if (fReady) await moveBackups(folder!);
  await browser.drop(oldPath).catch(() => {});
  if (fReady) await folder!.drop(oldPath).catch(() => {});
  base.remove?.(oldKey);
  return { ok: true };
}

/** Gives files with the old ending the new one. The old file goes only after the new one is read back and equal. */
export async function renameOldFiles(to: ProjectStore, moved: (from: string, to: string) => void = () => {}): Promise<void> {
  for (const f of await to.list()) {
    if (!f.path.endsWith(OLD_EXT)) continue;
    const stem = f.path.slice(0, -OLD_EXT.length), { bytes } = await to.read(f.path), hash = await sha256(bytes);
    // Another file already has the name: both stay.
    for (const next of [stem + EXT, `${stem} (old)${EXT}`]) {
      if (!(await to.write(next, bytes, null)).ok) continue;
      if ((await sha256((await to.read(next)).bytes)) !== hash) break;
      moved(f.path, next);
      await to.drop(f.path);
      break;
    }
  }
}

export type OpenProjectResult = { readonly ok: true } | { readonly ok: false; readonly say: string };

/** Ensures a project is readable in browser storage before opening; never lets a failed Drive read open an empty project. */
export async function prepareOpenProject(
  path: string,
  browser: ProjectStore,
  folder: ProjectStore | null,
  base: BaseHashStore,
): Promise<OpenProjectResult> {
  const name = path.endsWith(EXT) ? path.slice(0, -EXT.length) : path;
  const local = await browser.read(path).catch(() => null);
  if (local) return { ok: true };
  if (!folder || folder.state !== 'ready') {
    return { ok: false, say: `"${name}" isn't on this device yet. Connect Google Drive and try opening it again.` };
  }
  const remote = await folder.read(path).catch(() => null);
  if (!remote) {
    return { ok: false, say: `"${name}" couldn't be read from Google Drive. Check your connection or Drive permission and try again.` };
  }
  const written = await browser.write(path, remote.bytes, null).catch(() => null);
  if (!written || !written.ok) {
    return { ok: false, say: `"${name}" couldn't be saved to this browser before opening. Free up browser storage and try again.` };
  }
  if (remote.stamp.hash) base.set(baseKey(folder, path), remote.stamp.hash);
  return { ok: true };
}

export interface ThumbScheduler {
  markDirty(): void;
  flush(): Promise<void>;
  dispose(): void;
}

/** Runs thumbnail generation only when flushed (leave/hide) or at most once per minute in idle time. */
export function createThumbScheduler(opts: {
  readonly save: () => Promise<void> | void;
  readonly now?: () => number;
  readonly minGapMs?: number;
  readonly scheduleIdle?: (fn: () => void) => () => void;
}): ThumbScheduler {
  const now = opts.now ?? Date.now;
  const minGap = opts.minGapMs ?? 60_000;
  const idle = opts.scheduleIdle ?? ((fn) => {
    const g = globalThis as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof g.requestIdleCallback === 'function') {
      const id = g.requestIdleCallback(fn, { timeout: 2000 });
      return () => { g.cancelIdleCallback?.(id); };
    }
    const id = setTimeout(fn, 0);
    return () => clearTimeout(id);
  });

  let dirty = false;
  let lastSaved = now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelIdle: (() => void) | null = null;
  let running: Promise<void> | null = null;

  const clearPending = () => {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (cancelIdle) { cancelIdle(); cancelIdle = null; }
  };

  const runSave = (): Promise<void> => {
    if (!dirty) return running ?? Promise.resolve();
    clearPending();
    dirty = false;
    lastSaved = now();
    const p = Promise.resolve(opts.save()).catch(() => {}).finally(() => {
      if (running === p) running = null;
    });
    running = p;
    return p;
  };

  return {
    markDirty() {
      dirty = true;
      if (timer !== undefined || cancelIdle) return;
      const wait = Math.max(0, minGap - (now() - lastSaved));
      const kick = () => {
        timer = undefined;
        if (!dirty) return;
        cancelIdle = idle(() => {
          cancelIdle = null;
          void runSave();
        });
      };
      if (wait === 0) kick();
      else timer = setTimeout(kick, wait);
    },
    flush() {
      return runSave();
    },
    dispose() {
      clearPending();
      dirty = false;
    },
  };
}

export const STD_MASTER_KEY = 'bim-studio.master-std';
export const STD_MASTER_ID = 'mr-std';

/** Reads the saved standard master from localStorage and returns it as records ready to merge into an empty project (0 undo steps). */
export function readStandardMasterRecords(): Map<string, AnyRecord> | null {
  try {
    const raw = localStorage.getItem(STD_MASTER_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    const m = p?.master;
    if (p?.kind !== 'bim-master' || !m?.margins || !Array.isArray(m?.area) || m.area.length !== 4) return null;
    if (m.logos && (!Array.isArray(m.logos) || m.logos.some((lg: any) => !isValidLogoData(lg?.data)))) return null;
    const out = new Map<string, AnyRecord>();
    out.set(STD_MASTER_ID, { ...m, k: 'master', id: STD_MASTER_ID, order: 1 } as AnyRecord);
    if (Array.isArray(p.elements)) {
      p.elements.forEach((el: any, i: number) => {
        if (el && typeof el.k === 'string' && el.shape) {
          const id = `${el.k[0] ?? 'e'}-std-${i}`;
          out.set(id, { ...el, id, story: STD_MASTER_ID } as AnyRecord);
        }
      });
    }
    return out;
  } catch { return null; }
}

/** Returns an empty project seeded directly with the user's saved standard master (if any). */
export function withStandardMaster(project: Project): Project {
  const std = readStandardMasterRecords();
  if (!std) return project;
  const records = new Map(project.records);
  for (const [id, rec] of std) records.set(id, rec);
  return { ...project, records };
}

/** True for chunk-load errors or HTML sign-in pages returned instead of JS after a session expires. */
export const isVersionError = (e: unknown): boolean =>
  /dynamically imported|loading (?:css )?chunk|failed to fetch|mime type|unexpected token\s*'?</i.test(String(e instanceof Error ? e.message : e));

const BASE_EMPTY_RECORDS = emptyProject('Untitled').records;

/** True only when nothing has changed since the project was made (an untouched standard master still counts as empty). */
export function isProjectEmpty(project: Project): boolean {
  if (project.keptLines.length > 0) return false;
  const std = readStandardMasterRecords();
  const expectedSize = BASE_EMPTY_RECORDS.size + (std ? std.size : 0);
  if (project.records.size !== expectedSize) return false;
  for (const [id, baseRec] of BASE_EMPTY_RECORDS) {
    const rec = project.records.get(id);
    if (!rec || !same(rec, baseRec)) return false;
  }
  if (std) {
    for (const [id, stdRec] of std) {
      const rec = project.records.get(id);
      if (!rec || !same(rec, stdRec)) return false;
    }
  }
  return true;
}
