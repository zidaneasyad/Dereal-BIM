import { expect, test } from 'vitest';
import type { ElementRecord, Pt } from '../src/contracts';
import { createCommands, createLook } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { pieceAt } from '../src/core/edit/cut';
import { modifyTools } from '../src/core/tool/modify';
import { createRunner } from '../src/core/tool/runner';
import { emptyProject } from '../src/library/start';
import { createSession } from '../src/session';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host);
  const session = createSession({ get: (k: string) => k === 'units.length' ? 'mm' : undefined } as any, {} as any, async () => ({ ok: false, reason: '' }));
  session.setView({ mmPerPixel: 10, story: 's1', name: 'plan' });
  const commands = createCommands(store, derive, host, () => session), look = createLook(store, derive, host);
  const tools = createRunner({ store, derive, host, commands, session: () => session, specs: [...[...host.modules.values()].flatMap(m => m.tools), ...modifyTools] });
  const add = (cmd: string, args: object) => { const r = commands.run([{ cmd, args: args as any }], { by: 'user' }); if (!r.ok) throw new Error(r.say); return r.created[0]!.id; };
  const at = (x: number, y: number) => { tools.move([x, y], { shift: false }); }, click = (x: number, y: number) => { at(x, y); tools.click(); };
  const of = (k: string) => [...store.project.records.values()].filter((r): r is ElementRecord => r.k === k);
  return { store, derive, look, commands, tools, add, at, click, of };
}

const shape = (e: ElementRecord) => e.shape as unknown as { at: Pt; angle?: number; pts: Pt[] };

test('Ctrl+R turns what is being placed, and it stays turned for the next one', () => {
  const { tools, click, of } = open();
  tools.start('object.place');
  expect(tools.turn!(90)).toBe(true);
  for (const x of [0, 6000]) { click(x, 0); click(x, 0); }
  expect(of('object').map(e => shape(e).angle ?? 0)).toEqual([0, 0]);
});

test('another way of drawing keeps the clicked point', () => {
  const { tools, click, of } = open();
  tools.start('wall.chain');
  click(0, 0);
  expect(tools.swap!('wall.rectangle')).toBe(true);
  click(4000, 3000);
  expect(of('wall')).toHaveLength(4);
  tools.start('wall.single');
  click(9000, 0);
  expect(tools.swap!('wall.curved')).toBe(true);
  expect(tools.state.value.step).toBe(1);
});

