/** Stair or slope: along a walking line with a width, drawn corner by corner. It goes from one level to the next. */
import '../../abilities/pierces';
import '../../abilities/section';
import { type Ledge, ledgeOf } from '../../abilities/ledges';
import type { Free } from '../../abilities/pierces';
import type { Ask, Box, CommandCall, ElementRecord, Id, Issue, Json, LayerRecord, ModelView, ModuleSpec, PartRef, PathShape, Piece, Prism, Pt, Region, ResolvedElement, SchemePart, SettingDef, Settings, StoryRecord, ToolInput, Tx, ZRange } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, idsOf, model } from '../../core/command/list';
import { elementsOf, gap, layerOf, nameOf, no, piecesOf, show, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, centroid, inLoop, region } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';
import { storyAbove } from '../../core/stories';
import { layout, type Layout, loopFrom } from './layout';
import { planOf } from './plan';
import { landing, solidsOf, volumeOf } from './solids';

const KIND = 'stair', FIT = ['keep tread', 'fit to length', 'between limits'], TURN = ['landing', 'winders'];
const settings: readonly SettingDef[] = [
  { key: 'surface', type: 'choice', choices: ['steps', 'slope'], initial: 'steps', group: 'shape', placed: true },
  { key: 'base', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position', rises: true },
  { key: 'height', type: 'mm', initial: 0, min: 0, max: 30000, group: 'position', zero: 'To next floor', rises: true },
  { key: 'ref', type: 'choice', choices: ['left', 'centre', 'right'], initial: 'centre', group: 'position' },
  // Which end of the drawn line is the bottom. A mirrored line runs the other way, and this turns with it.
  { key: 'ends', type: 'choice', choices: ['bottom', 'top'], per: 'end', initial: ['bottom', 'top'], group: 'position', quiet: true },
  { key: 'width', type: 'mm', initial: 1000, min: 300, max: 10000, group: 'shape' },
  { key: 'riser', type: 'mm', initial: 175, min: 100, max: 250, group: 'shape' },
  { key: 'riserMin', type: 'mm', initial: 150, min: 50, max: 250, group: 'shape', quiet: true },
  { key: 'riserMax', type: 'mm', initial: 180, min: 100, max: 300, group: 'shape', quiet: true },
  { key: 'lockRisers', type: 'count', initial: 0, min: 0, max: 200, group: 'shape', zero: 'Automatic', quiet: true },
  { key: 'tread', type: 'mm', initial: 280, min: 150, max: 600, group: 'shape' },
  { key: 'treadMin', type: 'mm', initial: 250, min: 100, max: 600, group: 'shape', quiet: true },
  { key: 'treadMax', type: 'mm', initial: 320, min: 150, max: 1000, group: 'shape', quiet: true },
  { key: 'fit', type: 'choice', choices: FIT, initial: 'between limits', group: 'shape' },
  { key: 'turn', type: 'choice', choices: TURN, initial: 'landing', group: 'shape' },
  /** Corners that turn otherwise than the rest, by number along the drawn line. */
  { key: 'turns', type: 'object', initial: null, group: 'shape', quiet: true },
  /** As drawn: every flight fills its leg, so the landings lie where they were clicked. */
  { key: 'share', type: 'choice', choices: ['shared', 'as drawn'], initial: 'as drawn', group: 'shape', quiet: true },
  { key: 'slope', type: 'number', initial: 8, min: 0.1, max: 100, group: 'shape' },
  { key: 'run', type: 'mm', initial: 0, min: 0, max: 200000, group: 'shape', zero: 'As drawn' },
  { key: 'follows', type: 'choice', choices: ['length', 'slope', 'height'], initial: 'length', group: 'shape' },
  { key: 'slopeMax', type: 'number', initial: 10, min: 0.1, max: 100, group: 'shape', quiet: true },
  { key: 'winders', type: 'count', initial: 3, min: 2, max: 6, group: 'shape', quiet: true },
  { key: 'firstFlight', type: 'count', initial: 0, min: 0, max: 200, group: 'shape', zero: 'Automatic', quiet: true },
  { key: 'nosing', type: 'mm', initial: 0, min: 0, max: 100, group: 'shape', quiet: true },
  { key: 'structure', type: 'choice', choices: ['concrete', 'side stringers', 'spine', 'cantilever'], initial: 'concrete', group: 'build-up' },
  { key: 'material', type: 'material', initial: 'm-beton', group: 'build-up' },
  { key: 'waist', type: 'mm', initial: 150, min: 50, max: 1000, group: 'build-up', quiet: true },
  { key: 'finish', type: 'mm', initial: 0, min: 0, max: 100, group: 'build-up', zero: 'None' },
  { key: 'finishMaterial', type: 'material', initial: 'm-keramik', group: 'build-up' },
  { key: 'treadThickness', type: 'mm', initial: 40, min: 3, max: 150, group: 'build-up', quiet: true },
  { key: 'treadMaterial', type: 'material', initial: 'm-kayu', group: 'build-up' },
  { key: 'beamMaterial', type: 'material', initial: 'm-baja', group: 'build-up' },
  { key: 'beamWidth', type: 'mm', initial: 0, min: 0, max: 1000, group: 'build-up', zero: 'Usual', quiet: true },
  { key: 'beamDepth', type: 'mm', initial: 0, min: 0, max: 1000, group: 'build-up', zero: 'Usual', quiet: true },
  { key: 'holds', type: 'choice', choices: ['left', 'right'], initial: 'left', group: 'build-up', quiet: true },
  { key: 'into', type: 'mm', initial: 0, min: 0, max: 1000, group: 'build-up', zero: 'Up to the wall', quiet: true },
  { key: 'opensFloor', type: 'yes-no', initial: true, group: 'build-up' },
  { key: 'headroom', type: 'mm', initial: 2000, min: 1000, max: 5000, group: 'build-up' },
  { key: 'pattern', type: 'choice', choices: ['none', 'as material'], initial: 'none', group: 'look' },
  { key: 'text', type: 'choice', choices: ['steps, size, 2R+T', 'steps, size', 'steps', 'none'], initial: 'steps, size, 2R+T', group: 'look' },
  { key: 'numbers', type: 'yes-no', initial: false, group: 'look' },
];
/** Height from this story to the next one above it, or the story's own height. */
const storyHeight = (ask: Ask) => (ask.storyAbove ? ask.storyAbove.level - ask.story.level : ask.story.height);
/** Where the steps are. */
const layoutOf = (el: ResolvedElement, ask: Ask) => layout(el.shape as PathShape, el.set, storyHeight(ask));
const outline = (l: Layout) => [...l.flights.flatMap(f => [-l.half, l.half].flatMap(t => l.along(f.leg, f.s0, f.s1, t))), ...l.turns.flatMap(landing)];

/** Above every step and landing: the room a head needs. Between two flights side by side the floor opens too. */
function freeRoom(l: Layout, base: number, high: number, stepwise = false): Free[] {
  const h = l.half, well = l.well > 0 && l.well <= 500 ? l.well / 2 : 0;
  const above = (loop: ReturnType<typeof loopFrom>, level: number): Free => ({ region: [loop], z: [base + level * l.riser, base + level * l.riser + high] });
  return [
    ...l.flights.flatMap((f, i) => {
      const t = l.turns[i] ?? l.turns[i - 1], left = t && t.b > t.a && gap(t.sides[1][0]!, t.sides[1].at(-1)!) < gap(t.sides[0][0]!, t.sides[0].at(-1)!), t0 = -h - (t && t.b > t.a && !left ? well : 0), t1 = h + (left ? well : 0);
      const many = l.slope ? Math.max(1, Math.ceil((f.s1 - f.s0) / 1000)) : f.n, each = l.slope ? (f.s1 - f.s0) / many : l.tread;
      return Array.from({ length: many }, (_, j) => {
        const a = f.s0 + j * each, b = j + 1 < many ? a + each : f.s1;
        return { ...above(l.strip(f.leg, a, b, t0, t1), f.from + (l.slope ? (j + 1) * f.n / many : j + 1)), ...(j && { goesOn: true as const }) };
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
  return found.length && Math.min(...found) > top - (l.slope ? 400 : 2 * l.riser) ? Math.min(...found) : undefined;
}
/** What can stand on a stair: along both sides at the height of the step edges, and its landings as levels to arrive at. */
function ledgesOf(l: Layout, base: number): Ledge[] {
  const up = (level: number) => base + level * l.riser, nose = l.slope ? 0 : 1, sides = ([-1, 1] as const).map((way): Ledge => {
    const pts: Pt[] = [], z: number[] = [], add = (p: Pt, h: number) => { if (!pts.length || gap(p, pts.at(-1)!) > 1) { pts.push(p); z.push(h); } };
    l.flights.forEach((f, i) => {
      const before = l.turns[i - 1], end = up(f.from + f.n + nose);
      if (!before) add(l.at(f.leg, f.s0, way * l.half), up(f.from + nose));
      // On a curve a point for every step.
      if (l.curved(f.leg)) { const m = Math.ceil((f.s1 - f.s0) / 150); for (let j = 1; j < m; j++) add(l.at(f.leg, f.s0 + (f.s1 - f.s0) * j / m, way * l.half), up(f.from + nose + f.n * j / m)); }
      add(l.at(f.leg, f.s1, way * l.half), end);
      const t = l.turns[i];
      if (!t) return;
      const side = t.sides[way > 0 ? 1 : 0], last = up((l.flights[i + 1] ?? f).from), parts = side.slice(1).map((p, k) => gap(side[k]!, p)), all = parts.reduce((a, b) => a + b, 0) || 1;
      // Level over a landing; the next flight starts one going earlier, so its rail keeps the slope of the steps.
      side.slice(1, -1).forEach((p, k) => add(p, t.winders.length ? end + (last - end) * parts.slice(0, k + 1).reduce((a, b) => a + b, 0) / all : end));
      const next = l.flights[i + 1]!, early = !t.winders.length && !l.slope && (parts.at(-1) ?? 0) > l.tread + 50 ? l.tread : 0;
      add(l.at(next.leg, next.s0 - early, way * l.half), t.winders.length ? last : end);
    });
    const line = pts.slice(1).map((b, i): Piece => ({ a: pts[i]!, b, turn: 0 }));
    // The steps lie on its left.
    return way < 0 ? { part: 'side.right', pieces: line, z } : { part: 'side.left', pieces: line.map(band.reverse).reverse(), z: [...z].reverse() };
  });
  return [...sides, ...l.turns.flatMap((t, i): Ledge[] => { const ring = landing(t); return t.winders.length ? [] : [{ part: `landing.${i}`, pieces: ring, z: [...ring, 0].map(() => up(t.from + 1)), round: true, level: true }]; })];
}
/** A floor or landing under a point that is neither the storey's own floor nor the next one. */
function floorAt(look: ModelView, story: StoryRecord, p: Pt, from: number, to: number): { readonly on: PartRef; readonly z: number } | null {
  let best: { on: PartRef; z: number } | null = null;
  for (const el of elementsOf(look.store)) if (el.story === story.id) for (const l of look.derive.of(el.id)?.placed.offers.ledges ?? []) {
    const z = l.z[0]! - story.level;
    if (!l.round || z < from || z > to || (best && z <= best.z)) continue;
    if (inLoop(l.pieces, p[0], p[1]) || l.pieces.some(e => { const [s, t] = band.st(e, p); return Math.abs(t) < 1 && s > -1 && s < band.length(e) + 1; })) best = { on: { el: el.id, part: l.part }, z };
  }
  return best;
}
/** Where a stair along these points starts and arrives, when that isn't simply from this storey to the next. */
function levelsOf(look: ModelView, story: StoryRecord, pts: readonly Pt[], set: Settings): { readonly set: Record<string, Json>; readonly links: Record<string, PartRef> } {
  const up = storyAbove(look.store, story.id), whole = up ? up.level - story.level : story.height, down = (set.ends as readonly string[] | undefined)?.[0] === 'top', [low, high] = down ? [pts.at(-1)!, pts[0]!] : [pts[0]!, pts.at(-1)!];
  const a = set.base === undefined ? floorAt(look, story, low, 1, whole - 300) : null, base = a?.z ?? (Number(set.base) || 0), b = set.height || set.follows === 'height' ? null : floorAt(look, story, high, base + 100, whole - 1);
  return {
    set: { ...(a && { base: a.z }), ...(b ? { height: b.z - base } : base && !set.height ? { height: whole - base } : {}) },
    links: { ...(a && { from: a.on }), ...(b && { to: b.on }) },
  };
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
  kind: KIND, name: 'Stair', version: 2, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true }, idPrefix: 'st', labelPrefix: 'S', defaultLayer: 'l-tangga',
  cuts: true, offers: ['axis', 'volume', 'pierces', 'ledges'], settings,
  links: [{ name: 'from', needs: 'ledges', whenGone: 'let-go', label: 'Starts on' }, { name: 'to', needs: 'ledges', whenGone: 'let-go', label: 'Arrives at' }],
  migrations: [{ from: 1, run: set => ({ fit: 'keep tread', share: 'shared', ...set, ...((set.structure === 'steel' || set.structure === 'wood') && { structure: 'side stringers', beamMaterial: set.structure === 'steel' ? 'm-baja' : 'm-kayu' }) }) }],
  place(el, ask) {
    const l = layoutOf(el, ask), base = ask.story.level + (el.set.base as number);
    return {
      box: boxOf(outline(l)), z: [base, base + l.height],
      offers: { axis: { pieces: piecesOf({ pts: l.walk }, false), z: l.z.map(z => base + z) }, ledges: ledgesOf(l, base), pierces: el.set.opensFloor ? freeRoom(l, base, el.set.headroom as number) : [] },
    };
  },
  build(el, placed, _joined, ask) {
    const l = layoutOf(el, ask), set = el.set, base = ask.story.level + (set.base as number), over = near(base, placed.box, ask), volume = solidsOf(l, set, base, arrivesUnder(l, base + l.height, over)), shape = el.shape as PathShape, pts = shape.pts, line = piecesOf(shape, false), n = line.length;
    const warn = (name: string, say: string): Issue => ({ code: `stair:${name}`, level: 'warning', els: [el.id], at: l.walk[0]!, say }), head = headOver(l, base, set.headroom as number, over);
    const mats = new Map<string, number>();
    for (const s of volume) mats.set(s.mat, (mats.get(s.mat) ?? 0) + volumeOf(s as Prism));
    return {
      offers: { ...placed.offers, volume },
      parts: line.map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at })),
      handles: [
        ...pts.map((at, k) => ({ name: !k ? 'end.start' : k === n ? 'end.end' : `corner.${k}`, at, kind: !k || k === n ? 'end' as const : 'corner' as const, ...(k && k < n && !l.slope && !line[k - 1]!.turn && !line[k]!.turn && turnsAt(pts, k) && { acts: [turnOf(set, k) === 'winders' ? { name: 'Landing', icon: 'landing', beside: true as const, call: { cmd: 'stair.turn', args: { els: [el.id], to: 'landing', corner: k } } } : { name: 'Winders', icon: 'winders', beside: true as const, call: { cmd: 'stair.turn', args: { els: [el.id], to: 'winders', corner: k } } }] }) })),
        ...line.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const })),
      ],
      quantities: [
        ...(l.slope ? [{ key: 'slope', unit: 'percent' as const, value: l.slope * 100 }, { key: 'length', unit: 'mm' as const, value: l.height / l.slope }, { key: 'rise', unit: 'mm' as const, value: l.height }] : [{ key: 'risers', unit: 'count' as const, value: l.risers }, { key: 'riser', unit: 'mm' as const, value: l.riser }, { key: 'tread', unit: 'mm' as const, value: l.tread }, { key: '2R+T', unit: 'mm' as const, value: 2 * l.riser + l.tread }]),
        ...[...mats].map(([mat, v]) => ({ key: 'volume', unit: 'm3' as const, value: v / 1e9, mat })),
      ],
      issues: [
        ...(l.slope > (set.slopeMax as number) / 100 + 1e-4 ? [warn('slope', `The slope is ${Math.round(l.slope * 1000) / 10} %; it needs ${show(Math.ceil(l.height / (set.slopeMax as number) * 100))} of length to stay under ${set.slopeMax} %.`)] : []),
        ...(!l.slope && l.riser > (set.riserMax as number) + 0.05 ? [warn('riser', `The risers are ${show(l.riser)} high; use ${Math.ceil(l.height / (set.riserMax as number) - 1e-6)} risers or more to stay under ${show(set.riserMax as number)}.`)] : []),
        ...(!l.slope && l.tread < (set.treadMin as number) - 0.05 ? [warn('tread', `The treads are ${show(l.tread)} deep; make the stair longer or set the tread to ${show(set.treadMin as number)} or more.`)] : []),
        ...(l.narrow ? [warn('narrow', `The curve is tighter than the stair is wide; its radius must be ${show(l.half)} or more, so draw it wider or make the stair narrower.`)] : []),
        ...(l.tight ? [warn('turn', `The flights are too close together to turn; keep the middle of one at least ${show(l.half * 2)} from the next.`)] : []),
        ...(head < Infinity ? [warn('headroom', `There is only ${show(head)} of headroom; ${show(set.headroom as number)} is needed, so open or raise what is above the steps.`)] : []),
      ],
    };
  },
  plan: (el, _placed, _joined, cut, ask) => planOf(layoutOf(el, ask), el.set, cut.z - ask.story.level - (el.set.base as number)),
  /** With a fixed tread the steps decide where the stair ends, so its drawn line ends there too. */
  follow(tx, look, changed) {
    for (const [id, c] of changed) {
      // A corner that came or went: what was chosen for the others stays at the others.
      const was = c.before as ElementRecord | undefined, el = tx.element(id), own = el?.k === KIND ? el.set?.turns as Record<string, string> | null | undefined : null;
      if (!own || !was || was.shape.base !== 'path' || el!.shape.base !== 'path' || was.shape.pts.length === el!.shape.pts.length) continue;
      const now = el!.shape.pts, old = was.shape.pts, next = Object.fromEntries(Object.entries(own).flatMap(([k, v]) => { const i = now.findIndex(p => old[Number(k)] && gap(p, old[Number(k)]!) < 1); return i > 0 ? [[String(i), v]] : []; }));
      tx.patchSettings(id, { turns: Object.keys(next).length ? next : null });
    }
    for (const el of elementsOf(look.store)) {
      if (el.k !== KIND || !(el.links?.from || el.links?.to) || !(changed.has(el.id) || [el.links.from, el.links.to].some(r => r && changed.has(r.el)))) continue;
      const level = (look.store.get(el.story) as StoryRecord).level, z = (r: PartRef | undefined) => { const l = r && ledgeOf(look, r.el, r.part); return l ? l.z[0]! - level : null; }, get = (key: string) => valueOf(tx, tx.element(el.id)!, settings.find(d => d.key === key)!) as number;
      const a = z(el.links.from), b = z(el.links.to), base = a ?? get('base'), height = b === null ? null : b - base;
      const off = [...(a !== null && Math.abs(a - get('base')) > 0.5 ? ['from'] : []), ...(height !== null && Math.abs(height - get('height')) > 0.5 ? ['to'] : [])];
      if (!off.length) continue;
      const was = changed.get(el.id), byHand = !!was?.before && !was.followed && ![el.links.from, el.links.to].some(r => r && changed.has(r.el));
      if (byHand) { const rest = Object.fromEntries(Object.entries(el.links).filter(([k]) => !off.includes(k))); tx.patch(el.id, { links: (Object.keys(rest).length ? rest : null) as Record<string, PartRef> }); continue; }
      if (height !== null && height < 100) continue;
      tx.following(() => tx.patchSettings(el.id, { ...(a !== null && { base: a }), ...(height !== null && { height }) }));
    }
    const all = [...changed.values()].some(c => { const r = c.after ?? c.before; return r?.k === 'story' || r?.k === 'defaults'; });
    for (const el of elementsOf(look.store)) {
      if (el.k !== KIND || !(all || changed.has(el.id)) || layerOf(el, look.store, look.modules)?.locked) continue;
      const set = Object.fromEntries(settings.map(d => [d.key, valueOf(tx, el, d)])), old = (el.shape as PathShape).pts, curved = (el.shape as PathShape).turns;
      if (set.surface === 'slope' ? set.follows !== 'length' && !set.run : set.fit === 'fit to length') continue;
      const s = look.store.get(el.story) as StoryRecord | undefined, up = storyAbove(look.store, el.story);
      const { pts, bent } = layout(el.shape as PathShape, set, up && s ? up.level - s.level : s?.height ?? 3500);
      if (pts.some((p, i) => gap(p, old[i]!) > 0.2)) tx.patchShape(el.id, { pts, ...(curved && bent && { turns: bent }) });
    }
  },
  scheme: {
    keys: [
      ['Carried by', ['structure', 'material', 'waist', 'beamWidth', 'beamDepth', 'beamMaterial', 'holds', 'into']],
      ['Steps', ['treadThickness', 'treadMaterial', 'finish', 'finishMaterial', 'nosing']],
      ['Limits', ['riser', 'riserMin', 'riserMax', 'tread', 'treadMin', 'treadMax', 'slopeMax']],
      ['Flights', ['share', 'lockRisers', 'firstFlight', 'winders']],
    ],
    hides: set => {
      const k = set.structure, slope = set.surface === 'slope';
      return [
        ...(slope ? ['riser', 'riserMin', 'riserMax', 'lockRisers', 'tread', 'treadMin', 'treadMax', 'fit', 'nosing', 'turn', 'winders', 'share', 'firstFlight', 'numbers'] : ['slope', 'slopeMax', 'run', 'follows']),
        ...(slope && set.follows === 'slope' ? ['slope'] : slope && set.follows === 'length' ? ['run'] : slope ? ['height'] : []),
        ...(k === 'concrete' ? ['treadThickness', 'treadMaterial', 'beamWidth', 'beamDepth', 'beamMaterial', ...(set.finish ? [] : ['finishMaterial'])] : ['material', 'waist', 'finish', 'finishMaterial', ...(k === 'cantilever' ? ['beamWidth', 'beamDepth', 'beamMaterial'] : [])]), ...(k === 'cantilever' ? [] : ['holds', 'into']),
      ];
    },
    view: el => sideView(el),
    acts: (el, part) => {
      const size = (name: string, key: string, usual = 0) => ({ name, key, mm: (el.set[key] as number) || usual, with: (mm: number) => mm }), k = el.set.structure;
      return part.startsWith('step') ? [...(k === 'concrete' ? [size('Finish', 'finish')] : [size('Thickness', 'treadThickness')]), ...(el.set.surface === 'slope' ? [] : [size('Nosing', 'nosing')])] : k === 'concrete' ? [size('Thickness', 'waist')] : [size('Width', 'beamWidth', k === 'spine' ? 200 : el.set.beamMaterial === 'm-baja' ? 12 : 50), size('Depth', 'beamDepth', 250)];
    },
  },
  commands: [
    model('stair.draw', 'path:points turns?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, Json>, bad = checkSet(spec, set), pts = a.path as Pt[];
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return no('zero-size', 'A stair needs two different points.');
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const at = levelsOf(look, look.store.get(story) as StoryRecord, pts, set);
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), ...(Object.keys(at.links).length && { links: at.links }), shape: { base: 'path', pts, ...(a.turns && { turns: a.turns }) }, set: { ends: ['bottom', 'top'], ...set, ...at.set } });
    }),
    model('stair.flip', 'els:elements', each((tx, el) => tx.patchSettings(el.id, { ends: (el.set?.ends as readonly string[] | undefined)?.[0] === 'top' ? ['bottom', 'top'] : ['top', 'bottom'] }))),
    /** corner: only that one, counted along the drawn line; left out, the whole stair. */
    model('stair.turn', `els:elements to:choice=${TURN.join('|')} corner?:count`, each((tx, el, a) => {
      if (a.corner === undefined) return tx.patchSettings(el.id, { turn: a.to, turns: null });
      const n = (el.shape as PathShape).pts.length - 2;
      return a.corner < 1 || a.corner > n ? no('out-of-range', n > 0 ? `corner must be 1 to ${n}.` : 'This stair has no corner.') : tx.patchSettings(el.id, { turns: { ...(el.set?.turns as Record<string, string> | null), [a.corner]: a.to } });
    })),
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

