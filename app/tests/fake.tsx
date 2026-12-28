// A stand-in for src/app.ts, only to look at the screen: npm run dev, then /tests/fake.html
import { signal } from '@preact/signals';
import { render } from 'preact';
import type { App } from '../src/app-types';
import type { CommandCall, CommandSpec, Derived, ElementRecord, HitResult, ModuleSpec, PlanItem, Pt, ToolSpec, ToolState } from '../src/contracts';
import { createStore } from '../src/core/store';
import { emptyProject, styles } from '../src/library/start';
import { createSession } from '../src/session';
import { createSettings } from '../src/settings/settings';
import { Screen, begin } from '../src/ui/screen';
import '../src/ui/tokens.css';
import '../src/ui/app.css';

const line = (pts: readonly Pt[], close = false) => pts.slice(close ? 0 : 1).map((_, i) => ({ a: pts[i]!, b: pts[(i + 1) % pts.length]!, turn: 0 }));
const tool = (id: string, mode?: string): ToolSpec => ({ id, command: id.startsWith('edit') ? id : 'wall.draw', then: 'chain', ...(mode && { mode }), steps: [{ key: 'start', ask: 'point', prompt: 'First point' }, { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'Second point' }], calls: () => null });
const spec = (name: string, scope: CommandSpec['scope'] = 'model', args: CommandSpec['args'] = []): CommandSpec => ({ name, scope, args, ai: 'yes' });
const els = [{ name: 'els', type: 'elements', many: true }] as const;
const module = (kind: string, base: ModuleSpec['base'], settings: ModuleSpec['settings'], tools: readonly ToolSpec[], commands: readonly CommandSpec[] = []) =>
  ({ kind, version: 1, api: 1, base, shapeRule: {}, idPrefix: kind[0], labelPrefix: kind[0]!.toUpperCase(), defaultLayer: kind === 'wall' ? 'l-dinding' : 'l-kolom', settings, offers: [], tools, commands, ...(kind === 'wall' && { typeFrom: { library: 'composite', first: 'c-ringan-100' } }) }) as unknown as ModuleSpec;
const modules = new Map([
  ['wall', module('wall', 'path', [
    { key: 'refLine', type: 'choice', initial: 'centre', choices: ['outside', 'centre', 'inside', 'core'], group: 'position' }, { key: 'height', type: 'mm', initial: 3500, min: 1, max: 30000, group: 'position' },
    { key: 'baseOffset', type: 'mm', initial: 0, group: 'position' }, { key: 'slant', type: 'deg', initial: 0, group: 'shape' }, { key: 'role', type: 'choice', initial: 'interior', choices: ['exterior', 'interior', 'partition'], group: 'build-up' },
    { key: 'endFinish', type: 'choice', initial: 'wrap', choices: ['wrap', 'flush', 'bare'], per: 'end', group: 'build-up' }, { key: 'showLines', type: 'yes-no', initial: true, group: 'look' },
  ], [tool('wall.single', 'single'), tool('wall.chain', 'chain'), tool('wall.rectangle', 'rectangle')], [spec('wall.reverse', 'model', els)])],
  ['column', module('column', 'point', [{ key: 'width', type: 'mm', initial: 300, group: 'shape' }], [tool('column.place')])],
  ['beam', module('beam', 'path', [], [tool('beam.draw')])],
  ['brise', module('brise', 'path', [], [tool('brise.draw')])],
]);

const store = createStore(emptyProject('Rumah A'), (k) => modules.get(k));
const settings = createSettings(store);
const files = { state: signal({ at: 'saved' }), changed() {}, async saveNow() { return { at: 'saved' }; }, async choose() {}, async backups() { return []; } } as unknown as App['files'];
const session = createSession(settings, files, async () => ({ ok: false, reason: '' }));
const resolve = (el: ElementRecord) => ({ id: el.id, kind: el.k, shape: el.shape, type: el.type ?? modules.get(el.k)!.typeFrom?.first, links: {}, edges: {}, set: { ...Object.fromEntries(modules.get(el.k)!.settings.map((s) => [s.key, s.initial])), ...el.set } });