test('the wand draws walls around a floor and a floor in a room, and gives the points back', () => {
  const { tools, at, click, of, add } = open();
  add('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], story: 's1' });
  tools.start('wall.chain');
  click(9000, 9000);
  expect(tools.wand!(true)).toBe(true);
  at(4000, 1500);
  expect(tools.state.value.preview).not.toBeNull();
  tools.click();
  expect(of('wall')).toHaveLength(4);
  tools.wand!(false);
  expect(tools.state.value.step).toBe(1);
  tools.start('slab.polygon');
  for (const e of of('slab')) expect(e.k).toBe('slab');
  tools.wand!(true);
  at(2000, 1500);
  tools.click();
  expect(of('slab')).toHaveLength(2);
  tools.start('column.place');
  expect(tools.wand!(true)).toBe(false);
});

test('a block takes both sides of a wall, and a corner turns it to fit both walls', () => {
  const { add, of, commands } = open(), place = (x: number, y: number, block = 'wardrobe') => { add('object.place', { at: [[x, y]], story: 's1', set: { block } }); return shape(of('object').at(-1)!); };
  add('wall.draw', { path: [[0, 0], [0, 5000]], story: 's1', set: { refLine: 'centre' } });
  add('wall.draw', { path: [[0, 5000], [5000, 5000]], story: 's1', set: { refLine: 'centre' } });
  expect(place(-300, 2000)).toMatchObject({ at: [-365, 2000], angle: 180 });
  expect(place(300, 2000).at).toEqual([365, 2000]);
  // 1200 wide, 600 deep: back on the upright wall, side on the other.
  expect(place(300, 4600).at).toEqual([365, 4335]);
  // A table as well: 1000 wide, 550 deep.
  expect(place(200, 4900, 'coffee-table').at).toEqual([565, 4660]);
  // A floor edge takes it from both sides, a column from the side it is on.
  add('slab.draw', { path: [[10000, 0], [14000, 0], [14000, 3000], [10000, 3000]], story: 's1' });
  expect([place(12000, 200).at, place(12000, -200).at]).toEqual([[12000, 300], [12000, -300]]);
  add('column.place', { at: [[20000, 0]], story: 's1' });
  expect(place(20000, 400).at).toEqual([20000, 450]);
  expect(place(20000, 0).at).toEqual([20000, 0]);
  // Moved by hand it comes to rest at the wall too, and what was turned keeps its turn: the nearest edge lies on it.
  const moved = (turn: number) => {
    add('object.place', { at: [[8000, 9000]], story: 's1', ...(turn && { turn }), set: { block: 'wardrobe' } });
    const el = of('object').at(-1)!;
    commands.run([{ cmd: 'edit.move', args: { els: [el.id], by: [-7700, -7000], settle: true } }], { by: 'user' });
    return shape(of('object').find(x => x.id === el.id)!);
  };
  expect(moved(0)).toMatchObject({ at: [365, 2000], angle: 0 });
  expect(moved(180)).toMatchObject({ at: [665, 2000], angle: 90 });
});

test('trim takes the piece between two crossings, and says why when it can\'t', () => {
  const { add, of, commands, look } = open(), w = add('line.draw', { path: [[0, 0], [9000, 0]], story: 's1' });
  for (const x of [3000, 6000]) add('line.draw', { path: [[x, -1000], [x, 1000]], story: 's1' });
  expect(pieceAt(look, w, [4000, 0])).toMatchObject({ from: 3000, to: 6000 });
  expect(commands.run([{ cmd: 'edit.cutPiece', args: { el: w, at: [4000, 0] } }], { by: 'user' }).ok).toBe(true);
  expect(of('line').map(e => shape(e).pts.map(p => p[0])).filter(x => x[0] !== x[1]).sort((a, b) => a[0]! - b[0]!)).toEqual([[0, 3000], [6000, 9000]]);
  // The end piece goes too; with nothing across there is nothing to take.
  expect(commands.run([{ cmd: 'edit.cutPiece', args: { el: w, at: [1000, 0] } }], { by: 'user' }).ok).toBe(false);
});

test('a hatch turns with its wall, runs on around the corner and bends with a curve', async () => {
  const { hatch } = await import('../src/draw/hatch');
  const loop = (pts: Pt[]) => [pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]!, turn: 0 }))];
  for (const deg of [0, 20, 200]) {
    const r = deg * Math.PI / 180, q = ([x, y]: Pt): Pt => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)], back = ([x, y]: readonly [number, number]): Pt => [x * Math.cos(r) + y * Math.sin(r), y * Math.cos(r) - x * Math.sin(r)];
    // Two walls of 200 that meet at [4000, 0] with a mitre.
    for (const id of ['diagonal', 'soft'] as const) {
      const one = hatch(loop(([[0, -100], [4100, -100], [3900, 100], [0, 100]] as Pt[]).map(q)), id, 50, undefined, 1, { run: { a: q([0, 0]), b: q([4000, 0]), turn: 0 } });
      const two = hatch(loop(([[4100, -100], [4100, 2530], [3900, 2530], [3900, 100]] as Pt[]).map(q)), id, 50, undefined, 1, { run: { a: q([4000, 0]), b: q([4000, 2530]), turn: 0 } });
      const on = (h: typeof one) => h.lines.flatMap(l => [back([l[0], l[1]]), back([l[2], l[3]])]).filter(([x, y]) => Math.abs(x - 4000 + y) < 0.5 && Math.abs(y) < 99).map(p => p[1]).sort((a, b) => a - b);
      expect(on(one).length).toBeGreaterThan(0);
      expect(on(one).length).toBe(on(two).length);
      on(one).forEach((y, i) => expect(Math.abs(y - on(two)[i]!)).toBeLessThan(6));
    }
  }
  const ring = hatch([[{ a: [2100, 0], b: [0, 2100], turn: 90 }, { a: [0, 2100], b: [0, 1900], turn: 0 }, { a: [0, 1900], b: [1900, 0], turn: -90 }, { a: [1900, 0], b: [2100, 0], turn: 0 }]], 'soft', 50, undefined, 1, { run: { a: [2000, 0], b: [0, 2000], turn: 90 } });
  expect(ring.lines.length).toBeGreaterThan(50);
  for (const l of ring.lines) expect(Math.abs(Math.hypot(l[0], l[1]) - 2000)).toBeLessThan(102);
});
