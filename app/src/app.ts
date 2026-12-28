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
  let project: Project = emptyProject(path.slice(0, -END.length));
  const file = await to.read(path).catch(() => null);
  if (file) {
    const r = await format.unzip(file.bytes).then((t) => format.read(t, host.modules), () => ({ ok: false as const, reason: 'damaged' }));
    if (r.ok) project = r.project;
    // A damaged or newer file is never written over: work goes on beside it.
    if (!r.ok || r.readOnly) { path = await freePath(to, path.slice(0, -END.length)); localStorage.setItem(LAST, path); }
  }

  const store = createStore(project, (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const settings = createSettings(store);
  const files = createSync(store, to, path);
  const style = signal<DrawStyle>(styles[0]!);

  /** Puts a project into the browser under a free name and opens it. */
  async function start(p: Project): Promise<void> {
    const free = await freePath(to, p.header.name);
    await to.write(free, await format.zip(format.write(p)), null);
    await files.saveNow();
    goTo(free);
  }
  const say = (text: string) => ({ refused: 'failed' as const, say: text });
  const fileCommands: readonly CommandSpec[] = [
    { name: 'file.new', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text', optional: true }], runSession: (a) => start(emptyProject(String(a['name'] ?? 'Untitled'))) },
    { name: 'file.rename', scope: 'file', ai: 'no', args: [{ name: 'name', type: 'text' }],
      runSession: async (a) => { const name = clean(String(a['name'])); if (name !== store.project.header.name) await start({ ...store.project, header: { ...store.project.header, name } }); } },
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

  let session: SessionApi | null = null;
  const commands = createCommands(store, derive, host, () => session, [...fileCommands], (id) => { style.value = styles.find((s) => s.id === id) ?? style.value; });
  const live = createSession(settings, files, async (p) => { goTo(p); return { ok: false, reason: 'reloading' }; });
  session = live;
  const story = [...store.project.records.values()].find((r): r is StoryRecord => r.k === 'story');
  if (story) live.setView({ story: story.id });

  const toolSpecs = [...[...host.modules.values()].flatMap((m) => m.tools), ...modifyTools];
  const backdrop = createBackdrop(settings, () => 'light');
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: toolSpecs, backdrop: (p, r) => backdrop.snap(p, r) });
  return { store, host, derive, commands, tools, toolSpecs, session: live, files, hit, style, resolve: (el) => resolve(store, host, el) };
}