const memo = new WeakMap<ElementRecord, Derived>();
let changed: { id: string; before: null; after: Derived['placed']['box'] }[] = [];
const of = (id: string): Derived | null => {
  const e = store.element(id);
  if (!e) return null;
  let d = memo.get(e);
  if (!d) {
    const s = e.shape, [a, b] = s.base === 'path' ? [s.pts[0]!, s.pts[1]!] : s.base === 'point' ? [[s.at[0] - 150, s.at[1]] as Pt, [s.at[0] + 150, s.at[1]] as Pt] : [[0, 0] as Pt, [1, 0] as Pt];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = s.base === 'point' ? 150 : 65, n: Pt = [-(b[1] - a[1]) / l * t, (b[0] - a[0]) / l * t];
    const o: Pt[] = [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]];
    const plan: PlanItem[] = [{ t: 'fill', region: [line(o, true)], fill: 'cut', mat: 'm-ringan' }, { t: 'line', pieces: line(o, true), pen: 'cut' }];
    const xs = o.map((p) => p[0]), ys = o.map((p) => p[1]);
    d = { id, joined: null, plans: [{ cut: { z: 1100 }, items: plan }], placed: { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], z: [0, 3500], offers: {} },
      built: { offers: { volume: [{ solid: 'prism', region: [line(o, true)], z: [0, 3500], mat: 'm-ringan' }] }, parts: [], handles: s.base === 'path' ? [{ name: 'end.start', at: a, kind: 'end' }, { name: 'end.end', at: b, kind: 'end' }] : [], quantities: [], issues: [] } };
    memo.set(e, d);
  }
  return d;
};
store.onCommit((c) => { for (const id of c.changes.keys()) { const d = of(id); if (d) changed.push({ id, before: null, after: d.placed.box }); } });

