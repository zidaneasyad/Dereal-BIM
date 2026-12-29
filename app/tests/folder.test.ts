import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ProjectStore, Stamp, StoredFile, WriteResult } from '../src/contracts';
import { createStore } from '../src/core/store';
import { sha256 } from '../src/file/browser';
import { createFolderStore, type DirHandle, type FileHandle, type Writable } from '../src/file/folder';
import { format } from '../src/file/format';
import { createSync, pruneBackups, resolveOnOpen, syncBrowserOnlyProjects, type BaseHashStore } from '../src/file/sync';
import { emptyProject } from '../src/library/start';
import { createSettings } from '../src/settings/settings';
import { parsePersonalSettings } from '../src/file/settings-sync';

const enc = new TextEncoder();
const dec = new TextDecoder();
const err = (name: string, msg = name) => Object.assign(new Error(msg), { name });

interface FakeFile { bytes: Uint8Array; modified: number }
interface FakeNode { dirs: Map<string, FakeNode>; files: Map<string, FakeFile> }
interface FakeFaults {
  permission: PermissionState;
  gone: boolean;
  diskFull: boolean;
  failMidWrite: 'none' | 'throw' | 'truncate';
  clock: number;
}

function makeFakeDir(name = 'DriveRoot') {
  const root: FakeNode = { dirs: new Map(), files: new Map() };
  const faults: FakeFaults = { permission: 'granted', gone: false, diskFull: false, failMidWrite: 'none', clock: 1_700_000_000_000 };

  const checkAccess = () => {
    if (faults.permission !== 'granted') throw err('NotAllowedError', 'Permission denied');
    if (faults.gone) throw err('NotFoundError', 'Folder missing');
  };

  const makeFileHandle = (node: FakeNode, fname: string): FileHandle => ({
    kind: 'file',
    name: fname,
    async getFile() {
      checkAccess();
      const f = node.files.get(fname);
      if (!f) throw err('NotFoundError', `No file ${fname}`);
      const copy = f.bytes.slice();
      return { size: copy.length, lastModified: f.modified, arrayBuffer: async () => copy.buffer } as unknown as File;
    },
    async createWritable(): Promise<Writable> {
      checkAccess();
      let staged: Uint8Array | null = null;
      return {
        async write(data) {
          checkAccess();
          if (faults.diskFull) throw err('QuotaExceededError', 'Disk full');
          if (faults.failMidWrite === 'throw') throw err('AbortError', 'Stopped mid-write');
          staged = faults.failMidWrite === 'truncate' ? data.slice(0, Math.max(0, Math.floor(data.length / 2))) : data.slice();
        },
        async close() {
          checkAccess();
          if (staged) node.files.set(fname, { bytes: staged, modified: ++faults.clock });
        },
        async abort() { staged = null; },
      };
    },
  });

  const makeDirHandle = (node: FakeNode, dname: string): DirHandle => ({
    kind: 'directory',
    name: dname,
    queryPermission: async () => faults.permission,
    requestPermission: async () => faults.permission,
    async getDirectoryHandle(child, opts) {
      checkAccess();
      let next = node.dirs.get(child);
      if (!next) {
        if (!opts?.create) throw err('NotFoundError', `No dir ${child}`);
        next = { dirs: new Map(), files: new Map() };
        node.dirs.set(child, next);
      }
      return makeDirHandle(next, child);
    },
    async getFileHandle(child, opts) {
      checkAccess();
      if (!node.files.has(child)) {
        if (!opts?.create) throw err('NotFoundError', `No file ${child}`);
        node.files.set(child, { bytes: new Uint8Array(), modified: ++faults.clock });
      }
      return makeFileHandle(node, child);
    },
    async removeEntry(child) {
      checkAccess();
      if (!node.files.delete(child) && !node.dirs.delete(child)) throw err('NotFoundError', `No entry ${child}`);
    },
    async *values() {
      checkAccess();
      for (const [k, v] of node.dirs) yield makeDirHandle(v, k);
      for (const k of node.files.keys()) yield makeFileHandle(node, k);
    },
  });

  const putRaw = (parts: string[], bytes: Uint8Array, modified = ++faults.clock) => {
    let cur = root;
    for (const d of parts.slice(0, -1)) {
      let next = cur.dirs.get(d);
      if (!next) { next = { dirs: new Map(), files: new Map() }; cur.dirs.set(d, next); }
      cur = next;
    }
    cur.files.set(parts.at(-1)!, { bytes: bytes.slice(), modified });
  };
  const getRaw = (parts: string[]) => {
    let cur: FakeNode | undefined = root;
    for (const d of parts.slice(0, -1)) cur = cur?.dirs.get(d);
    return cur?.files.get(parts.at(-1)!);
  };

  return { root, faults, handle: makeDirHandle(root, name), putRaw, getRaw };
}

