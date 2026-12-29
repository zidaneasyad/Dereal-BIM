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
import { createFolderStore } from './file/folder';
import { format } from './file/format';
import { createSync, localBaseStore, resolveOnOpen } from './file/sync';
import { emptyProject, styles } from './library/start';
import { createSession } from './session';
import { createSettings } from './settings/settings';

const LAST = 'bim-studio.last', END = '.denah';
const clean = (name: string) => name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
const isProject = (f: StoredFile) => f.path.endsWith(END) && !f.path.startsWith('backups/');

/** "Rumah", then "Rumah 2", and so on. */
async function freePath(stores: readonly ProjectStore[], name: string): Promise<string> {
  const used = new Set<string>();
  for (const s of stores) {
    if (s.state !== 'ready') continue;
    for (const f of await s.list().catch(() => [] as readonly StoredFile[])) used.add(f.path);
  }
  for (let i = 1; ; i++) { const p = `${clean(name)}${i > 1 ? ` ${i}` : ''}${END}`; if (!used.has(p)) return p; }
}

function goTo(path: string): void { localStorage.setItem(LAST, path); location.reload(); }

export async function createApp(): Promise<App> {
  const host = createHost(findModules());
  const browser = browserStore();
  const folder = createFolderStore();
  const base = localBaseStore();
  await folder.init();

  const driveName = signal<string | null>(folder.folderName);
  let path = localStorage.getItem(LAST) ?? `Untitled${END}`;
  let project: Project = emptyProject(path.slice(0, -END.length)), notice = '';
  let initialFolder = null, initialConflict = null, needsFolderSave = false;

  const opened = await resolveOnOpen(path, browser, folder, base);
  if (opened.kind !== 'empty') {
    const r = await format.unzip(opened.bytes).then((t) => format.read(t, host.modules), () => ({ ok: false as const, reason: 'damaged' }));
    if (r.ok) {
      project = r.project;
      if (opened.kind === 'ok') { initialFolder = opened.folderStamp; needsFolderSave = opened.needsFolderSave; }
      else initialConflict = opened.conflict;
    }
    // A damaged or newer file is never written over: work goes on beside it.
    if (!r.ok || r.readOnly) {
      const old = path.slice(0, -END.length);
      path = await freePath([browser, folder], old);
      notice = r.ok ? `"${old}" was made with a newer version of this app. It stays untouched; this is a copy named "${path.slice(0, -END.length)}".`
        : `"${old}" couldn't be read just now. It is safe and untouched. Reload to try again, or open an earlier version from the project menu.`;
      if (!r.ok) project = emptyProject(path.slice(0, -END.length));
      initialFolder = null; initialConflict = null; needsFolderSave = false;
      // Not remembered as the last project: a reload tries the real one again.
    }
  }

  const store = createStore(project, (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const settings = createSettings(store);
  const files = createSync(store, browser, path, {
    folder, base, initialFolder, initialConflict, needsFolderSave,
    onReload: () => location.reload(),
  });
  if (folder.state === 'ready') settings.syncWith(folder).catch(() => {});
  const style = signal<DrawStyle>(styles[0]!);

  /** Puts a project into the browser (and Drive if ready) under a free name and opens it. */
  async function start(p: Project): Promise<void> {
    await files.saveNow();
    const free = await freePath([browser, folder], p.header.name);
    const named = { ...p, header: { ...p.header, name: free.slice(0, -END.length) } };
    const bytes = await format.zip(format.write(named));
    await browser.write(free, bytes, null);
    if (folder.state === 'ready') {
      const r = await folder.write(free, bytes, null);
      if (r.ok && r.stamp.hash) base.set(free, r.stamp.hash);
    }
    goTo(free);
  }

  async function connectDrive(pickNew = false): Promise<boolean> {
    const ok = await (pickNew ? folder.pick() : folder.connect());
    if (!ok) return false;
    driveName.value = folder.folderName;
    await files.onConnect();
    await settings.syncWith(folder).catch(() => {});
    return true;
  }

  const say = (text: string) => ({ refused: 'failed' as const, say: text });
  const fileCommands: readonly CommandSpec[] = [
    { name: 'file.new', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text', optional: true }], runSession: async (a) => { if ([...store.project.records.values()].some((r) => 'shape' in r)) await start(emptyProject(String(a['name'] ?? 'Untitled'))); else return say('This project is still empty, so it already is a new one.'); } },
    { name: 'file.rename', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text' }],
      async runSession(a) {
        const name = clean(String(a['name'])), old = path.slice(0, -END.length);
        if (name === old) return;
        await files.saveNow();
        const next = await freePath([browser, folder], name), nextBase = next.slice(0, -END.length);
        const bytes = await format.zip(format.write({ ...store.project, header: { ...store.project.header, name: nextBase } }));
        const rb = await browser.write(next, bytes, null);
        if (!rb.ok) return say('The new name could not be saved. Nothing changed.');
        if (folder.state === 'ready') {
          const rf = await folder.write(next, bytes, null);
          if (!rf.ok) { await browser.drop(next).catch(() => {}); return say('The new name could not be saved to Drive. Nothing changed.'); }
          if (rf.stamp.hash) base.set(next, rf.stamp.hash);
        }
        const moveBackups = async (s: ProjectStore) => {
          if (s.state !== 'ready') return;
          for (const f of (await s.list().catch(() => [])).filter((x) => x.path.startsWith(`backups/${old} `))) {
            const target = f.path.replace(`backups/${old} `, `backups/${nextBase} `);
            const d = await s.read(f.path).catch(() => null);
            if (d) { const w = await s.write(target, d.bytes, null); if (w.ok) await s.drop(f.path).catch(() => {}); }
          }
        };
        await moveBackups(browser);
        await moveBackups(folder);
        await browser.drop(path).catch(() => {});
        if (folder.state === 'ready') await folder.drop(path).catch(() => {});
        base.remove?.(path);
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
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: END });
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
      folder.state === 'ready' ? folder.list().catch(() => [] as readonly StoredFile[]) : Promise.resolve([] as readonly StoredFile[]),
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
    const data = (folder.state === 'ready' ? await folder.read(p).catch(() => null) : null) ?? await browser.read(p);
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
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: toolSpecs, backdrop: (p, r) => backdrop.snap(p, r) });
  return { store, host, derive, commands, tools, toolSpecs, session: live, files, hit, style, driveName, connectDrive, resolve: (el) => resolve(store, host, el), projects, openProject, notice };
}