const names = ['edit.settings', 'edit.delete', 'edit.move', 'edit.rotate', 'edit.mirror', 'edit.stretch', 'edit.split', 'edit.offset', 'layer.set', 'layer.combination', 'view.save', 'view.update', 'view.rename', 'view.order', 'view.duplicate', 'view.delete', 'sheet.new', 'sheet.rename', 'sheet.delete'];
const specs = new Map([...names.map((n) => [n, spec(n)] as const), ['wall.reverse', spec('wall.reverse', 'model', els)] as const, ...['view.open', 'view.style', 'sheet.open', 'file.new', 'file.open', 'file.save', 'file.rename'].map((n) => [n, spec(n, 'session')] as const)]);
const style = signal(styles[0]!);
const log: CommandCall[] = [];
Object.assign(window, { log, store, session });
const run: App['commands']['run'] = (calls) => {
  const tx = store.begin('fake', 'user');
  for (const { cmd, args } of calls) {
    log.push({ cmd, args });
    const a = args as any, r = a.view && tx.get(a.view) as any;
    if (cmd === 'edit.settings') for (const id of a.els) { if (a.set) tx.patchSettings(id, a.set); const { els: _, set: __, ...rest } = a; if (Object.keys(rest).length) tx.patch(id, rest); }
    else if (cmd === 'edit.delete') a.els.forEach((id: string) => tx.remove(id));
    else if (cmd === 'edit.stretch') { const [id, part] = a.part.split(':'), p = [...(tx.element(id)!.shape as any).pts]; p[part === 'end.end' ? 1 : 0] = a.to; tx.patchShape(id, { pts: p }); }
    else if (cmd === 'layer.set') { const l = tx.get(a.layer) as any; tx.put({ ...l, hidden: (a.hidden ?? l.hidden) || undefined, locked: (a.locked ?? l.locked) || undefined }); }
    else if (cmd === 'layer.combination' && a.do === 'apply') { const c = tx.get(a.name) as any; for (const l of [...store.project.records.values()] as any[]) if (l.k === 'layer') tx.put({ k: 'layer', id: l.id, name: l.name, ...(c.hidden.includes(l.id) && { hidden: true }), ...(c.locked.includes(l.id) && { locked: true }) }); }
    else if (cmd === 'view.save') tx.put({ k: 'view', id: tx.newId('v'), order: store.rev, ...a });
    else if (cmd === 'view.update' || cmd === 'view.rename') { const { view: _, ...rest } = a; tx.put({ ...r, ...rest }); }
    else if (cmd === 'view.duplicate') tx.put({ ...r, id: tx.newId('v'), name: `${r.name} copy`, order: r.order + 0.5 });
    else if (cmd === 'view.delete') tx.remove(a.view);
    else if (cmd === 'sheet.new') tx.put({ k: 'sheet', id: tx.newId('t'), number: 'A-101', name: a.name, order: store.rev, paper: 'A3', placed: [] });
    else return { ok: false, rev: store.rev, call: 0, refused: 'failed', say: `The fake can't do ${cmd}.` };
  }
  const c = store.commit(tx);
  return { ok: true, rev: c.rev, dry: false, created: [], changed: [], followed: [], removed: [], newIssues: [], solved: [] };
};
const idle: ToolState = { tool: null, step: 0, prompt: '', tracker: [], snap: null, preview: null, refusal: null };
const state = signal(idle);
let from: Pt | null = null, at: Pt = [0, 0], typed = '';
const show = () => { const d = from && [at[0] - from[0], at[1] - from[1]]; state.value = { ...state.value, step: from ? 1 : 0, tracker: d ? [{ field: 'length', value: Math.hypot(...(d as [number, number])), fixed: false, typing: typed || null }, { field: 'angle', value: Math.atan2(d[1]!, d[0]!) * 180 / Math.PI, fixed: false, typing: null }] : [] }; };
const add = (shape: ElementRecord['shape'], k: string) => { const tx = store.begin('draw', 'user'), id = tx.newId(k[0]!); tx.add({ k, id, story: 's1', shape, label: `${k[0]!.toUpperCase()}-${id.slice(1)}`, ...session.picked.value } as ElementRecord); store.commit(tx); };
const app: App = {
  store, session, files, style, resolve, fit: () => ({}),
  host: { modules, off: new Map() } as unknown as App['host'],
  derive: { of, takeChanged: () => { const c = changed; changed = []; return c; }, onDraft: () => null as never, issues: () => [] },
  commands: { specs, run, async send(calls) { log.push(...calls); const a = calls[0]!.args as any, v = store.get(a.view) as any; if (calls[0]!.cmd === 'view.open') session.setView({ name: v.view, centre: v.centre, mmPerPixel: v.mmPerPixel, scale: v.scale }); if (a.style) style.value = styles.find((s) => s.id === a.style)!; return run([], { by: 'user' }); }, preview: () => null as never },
  toolSpecs: [...[...modules.values()].flatMap((m) => m.tools), ...['edit.move', 'edit.rotate', 'edit.mirror', 'edit.stretch', 'edit.split', 'edit.offset'].map((n) => tool(n))],
  tools: {
    state,
    start(id) { from = null; typed = ''; state.value = { ...idle, tool: id, prompt: 'First point' }; },
    move(p) { at = p; show(); },
    click() { const kind = state.value.tool!.split('.')[0]!; if (kind === 'column') return add({ base: 'point', at }, kind); if (from) add({ base: 'path', pts: [from, at] }, kind); from = at; typed = ''; show(); },
    key(k) { if (k === 'Escape') { if (from) { from = null; show(); } else state.value = idle; } else if (k === 'Enter') { from = null; typed = ''; show(); } else if (k === 'Backspace') { typed = typed.slice(0, -1); show(); } else if (k !== 'Tab') { typed += k; show(); } },
  },
  hit: {
    at: (p, r, _, among) => [...store.project.records.values()].flatMap((e): HitResult[] => { if (!('shape' in e) || (among !== 'all' && !among.includes(e.id))) return []; const d = of(e.id)!, b = d.placed.box, h = d.built.handles.find((x) => Math.hypot(x.at[0] - p[0], x.at[1] - p[1]) < r); return h ? [{ id: e.id, part: h.name, what: 'handle' as const, dist: 0 }] : p[0] > b[0] - r && p[0] < b[2] + r && p[1] > b[1] - r && p[1] < b[3] + r ? [{ id: e.id, what: 'body' as const, dist: 0 }] : []; }),
    box: (b, touch) => [...store.project.records.values()].flatMap((e) => { if (!('shape' in e)) return []; const o = of(e.id)!.placed.box; return (touch ? o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1] : o[0] >= b[0] && o[2] <= b[2] && o[1] >= b[1] && o[3] <= b[3]) ? [e.id] : []; }),
  },
};
begin(app);
render(<Screen />, document.getElementById('app')!);
