/** Stair: steps along a walking line with a width, straight or with turns. It goes from one floor to the next. */
import '../../abilities/pierces';
import '../../abilities/section';
import type { Free } from '../../abilities/pierces';
import type { Ask, Box, CommandCall, ElementRecord, Issue, Json, LayerRecord, ModuleSpec, PartRef, PathShape, Prism, Pt, Region, ResolvedElement, SettingDef, StoryRecord, ToolInput, ToolStep, Tx, ZRange } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { elementsOf, gap, layerOf, nameOf, no, piecesOf, show, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, centroid, region } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';
import { storyAbove } from '../../core/stories';
import { layout, type Layout, loopFrom } from './layout';
import { planOf } from './plan';
import { landing, solidsOf, volumeOf } from './solids';

const KIND = 'stair', FIT = ['keep tread', 'fit to length'], TURN = ['landing', 'winders'];
const settings: readonly SettingDef[] = [
  { key: 'base', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position', rises: true },
  { key: 'height', type: 'mm', initial: 0, min: 0, max: 30000, group: 'position', zero: 'To next floor', rises: true },
  { key: 'ref', type: 'choice', choices: ['left', 'centre', 'right'], initial: 'centre', group: 'position' },
  // Which end of the drawn line is the bottom. A mirrored line runs the other way, and this turns with it.
  { key: 'ends', type: 'choice', choices: ['bottom', 'top'], per: 'end', initial: ['bottom', 'top'], group: 'position', quiet: true },
  { key: 'width', type: 'mm', initial: 1000, min: 300, max: 10000, group: 'shape' },
  { key: 'riser', type: 'mm', initial: 175, min: 100, max: 180, group: 'shape' },
  { key: 'lockRisers', type: 'count', initial: 0, min: 0, max: 200, group: 'shape' },
  { key: 'tread', type: 'mm', initial: 280, min: 150, max: 600, group: 'shape' },
  { key: 'fit', type: 'choice', choices: FIT, initial: 'keep tread', group: 'shape' },
  { key: 'turn', type: 'choice', choices: TURN, initial: 'landing', group: 'shape' },
  { key: 'winders', type: 'count', initial: 3, min: 2, max: 6, group: 'shape' },
  { key: 'firstFlight', type: 'count', initial: 0, min: 0, max: 200, group: 'shape' },
  { key: 'nosing', type: 'mm', initial: 0, min: 0, max: 100, group: 'shape' },
  { key: 'turnsTo', type: 'choice', choices: ['left', 'right'], initial: 'left', group: 'shape', tool: 'stair.u' },
  { key: 'gap', type: 'mm', initial: 100, min: 0, max: 5000, group: 'shape', tool: 'stair.u' },
  { key: 'structure', type: 'choice', choices: ['concrete', 'steel', 'wood'], initial: 'concrete', group: 'build-up' },
  { key: 'waist', type: 'mm', initial: 150, min: 50, max: 1000, group: 'build-up' },
  { key: 'finish', type: 'mm', initial: 0, min: 0, max: 100, group: 'build-up' },
  { key: 'finishMaterial', type: 'material', initial: 'm-keramik', group: 'build-up' },
  { key: 'treadThickness', type: 'mm', initial: 40, min: 3, max: 150, group: 'build-up' },
  { key: 'treadMaterial', type: 'material', initial: 'm-kayu', group: 'build-up' },
  { key: 'opensFloor', type: 'yes-no', initial: true, group: 'build-up' },
  { key: 'headroom', type: 'mm', initial: 2000, min: 1000, max: 5000, group: 'build-up' },
  { key: 'text', type: 'choice', choices: ['steps, size, 2R+T', 'steps, size', 'steps', 'none'], initial: 'steps, size, 2R+T', group: 'look' },
  { key: 'numbers', type: 'yes-no', initial: false, group: 'look' },
];
/** Height from this story to the next one above it, or the story's own height. */
const storyHeight = (ask: Ask) => (ask.storyAbove ? ask.storyAbove.level - ask.story.level : ask.story.height);
/** Where the steps are. */
const layoutOf = (el: ResolvedElement, ask: Ask) => layout(el.shape as PathShape, el.set, storyHeight(ask));
const outline = (l: Layout) => [...l.flights.flatMap(f => [-l.half, l.half].map(t => ({ a: l.at(f.leg, f.s0, t), b: l.at(f.leg, f.s1, t), turn: 0 }))), ...l.turns.flatMap(landing)];

/** Above every step and landing: the room a head needs. Between two flights side by side the floor opens too. */
function freeRoom(l: Layout, base: number, high: number, stepwise = false): Free[] {
  const h = l.half, well = l.well > 0 && l.well <= 500 ? l.well / 2 : 0;
  const above = (loop: ReturnType<typeof loopFrom>, level: number): Free => ({ region: [loop], z: [base + level * l.riser, base + level * l.riser + high] });
  return [
    ...l.flights.flatMap((f, i) => {
      const t = l.turns[i] ?? l.turns[i - 1], left = t && t.b > t.a && gap(t.sides[1][0]!, t.sides[1].at(-1)!) < gap(t.sides[0][0]!, t.sides[0].at(-1)!), t0 = -h - (t && t.b > t.a && !left ? well : 0), t1 = h + (left ? well : 0);
      return Array.from({ length: f.n }, (_, j) => {
        const a = f.s0 + j * l.tread, b = j + 1 < f.n ? a + l.tread : f.s1;
        return { ...above(loopFrom([l.at(f.leg, a, t0), l.at(f.leg, b, t0), l.at(f.leg, b, t1), l.at(f.leg, a, t1)]), f.from + j + 1), ...(j && { goesOn: true as const }) };
      });
    }),
    // Winders open the floor together: a hole that follows each of them would be no use.
    ...l.turns.flatMap((t): Free[] => {
      if (stepwise && t.winders.length) return t.winders.map(w => above(w.loop, w.level));
      const f = above(landing(t), t.from + 1);
      return [{ ...f, z: [f.z[0], f.z[1] + Math.max(0, t.winders.length - 1) * l.riser] }];
    }),
  ];
}
/** Floors and beams near the stair, each with its lowest and highest height. */
function near(base: number, box: Box, ask: Ask): ReadonlyMap<Region, ZRange> {
  // The skins of a floor share one outline.
  const out = new Map<Region, ZRange>();
  for (const { id } of ask.around(box, 'section')) for (const s of ask.of(id, 'volume') ?? []) if (s.solid === 'prism' && s.z[1] > base) {
    const old = out.get(s.region) ?? s.z;
    out.set(s.region, [Math.min(s.z[0], old[0]), Math.max(s.z[1], old[1])]);
  }
  return out;
}
/** The underside of the floor the stair arrives on. A beam that hangs lower than the flight carries it already. */
function arrivesUnder(l: Layout, top: number, over: ReadonlyMap<Region, ZRange>): number | undefined {
  const f = l.flights.at(-1)!, p = l.at(f.leg, f.s1 + 10, 0), found = [...over].filter(([r, z]) => Math.abs(z[1] - top) < 60 && region.contains(r, p)).map(([, z]) => z[0]);
  return found.length && Math.min(...found) > top - 2 * l.riser ? Math.min(...found) : undefined;
}
/** The least height left over a step by what stays above the stair. */
function headOver(l: Layout, base: number, high: number, over: ReadonlyMap<Region, ZRange>): number {
  let least = Infinity;
  if (over.size) for (const { region: r, z } of freeRoom(l, base, high, true)) {
    const c = centroid(r), spots = [c, ...r[0]!.map(({ a, b }): Pt => [c[0] * 0.1 + (a[0] + b[0]) * 0.45, c[1] * 0.1 + (a[1] + b[1]) * 0.45])];
    for (const [what, [low]] of over) if (low > z[0] + 1 && low < Math.min(z[1], z[0] + least) - 1 && spots.some(p => region.contains(what, p))) least = low - z[0];
  }
  return least;
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Stair', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many' }, idPrefix: 'st', labelPrefix: 'T', defaultLayer: 'l-tangga',
  offers: ['axis', 'volume', 'pierces'], settings,
  place(el, ask) {
    const l = layoutOf(el, ask), base = ask.story.level + (el.set.base as number);
    return {
      box: boxOf(outline(l)), z: [base, base + l.height],
      offers: { axis: { pieces: piecesOf({ pts: l.walk }, false), z: l.z.map(z => base + z) }, pierces: el.set.opensFloor ? freeRoom(l, base, el.set.headroom as number) : [] },
    };
  },
  build(el, placed, _joined, ask) {
    const l = layoutOf(el, ask), set = el.set, base = ask.story.level + (set.base as number), over = near(base, placed.box, ask), volume = solidsOf(l, set, base, arrivesUnder(l, base + l.height, over)), pts = (el.shape as PathShape).pts, line = piecesOf({ pts }, false), n = line.length;
    const warn = (name: string, say: string): Issue => ({ code: `stair:${name}`, level: 'warning', els: [el.id], at: l.walk[0]!, say }), head = headOver(l, base, set.headroom as number, over);
    const mats = new Map<string, number>();
    for (const s of volume) mats.set(s.mat, (mats.get(s.mat) ?? 0) + volumeOf(s as Prism));
    return {
      offers: { ...placed.offers, volume },
      parts: line.map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at })),
      handles: [
        ...pts.map((at, k) => ({ name: !k ? 'end.start' : k === n ? 'end.end' : `corner.${k}`, at, kind: !k || k === n ? 'end' as const : 'corner' as const })),
        ...line.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const })),
      ],
      quantities: [
        { key: 'risers', unit: 'count', value: l.risers }, { key: 'riser', unit: 'mm', value: l.riser }, { key: 'tread', unit: 'mm', value: l.tread }, { key: '2R+T', unit: 'mm', value: 2 * l.riser + l.tread },
        ...[...mats].map(([mat, v]) => ({ key: 'volume', unit: 'm3' as const, value: v / 1e9, mat })),
      ],
      issues: [
        ...(l.riser > 180.05 ? [warn('riser', `The risers are ${show(l.riser)} high; use ${Math.ceil(l.height / 180 - 1e-6)} risers or more to stay under 180.`)] : []),
        ...(l.tread < 249.95 ? [warn('tread', `The treads are ${show(l.tread)} deep; make the stair longer or set the tread to 250 or more.`)] : []),
        ...(l.tight ? [warn('turn', `The flights are too close together to turn; keep the middle of one at least ${show(l.half * 2)} from the next.`)] : []),
        ...(head < Infinity ? [warn('headroom', `There is only ${show(head)} of headroom; ${show(set.headroom as number)} is needed, so open or raise what is above the steps.`)] : []),
      ],
    };
  },
  plan: (el, _placed, _joined, cut, ask) => planOf(layoutOf(el, ask), el.set, cut.z - ask.story.level - (el.set.base as number)),
  /** With a fixed tread the steps decide where the stair ends, so its drawn line ends there too. */
  follow(tx, look, changed) {
    const all = [...changed.values()].some(c => { const r = c.after ?? c.before; return r?.k === 'story' || r?.k === 'defaults'; });
    for (const el of elementsOf(look.store)) {
      if (el.k !== KIND || !(all || changed.has(el.id)) || layerOf(el, look.store, look.modules)?.locked) continue;
      const set = Object.fromEntries(settings.map(d => [d.key, valueOf(tx, el, d)])), old = (el.shape as PathShape).pts;
      if (set.fit !== 'keep tread') continue;
      const s = look.store.get(el.story) as StoryRecord | undefined, up = storyAbove(look.store, el.story);
      const { pts } = layout(el.shape as PathShape, set, up && s ? up.level - s.level : s?.height ?? 3500);
      if (pts.some((p, i) => gap(p, old[i]!) > 0.2)) tx.patchShape(el.id, { pts });
    }
  },
  commands: [
    model('stair.draw', 'path:points layer?:layer story?:story set?:settings', (tx, a, look) => {
      const { turnsTo: _, gap: __, ...set } = (a.set ?? {}) as Record<string, Json>, bad = checkSet(spec, set), pts = a.path as Pt[];
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return no('zero-size', 'A stair needs two different points.');
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts }, set: { ends: ['bottom', 'top'], ...set } });
    }),
    model('stair.flip', 'els:elements', each((tx, el) => tx.patchSettings(el.id, { ends: (el.set?.ends as readonly string[] | undefined)?.[0] === 'top' ? ['bottom', 'top'] : ['top', 'bottom'] }))),
    model('stair.turn', `els:elements to:choice=${TURN.join('|')}`, each((tx, el, a) => tx.patchSettings(el.id, { turn: a.to }))),
    model('stair.fit', 'els:elements on:yes-no', each((tx, el, a) => tx.patchSettings(el.id, { fit: FIT[a.on ? 1 : 0]! }))),
    model('stair.split', 'els:elements risers:count', each((tx, el, a) => checkSet(spec, { firstFlight: a.risers }) ?? tx.patchSettings(el.id, { firstFlight: a.risers }))),
  ],
  tools: tools(),
};