const turnOf = (set: Settings, k: number): string => (set.turns as Record<string, string> | null)?.[k] ?? set.turn as string;
/** A corner that really turns; a place on a straight line is always a landing. */
const turnsAt = (pts: readonly Pt[], k: number) => { const [a, b, c] = [pts[k - 1]!, pts[k]!, pts[k + 1]!]; return Math.abs(Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) - Math.PI / 2) < 0.53; };

/** Three steps from the side, and next to them a cut across, so it shows how it is carried. */
function sideView(el: ResolvedElement): SchemePart[] {
  const set = el.set, k = set.structure, slope = set.surface === 'slope', T = slope ? 900 : set.tread as number, R = slope ? T * Math.min(100, set.slope as number) / 100 : set.riser as number, n = slope ? 1 : 3, L = n * T, H = n * R, g = R / T, steep = Math.hypot(1, g), w = set.width as number;
  const concrete = k === 'concrete', t = concrete ? set.finish as number : set.treadThickness as number, nose = set.nosing as number, waist = set.waist as number, deep = (set.beamDepth as number) || 250, wide = (set.beamWidth as number) || (k === 'spine' ? 200 : set.beamMaterial === 'm-baja' ? 12 : 50);
  const box = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], out: SchemePart[] = [], x = L + 350, body = 'carrier', what = concrete ? 'Slab' : k === 'spine' ? 'Spine' : 'Stringers';
  const put = (name: string, what: string, area: readonly Pt[], look: 'solid' | 'frame') => out.push({ name, what, area, look });
  const saw: Pt[] = slope ? [[0, 0], [L, H]] : Array.from({ length: n }, (_, j): Pt[] => [[j * T, j * R], [j * T, (j + 1) * R]]).flat().concat([[L, H]]), low = (d: number): Pt[] => [[L, H - (slope ? 0 : R) - d * steep + (slope ? 0 : R)], [0, -d * steep]];
  if (concrete) put(body, what, [...saw.map(([a, b]): Pt => [a, b - t]), ...low(waist)], 'solid');
  else if (k === 'spine') put(body, what, [...saw.map(([a, b]): Pt => [a, b - t]), ...low(t + deep)], 'solid');
  else if (k === 'side stringers') put(body, what, [[0, slope ? 0 : R], [L, H + (slope ? 0 : R)], [L, H + (slope ? 0 : R) - deep * steep], [0, (slope ? 0 : R) - deep * steep]], 'solid');
  if (t > 0) { if (slope) put('step.0', 'Surface', [[0, 0], [L, H], [L, H - t * steep], [0, -t * steep]], 'frame'); else for (let j = 0; j < n; j++) put(`step.${j}`, 'Step', box(j * T - nose, (j + 1) * T, (j + 1) * R - t, (j + 1) * R), 'frame'); }
  // The cut across.
  const top = H;
  if (concrete) put(body, what, box(x, x + w, top - waist, top - t), 'solid');
  else if (k === 'spine') put(body, what, box(x + w / 2 - wide / 2, x + w / 2 + wide / 2, top - t - deep, top - t), 'solid');
  else if (k === 'side stringers') for (const a of [x, x + w - wide]) put(body, what, box(a, a + wide, top - deep, top), 'solid');
  else { const left = set.holds === 'left'; put('wall', 'Wall', left ? box(x - 150, x, top - 500, top + 300) : box(x + w, x + w + 150, top - 500, top + 300), 'solid'); }
  const into = k === 'cantilever' ? set.into as number : 0, inset = k === 'side stringers' ? wide : 0;
  if (t > 0) put('step.0', slope ? 'Surface' : 'Step', box(x + inset - (set.holds === 'left' ? into : 0), x + w - inset + (set.holds === 'left' ? 0 : into), top - t, top), 'frame');
  return out;
}

