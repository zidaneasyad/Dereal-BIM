/** Plugs the parts together. Another project is opened by remembering its path and reloading the page. */
import { signal } from '@preact/signals';
import type { App } from './app-types';
import type { CommandSpec, DrawStyle, Project, ProjectStore, SessionApi, StoredFile, StoryRecord } from './contracts';
import { createCommands } from './core/command/run';
import { createDerive } from './core/derive';
import { createHost } from './core/module/host';
import { findModules } from './core/module/find';
import { resolve } from './core/resolve';
import { createStore } from './core/store';
import { hit } from './core/tool/hit';
import { modifyTools } from './core/tool/modify';
import { createRunner } from './core/tool/runner';
import { createBackdrop } from './draw/backdrop';
import { browserStore } from './file/browser';
import type { FolderStore } from './file/folder';
import { EXT, OLD_EXT, format } from './file/format';
import { baseKey, createSync, createThumbScheduler, isProjectEmpty, localBaseStore, prepareOpenProject, renameOldFiles, renameProject, withStandardMaster } from './file/sync';
import { emptyProject, styles } from './library/start';
import { createSections } from './sections';
import { createSession } from './session';
import { createSettings } from './settings/settings';

const LAST = 'bim-studio.last', OPEN = 'bim-studio.open', END = EXT;
const clean = (name: string) => name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
const isProject = (f: StoredFile) => f.path.endsWith(END) && !f.path.startsWith('backups/');

/** "Rumah", then "Rumah 2", and so on. */
async function freePath(stores: readonly (ProjectStore | null)[], name: string): Promise<string> {
  const used = new Set<string>();
  for (const s of stores) {
    if (!s || s.state !== 'ready') continue;
    for (const f of await s.list().catch(() => [] as readonly StoredFile[])) used.add(f.path);
  }
  for (let i = 1; ; i++) { const p = `${clean(name)}${i > 1 ? ` ${i}` : ''}${END}`; if (!used.has(p)) return p; }
}

function goTo(path: string): void {
  localStorage.setItem(LAST, path);
  try { sessionStorage.setItem(OPEN, '1'); } catch {}
  location.reload();
}

