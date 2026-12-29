/** Plugs the parts together. Another project is opened by remembering its path and reloading the page. */
import { signal } from '@preact/signals';
import type { AiLinkState, App } from './app-types';
import type { AiLink } from './ai/link';
import type { CommandSpec, DrawStyle, Project, ProjectStore, SessionApi, StoredFile, StoryRecord } from './contracts';
import { modelBox } from './core/command/list';
import { createCommands, createLook } from './core/command/run';
import { createDerive } from './core/derive';
import { band } from './core/geo/band';
import { centroid, region } from './core/geo/region';
import { inGroups } from './core/group';
import { createHost } from './core/module/host';
import { findModules } from './core/module/find';
import { resolve } from './core/resolve';
import { createStore } from './core/store';
import { hit } from './core/tool/hit';
import { modifyTools } from './core/tool/modify';
import { createRunner } from './core/tool/runner';
import { setWhere, where } from './core/where';
import { createBackdrop } from './draw/backdrop';
import { browserStore } from './file/browser';
import type { FolderStore } from './file/folder';
import { EXT, OLD_EXT, format } from './file/format';
import { baseKey, createSync, localBaseStore, renameOldFiles, renameProject } from './file/sync';
import { emptyProject, styles } from './library/start';
import { createSections } from './sections';
import { createSession } from './session';
import { createSettings } from './settings/settings';

const LAST = 'bim-studio.last', END = EXT;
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

function goTo(path: string): void { localStorage.setItem(LAST, path); location.reload(); }

export async function createApp(): Promise<App> {
  const host = createHost(findModules());
  const browser = browserStore();
  const base = localBaseStore();
  const driveName = signal<string | null>(null);

  // Open immediately from browser storage; Drive connects in the background after first paint.
  await renameOldFiles(browser, (from, to) => { if (localStorage.getItem(LAST) === from) localStorage.setItem(LAST, to); }).catch(() => {});
  let path = localStorage.getItem(LAST) ?? `Untitled${END}`;
  let project: Project = emptyProject(path.slice(0, -END.length)), notice = '';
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
      if (!r.ok) project = emptyProject(path.slice(0, -END.length));
    }
  }

  const store = createStore(project, (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const settings = createSettings(store);
  const files = createSync(store, browser, path, { base, onReload: () => location.reload() });
  const style = signal<DrawStyle>(styles[0]!);

  let folder: FolderStore | null = null;
  let folderLoading: Promise<FolderStore> | null = null;
  const openMark = () => `${path}.open`;
  const dropOpen = () => { if (folder?.state === 'ready') folder.drop(openMark()).catch(() => {}); };
  const writeOpen = (f: FolderStore) => { if (f.state === 'ready' && !f.error) f.write(openMark(), new TextEncoder().encode(new Date().toISOString()), null).catch(() => {}); };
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
    writeOpen(f);
    return f;
  }));
  addEventListener('pagehide', dropOpen);

  const bgDrive = () => loadFolder().then(async (f) => {
    if (f.state !== 'ready' || f.error) return;
    await files.reconcile();
    settings.syncWith(f).catch(() => {});
  }).catch(() => {});

  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(bgDrive, 0));
  else setTimeout(bgDrive, 0);

  /** Puts a project into the browser (and Drive if ready) under a free name and opens it. */
  async function start(p: Project): Promise<void> {
    await files.saveNow();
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
    writeOpen(f);
    await files.onConnect();
    await settings.syncWith(f).catch(() => {});
    return true;
  }

  const aiState = signal<AiLinkState>({ at: 'off' });
  let aiLink: AiLink | null = null;
  async function connectAi(code?: string): Promise<void> {
    if (!aiLink) {
      const { createAiLink } = await import('./ai/link');
      aiLink = createAiLink({
        store, derive, host, commands, session, style: () => style.value,
        core: { createLook, modelBox, band, region, centroid, inGroups, resolve, setWhere, where, defaultStyle: styles[0]! },
        editingIds: () => (tools.state.value.tool && (tools.state.value.step > 0 || tools.state.value.preview) ? session?.selection.value ?? [] : []),
      }, (s) => { aiState.value = s; });
    }
    await aiLink.connect(code);
  }
  const disconnectAi = () => { aiLink?.disconnect(); };

  const say = (text: string) => ({ refused: 'failed' as const, say: text });
  const fileCommands: readonly CommandSpec[] = [
    { name: 'file.new', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text', optional: true }], runSession: async (a) => { if ([...store.project.records.values()].some((r) => 'shape' in r)) await start(emptyProject(String(a['name'] ?? 'Untitled'))); else return say('This project is still empty, so it already is a new one.'); } },
    { name: 'file.rename', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text' }],
      async runSession(a) {
        const name = clean(String(a['name'])), old = path.slice(0, -END.length);
        if (name === old) return;
        const next = await freePath([browser, folder], name), nextBase = next.slice(0, -END.length);
        const bytes = await format.zip(format.write({ ...store.project, header: { ...store.project.header, name: nextBase } }));
        const r = await renameProject({ oldPath: path, newPath: next, bytes, sync: files, browser, folder, base });
        if (!r.ok) return say(r.say);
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

  async function openProject(p: string): Promise<void> {
    await files.saveNow();
    if (!p.startsWith('backups/')) return goTo(p);
    const data = (folder?.state === 'ready' ? await folder.read(p).catch(() => null) : null) ?? await browser.read(p);
    const r = format.read(await format.unzip(data.bytes), host.modules);
    if (r.ok) await start({ ...r.project, header: { ...r.project.header, name: `${r.project.header.name} (earlier)` } });
  }

  let session: SessionApi | null = null;
  const commands = createCommands(store, derive, host, () => session, [...fileCommands], (id) => { style.value = styles.find((s) => s.id === id) ?? style.value; });
  const live = createSession(settings, files, async (p) => { await openProject(p); return { ok: false, reason: 'reloading' }; }, store);
  session = live;
  const story = [...store.project.records.values()].find((r): r is StoryRecord => r.k === 'story');
  if (story) live.setView({ story: story.id });

  const toolSpecs = [...[...host.modules.values()].flatMap((m) => m.tools), ...modifyTools];
  const backdrop = createBackdrop(settings, () => 'light');
  const sections = createSections(store, derive, host, live);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: toolSpecs, backdrop: (p, r) => backdrop.snap(p, r), within: () => sections.within() });
  return { store, host, derive, commands, tools, toolSpecs, session: live, files, hit, sections, style, driveName, connectDrive, aiState, connectAi, disconnectAi, resolve: (el) => resolve(store, host, el), projects, openProject, notice };
}
