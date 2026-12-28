import { expect, test } from 'vitest';
import type { Id, PathShape, Pt, ToolInput } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore, isElement } from '../src/core/store';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';


function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1' });
  const commands = createCommands(store, derive, host, () => session);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools] });
  const to = (x: number, y: number, shift = false) => tools.move([x, y], { shift });
  const click = (x: number, y: number) => { to(x, y); tools.click(); };
  const type = (...keys: string[]) => keys.flatMap(k => k.length > 1 && !/^[\d+*/.-]+$/.test(k) ? [k] : [...k]).forEach(k => tools.key(k));
  const walls = () => [...store.project.records.values()].filter(isElement).map(e => (e.shape as PathShape).pts);
  return { store, derive, session, commands, tools, to, click, type, walls };
}

test('a chain drawn with clicks, typed lengths and a typed angle', () => {
  const { tools, to, click, type, walls, store } = open();
  tools.start('wall.chain');
  click(0, 0);
  // Mouse gives the direction, the keys give the length; sums are fine.
  to(900, 40);
  expect(tools.state.value.snap?.kind).toBe('horizontal');
  type('3000+1000');
  expect(tools.state.value.tracker[0]).toMatchObject({ field: 'length', value: 4000, typing: '3000+1000' });
  type('Enter');
  to(4030, 800);
  type('3000', 'Enter');
  // Length, Tab, angle.
  to(3000, 3300);
  type('4000', 'Tab', '180', 'Enter');
  expect(walls()).toEqual([[[0, 0], [4000, 0]], [[4000, 0], [4000, 3000]], [[4000, 3000], [0, 3000]]]);
  // Close to the first point: caught, the room closes, and the tool waits for the next wall.
  click(30, 40);
  expect(walls()[3]).toEqual([[0, 3000], [0, 0]]);
  expect(tools.state.value).toMatchObject({ tool: 'wall.chain', step: 0 });
  // Esc in the middle of a chain keeps what is drawn, a second one leaves the tool.
  click(8000, 0); click(9000, 0); to(9000, 900);
  type('Escape');
  expect([walls().length, tools.state.value.tool, tools.state.value.step]).toEqual([5, 'wall.chain', 0]);
  type('Escape');
  expect(tools.state.value.tool).toBeNull();
  for (let i = 0; i < 5; i++) store.undo();
  expect(walls()).toEqual([]);
});

test('one wall, a rectangle and a curve; preview is what comes out', () => {
  const { tools, to, click, type, walls, derive, store } = open();
  const shapes = (d: typeof derive) => ['w2', 'w3', 'w4', 'w5'].map(id => d.of(id)?.placed.strip?.axis);
  tools.start('wall.rectangle');
  click(0, 0); to(700, -500); type('4000', 'Tab', '3000');
  const seen = shapes(tools.state.value.preview!);
  type('Enter');
  expect(shapes(derive)).toEqual(seen);
  expect(walls()).toEqual([[[0, -3000], [0, 0]], [[0, 0], [4000, 0]], [[4000, 0], [4000, -3000]], [[4000, -3000], [0, -3000]]]);
  tools.start('wall.curved');
  click(6000, 0); click(8000, 0); to(7000, 600); type('1000', 'Enter');
  expect(store.element('w6')!.shape).toEqual({ base: 'path', pts: [[6000, 0], [8000, 0]], turns: [-180] });
});

test('Shift locks the direction, a caught point holds, undo from outside steps the chain back', () => {
  const { tools, to, click, type, walls, store } = open();
  tools.start('wall.single');
  click(0, 0); click(2000, 0);
  tools.start('wall.chain');
  click(0, 3000);
  to(1500, 3000); to(2060, 40, true);
  expect(tools.state.value.snap).toMatchObject({ kind: 'locked', at: [2000, 3000] });
  to(2060, 40);
  expect(tools.state.value.snap).toMatchObject({ kind: 'end', at: [2000, 0] });
  to(2120, 60);
  expect(tools.state.value.snap).toMatchObject({ at: [2000, 0] });
  to(2160, 60);
  expect(tools.state.value.snap?.at).not.toEqual([2000, 0]);
  click(3000, 3000); click(3000, 5000);
  store.undo();
  to(5000, 3000); type('1000', 'Enter');
  expect(walls().at(-1)).toEqual([[3000, 3000], [4000, 3000]]);
});