export async function createApp(): Promise<App> {
  const host = createHost(findModules());
  const browser = browserStore();
  const base = localBaseStore();
  const driveName = signal<string | null>(null);

  // Open immediately from browser storage; Drive connects in the background after first paint.
  await renameOldFiles(browser, (from, to) => { if (localStorage.getItem(LAST) === from) localStorage.setItem(LAST, to); }).catch(() => {});
  let path = localStorage.getItem(LAST) ?? `Untitled${END}`;
  let project: Project = withStandardMaster(emptyProject(path.slice(0, -END.length))), notice = '';
  const localFile = await browser.read(path).catch(() => null);
  if (localFile) {
    const r = await format.unzip(localFile.bytes).then((t) => format.read(t, host.modules), () => ({ ok: false as const, reason: 'damaged' }));
    if (r.ok) project = r.project;
    // A damaged or newer file is never written over: work goes on beside it.
    if (!r.ok || r.readOnly) {
      const old = path.slice(0, -END.length);
      path = await freePath([browser], old);
      notice = r.ok ? `"${old}" was made with a newer version of this app. It stays untouched; this is a copy named "${path.slice(0, -END.length)}".`
        : `"${old}" couldn't be read just now. It is safe and untouched. Reload to try again, or open an earlier version from the project menu.`;
      if (!r.ok) project = withStandardMaster(emptyProject(path.slice(0, -END.length)));
    }
  }

  const store = createStore(project, (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const settings = createSettings(store);
  const thumbs = () => import('./file/thumbs');
  const saveThumbNow = async () => {
    const t = await thumbs();
    await t.saveThumb(path, t.makeThumbSvg(store, derive, host));
  };
  const thumb = createThumbScheduler({ save: saveThumbNow });
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    addEventListener('pagehide', () => { void thumb.flush(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void thumb.flush(); });
  }
  const files = createSync(store, browser, path, { base, onReload: () => location.reload(), onSaved: () => { thumb.markDirty(); } });
  const style = signal<DrawStyle>(styles[0]!);
  const isEmpty = () => isProjectEmpty(store.project);

  let folder: FolderStore | null = null;
  let folderLoading: Promise<FolderStore> | null = null;
  const renewNames = async (f: FolderStore) => {
    if (f.state !== 'ready' || f.error) return;
    await renameOldFiles(f, (from, to) => {
      const h = base.get(baseKey(f, from));
      if (h) base.set(baseKey(f, to), h);
      base.remove?.(baseKey(f, from));
    }).catch(() => {});
  };
  const loadFolder = () => (folderLoading ??= import('./file/folder').then(async ({ createFolderStore }) => {
    const f = createFolderStore();
    await f.init();
    await renewNames(f);
    folder = f;
    driveName.value = f.folderName;
    files.attachFolder(f);
    return f;
  }));

  const bgDrive = () => loadFolder().then(async (f) => {
    if (f.state !== 'ready' || f.error) return;
    await files.reconcile();
    settings.syncWith(f).catch(() => {});
  }).catch(() => {});

  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(bgDrive, 0));
  else setTimeout(bgDrive, 0);

  /** Puts a project into the browser (and Drive if ready) under a free name and opens it. */
  async function start(p: Project): Promise<void> {
    if (!isEmpty()) { await files.saveNow(); await thumb.flush(); }
    const free = await freePath([browser, folder], p.header.name);
    const named = { ...p, header: { ...p.header, name: free.slice(0, -END.length) } };
    const bytes = await format.zip(format.write(named));
    await browser.write(free, bytes, null);
    if (folder?.state === 'ready') {
      const r = await folder.write(free, bytes, null);
      if (r.ok && r.stamp.hash) base.set(baseKey(folder, free), r.stamp.hash);
    }
    goTo(free);
  }

  async function connectDrive(pickNew = false): Promise<boolean> {
    const f = await loadFolder();
    const ok = await (pickNew ? f.pick() : f.connect());
    if (!ok) return false;
    await renewNames(f);
    driveName.value = f.folderName;
    files.attachFolder(f);
    await files.onConnect();
    await settings.syncWith(f).catch(() => {});
    return true;
  }

  const say = (text: string) => ({ refused: 'failed' as const, say: text });
  const fileCommands: readonly CommandSpec[] = [
    { name: 'file.new', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text', optional: true }], runSession: async (a) => { if (!isEmpty()) await start(withStandardMaster(emptyProject(String(a['name'] ?? 'Untitled')))); else return say('This project is still empty, so it already is a new one.'); } },
    { name: 'file.rename', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text' }],
      async runSession(a) {
        const name = clean(String(a['name'])), old = path.slice(0, -END.length);
        if (name === old) return;
        const next = await freePath([browser, folder], name), nextBase = next.slice(0, -END.length);
        const bytes = await format.zip(format.write({ ...store.project, header: { ...store.project.header, name: nextBase } }));
        const r = await renameProject({ oldPath: path, newPath: next, bytes, sync: files, browser, folder, base });
        if (!r.ok) return say(r.say);
        await (await thumbs()).moveThumb(path, next);
        goTo(next);
      } },
    { name: 'file.save', scope: 'file', ai: 'no', args: [{ name: 'download', type: 'yes-no', optional: true }], async runSession(a) {
      await files.saveNow();
      if (!a['download']) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([await format.zip(format.write(store.project)) as BlobPart]));
      link.download = `${clean(store.project.header.name)}${END}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    } },
    { name: 'file.open', scope: 'file', ai: 'no', args: [], async runSession() {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: `${END},${OLD_EXT}` });
      const picked = await new Promise<File | null>((done) => { input.onchange = () => done(input.files?.[0] ?? null); input.oncancel = () => done(null); input.click(); });
      if (!picked) return;
      const text = await picked.arrayBuffer().then((b) => format.unzip(new Uint8Array(b))).catch(() => null);
      const r = text === null ? null : format.read(text, host.modules);
      if (!r?.ok) return say(`${picked.name} isn't a project file I can read. Choose a file that ends in ${END}.`);
      await start(r.project);
    } },
  ];

  const projects = async (): Promise<readonly StoredFile[]> => {
    const [bList, fList] = await Promise.all([
      browser.list().catch(() => [] as readonly StoredFile[]),
      folder?.state === 'ready' ? folder.list().catch(() => [] as readonly StoredFile[]) : Promise.resolve([] as readonly StoredFile[]),
    ]);
    const byPath = new Map<string, StoredFile>();
    for (const f of [...bList, ...fList]) {
      if (!isProject(f)) continue;
      const prev = byPath.get(f.path);
      if (!prev || f.stamp.modified > prev.stamp.modified) byPath.set(f.path, f);
    }
    return [...byPath.values()].sort((a, b) => b.stamp.modified - a.stamp.modified);
  };

  async function openProject(p: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly say: string }> {
    if (!p.startsWith('backups/')) {
      const prep = await prepareOpenProject(p, browser, folder, base);
      if (!prep.ok) return prep;
      if (!isEmpty()) { await files.saveNow(); await thumb.flush(); }
      goTo(p);
      return { ok: true };
    }
    const data = (folder?.state === 'ready' ? await folder.read(p).catch(() => null) : null)
      ?? await browser.read(p).catch(() => null);
    if (!data) return { ok: false, say: "That earlier version couldn't be read. Check Google Drive and try again." };
    const text = await format.unzip(data.bytes).catch(() => null);
    const r = text === null ? null : format.read(text, host.modules);
    if (!r?.ok) return { ok: false, say: "That earlier version couldn't be read because the file is damaged." };
    await start({ ...r.project, header: { ...r.project.header, name: `${r.project.header.name} (earlier)` } });
    return { ok: true };
  }

  async function startEmpty(): Promise<boolean> {
    if (!isEmpty()) {
      await start(withStandardMaster(emptyProject('Untitled')));
      return false;
    }
    const fresh = withStandardMaster(emptyProject(store.project.header.name));
    if (fresh.records.size !== store.project.records.size || [...fresh.records.keys()].some((id) => !store.project.records.has(id))) {
      await start(fresh);
      return false;
    }
    try { sessionStorage.setItem(OPEN, '1'); } catch {}
    return true;
  }

  let session: SessionApi | null = null;
  const commands = createCommands(store, derive, host, () => session, [...fileCommands], (id) => { style.value = styles.find((s) => s.id === id) ?? style.value; });
  const live = createSession(settings, files, async (p) => { const r = await openProject(p); return r.ok ? { ok: false, reason: 'reloading' } : { ok: false, reason: r.say }; }, store);
  session = live;
  const story = [...store.project.records.values()].find((r): r is StoryRecord => r.k === 'story');
  if (story) live.setView({ story: story.id });

  const toolSpecs = [...[...host.modules.values()].flatMap((m) => m.tools), ...modifyTools];
  const backdrop = createBackdrop(settings, () => 'light');
  const sections = createSections(store, derive, host, live);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: toolSpecs, backdrop: (p, r) => backdrop.snap(p, r), within: () => sections.within() });
  return { store, host, derive, commands, tools, toolSpecs, session: live, files, hit, sections, style, driveName, connectDrive, resolve: (el) => resolve(store, host, el), projects, path, openProject, saveThumb: () => thumb.flush(), loadThumbs: () => thumbs().then((t) => t.loadThumbs()), startEmpty, isEmpty, notice };
}
