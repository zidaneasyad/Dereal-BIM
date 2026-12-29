/** Plugs the parts together. Another project is opened by remembering its path and reloading the page. */
import { signal } from '@preact/signals';
import type { App } from './app-types';
import type { CommandSpec, DrawStyle, Project, ProjectStore, SessionApi, StoryRecord } from './contracts';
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
import { format } from './file/format';
import { createSync } from './file/sync';
import { emptyProject, styles } from './library/start';
import { createSession } from './session';
import { createSettings } from './settings/settings';

const LAST = 'bim-studio.last', END = '.denah';
const clean = (name: string) => name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';

/** "Rumah", then "Rumah 2", and so on. */
async function freePath(to: ProjectStore, name: string): Promise<string> {
  const used = new Set((await to.list()).map((f) => f.path));
  for (let i = 1; ; i++) { const p = `${clean(name)}${i > 1 ? ` ${i}` : ''}${END}`; if (!used.has(p)) return p; }
}

function goTo(path: string): void { localStorage.setItem(LAST, path); location.reload(); }

export async function createApp(): Promise<App> {
  const host = createHost(findModules());
  const to = browserStore();
  let path = localStorage.getItem(LAST) ?? `Untitled${END}`;
  let project: Project = emptyProject(path.slice(0, -END.length)), notice = '';
  const file = await to.read(path).catch(() => null);
  if (file) {
    const r = await format.unzip(file.bytes).then((t) => format.read(t, host.modules), () => ({ ok: false as const, reason: 'damaged' }));
    if (r.ok) project = r.project;
    // A damaged or newer file is never written over: work goes on beside it.
    if (!r.ok || r.readOnly) {
      const old = path.slice(0, -END.length);
      path = await freePath(to, old);
      notice = r.ok ? `"${old}" was made with a newer version of this app. It stays untouched; this is a copy named "${path.slice(0, -END.length)}".`
        : `"${old}" couldn't be read just now. It is safe and untouched. Reload to try again, or open an earlier version from the project menu.`;
      if (!r.ok) project = emptyProject(path.slice(0, -END.length));
      // Not remembered as the last project: a reload tries the real one again.
    }
  }

  const store = createStore(project, (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const settings = createSettings(store);
  const files = createSync(store, to, path);
  const style = signal<DrawStyle>(styles[0]!);

  /** Puts a project into the browser under a free name and opens it. */
  async function start(p: Project): Promise<void> {
    await files.saveNow();
    const free = await freePath(to, p.header.name), named = { ...p, header: { ...p.header, name: free.slice(0, -END.length) } };
    await to.write(free, await format.zip(format.write(named)), null);
    goTo(free);
  }
  const say = (text: string) => ({ refused: 'failed' as const, say: text });
  const fileCommands: readonly CommandSpec[] = [
    { name: 'file.new', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text', optional: true }], runSession: async (a) => { if ([...store.project.records.values()].some((r) => 'shape' in r)) await start(emptyProject(String(a['name'] ?? 'Untitled'))); else return say('This project is still empty, so it already is a new one.'); } },
    { name: 'file.rename', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text' }],
      async runSession(a) {
        const name = clean(String(a['name'])), old = path.slice(0, -END.length);
        if (name === old) return;
        await files.saveNow();
        const next = await freePath(to, name), base = next.slice(0, -END.length);
        const r = await to.write(next, await format.zip(format.write({ ...store.project, header: { ...store.project.header, name: base } })), null);
        if (!r.ok) return say('The new name could not be saved. Nothing changed.');
        for (const f of await files.backups()) { await to.write(f.path.replace(`backups/${old} `, `backups/${base} `), (await to.read(f.path)).bytes, null); await to.drop(f.path); }
        await to.drop(path);
        goTo(next);
      } },
    { name: 'file.save', scope: 'file', ai: 'no', args: [], async runSession() {
      await files.saveNow();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([await format.zip(format.write(store.project)) as BlobPart]));
      a.download = `${clean(store.project.header.name)}${END}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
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

  const projects = async () => (await to.list()).filter((f) => !f.path.startsWith('backups/')).sort((a, b) => b.stamp.modified - a.stamp.modified);
  async function openProject(p: string): Promise<void> {
    await files.saveNow();
    if (!p.startsWith('backups/')) return goTo(p);
    const r = format.read(await format.unzip((await to.read(p)).bytes), host.modules);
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
  return { store, host, derive, commands, tools, toolSpecs, session: live, files, hit, style, resolve: (el) => resolve(store, host, el), projects, openProject, notice };
}