function tools(): ModuleSpec['tools'] {
  const set = (k: ToolInput, surface: string): Record<string, Json> => ({ ...(surface === 'slope' && { surface }), ...k.settings.set });
  const draw = (surface: string, prompt: string): ModuleSpec['tools'][number] => ({
    id: `stair.${surface}`, command: 'stair.draw', mode: surface, gives: { surface }, then: 'again', steps: [{ key: 'line', ask: 'point', corners: true, open: true, fields: ['length', 'angle'], prompt }],
    calls(k, cursor): CommandCall[] | null {
      const path = cursor ? [...k.chain, cursor] : k.chain;
      return path.length > 1 ? [{ cmd: 'stair.draw', args: { path, story: k.story, set: set(k, surface), ...(k.settings.layer && { layer: k.settings.layer }) } }] : null;
    },
    /** How far the line has come, and whether a click here ends the stair. */
    tells(k, cursor, look) {
      const story = look.store.get(k.story as Id) as StoryRecord | undefined, pts = [...k.chain, cursor];
      if (!story || pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return null;
      const own = set(k, surface), at = levelsOf(look, story, pts, own), el = { k: KIND, set: { ends: ['bottom', 'top'], ...own, ...at.set } } as unknown as ElementRecord, all = Object.fromEntries(settings.map(d => [d.key, valueOf(look.store, el, d)])), up = storyAbove(look.store, story.id);
      const l = layout({ base: 'path', pts }, all, up ? up.level - story.level : story.height), left = Math.max(0, l.height - l.reached), shape = l.slope ? `${Math.round(l.slope * 1000) / 10} %` : `${l.risers} × ${show(l.riser)} / ${show(l.tread)}`;
      return { say: l.ends ? `${shape} · arrives at ${show(l.height)}` : `${shape} · ${show(left)} left to climb`, ends: l.ends };
    },
  });
  return [
    draw('steps', 'Bottom of the stair, at the first step'),
    // Once round, beginning at the pointer: a spiral stair.
    circleTool('stair.draw', 'path', (k, { path, turns }) => [{ cmd: 'stair.draw', args: { path, turns, story: k.story, set: set(k, 'steps'), ...(k.settings.layer && { layer: k.settings.layer }) } }], { least: 300, atPointer: true, gives: { surface: 'steps' } }),
    draw('slope', 'Bottom of the slope'),
  ];
}
export default spec;
