import { createStore, get, set } from 'idb-keyval';
import type { ProjectStore, Stamp, StoredFile, WriteResult } from '../contracts';
import { sha256 } from './browser';

export interface Writable {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
export interface FileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<Writable>;
}
export interface DirHandle {
  readonly kind?: 'directory';
  readonly name: string;
  queryPermission?(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandle>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterable<DirHandle | FileHandle>;
}

export interface FolderStore extends ProjectStore {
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

const ROOT = 'BIM Studio';
const HANDLE_KEY = 'drive-handle';
const permErr = (e: unknown) => e instanceof Error && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
const notFound = (e: unknown) => e instanceof Error && e.name === 'NotFoundError';
const missingErr = (e: unknown) => e instanceof Error && (e.name === 'NotFoundError' || e.name === 'InvalidStateError');
const quotaErr = (e: unknown) => e instanceof Error && (e.name === 'QuotaExceededError' || /quota|space|full/i.test(e.message));

function splitPath(path: string): { dirs: readonly string[]; file: string } {
  if (path.startsWith('backups/')) return { dirs: [ROOT, 'backups'], file: path.slice(8) };
  if (path === 'settings.json' || path.startsWith('settings.damaged-')) return { dirs: [ROOT], file: path };
  return { dirs: [ROOT, 'projects'], file: path };
}

const readBytes = async (f: File) => new Uint8Array(await f.arrayBuffer());

export function createFolderStore(opts: FolderOpts = {}): FolderStore {
  // Separate DB from browserStore() so v1 object stores stay compatible.
  const db = typeof indexedDB !== 'undefined' && !opts.loadHandle && !opts.saveHandle
    ? createStore('bim-studio-folder', 'meta')
    : undefined;
  const loadHandle = opts.loadHandle ?? (async () => (db ? get<DirHandle>(HANDLE_KEY, db) : undefined));
  const saveHandle = opts.saveHandle ?? (async (h: DirHandle) => { if (db) await set(HANDLE_KEY, h, db); });
  const defaultPick = async (): Promise<DirHandle> => {
    const picker = (globalThis as { showDirectoryPicker?: (o: { id: string; mode: string }) => Promise<DirHandle> }).showDirectoryPicker;
    if (!picker) throw new Error('This browser cannot pick a folder.');
    return picker({ id: 'bim-studio', mode: 'readwrite' });
  };
  const doPick = opts.pick ?? defaultPick;

  let handle: DirHandle | null = null;
  let state: ProjectStore['state'] = 'unavailable';

  const classify = (e: unknown): WriteResult => {
    if (permErr(e)) {
      state = 'needs-permission';
      return { ok: false, why: 'denied', detail: 'Permission to the Google Drive folder was lost.' };
    }
    if (quotaErr(e)) return { ok: false, why: 'failed', detail: 'The drive is full.' };
    if (missingErr(e)) return { ok: false, why: 'missing-folder', detail: 'The Google Drive folder could not be found.' };
    return { ok: false, why: 'failed', detail: e instanceof Error ? e.message : String(e) };
  };

  async function dirOf(dirs: readonly string[], create: boolean): Promise<DirHandle> {
    if (!handle) throw Object.assign(new Error('No Google Drive folder is connected.'), { name: 'NotFoundError' });
    let cur = handle;
    for (const part of dirs) cur = await cur.getDirectoryHandle(part, { create });
    return cur;
  }

  async function ensureDirs() {
    await dirOf([ROOT, 'projects'], true);
    await dirOf([ROOT, 'backups'], true);
  }

  async function listDir(dirs: readonly string[], prefix: string, out: StoredFile[]) {
    let dir: DirHandle;
    try { dir = await dirOf(dirs, false); } catch (e) {
      if (permErr(e)) { state = 'needs-permission'; throw e; }
      if (notFound(e)) return;
      throw e;
    }
    for await (const entry of dir.values()) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.denah')) continue;
      const f = await (entry as FileHandle).getFile();
      out.push({ path: prefix + entry.name, stamp: { modified: f.lastModified, size: f.size } });
    }
  }

  async function activate(h: DirHandle): Promise<boolean> {
    handle = h;
    state = 'ready';
    try { await ensureDirs(); } catch (e) {
      if (permErr(e)) { state = 'needs-permission'; return false; }
      // Missing/unmounted drive: keep handle ready so saves report missing-folder and retry later.
    }
    return true;
  }

