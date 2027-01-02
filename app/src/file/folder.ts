import { createStore, get, set } from 'idb-keyval';
import type { ProjectStore, Stamp, StoredFile, WriteResult } from '../contracts';
import { sha256 } from './browser';
import { EXT, OLD_EXT } from './format';

export interface Writable { write(data: Uint8Array): Promise<void>; close(): Promise<void>; abort(): Promise<void> }
export interface FileHandle { readonly kind: 'file'; readonly name: string; getFile(): Promise<File>; createWritable(): Promise<Writable> }
export interface DirHandle {
  readonly kind?: 'directory';
  readonly name: string;
  queryPermission?(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  isSameEntry?(other: DirHandle): Promise<boolean>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandle>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterable<DirHandle | FileHandle>;
}
export interface FolderStore extends ProjectStore {
  readonly id: string;
  readonly error: string;
  readonly folderName: string | null;
  readonly hasHandle: boolean;
  init(): Promise<void>;
  pick(): Promise<boolean>;
}
export interface FolderOpts {
  pick?(): Promise<DirHandle>;
  loadHandle?(): Promise<DirHandle | undefined>;
  saveHandle?(h: DirHandle): Promise<void>;
}

// The app's old name stays here and in every stored key: with a new one, nobody would find their projects.
const ROOT = 'BIM Studio', KEY = 'drive-handle', ID_KEY = 'drive-id';
const newId = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const isErr = (e: unknown, ...names: string[]) => e instanceof Error && names.includes(e.name);
const isPerm = (e: unknown) => isErr(e, 'NotAllowedError', 'SecurityError');
const isMissing = (e: unknown) => isErr(e, 'NotFoundError', 'InvalidStateError');
const isQuota = (e: unknown) => e instanceof Error && (e.name === 'QuotaExceededError' || /quota|space|full/i.test(e.message));
const toBytes = async (f: File) => new Uint8Array(await f.arrayBuffer());
const split = (p: string) =>
  p.startsWith('backups/') ? [[ROOT, 'backups'], p.slice(8)] as const
  : p === 'settings.json' || p.startsWith('settings.damaged-') ? [[ROOT], p] as const
  : [[ROOT, 'projects'], p] as const;

export function createFolderStore(opts: FolderOpts = {}): FolderStore {
  // Separate DB from browserStore() so its v1 object store stays untouched.
  const db = typeof indexedDB !== 'undefined' && !opts.loadHandle && !opts.saveHandle ? createStore('bim-studio-folder', 'meta') : undefined;
  const load = opts.loadHandle ?? (async () => (db ? get<DirHandle>(KEY, db) : undefined));
  const save = opts.saveHandle ?? (async (h: DirHandle) => { if (db) await set(KEY, h, db); });
  const loadId = async () => (db ? get<string>(ID_KEY, db) : undefined);
  const saveId = async (v: string) => { if (db) await set(ID_KEY, v, db); };
  const doPick = opts.pick ?? (async () => {
    const fn = (globalThis as { showDirectoryPicker?: (o: { id: string; mode: string }) => Promise<DirHandle> }).showDirectoryPicker;
    if (!fn) throw new Error('This browser cannot pick a folder.');
    return fn({ id: 'bim-studio', mode: 'readwrite' });
  });

  let handle: DirHandle | null = null, state: ProjectStore['state'] = 'unavailable', folderId = newId(), lastError = '';

  const fail = (e: unknown): WriteResult => {
    if (isPerm(e)) { state = 'needs-permission'; lastError = 'Drive permission lost.'; return { ok: false, why: 'denied', detail: lastError }; }
    if (isQuota(e)) { lastError = 'The drive is full.'; return { ok: false, why: 'failed', detail: lastError }; }
    if (isMissing(e)) { lastError = 'Drive folder not found.'; return { ok: false, why: 'missing-folder', detail: lastError }; }
    lastError = e instanceof Error ? e.message : String(e);
    return { ok: false, why: 'failed', detail: lastError };
  };

  async function dirOf(dirs: readonly string[], create: boolean) {
    if (!handle) throw Object.assign(new Error('No Drive folder connected.'), { name: 'NotFoundError' });
    let cur = handle;
    for (const part of dirs) cur = await cur.getDirectoryHandle(part, { create });
    return cur;
  }

  async function activate(h: DirHandle) {
    handle = h; state = 'ready'; lastError = '';
    try { await dirOf([ROOT, 'projects'], true); await dirOf([ROOT, 'backups'], true); return true; }
    catch (e) { fail(e); return false; }
  }

  async function listDir(dirs: readonly string[], prefix: string, out: StoredFile[]) {
    let dir: DirHandle;
    try { dir = await dirOf(dirs, false); } catch (e) {
      if (isPerm(e)) { state = 'needs-permission'; lastError = 'Drive permission lost.'; throw e; }
      if (isErr(e, 'NotFoundError')) return;
      throw e;
    }
    for await (const e of dir.values()) {
      if (e.kind !== 'file' || !(e.name.endsWith(EXT) || e.name.endsWith(OLD_EXT))) continue;
      const f = await (e as FileHandle).getFile();
      out.push({ path: prefix + e.name, stamp: { modified: f.lastModified, size: f.size } });
    }
  }

  const pick = async () => {
    try {
      const prev = handle, h = await doPick();
      const same = prev && h.isSameEntry ? await h.isSameEntry(prev).catch(() => false) : false;
      if (!same) { folderId = newId(); await saveId(folderId).catch(() => {}); }
      await save(h);
      return await activate(h);
    } catch (e) { if (isErr(e, 'AbortError')) return false; throw e; }
  };

  return {
    name: 'folder',
    get id() { return folderId; },
    get error() { return lastError; },
    get state() { return state; },
    get folderName() { return handle?.name ?? null; },
    get hasHandle() { return handle !== null; },

    async init() {
      const [saved, sid] = await Promise.all([load().catch(() => undefined), loadId().catch(() => undefined)]);
      if (sid) folderId = sid;
      else if (saved) { folderId = newId(); await saveId(folderId).catch(() => {}); }
      if (!saved) { handle = null; state = 'unavailable'; return; }
      handle = saved;
      if (!saved.queryPermission) { await activate(saved); return; }
      try {
        if ((await saved.queryPermission({ mode: 'readwrite' })) === 'granted') await activate(saved);
        else { state = 'needs-permission'; lastError = 'Drive permission needed.'; }
      } catch { state = 'needs-permission'; lastError = 'Drive permission needed.'; }
    },
    pick,
    async connect() {
      if (!handle) return pick();
      if (!handle.requestPermission) return activate(handle);
      try {
        if ((await handle.requestPermission({ mode: 'readwrite' })) === 'granted') return await activate(handle);
        state = 'needs-permission'; lastError = 'Drive permission needed.'; return false;
      } catch (e) { if (!isErr(e, 'AbortError')) { state = 'needs-permission'; lastError = 'Drive permission needed.'; } return false; }
    },
    async list() {
      if (!handle || state !== 'ready') return [];
      const out: StoredFile[] = [];
      await listDir([ROOT, 'projects'], '', out);
      await listDir([ROOT, 'backups'], 'backups/', out);
      return out;
    },
    async read(path) {
      try {
        const [dirs, file] = split(path);
        const f = await (await (await dirOf(dirs, false)).getFileHandle(file, { create: false })).getFile();
        const bytes = await toBytes(f);
        lastError = '';
        return { bytes, stamp: { modified: f.lastModified, size: f.size, hash: await sha256(bytes) } };
      } catch (e) { if (isPerm(e)) { state = 'needs-permission'; lastError = 'Drive permission lost.'; } throw e; }
    },
    async write(path, bytes, expected) {
      if (!handle) return { ok: false, why: 'missing-folder', detail: 'No Drive folder connected.' };
      if (state === 'needs-permission') return { ok: false, why: 'denied', detail: 'Drive permission needed.' };
      const myHash = await sha256(bytes), [dirs, file] = split(path);
      try {
        const dir = await dirOf(dirs, true);
        let existing: FileHandle | null = null;
        try { existing = await dir.getFileHandle(file, { create: false }); } catch (e) { if (!isErr(e, 'NotFoundError')) return fail(e); }
        if (existing) {
          const f = await existing.getFile();
          if (expected === null || f.lastModified !== expected.modified || f.size !== expected.size) {
            const hash = await sha256(await toBytes(f)), now: Stamp = { modified: f.lastModified, size: f.size, hash };
            if (expected === null ? hash === myHash : false) { lastError = ''; return { ok: true, stamp: now }; }
            if (expected === null || !expected.hash || hash !== expected.hash) return { ok: false, why: 'changed', now };
          }
        }
        const fh = existing ?? await dir.getFileHandle(file, { create: true });
        const w = await fh.createWritable();
        try { await w.write(bytes); await w.close(); } catch (e) { await w.abort().catch(() => {}); return fail(e); }
        const cf = await fh.getFile(), cb = await toBytes(cf), ch = await sha256(cb);
        if (cb.length !== bytes.length || ch !== myHash) {
          lastError = 'Saved file did not match. Your work is safe in this browser.';
          return { ok: false, why: 'failed', detail: lastError };
        }
        state = 'ready'; lastError = '';
        return { ok: true, stamp: { modified: cf.lastModified, size: cf.size, hash: ch } };
      } catch (e) { return fail(e); }
    },
    async drop(path) {
      if (!handle || state !== 'ready') return;
      try { const [dirs, file] = split(path); await (await dirOf(dirs, false)).removeEntry(file); }
      catch (e) { if (isPerm(e)) { state = 'needs-permission'; lastError = 'Drive permission lost.'; throw e; } if (!isErr(e, 'NotFoundError')) throw e; }
    },
  };
}
