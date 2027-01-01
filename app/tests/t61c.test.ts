import { expect, test } from 'vitest';
import type { ArgValue, CommandCall, HoleShape, Id, Prism, Pt } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import { picture } from '../src/ui/pick';

const host = createHost(findModules());
function open(project = emptyProject('t')) {
  const store = createStore(project, k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const wall = (a: Pt, b: Pt): Id => run('wall.draw', { path: [a, b] }).created[0]!.id;
  const place = (on: Id, at: Pt, set: { [k: string]: ArgValue } = {}): Id => run('cornerwindow.place', { host: on, at, set: set as ArgValue }).created[0]!.id;
  const issues = () => derive.issues().filter(i => i.level !== 'note').map(i => i.say);
  const gaps = (id: Id) => derive.of(id)!.built.offers.faces!.map(f => f.gaps?.length ?? 0);
  const solids = (id: Id) => derive.of(id)!.built.offers.volume as unknown as Prism[];
  const span = (id: Id, axis: 0 | 1) => { const all = solids(id).filter(s => s.mat !== 'm-plester').flatMap(s => s.region.flat().map(p => p.a[axis])); return [Math.min(...all), Math.max(...all)].map(Math.round); };
  return { store, derive, commands, run, wall, place, issues, gaps, solids, span };
}
/** Two walls of a corner at 0,0. They are 130 thick and lie outside the angle, so widths count from -130. */
const corner = (m: ReturnType<typeof open>): [Id, Id] => [m.wall([0, 3000], [0, 0]), m.wall([0, 0], [4000, 0])];

test('a corner window opens both walls, is measured from the outer corner and follows them', () => {
  const m = open(), [a, b] = corner(m), w = m.place(b, [200, 0]);
  expect(m.issues()).toEqual([]);
  expect([m.store.element(w)!.label, (m.store.element(w)!.shape as HoleShape).host, (m.store.element(w)!.shape as HoleShape).also]).toEqual(['CW1', b, a]);
  expect(m.gaps(a)).toEqual([1, 1]);
  expect(m.gaps(b)).toEqual([1, 1]);
  const [x0, x1] = m.span(w, 0), [y0, y1] = m.span(w, 1);
  expect(Math.max(Math.abs(x0!), Math.abs(x1!))).toBe(1070);
  expect(Math.max(Math.abs(y0!), Math.abs(y1!))).toBe(1070);
  m.run('edit.move', { els: [a, b], by: [500, 0] });
  expect(m.issues()).toEqual([]);
  expect(Math.max(...m.span(w, 0).map(Math.abs))).toBe(1570);
  // The far end of one wall is pulled: the angle changes and the window stays in the corner.
  m.run('edit.stretch', { part: `${b}:end.end`, to: [4000, 900] });
  expect(m.issues()).toEqual([]);
  expect(m.gaps(b)).toEqual([1, 1]);
  m.run('edit.stretch', { part: `${w}:jamb.a`, to: [2300, 0] });
  expect((m.store.element(w)!.set as { width: number }).width).toBeGreaterThan(1500);
  const alone = m.commands.run([{ cmd: 'edit.move', args: { els: [w], by: [100, 0] } }], { by: 'user' });
  expect(alone.ok ? '' : alone.say).toContain('corner of two walls');
});

test('glass to glass and parts keep the walls open; too wide says why', () => {
  const m = open(), [, b] = corner(m), w = m.place(b, [200, 0], { post: false, bars: 'grid', panels: 2 });
  expect(m.issues()).toEqual([]);
  const plain = m.solids(w).length;
  m.run('edit.settings', { els: [w], set: { post: true, bars: 'none' } });
  expect(m.solids(w).length).toBeLessThan(plain);
  m.run('edit.settings', { els: [w], set: { width: 5000 } });
  expect(m.issues()[0]).toContain('corner window');
  expect(m.gaps(b)).toEqual([0, 0]);
});

test('both walls survive save and open; deleting one says what goes with it', () => {
  const m = open(), [a, b] = corner(m), w = m.place(b, [200, 0]);
  const text = format.write(m.store.project), read = format.read(text, host.modules);
  if (!read.ok) throw new Error(read.reason);
  const again = open(read.project);
  expect(again.store.element(w)!.shape).toEqual(m.store.element(w)!.shape);
  expect(again.gaps(a)).toEqual([1, 1]);
  const r = m.run('edit.delete', { els: [a] });
  expect(r.ok && r.note).toContain('CW1 needs both its walls');
  expect(m.store.element(w)).toBeUndefined();
  expect(m.gaps(b)).toEqual([0, 0]);
  m.store.undo();
  expect(m.gaps(b)).toEqual([1, 1]);
});

test('doors and windows of older files stay as they were; chosen parts appear in plan and 3D', () => {
  const m = open(), top = m.wall([0, 3000], [6000, 3000]);
  const make = (kind: string, x: number) => m.run(`${kind}.place`, { host: top, at: [x, 3000] }).created[0]!.id;
  const door = make('door', 1500), win = make('window', 4000);
  const count = (id: Id) => [m.solids(id).length, m.derive.of(id)!.plans[0]!.items.length];
  const was = [count(door), count(win)];
  // Three jambs, the leaf and the threshold; frame, panes, post and sill.
  expect(m.solids(door)).toHaveLength(5);
  m.run('edit.settings', { els: [door], set: { handle: 'lever', glazing: 'cross' } });
  m.run('edit.settings', { els: [win], set: { handle: 'lever', bars: 'grid' } });
  expect(m.issues()).toEqual([]);
  for (const [i, id] of [door, win].entries()) count(id).forEach((n, k) => expect(n).toBeGreaterThan(was[i]![k]!));
});

test('every kind chosen by picture gets one from the settings of a real element', () => {
  for (const spec of host.modules.values()) {
    if (!spec.settings.some(s => s.pictured)) continue;
    // What the window hands over: all settings of an element, as they resolve.
    const set = { ...Object.fromEntries(spec.settings.flatMap(s => (s.initial === null ? [] : [[s.key, s.initial]]))), ...(spec.settings.some(s => s.key === 'mark') && { mark: false }) };
    const made = picture(host, spec.kind, set);
    expect(made && decodeURIComponent(made.view), spec.kind).toContain('<path');
  }
});