function makeMemStore(): ProjectStore {
  const files = new Map<string, { bytes: Uint8Array; stamp: Stamp }>();
  let clock = 1000;
  return {
    name: 'browser',
    state: 'ready',
    connect: async () => true,
    list: async () => [...files].map(([path, e]) => ({ path, stamp: e.stamp })),
    drop: async (path) => { files.delete(path); },
    async read(path) {
      const e = files.get(path);
      if (!e) throw err('NotFoundError', `No file ${path}`);
      return e;
    },
    async write(path, bytes, expected) {
      const hash = await sha256(bytes);
      const old = files.get(path);
      if (old && old.stamp.hash !== hash && old.stamp.hash !== expected?.hash) {
        return { ok: false, why: 'changed', now: old.stamp } satisfies WriteResult;
      }
      const stamp: Stamp = { modified: ++clock, size: bytes.length, hash };
      files.set(path, { bytes: bytes.slice(), stamp });
      return { ok: true, stamp };
    },
  };
}

function makeBase(): BaseHashStore {
  const m = new Map<string, string>();
  return { get: (p) => m.get(p) ?? null, set: (p, h) => { m.set(p, h); }, remove: (p) => { m.delete(p); } };
}

const zipProject = (name: string) => format.zip(format.write(emptyProject(name)));
const bumpStore = (store: ReturnType<typeof createStore>, name: string) => {
  const tx = store.begin('Rename', 'user');
  tx.put({ k: 'guide', id: `g${store.rev + 1}`, at: [store.rev, 0], angle: 0 });
  store.commit(tx);
  return name;
};

afterEach(() => { vi.useRealTimers(); });