function each(run: (tx: Tx, el: ElementRecord, a: Record<string, any>) => ReturnType<typeof checkSet>) {
  return (tx: Tx, a: Record<string, any>) => {
    for (const id of idsOf(a.els as PartRef[])) {
      const el = tx.element(id)!, bad = el.k === KIND ? run(tx, el, a) : no('not-for-this-element', `${nameOf(el)} isn't a stair.`);
      if (bad) return bad;
    }
  };
}

function tools(): ModuleSpec['tools'] {
  const point = (key: string, prompt: string, from?: string): ToolStep => ({ key, ask: 'point', prompt, ...(from && { from, fields: ['length', 'angle'] as const }) });
  const start = point('start', 'Bottom of the stair, at the first step');
  const draw = (k: ToolInput, path: readonly Pt[]): CommandCall[] => [{ cmd: 'stair.draw', args: { path, story: k.story, set: k.settings.set, ...(k.settings.layer && { layer: k.settings.layer }) } }];
  /** Through every point clicked so far. */
  const through = (id: string, mode: string, steps: readonly ToolStep[]): ModuleSpec['tools'][number] => ({
    id, command: 'stair.draw', mode, then: 'again', steps,
    calls(k, cursor) {
      const known = steps.flatMap(s => { const p = k.points[s.key]; return p ? [p] : []; }), pts = cursor && known.length < steps.length ? [...known, cursor] : known;
      return pts.length > 1 && pts.every((p, i) => !i || gap(p, pts[i - 1]!) >= 1) ? draw(k, pts) : null;
    },
  });
  const turn = point('turn', 'Where it turns: the middle of the landing', 'start');
  return [
    through('stair.straight', 'straight', [start, point('end', 'Direction of the stair', 'start')]),
    through('stair.l', 'L', [start, turn, point('end', 'Direction after the turn', 'turn')]),
    {
      id: 'stair.u', command: 'stair.draw', mode: 'U', then: 'again', steps: [start, point('end', 'Far edge of the landing', 'start')],
      calls(k, cursor) {
        const a = k.points.start, b = k.points.end ?? cursor, set = k.settings.set, L = a && b ? gap(a, b) : 0, width = (set.width as number | undefined) ?? 1000;
        if (!a || !b || L <= width) return null;
        // The drawn line can be the middle of the flights, or their inner or outer edge.
        const to = set.turnsTo ?? 'left', edge = !set.ref || set.ref === 'centre' ? 0 : set.ref === to ? -1 : 1, s = Math.max(1, width * (1 + edge) + ((set.gap as number | undefined) ?? 100)) * (to === 'right' ? -1 : 1);
        const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as const, reach = L - width * (1 - edge) / 2, p: Pt = [a[0] + u[0] * reach, a[1] + u[1] * reach], by = ([x, y]: Pt): Pt => [x - u[1] * s, y + u[0] * s];
        return draw(k, [a, p, by(p), by(a)]);
      },
    },
    through('stair.four', 'U, four points', [start, { ...turn, prompt: 'First turn' }, point('second', 'Second turn', 'turn'), point('end', 'Direction of the last flight', 'second')]),
  ];
}
export default spec;
