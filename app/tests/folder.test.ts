import { afterEach, describe, expect, test, vi } from 'vitest';
import type { ProjectStore, Stamp, StoredFile, WriteResult } from '../src/contracts';
import { createStore } from '../src/core/store';
import { sha256 } from '../src/file/browser';
import { createFolderStore, type DirHandle, type FileHandle, type Writable } from '../src/file/folder';
import { format } from '../src/file/format';
import { baseKey, createSync, isBackupOf, pruneBackups, renameProject, renameOldFiles, resolveOnOpen, syncBrowserOnlyProjects, type BaseHashStore } from '../src/file/sync';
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
    const sync = createSync(store, browser, 'Rumah.dbim', { folder, base, folderGapMs: 4000 });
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
    const projectWrites = writes.mock.calls.filter(([p]) => p === 'Rumah.dbim');
    expect(projectWrites).toHaveLength(1);
    expect(fake.getRaw(['BIM Studio', 'projects', 'Rumah.dbim'])).toBeDefined();
    expect((await sync.backups()).length).toBe(1);

    // Retention keeps latest 20 plus 1 per calendar day for 30 days.
    const now = Date.UTC(2026, 11, 29, 12, 0);
    const day = 24 * 60 * 60_000;
    const many: StoredFile[] = [
      ...Array.from({ length: 22 }, (_, i) => ({ path: `backups/R ${i}.dbim`, stamp: { modified: now - i * 60_000, size: 10 } })),
      { path: 'backups/R old-same-day-1.dbim', stamp: { modified: now - 5 * day, size: 10 } },
      { path: 'backups/R old-same-day-2.dbim', stamp: { modified: now - 5 * day - 3600_000, size: 10 } },
      { path: 'backups/R too-old.dbim', stamp: { modified: now - 40 * day, size: 10 } },
    ];
    const dropped = pruneBackups(many, now).map((f) => f.path);
    expect(dropped).toContain('backups/R old-same-day-2.dbim');
    expect(dropped).toContain('backups/R too-old.dbim');
    expect(dropped).not.toContain('backups/R old-same-day-1.dbim');
  });

  test('2. changed elsewhere never overwrites and ignores mtime-only changes with identical hash', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const browser = makeMemStore();
    const base = makeBase();
    const store = createStore(emptyProject('Villa'), () => undefined);
    const sync = createSync(store, browser, 'Villa.dbim', { folder, base });

    bumpStore(store, 'Villa');
    await sync.saveNow();
    expect(sync.state.value.at).toBe('saved');

    // Touch mtime without changing content: no false conflict.
    const f = fake.getRaw(['BIM Studio', 'projects', 'Villa.dbim'])!;
    f.modified += 9999;
    bumpStore(store, 'Villa');
    await sync.saveNow();
    expect(sync.state.value.at).toBe('saved');

    // External content edit: never overwrites original, saves second version beside it.
    const outside = await zipProject('Villa Outside');
    fake.putRaw(['BIM Studio', 'projects', 'Villa.dbim'], outside, f.modified + 5000);
    bumpStore(store, 'Villa');
    const st = await sync.saveNow();
    expect(st.at).toBe('two-versions');
    expect(fake.getRaw(['BIM Studio', 'projects', 'Villa.dbim'])!.bytes).toEqual(outside);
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
    const sync = createSync(store, browser, 'Kantor.dbim', { folder, base });
    bumpStore(store, 'Kantor');
    const st = await sync.saveNow();
    expect(st.at).toBe('browser-only');
    if (st.at === 'browser-only') expect(st.needsPermission).toBe(true);
    expect((await browser.list()).some((f) => f.path === 'Kantor.dbim')).toBe(true);

    fake.faults.permission = 'granted';
    expect(await folder.connect()).toBe(true);
    await sync.onConnect();
    expect(sync.state.value.at).toBe('saved');
    expect(fake.getRaw(['BIM Studio', 'projects', 'Kantor.dbim'])).toBeDefined();
  });

  test('4. folder gone keeps work in browser and reports browser-only', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    fake.faults.gone = true;

    const browser = makeMemStore();
    const store = createStore(emptyProject('Toko'), () => undefined);
    const sync = createSync(store, browser, 'Toko.dbim', { folder, base: makeBase() });
    bumpStore(store, 'Toko');
    const st = await sync.saveNow();
    expect(st.at).toBe('browser-only');
    expect((await browser.list()).some((f) => f.path === 'Toko.dbim')).toBe(true);

    fake.faults.gone = false;
    expect((await sync.saveNow()).at).toBe('saved');
  });

  test('5. disk full aborts write and keeps previous Drive copy intact', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const initial = await zipProject('Rumah A');
    const first = await folder.write('Rumah A.dbim', initial, null);
    expect(first.ok).toBe(true);

    fake.faults.diskFull = true;
    const res = await folder.write('Rumah A.dbim', await zipProject('Rumah A v2'), first.ok ? first.stamp : null);
    expect(res.ok).toBe(false);
    expect(fake.getRaw(['BIM Studio', 'projects', 'Rumah A.dbim'])!.bytes).toEqual(initial);
  });

  test('6. interrupted writes abort or fail read-back verification', async () => {
    const fake = makeFakeDir();
    const folder = createFolderStore({ loadHandle: async () => fake.handle });
    await folder.init();
    const safe = await zipProject('Safe');
    const ok = await folder.write('Safe.dbim', safe, null);
    expect(ok.ok).toBe(true);

    fake.faults.failMidWrite = 'throw';
    const thrown = await folder.write('Safe.dbim', await zipProject('New1'), ok.ok ? ok.stamp : null);
    expect(thrown.ok).toBe(false);
    expect(fake.getRaw(['BIM Studio', 'projects', 'Safe.dbim'])!.bytes).toEqual(safe);

    fake.faults.failMidWrite = 'truncate';
    const half = await folder.write('Safe.dbim', await zipProject('New2'), ok.ok ? ok.stamp : null);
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
    const br0 = await browser.write('Proyek.dbim', v1, null);
    fake.putRaw(['BIM Studio', 'projects', 'Proyek.dbim'], v2);
    base.set('Proyek.dbim', await sha256(v0));
    const opened = await resolveOnOpen('Proyek.dbim', browser, folder, base);
    expect(opened.kind).toBe('conflict');
    expect(br0.ok).toBe(true);

    // Folder newer while browser matches base -> folder wins.
    const br1 = await browser.write('B.dbim', v0, null);
    fake.putRaw(['BIM Studio', 'projects', 'B.dbim'], v1);
    base.set(baseKey(folder, 'B.dbim'), await sha256(v0));
    const rFolder = await resolveOnOpen('B.dbim', browser, folder, base);
    expect(rFolder.kind).toBe('ok');
    if (rFolder.kind === 'ok') expect(rFolder.bytes).toEqual(v1);
    expect(br1.ok).toBe(true);

    // Choose mine backs up theirs, writes mine, and drops copy.
    const reloaded = vi.fn();
    const store = createStore(emptyProject('Mine'), () => undefined);
    if (opened.kind !== 'conflict') throw new Error('Expected conflict');
    const sync = createSync(store, browser, 'Proyek.dbim', { folder, base, initialConflict: opened.conflict, onReload: reloaded });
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

    await browser.write('LocalOnly.dbim', await zipProject('LocalOnly'), null);
    fake.putRaw(['BIM Studio', 'projects', 'FromOtherPC.dbim'], await zipProject('FromOtherPC'));

    const copied = await syncBrowserOnlyProjects(browser, folder, base);
    expect(copied).toEqual(['LocalOnly.dbim']);
    expect((await browser.list()).map((f) => f.path)).toContain('LocalOnly.dbim');
    const folderPaths = (await folder.list()).map((f) => f.path);
    expect(folderPaths).toContain('LocalOnly.dbim');
    expect(folderPaths).toContain('FromOtherPC.dbim');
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

// ───────────── round 1 review regressions (points 1-9)

const P = 'Untitled.dbim', proj = ['BIM Studio', 'projects', P];
async function setup(o: { mine?: string; theirs?: string; base?: 'mine' | 'theirs' } = {}) {
  const d = makeFakeDir(), browser = makeMemStore(), base = makeBase();
  const folder = createFolderStore({ pick: async () => d.handle, loadHandle: async () => d.handle, saveHandle: async () => {} });
  const m = o.mine ? await zipProject(o.mine) : null, t = o.theirs ? await zipProject(o.theirs) : null;
  if (m) await browser.write(P, m, null);
  if (t) d.putRaw(proj, t);
  if (o.base === 'mine' && m) base.set(P, await sha256(m));
  if (o.base === 'theirs' && t) base.set(P, await sha256(t));
  await folder.init();
  return { d, browser, base, folder, m, t };
}
const everywhere = async (d: ReturnType<typeof makeFakeDir>, b: ProjectStore) => {
  const out: string[] = [];
  const walk = async (n: FakeNode) => { for (const f of n.files.values()) out.push(await sha256(f.bytes)); for (const c of n.dirs.values()) await walk(c); };
  await walk(d.root); for (const f of await b.list()) out.push(await sha256((await b.read(f.path)).bytes)); return out;
};

describe('round 1 safety regressions', () => {
  test('1 a failed save in the browser is told', async () => {
    const browser = { ...makeMemStore(), write: async () => ({ ok: false as const, why: 'failed' as const, detail: 'Storage is full.' }) } as ProjectStore;
    const store = createStore(emptyProject('Untitled')), s = createSync(store, browser, P, { base: makeBase() });
    bumpStore(store, 'x'); await s.saveNow();
    expect(JSON.stringify(s.state.value)).toContain('full');
  });

  test('2 choosing the other version keeps mine, also when the backup fails', async () => {
    const x = await setup({ mine: 'A', theirs: 'B' }), store = createStore(emptyProject('A'));
    const folder = new Proxy(x.folder, { get: (t, k) => k === 'write' ? async (p: string, b: Uint8Array, e: Stamp | null) => p.startsWith('backups/') ? { ok: false, why: 'failed', detail: 'full' } : t.write(p, b, e) : Reflect.get(t, k) }) as ProjectStore;
    const r = await resolveOnOpen(P, x.browser, folder, x.base);
    const s = createSync(store, x.browser, P, { folder, base: x.base, initialConflict: r.kind === 'conflict' ? r.conflict : null });
    bumpStore(store, 'x'); await s.saveNow();
    const mine = await sha256(await format.zip(format.write(store.project)));
    expect(await everywhere(x.d, x.browser)).toContain(mine);
    await s.choose('theirs');
    expect(await everywhere(x.d, x.browser)).toContain(mine);
  });

  test('3 Drive slow at the start: a newer version from elsewhere is not overwritten', async () => {
    const x = await setup({ mine: 'A', theirs: 'B', base: 'mine' }), store = createStore(emptyProject('A'));
    let first = true;
    const folder = new Proxy(x.folder, { get: (t, k) => k === 'read' ? async (p: string) => { if (first) { first = false; throw err('NotReadableError', 'Drive is still loading'); } return t.read(p); } : Reflect.get(t, k) }) as ProjectStore;
    const r = await resolveOnOpen(P, x.browser, folder, x.base);
    const s = createSync(store, x.browser, P, { folder, base: x.base, initialFolder: r.kind === 'ok' ? r.folderStamp : null, needsFolderSave: r.kind === 'ok' && r.needsFolderSave });
    bumpStore(store, 'x'); await s.saveNow();
    expect(await sha256(x.d.getRaw(proj)!.bytes)).toBe(await sha256(x.t!));
    expect(s.state.value.at).toBe('two-versions');
  });

  test('4 backups of "Untitled 2" survive saving "Untitled"', async () => {
    const x = await setup({ mine: 'A' }), store = createStore(emptyProject('A'));
    for (let i = 0; i < 30; i++) x.d.putRaw(['BIM Studio', 'backups', `Untitled 2 2026-01-01 10.${String(i).padStart(2, '0')}.00.dbim`], enc.encode(`b${i}`), 1_600_000_000_000 + i);
    const s = createSync(store, x.browser, P, { folder: x.folder, base: x.base });
    bumpStore(store, 'x'); await s.saveNow();
    expect((await x.folder.list()).filter((f) => f.path.includes('Untitled 2 ')).length).toBe(30);
    expect(isBackupOf('backups/Untitled 2 2026-01-01 10.00.00.dbim', 'Untitled')).toBe(false);
    expect(isBackupOf('backups/Untitled 2026-01-01 10.00.00.dbim', 'Untitled')).toBe(true);
    expect(isBackupOf('backups/Untitled 2 1.dbim', 'Untitled')).toBe(false);
    expect(isBackupOf('backups/Untitled 1.dbim', 'Untitled')).toBe(true);
  });

  test('5 another folder with a different project of the same name does not replace mine', async () => {
    const x = await setup({ mine: 'A', theirs: 'Other project', base: 'mine' });
    const store = createStore(emptyProject('A')), s = createSync(store, x.browser, P, { folder: x.folder, base: x.base });
    await s.onConnect();
    expect(await sha256((await x.browser.read(P)).bytes)).toBe(await sha256(x.m!));
  });

  test('6 rename refuses to drop old Drive file when changed elsewhere or in conflict', async () => {
    const x = await setup({ mine: 'A' }), store = createStore(emptyProject('A'));
    const sync = createSync(store, x.browser, P, { folder: x.folder, base: x.base });
    bumpStore(store, 'x');
    expect((await sync.saveNow()).at).toBe('saved');

    // External edit on Drive: rename must refuse and leave the foreign file untouched.
    const foreign = await zipProject('Outside edit');
    x.d.putRaw(proj, foreign);
    const r1 = await renameProject({ oldPath: P, newPath: 'New.dbim', bytes: await zipProject('New'), sync, browser: x.browser, folder: x.folder, base: x.base });
    expect(r1.ok).toBe(false);
    expect(await sha256(x.d.getRaw(proj)!.bytes)).toBe(await sha256(foreign));
    expect(x.d.getRaw(['BIM Studio', 'projects', 'New.dbim'])).toBeUndefined();

    // Unrelated backup of "Untitled 2" survives a valid rename of "Untitled".
    const y = await setup({ mine: 'Clean' }), storeY = createStore(emptyProject('Clean'));
    const syncY = createSync(storeY, y.browser, P, { folder: y.folder, base: y.base });
    y.d.putRaw(['BIM Studio', 'backups', 'Untitled 2 2026-01-01 10.00.00.dbim'], enc.encode('keep'));
    await syncY.saveNow();
    const r2 = await renameProject({ oldPath: P, newPath: 'Renamed.dbim', bytes: await zipProject('Renamed'), sync: syncY, browser: y.browser, folder: y.folder, base: y.base });
    expect(r2.ok).toBe(true);
    expect(y.d.getRaw(['BIM Studio', 'projects', P])).toBeUndefined();
    expect(y.d.getRaw(['BIM Studio', 'projects', 'Renamed.dbim'])).toBeDefined();
    expect(y.d.getRaw(['BIM Studio', 'backups', 'Untitled 2 2026-01-01 10.00.00.dbim'])).toBeDefined();
  });

  test('7 background Drive attach loads newer version when unedited and flags two versions when edited', async () => {
    // Unedited local window: background reconcile updates browser and requests reload.
    const x = await setup({ mine: 'A', theirs: 'B' });
    x.base.set(baseKey(x.folder, P), await sha256(x.m!));
    const reloaded = vi.fn();
    const store1 = createStore(emptyProject('A'));
    const s1 = createSync(store1, x.browser, P, { base: x.base, onReload: reloaded });
    expect(s1.state.value.at).toBe('browser-only');
    s1.attachFolder(x.folder);
    await s1.reconcile();
    expect(reloaded).toHaveBeenCalledTimes(1);
    expect(await sha256((await x.browser.read(P)).bytes)).toBe(await sha256(x.t!));

    // User already edited before Drive responded: reconcile never reloads or overwrites, flags two versions.
    const y = await setup({ mine: 'A', theirs: 'B' });
    y.base.set(baseKey(y.folder, P), await sha256(y.m!));
    const reloaded2 = vi.fn();
    const store2 = createStore(emptyProject('A'));
    const s2 = createSync(store2, y.browser, P, { base: y.base, onReload: reloaded2 });
    bumpStore(store2, 'edit');
    s2.attachFolder(y.folder);
    await s2.reconcile();
    expect(reloaded2).not.toHaveBeenCalled();
    expect(s2.state.value.at).toBe('two-versions');
    expect(await sha256(y.d.getRaw(proj)!.bytes)).toBe(await sha256(y.t!));
  });

  test('8 unreachable folder at init never claims Saved in Drive', async () => {
    const d = makeFakeDir();
    d.faults.gone = true;
    const folder = createFolderStore({ loadHandle: async () => d.handle });
    await folder.init();
    expect(folder.error).not.toBe('');
    const store = createStore(emptyProject('A'));
    const s = createSync(store, makeMemStore(), P, { folder, base: makeBase() });
    expect(s.state.value.at).toBe('browser-only');
    await s.reconcile();
    expect(s.state.value.at).toBe('browser-only');
  });

  test('9 retries once on focus and online after a Drive failure', async () => {
    const handlers = new Map<string, () => void>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
    vi.stubGlobal('addEventListener', (ev: string, fn: () => void) => { handlers.set(ev, fn); });
    try {
      const x = await setup({ mine: 'A' }), store = createStore(emptyProject('A'));
      const s = createSync(store, x.browser, P, { folder: x.folder, base: x.base });
      x.d.faults.gone = true;
      bumpStore(store, 'x');
      expect((await s.saveNow()).at).toBe('browser-only');

      x.d.faults.gone = false;
      handlers.get('online')?.();
      await vi.waitFor(() => expect(s.state.value.at).toBe('saved'));
      expect(x.d.getRaw(proj)).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

test('6 a project that exists only in Drive opens, without two versions', async () => {
  const x = await setup({ theirs: 'From my other computer' }); let reloaded = 0;
  const store = createStore(emptyProject('Untitled')), s = createSync(store, x.browser, P, { base: x.base, onReload: () => { reloaded++; } });
  s.attachFolder(x.folder); await s.reconcile();
  expect(s.state.value.at).not.toBe('two-versions');
  expect(await sha256((await x.browser.read(P)).bytes)).toBe(await sha256(x.t!));
  expect(reloaded).toBe(1);
  expect((await x.folder.list()).length).toBe(1);
});
test('7 a newer change from another window in this browser is not replaced', async () => {
  const x = await setup({ mine: 'A', theirs: 'B', base: 'mine' });
  const store = createStore(emptyProject('A')), s = createSync(store, x.browser, P, { base: x.base, onReload: () => {} });
  await s.saveNow();
  const other = await zipProject('Other window'), now = await x.browser.read(P);
  s.attachFolder(x.folder); x.base.set(baseKey(x.folder, P), now.stamp.hash!);
  await x.browser.write(P, other, now.stamp);
  await s.reconcile();
  const all = await everywhere(x.d, x.browser);
  expect(all).toContain(await sha256(other));
});
test('8 looking at an empty new project writes nothing to Drive', async () => {
  const x = await setup(), store = createStore(emptyProject('Untitled')), s = createSync(store, x.browser, P, { base: x.base });
  s.attachFolder(x.folder); await s.reconcile();
  expect((await x.folder.list()).length).toBe(0);
});
test('files with the old ending get the new one, and nothing is lost', async () => {
  const x = await setup(), a = await zipProject('A'), b = await zipProject('B'), c = await zipProject('C');
  x.d.putRaw(['BIM Studio', 'projects', 'TEST.denah'], a);
  x.d.putRaw(['BIM Studio', 'backups', 'TEST 2026-12-29 07.50.10.denah'], b);
  x.d.putRaw(['BIM Studio', 'projects', 'Two.denah'], b);
  x.d.putRaw(['BIM Studio', 'projects', 'Two.dbim'], c);
  const moved: string[] = [];
  await renameOldFiles(x.folder, (from, to) => moved.push(`${from}>${to}`));
  expect((await x.folder.list()).map((f) => f.path).sort()).toEqual(['TEST.dbim', 'Two (old).dbim', 'Two.dbim', 'backups/TEST 2026-12-29 07.50.10.dbim']);
  expect(moved).toContain('TEST.denah>TEST.dbim');
  for (const h of [a, b, c]) expect(await everywhere(x.d, x.browser)).toContain(await sha256(h));
});
test('an old file stays when the new one could not be written', async () => {
  const x = await setup(), a = await zipProject('A');
  x.d.putRaw(['BIM Studio', 'projects', 'TEST.denah'], a);
  x.d.faults.failMidWrite = 'truncate';
  await renameOldFiles(x.folder);
  expect(x.d.getRaw(['BIM Studio', 'projects', 'TEST.denah'])!.bytes).toEqual(a);
});
