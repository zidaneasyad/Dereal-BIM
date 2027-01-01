import { describe, expect, it } from 'vitest';
import type { ModuleSpec, PathShape, PointShape, Prism, Pt, ResolvedElement, Solid } from '../src/contracts';
import { model } from '../src/core/command/list';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { piecesOf } from '../src/core/edit/transform';
import { band } from '../src/core/geo/band';
import { boxOf } from '../src/core/geo/region';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { createRunner } from '../src/core/tool/runner';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';
import object from '../src/modules/object';
import { BLOCKS } from '../src/modules/object/blocks';

// A stand-in wall, 100 thick, open on both sides.
const faces = (el: ResolvedElement) => {
  const p = piecesOf(el.shape as PathShape, false)[0]!;
  return ([50, -50] as const).map((t, i) => ({ part: i ? 'face.in' : 'face.out', line: band.parallel(p, t)!, z: [0, 3500] as const, open: (i ? 'right' : 'left') as 'right' | 'left' }));
};
const wall = {
  kind: 'wall', version: 1, api: 1, base: 'path', shapeRule: {}, idPrefix: 'w', labelPrefix: 'W', defaultLayer: 'l-dinding', offers: ['faces'], settings: [], tools: [],
  place: (el: ResolvedElement) => ({ box: boxOf(faces(el).map(f => f.line)), z: [0, 3500], offers: {} }),
  build: (el: ResolvedElement) => ({ offers: { faces: faces(el) }, parts: [], handles: [], quantities: [], issues: [] }),
  plan: () => [],
  commands: [model('wall.draw', 'path:points', (tx, a) => tx.add({ k: 'wall', id: tx.newId('w'), story: 's1', shape: { base: 'path', pts: (a as { path: Pt[] }).path } }))],
} as unknown as ModuleSpec;

function open() {
  const host = createHost([wall, object]);
  const store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const tools = createRunner({ store, derive, host, commands, session: () => null, specs: object.tools });
  const run = (cmd: string, a: object) => {
    const r = commands.run([{ cmd, args: a as never }], { by: 'user' });
    if (!r.ok) throw new Error(r.say);
    return r;
  };
  const made = (a: object) => run('object.place', a).created[0]!.id;
  const click = (x: number, y: number) => { tools.move([x, y], { shift: false }); tools.click(); };
  const shape = (id: string) => store.element(id)!.shape as PointShape;
  const last = () => [...store.project.records.values()].filter(r => r.k === 'object').at(-1)!.id;
  return { store, derive, tools, run, made, click, shape, last };
}

describe('object', () => {
  it('a click places, the second click turns in steps of 15 degrees, and it goes on', () => {
    const m = open();
    m.tools.start('object.place');
    m.click(5000, 5000);
    m.click(6000, 5250);
    expect(m.shape(m.last())).toMatchObject({ at: [5000, 5000], angle: 15 });
    m.click(9000, 9000);
    m.click(9000, 9000);
    expect(m.shape(m.last())).toMatchObject({ at: [9000, 9000], angle: -90 });
  });

  it('near a wall face the back turns to it and touches', () => {
    const m = open();
    m.run('wall.draw', { path: [[0, 0], [6000, 0]] });
    // Below the wall: the face is y = -50, the bed is 2000 deep.
    const a = m.made({ at: [[3000, -1100]] });
    expect(m.shape(a)).toMatchObject({ at: [3000, -1050], angle: -90 });
    const b = m.made({ at: [[3000, 250]] });
    expect(m.shape(b)).toMatchObject({ at: [3000, 1050], angle: 90 });
    expect(m.derive.of(b)!.placed.box[1]).toBeCloseTo(50, 1);
  });

  it('every block, narrowed or widened, keeps its parts inside its outline', () => {
    const m = open();
    for (const [block, b] of Object.entries(BLOCKS)) for (const k of [1, 0.6, 1.6]) {
      const [w, d] = [b.size[0] * k, b.size[1] * k];
      const id = m.made({ at: [[0, 0]], angle: 0, set: { block, width: w, depth: d } });
      const built = m.derive.of(id)!;
      expect(built.built.issues).toEqual([]);
      for (const s of built.built.offers.volume as Solid[]) {
        const xs = s.solid === 'mesh' ? s.at.filter((_, i) => i % 3 === 0) : [], ys = s.solid === 'mesh' ? s.at.filter((_, i) => i % 3 === 1) : [];
        const box = s.solid === 'mesh' ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const : boxOf((s as Prism).region[0]!);
        expect(Math.max(-box[0], box[2]) - d / 2, block).toBeLessThan(0.1);
        expect(Math.max(-box[1], box[3]) - w / 2, block).toBeLessThan(0.1);
      }
    }
    // The sofa's arm stays 180 wide.
    const id = m.made({ at: [[0, 0]], angle: 0, set: { block: 'sofa-3', width: 3000 } });
    const arm = boxOf((m.derive.of(id)!.built.offers.volume as readonly Prism[])[2]!.region[0]!);
    expect(arm[3] - arm[1]).toBeCloseTo(180, 1);
  });

  it('a bowl is hollow, details stay out of small scales, and what hangs above the cut is dashed', () => {
    const m = open();
    const plan = (block: string) => m.derive.of(m.made({ at: [[0, 0]], angle: 0, set: { block } }))!.plans[0]!.items;
    const tub = m.derive.of(m.made({ at: [[0, 0]], angle: 0, set: { block: 'bathtub' } }))!.built.offers.volume as readonly Prism[];
    expect(tub.slice(0, 2).map(s => [s.region.length, s.z])).toEqual([[1, [0, 130]], [2, [130, 560]]]);
    expect(plan('wardrobe').filter(i => i.when === 'fine').length).toBeGreaterThan(5);
    expect(plan('wall-cabinet').every(i => i.t === 'line' && i.pen === 'above')).toBe(true);
  });

  it('undo gives the same text', () => {
    const m = open(), body = () => format.write(m.store.project).replace(/^.*\n/, '');
    const before = body();
    m.made({ at: [[0, 0]], set: { block: 'toilet' } });
    const after = format.write(m.store.project);
    m.store.undo();
    expect(body()).toBe(before);
    m.store.redo();
    expect(format.write(m.store.project)).toBe(after);
  });
});