  async function pick(): Promise<boolean> {
    try {
      const h = await doPick();
      await saveHandle(h);
      return await activate(h);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return false;
      throw e;
    }
  }

  const store: FolderStore = {
    name: 'folder',
    get state() { return state; },
    get folderName() { return handle?.name ?? null; },
    get hasHandle() { return handle !== null; },

    async init() {
      const saved = await loadHandle().catch(() => undefined);
      if (!saved) { handle = null; state = 'unavailable'; return; }
      handle = saved;
      if (!saved.queryPermission) { await activate(saved); return; }
      try {
        const p = await saved.queryPermission({ mode: 'readwrite' });
        if (p === 'granted') await activate(saved);
        else state = 'needs-permission';
      } catch {
        state = 'needs-permission';
      }
    },

    pick,

    async connect() {
      if (!handle) return pick();
      if (!handle.requestPermission) return activate(handle);
      try {
        const p = await handle.requestPermission({ mode: 'readwrite' });
        if (p === 'granted') return await activate(handle);
        state = 'needs-permission';
        return false;
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return false;
        state = 'needs-permission';
        return false;
      }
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
        const { dirs, file } = splitPath(path);
        const dir = await dirOf(dirs, false);
        const fh = await dir.getFileHandle(file, { create: false });
        const f = await fh.getFile();
        const bytes = await readBytes(f);
        const hash = await sha256(bytes);
        return { bytes, stamp: { modified: f.lastModified, size: f.size, hash } };
      } catch (e) {
        if (permErr(e)) state = 'needs-permission';
        throw e;
      }
    },

    async write(path, bytes, expected) {
      if (!handle) return { ok: false, why: 'missing-folder', detail: 'No Google Drive folder is connected.' };
      if (state === 'needs-permission') return { ok: false, why: 'denied', detail: 'Permission to the Google Drive folder is needed.' };
      const myHash = await sha256(bytes);
      const { dirs, file } = splitPath(path);
      let dir: DirHandle;
      try { dir = await dirOf(dirs, true); } catch (e) { return classify(e); }

      let existing: FileHandle | null = null;
      try { existing = await dir.getFileHandle(file, { create: false }); } catch (e) {
        if (!notFound(e)) return classify(e);
      }
      if (existing) {
        let f: File;
        try { f = await existing.getFile(); } catch (e) { return classify(e); }
        const quickMatch = expected !== null && f.lastModified === expected.modified && f.size === expected.size;
        if (!quickMatch) {
          let nowBytes: Uint8Array;
          try { nowBytes = await readBytes(f); } catch (e) { return classify(e); }
          const nowHash = await sha256(nowBytes);
          const now: Stamp = { modified: f.lastModified, size: f.size, hash: nowHash };
          if (expected === null) {
            if (nowHash === myHash) return { ok: true, stamp: now };
            return { ok: false, why: 'changed', now };
          }
          if (!expected.hash || nowHash !== expected.hash) return { ok: false, why: 'changed', now };
        }
      }

      let fh: FileHandle;
      try { fh = existing ?? await dir.getFileHandle(file, { create: true }); } catch (e) { return classify(e); }
      let w: Writable;
      try { w = await fh.createWritable(); } catch (e) { return classify(e); }
      try {
        await w.write(bytes);
        await w.close();
      } catch (e) {
        await w.abort().catch(() => {});
        return classify(e);
      }

      // Read back and verify so a half-written file is never reported as saved.
      try {
        const checkFile = await fh.getFile();
        const checkBytes = await readBytes(checkFile);
        const checkHash = await sha256(checkBytes);
        if (checkBytes.length !== bytes.length || checkHash !== myHash) {
          return { ok: false, why: 'failed', detail: 'The written file did not match after saving. Your work is still safe in this browser.' };
        }
        state = 'ready';
        return { ok: true, stamp: { modified: checkFile.lastModified, size: checkFile.size, hash: checkHash } };
      } catch (e) {
        return classify(e);
      }
    },

    async drop(path) {
      if (!handle || state !== 'ready') return;
      try {
        const { dirs, file } = splitPath(path);
        const dir = await dirOf(dirs, false);
        await dir.removeEntry(file);
      } catch (e) {
        if (permErr(e)) { state = 'needs-permission'; throw e; }
        if (!notFound(e)) throw e;
      }
    },
  };
  return store;
}