describe('folder store and sync', () => {
  test('1. normal save creates subfolders, debounces 50 edits to one Drive write, verifies read-back, and creates/prunes backups', async () => {
    vi.useFakeTimers();
    const fake = makeFakeDir();
    let saved: DirHandle | undefined;
    const folder = createFolderStore({ pick: async () => fake.handle, loadHandle: async () => saved, saveHandle: async (h) => { saved = h; } });
    expect(await folder.pick()).toBe(true);
    expect(fake.root.dirs.get('BIM Studio')?.dirs.has('projects')).toBe(true);
    expect(fake.root.dirs.get('BIM Studio')?.dirs.has('backups')).toBe(true);

    const browser = makeMemStore();
    const base = makeBase();
    const store = createStore(emptyProject('Rumah'), () => undefined);
    const sync = createSync(store, browser, 'Rumah.denah', { folder, base, folderGapMs: 4000 });
    const writes = vi.spyOn(folder, 'write');

    for (let i = 0; i < 50; i++) {
      bumpStore(store, 'Rumah');
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(writes).not.toHaveBeenCalled();
    expect(sync.state.value.at).toBe('waiting');

    await vi.advanceTimersByTimeAsync(4000);
    vi.useRealTimers();
    await sync.saveNow();
    expect(sync.state.value.at).toBe('saved');
    const projectWrites = writes.mock.calls.filter(([p]) => p === 'Rumah.denah');
    expect(projectWrites).toHaveLength(1);
    expect(fake.getRaw(['BIM Studio', 'projects', 'Rumah.denah'])).toBeDefined();
    expect((await sync.backups()).length).toBe(1);

    // Retention keeps latest 20 plus 1 per calendar day for 30 days.
    const now = Date.UTC(2026, 11, 29, 12, 0);
    const day = 24 * 60 * 60_000;
    const many: StoredFile[] = [
      ...Array.from({ length: 22 }, (_, i) => ({ path: `backups/R ${i}.denah`, stamp: { modified: now - i * 60_000, size: 10 } })),
      { path: 'backups/R old-same-day-1.denah', stamp: { modified: now - 5 * day, size: 10 } },
      { path: 'backups/R old-same-day-2.denah', stamp: { modified: now - 5 * day - 3600_000, size: 10 } },
      { path: 'backups/R too-old.denah', stamp: { modified: now - 40 * day, size: 10 } },
    ];
    const dropped = pruneBackups(many, now).map((f) => f.path);
    expect(dropped).toContain('backups/R old-same-day-2.denah');
    expect(dropped).toContain('backups/R too-old.denah');
    expect(dropped).not.toContain('backups/R old-same-day-1.denah');
  });

  test('2. changed elsewhere never overwrites and ignores mtime-only changes with identical hash', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const browser = makeMemStore();
    const base = makeBase();
    const store = createStore(emptyProject('Villa'), () => undefined);
    const sync = createSync(store, browser, 'Villa.denah', { folder, base });

    bumpStore(store, 'Villa');
    await sync.saveNow();
    expect(sync.state.value.at).toBe('saved');

    // Touch mtime without changing content: no false conflict.
    const f = fake.getRaw(['BIM Studio', 'projects', 'Villa.denah'])!;
    f.modified += 9999;
    bumpStore(store, 'Villa');
    await sync.saveNow();
    expect(sync.state.value.at).toBe('saved');

    // External content edit: never overwrites original, saves second version beside it.
    const outside = await zipProject('Villa Outside');
    fake.putRaw(['BIM Studio', 'projects', 'Villa.denah'], outside, f.modified + 5000);
    bumpStore(store, 'Villa');
    const st = await sync.saveNow();
    expect(st.at).toBe('two-versions');
    expect(fake.getRaw(['BIM Studio', 'projects', 'Villa.denah'])!.bytes).toEqual(outside);
    if (st.at === 'two-versions') expect(fake.getRaw(['BIM Studio', 'projects', st.copyPath])).toBeDefined();
  });

  test('3. permission lost keeps saving in browser and reconnect flushes to Drive', async () => {
    const fake = makeFakeDir();
    fake.faults.permission = 'prompt';
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    expect(folder.state).toBe('needs-permission');

    const browser = makeMemStore();
    const base = makeBase();
    const store = createStore(emptyProject('Kantor'), () => undefined);
    const sync = createSync(store, browser, 'Kantor.denah', { folder, base });
    bumpStore(store, 'Kantor');
    const st = await sync.saveNow();
    expect(st.at).toBe('browser-only');
    if (st.at === 'browser-only') expect(st.needsPermission).toBe(true);
    expect((await browser.list()).some((f) => f.path === 'Kantor.denah')).toBe(true);

    fake.faults.permission = 'granted';
    expect(await folder.connect()).toBe(true);
    await sync.onConnect();
    expect(sync.state.value.at).toBe('saved');
    expect(fake.getRaw(['BIM Studio', 'projects', 'Kantor.denah'])).toBeDefined();
  });

  test('4. folder gone keeps work in browser and reports browser-only', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    fake.faults.gone = true;

    const browser = makeMemStore();
    const store = createStore(emptyProject('Toko'), () => undefined);
    const sync = createSync(store, browser, 'Toko.denah', { folder, base: makeBase() });
    bumpStore(store, 'Toko');
    const st = await sync.saveNow();
    expect(st.at).toBe('browser-only');
    expect((await browser.list()).some((f) => f.path === 'Toko.denah')).toBe(true);

    fake.faults.gone = false;
    expect((await sync.saveNow()).at).toBe('saved');
  });

  test('5. disk full aborts write and keeps previous Drive copy intact', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const initial = await zipProject('Rumah A');
    const first = await folder.write('Rumah A.denah', initial, null);
    expect(first.ok).toBe(true);

    fake.faults.diskFull = true;
    const res = await folder.write('Rumah A.denah', await zipProject('Rumah A v2'), first.ok ? first.stamp : null);
    expect(res.ok).toBe(false);
    expect(fake.getRaw(['BIM Studio', 'projects', 'Rumah A.denah'])!.bytes).toEqual(initial);
  });

  test('6. interrupted writes abort or fail read-back verification', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const safe = await zipProject('Safe');
    const ok = await folder.write('Safe.denah', safe, null);
    expect(ok.ok).toBe(true);

    fake.faults.failMidWrite = 'throw';
    const thrown = await folder.write('Safe.denah', await zipProject('New1'), ok.ok ? ok.stamp : null);
    expect(thrown.ok).toBe(false);
    expect(fake.getRaw(['BIM Studio', 'projects', 'Safe.denah'])!.bytes).toEqual(safe);

    fake.faults.failMidWrite = 'truncate';
    const half = await folder.write('Safe.denah', await zipProject('New2'), ok.ok ? ok.stamp : null);
    expect(half.ok).toBe(false);
    if (!half.ok && half.why === 'failed') expect(half.detail).toMatch(/did not match/);
  });

  test('7. resolveOnOpen picks newer side or flags two versions, and choose resolves safely', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const browser = makeMemStore();
    const base = makeBase();
    const v0 = await zipProject('V0');
    const v1 = await zipProject('V1');
    const v2 = await zipProject('V2');

    // Both changed since v0 -> conflict.
    const br0 = await browser.write('Proyek.denah', v1, null);
    fake.putRaw(['BIM Studio', 'projects', 'Proyek.denah'], v2);
    base.set('Proyek.denah', await sha256(v0));
    const opened = await resolveOnOpen('Proyek.denah', browser, folder, base);
    expect(opened.kind).toBe('conflict');
    expect(br0.ok).toBe(true);

    // Folder newer while browser matches base -> folder wins.
    const br1 = await browser.write('B.denah', v0, null);
    fake.putRaw(['BIM Studio', 'projects', 'B.denah'], v1);
    base.set('B.denah', await sha256(v0));
    const rFolder = await resolveOnOpen('B.denah', browser, folder, base);
    expect(rFolder.kind).toBe('ok');
    if (rFolder.kind === 'ok') expect(rFolder.bytes).toEqual(v1);
    expect(br1.ok).toBe(true);

    // Choose mine backs up theirs, writes mine, and drops copy.
    const reloaded = vi.fn();
    const store = createStore(emptyProject('Mine'), () => undefined);
    if (opened.kind !== 'conflict') throw new Error('Expected conflict');
    const sync = createSync(store, browser, 'Proyek.denah', { folder, base, initialConflict: opened.conflict, onReload: reloaded });
    await sync.choose('mine');
    expect(sync.state.value.at).toBe('saved');
    expect(fake.getRaw(['BIM Studio', 'projects', opened.conflict.copyPath])).toBeUndefined();
    expect((await sync.backups()).length).toBeGreaterThanOrEqual(1);
    expect(reloaded).not.toHaveBeenCalled();
  });

  test('8. first connection copies browser-only projects to Drive without deleting browser copies', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const browser = makeMemStore();
    const base = makeBase();

    await browser.write('LocalOnly.denah', await zipProject('LocalOnly'), null);
    fake.putRaw(['BIM Studio', 'projects', 'FromOtherPC.denah'], await zipProject('FromOtherPC'));

    const copied = await syncBrowserOnlyProjects(browser, folder, base);
    expect(copied).toEqual(['LocalOnly.denah']);
    expect((await browser.list()).map((f) => f.path)).toContain('LocalOnly.denah');
    const folderPaths = (await folder.list()).map((f) => f.path);
    expect(folderPaths).toContain('LocalOnly.denah');
    expect(folderPaths).toContain('FromOtherPC.denah');
  });

  test('9. settings sync merges by newest timestamp, keeps unknown keys, and preserves damaged files', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();

    // Damaged settings.json -> renamed copy kept, app continues cleanly.
    const bad = enc.encode('{not valid json');
    fake.putRaw(['BIM Studio', 'settings.json'], bad);
    const store = createStore(emptyProject('S'), () => undefined);
    const settings = createSettings(store);
    settings.set('units.length', 'm');
    await settings.syncWith(folder);
    const rootFiles = [...fake.root.dirs.get('BIM Studio')!.files.keys()];
    expect(rootFiles.some((n) => n.startsWith('settings.damaged-'))).toBe(true);
    expect(parsePersonalSettings(fake.getRaw(['BIM Studio', 'settings.json'])!.bytes)).not.toBeNull();

    // Merge remote newer key + unknown key while preserving newer local key.
    const now = Date.now();
    const remote = { settings: 1, values: { theme: { v: 'dark', at: now + 5000 }, 'units.length': { v: 'cm', at: 1 }, 'future.key': { v: 42, at: 10 } } };
    fake.putRaw(['BIM Studio', 'settings.json'], enc.encode(JSON.stringify(remote)));
    await settings.syncWith(folder);
    expect(settings.get('theme')).toBe('dark');
    expect(settings.get('units.length')).toBe('m');
    const merged = parsePersonalSettings(fake.getRaw(['BIM Studio', 'settings.json'])!.bytes)!;
    expect(merged.values['future.key']?.v).toBe(42);
    expect(dec.decode(fake.getRaw(['BIM Studio', rootFiles.find((n) => n.startsWith('settings.damaged-'))!])!.bytes)).toBe('{not valid json');
  });
});