test('every modify tool, by clicks', () => {
  const { tools, to, click, type, walls, session, store } = open();
  tools.start('wall.single'); click(0, 0); click(4000, 0); click(4000, 0); click(4000, 3000); type('Escape');
  const use = (id: string, select: readonly Id[], go: () => void, preset?: Partial<ToolInput>) => {
    const before = store.rev;
    session.select(select, 'replace');
    tools.start(id, preset);
    go();
    expect([id, tools.state.value.refusal?.say, store.rev > before]).toEqual([id, undefined, true]);
    const now = walls();
    while (tools.state.value.tool) tools.key('Escape');
    store.undo();
    return now;
  };
  const part = (p: string) => ({ parts: { part: { el: 'w2', part: p } } });
  expect(use('edit.move', ['w2'], () => { click(0, 0); to(0, 900); type('1000', 'Enter'); })[0]).toEqual([[0, 1000], [4000, 1000]]);
  expect(use('edit.rotate', ['w2'], () => { click(0, 0); click(1000, 0); to(500, 500); type('90', 'Enter'); })[0]).toEqual([[0, 0], [0, 4000]]);
  session.setPicked({ set: { keep: true } });
  expect(use('edit.mirror', ['w2'], () => { click(0, 2000); click(1000, 2000); })[2]).toEqual([[4000, 4000], [0, 4000]]);
  session.setPicked(null);
  expect(use('edit.multiply.row', ['w2'], () => { click(0, 0); to(0, 900); type('500', 'Enter', '4', 'Enter'); }).slice(2).map(p => p[0])).toEqual([[0, 500], [0, 1000], [0, 1500]]);
  expect(use('edit.stretch', ['w2'], () => { to(4900, 20); type('1000', 'Enter'); }, part('end.end'))).toEqual([[[0, 0], [5000, 0]], [[5000, 0], [4000, 3000]]]);
  expect(use('edit.split.at-a-point', ['w2'], () => click(1500, 30))[2]![1]).toEqual([4000, 0]);
  expect(use('edit.offset', ['w2'], () => { to(2000, 900); type('1000', 'Enter'); expect(walls()).toHaveLength(3); }, part('ref'))[2]).toEqual([[0, 1000], [4000, 1000]]);
  expect(use('edit.addCorner', ['w2'], () => click(2000, 1000), part('ref'))[0]).toEqual([[0, 0], [2000, 1000]]);
  expect(use('edit.roundCorner', ['w2'], () => type('700', 'Enter'), part('end.end'))[0]).toEqual([[0, 0], [3300, 0]]);
  expect(use('edit.curveEdge.curve', ['w2'], () => { to(2000, 500); type('2500', 'Enter'); }, part('ref'))).toHaveLength(2);
  use('edit.heightChange.slope', ['w2'], () => type('3500', 'Enter', '2800', 'Enter'), part('face.out'));
  tools.start('wall.single'); click(1000, -3000); click(1000, -1000); type('Escape');
  expect(use('edit.trim.one-end', [], () => { click(1040, -1100); click(3000, -60); }).at(-1)).toEqual([[1000, -3000], [1000, 0]]);
});

test('the preview stays within a frame with 300 walls', () => {
  const { tools, to, commands, session } = open();
  const calls = Array.from({ length: 75 }, (_, i) => { const x = (i % 10) * 6000, y = Math.floor(i / 10) * 5000; return { cmd: 'wall.draw', args: { path: [[x, y], [x, y + 3000], [x + 4000, y + 3000], [x + 4000, y]] as Pt[], close: true } }; });
  expect(commands.run(calls, { by: 'user' }).ok).toBe(true);
  session.select(['w20'], 'replace');
  tools.start('edit.stretch', { parts: { part: { el: 'w20', part: 'middle' } } });
  to(25000, 3100);
  const times: number[] = [];
  for (let i = 0; i < 60; i++) { const t = performance.now(); to(25000, 3200 + i * 13); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  console.log(`preview with 300 walls: middle ${times[30]!.toFixed(1)} ms, slowest ${times[59]!.toFixed(1)} ms`);
  expect(times[30]).toBeLessThan(16);
});
