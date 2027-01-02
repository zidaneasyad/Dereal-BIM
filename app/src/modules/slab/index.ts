/** Slab: a floor with a thickness. Its top is at `level` above the story. */
import { cutsFor } from '../../abilities/pierces';
import '../../abilities/floorTop';
import '../../abilities/ledges';
import '../../abilities/section';
import '../../abilities/underside';
import type { AreaShape, Ask, CompositeRecord, ElementRecord, Id, LayerRecord, Loop, ModelView, ModuleSpec, PartRef, Piece, PlanItem, Pt, Region, Ring, StoryRecord, ToolInput, ToolSpec, ZRange } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, checkType, model } from '../../core/command/list';
import { cutOfStory } from '../../core/stories';
import { areaSpots } from '../../core/edit/stretch';
import { elementsOf, gap, layerOf, nameOf, no, piecesOf, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { combine } from '../../core/geo/combine';
import { boxesTouch, boxOf, centroid, growBox, inLoop, loopArea } from '../../core/geo/region';
import { type Beside, type Edge, outlineOf, roomAt } from '../../core/geo/room';
import { hatch } from '../../draw/hatch';
import { ensureDefaults } from '../../library/start';

const KIND = 'slab';
const same = (a: Pt, b: Pt) => gap(a, b) < 1;
/** Counterclockwise for the outside, clockwise for a hole. */
function loopOf(r: Ring, hole: boolean): Loop {
  const l = piecesOf(r, true);
  return loopArea(l) < 0 === hole ? l : [...l].reverse().map(band.reverse);
}
const regionOf = (shape: unknown): readonly Loop[] => {
  const s = shape as { outline: Ring; holes?: readonly Ring[] };
  return [loopOf(s.outline, false), ...(s.holes ?? []).map(h => loopOf(h, true))];
};
/** What is left of the floor where something needs room to pass, such as the head of someone on a stair. */
function openAt(own: Region, z: ZRange, ask: Ask): readonly Region[] {
  const cuts = ask.around(boxOf(own[0]!), 'pierces').flatMap(a => cutsFor(a.value, z));
  return cuts.reduce<readonly Region[]>((left, cut) => left.flatMap(r => boxesTouch(boxOf(r[0]!), boxOf(cut[0]!)) ? combine(r, cut, 'cut') : [r]), [own]);
}
/** How far the reference plane lies under the top. */
function planeDepth(set: Record<string, unknown>, c: CompositeRecord | null): number {
  const all = thickness(set, c), skins = set.thickness || !c ? [] : c.skins, first = skins.findIndex(s => s.role === 'core'), last = skins.findLastIndex(s => s.role === 'core');
  const to = (n: number) => skins.slice(0, n).reduce((n, s) => n + s.t, 0);
  return set.plane === 'bottom' ? all : set.plane === 'core top' ? to(Math.max(0, first)) : set.plane === 'core bottom' ? (last < 0 ? all : to(last + 1)) : 0;
}
const thickness = (set: Record<string, unknown>, c: CompositeRecord | null) => (set.thickness as number) || (c?.skins.reduce((n, s) => n + s.t, 0) ?? 120);

// ───────────── following the walls around a room

/** Only what is cut at plan height closes a room. */
const CUT = 1100;
/** The outline of the closed room around the first of these places that has one. */
function roomAround(look: ModelView, story: Id | undefined, places: readonly Pt[], near: Ring | null, to: Edge): Ring | null {
  const rec = story ? look.store.get(story) : undefined, cutZ = rec?.k === 'story' ? cutOfStory(rec as StoryRecord).z : CUT;
  const walls: Beside[] = [], lines: Piece[] = [], box = near && boxOf(piecesOf(near, true));
  for (const el of elementsOf(look.store)) {
    if (el.story !== story || el.shape.base !== 'path') continue;
    const d = look.derive.of(el.id), layers = d?.placed.strip?.layers;
    // With a wall out of sight the room looks open or bigger than it is; the floor then stays as it was.
    if (!d && box && look.modules.get(el.k)?.joins === true && boxesTouch(box, boxOf(piecesOf(el.shape, false)))) return null;
    lines.push(...(d?.placed.offers.divides ?? d?.built.offers.divides ?? []));
    if (!layers) continue;
    const faces = (d!.built.offers.faces ?? []).filter(f => f.z[0] <= cutZ && f.z[1] >= cutZ).map(f => f.line), core = layers.filter(l => l.core);
    if (!faces.length) continue;
    lines.push(...faces);
    walls.push({ axis: d!.placed.strip!.axis, face: [layers[0]!.t0, layers.at(-1)!.t1], core: [core[0]!.t0, core.at(-1)!.t1] });
  }
  const inWall = (p: Pt) => walls.some(w => { const [s, t] = band.st(w.axis, p); return s >= 0 && s <= band.length(w.axis) && t >= w.face[0] && t <= w.face[1]; });
  // Close by first: a room that lies inside the searched box is the right one, because nothing outside the box can cross it.
  const boxes = lines.map(l => boxOf([l]));
  for (const p of places) if (!inWall(p)) for (const by of [500, 4000, 16000, Infinity]) {
    const reach = growBox(box ?? [p[0], p[1], p[0], p[1]], by), room = roomAt(lines.filter((_, i) => boxesTouch(boxes[i]!, reach)), p), b = room && boxOf(room[0]!);
    if (b && b[0] >= reach[0] && b[1] >= reach[1] && b[2] <= reach[2] && b[3] <= reach[3]) return outlineOf(room[0]!, walls, to);
  }
  return null;
}
/** Points inside an outline, the middle first: a wall may just have come to stand on it. */
function inside(r: Ring): Pt[] {
  const l = loopOf(r, false), m = centroid([l]);
  return [m, ...r.pts.flatMap(p => [0.5, 0.95].map((k): Pt => [p[0] + (m[0] - p[0]) * k, p[1] + (m[1] - p[1]) * k]))].filter(p => inLoop(l, p[0], p[1]));
}
const alike = (a: Ring, b: Ring) => a.pts.length === b.pts.length && a.pts.every((p, i) => {
  const k = b.pts.findIndex(q => gap(p, q) < 1);
  return k >= 0 && Math.abs((a.turns?.[i] ?? 0) - (b.turns?.[k] ?? 0)) < 0.1;
});
/** Starts at the corner nearest to the old first one, so the edges keep their numbers. */
function from(r: Ring, old: Ring): Ring {
  const k = r.pts.reduce((n, p, i) => gap(p, old.pts[0]!) < gap(r.pts[n]!, old.pts[0]!) ? i : n, 0), turn = <T,>(l: readonly T[]) => [...l.slice(k), ...l.slice(0, k)];
  return { pts: turn(r.pts), ...(r.turns && { turns: turn(r.turns) }) };
}
const FOLLOW = { key: 'followWalls', type: 'choice', choices: ['off', 'inner face', 'core', 'outer face'], initial: 'off', group: 'shape', placed: true } as const;

const draw = (k: ToolInput, path: readonly Pt[]) => {
  const { type, layer, set } = k.settings;
  return [{ cmd: 'slab.draw', args: { path, story: k.story, set, ...(type && { type }), ...(layer && { layer }) } }];
};
const box = (a: Pt, b: Pt): Pt[] => [a, [b[0], a[1]], b, [a[0], b[1]]];
const corners = [{ key: 'start', ask: 'point' as const, prompt: 'First corner' }, { key: 'end', ask: 'point' as const, from: 'start', fields: ['width', 'height'] as const, prompt: 'Opposite corner' }];

const tools: readonly ToolSpec[] = [
  {
    id: 'slab.polygon', command: 'slab.draw', mode: 'polygon', then: 'chain',
    steps: [
      { key: 'start', ask: 'point', prompt: 'First corner' }, { key: 'second', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'Second corner' },
      { key: 'end', ask: 'point', from: 'second', fields: ['length', 'angle'], prompt: 'Next corner. Enter or the first point finishes' },
    ],
    calls(k, cursor) {
      const a = k.points.start, b = k.points.second, c = k.points.end ?? cursor;
      return b && c ? draw(k, a ? [a, b, c] : [b, c]) : null;
    },
  },
  {
    id: 'slab.rectangle', command: 'slab.draw', mode: 'rectangle', then: 'again', steps: corners,
    calls(k, cursor) {
      const a = k.points.start, b = k.points.end ?? cursor;
      return a && b ? draw(k, box(a, b)) : null;
    },
  },
  circleTool('slab.draw', 'area', (k, { path, turns }) => draw(k, path).map(c => ({ ...c, args: { ...c.args, turns } }))),
  {
    id: 'slab.room', command: 'slab.room', mode: 'in a room', then: 'again',
    steps: [{ key: 'at', ask: 'point', prompt: 'Click inside a closed room' }],
    calls(k, cursor) {
      const at = k.points.at ?? cursor, { type, layer, set } = k.settings;
      return at ? [{ cmd: 'slab.room', args: { at, story: k.story, set, ...(type && { type }), ...(layer && { layer }) } }] : null;
    },
  },
  {
    id: 'slab.hole', command: 'slab.hole', mode: 'cut a hole', then: 'finish',
    steps: [{ key: 'slab', ask: 'element', only: { base: ['area'] }, prompt: 'The slab to cut' }, ...corners],
    calls(k, cursor) {
      const el = k.parts.slab?.el, a = k.points.start, b = k.points.end ?? cursor;
      return el && a && b ? [{ cmd: 'slab.hole', args: { el, path: box(a, b) } }] : null;
    },
  },
];
const spec: ModuleSpec = {
  kind: KIND, name: 'Slab', version: 1, api: 1, base: 'area', shapeRule: { curved: true }, idPrefix: 'sl', labelPrefix: 'SL', defaultLayer: 'l-pelat',
  typeFrom: { library: 'composite', first: 'c-lantai-120' }, cuts: true, offers: ['volume', 'faces', 'section', 'floorTop', 'underside', 'ledges'],
  settings: [
    { key: 'level', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position', rises: true },
    // `level` is the height of this plane: another choice moves the slab, never the plane.
    { key: 'plane', type: 'choice', choices: ['top', 'core top', 'core bottom', 'bottom'], initial: 'top', group: 'position' },
    FOLLOW,
    { key: 'roomEdge', type: 'choice', choices: ['inner face', 'core', 'outer face'], initial: 'inner face', group: 'shape', tool: 'slab.room' },
    // 0 = as thick as the composite.
    { key: 'thickness', type: 'mm', initial: 0, min: 0, max: 2000, group: 'build-up', rises: true },
    { key: 'pattern', type: 'choice', choices: ['none', 'as material', '600', '400', '300'], initial: 'none', group: 'look' },
  ],
  place(el, ask) {
    const r = regionOf(el.shape), c = el.type ? ask.composite(el.type) : null, refZ = ask.story.level + (el.set.level as number), top = refZ + planeDepth(el.set, c), z = [top - thickness(el.set, c), top] as const;
    return {
      box: boxOf(r[0]!), z, refZ, drawnBy: r.flat(),
      offers: {
        floorTop: [{ region: r, plane: { at: [0, 0], z: top, rise: [0, 0] } }],
        ledges: r.flatMap((l, i) => [{ part: i ? `outline.${i - 1}` : 'outline', pieces: l, z: Array(l.length + 1).fill(top), round: true as const }, ...l.map((p, k) => ({ part: i ? `edge.${i - 1}.${k}` : `edge.${k}`, pieces: [p], z: [top, top] }))]),
        underside: [{ region: r, plane: { at: [0, 0], z: z[0], rise: [0, 0] } }],
      },
    };
  },
  build(el, placed, _joined, ask) {
    const region = regionOf(el.shape), open = openAt(region, placed.z, ask), c = el.type ? ask.composite(el.type) : null, [bottom, top] = placed.z, t = top - bottom;
    // Skins run from the top down.
    let z = top;
    const skins = !(el.set.thickness as number) && c ? c.skins : [{ mat: c?.skins.find(s => s.role === 'core')?.mat ?? 'm-beton', t }];
    const volume = skins.flatMap(s => { z -= s.t; return open.map(region => ({ solid: 'prism' as const, region, z: [z, z + s.t] as const, mat: s.mat })); });
    const faces = region.flatMap((l, r) => l.map((line, i) => ({ part: r ? `face.${r - 1}.${i}` : `face.${i}`, line, z: placed.z, open: 'right' as const })));
    const area = open.flat().reduce((n, l) => n + loopArea(l), 0), around = open.flat(2).reduce((n, p) => n + band.length(p), 0);
    const half = 500, cross: Pt[] = [[-half, -t / 2], [half, -t / 2], [half, t / 2], [-half, t / 2]];
    return {
      offers: { volume, faces, section: { outline: [piecesOf({ pts: cross }, true)], cover: 20 } },
      ...areaSpots(el.shape as AreaShape),
      quantities: [{ key: 'area', unit: 'm2', value: area / 1e6 }, { key: 'volume', unit: 'm3', value: area * t / 1e9 }, { key: 'perimeter', unit: 'mm', value: around }],
      issues: [],
    };
  },
  plan(el, placed, _joined, cut, ask) {
    const region = regionOf(el.shape), open = openAt(region, placed.z, ask), [bottom, top] = placed.z, mat = (el.type && ask.composite(el.type)?.skins[0]?.mat) || 'm-beton';
    if (cut.otherStory && top <= cut.z && cut.mode !== 'down') return [];
    const lines = (pen: 'edge' | 'above'): PlanItem[] => open.flat().map(l => ({ t: 'line', pieces: l, pen }));
    if (bottom >= cut.z) return lines('above');
    const step = Number(el.set.pattern) || 0, blank = el.set.pattern !== 'as material';
    const out: PlanItem[] = [...open.map(region => ({ t: 'fill' as const, fill: top > cut.z ? 'cut' as const : 'surface' as const, mat, region, ...(blank && top <= cut.z && { hatch: 'none' as const }) })), ...lines('edge')];
    if (step) for (const region of open) {
      const family = (angle: number) => ({ angle, from: [0, 0] as Pt, spacing: step });
      const h = hatch(region, 'h-tiles', 1, { k: 'hatch', id: 'h-tiles', name: 'Tiles', size: 'real', lines: [family(0), family(90)] });
      for (const s of h.lines) out.push({ t: 'line', pieces: [{ a: [s[0], s[1]], b: [s[2], s[3]], turn: 0 }], pen: 'hatch' });
    }
    for (const l of region.slice(1)) out.push({ t: 'line', pieces: [{ a: l[0]!.a, b: l[Math.floor(l.length / 2)]!.a, turn: 0 }], pen: 'below' });
    return out;
  },
  /** An outline that was changed by hand and no longer fits the room lets go of it; any other one is worked out again. */
  follow(tx, look, changed) {
    const slabs = elementsOf(look.store).filter(el => el.k === KIND && valueOf(look.store, el, FOLLOW) !== 'off' && !layerOf(el, look.store, look.modules)?.locked);
    if (!slabs.length) return;
    // Only what changed beside a floor can change its room. A library change can be anywhere.
    const places = [...changed.values()].flatMap(c => [c.before, c.after]).flatMap(e => e && 'shape' in e && e.shape.base === 'path' ? [growBox(boxOf(piecesOf(e.shape, false)), 1000)] : []);
    const everywhere = [...changed.values()].some(c => !('shape' in (c.after ?? c.before)!));
    for (const el of slabs) {
      const to = valueOf(look.store, el, FOLLOW), was = changed.get(el.id), old = (el.shape as { outline: Ring }).outline;
      if (!was && !everywhere && !places.some(b => boxesTouch(b, boxOf(piecesOf(old, true))))) continue;
      const next = roomAround(look, el.story, inside(old), old, to as Edge), before = was?.before as ElementRecord | undefined;
      const byHand = was && !(before && JSON.stringify((before.shape as { outline: Ring }).outline) === JSON.stringify(old));
      if (next && alike(next, old)) continue;
      if (byHand) tx.patchSettings(el.id, { [FOLLOW.key]: 'off' });
      else if (next) tx.following(() => tx.patchShape(el.id, { outline: { turns: null, ...from(next, old) } as unknown as Ring }));
    }
  },
  commands: [
    model('slab.room', 'at:point type?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const bad = checkSet(spec, a.set ?? {}), { roomEdge, ...set } = (a.set ?? {}) as Record<string, string>;
      if (bad) return bad;
      set[FOLLOW.key] = roomEdge ?? 'inner face';
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const outline = roomAround(look, story, [a.at], null, set[FOLLOW.key] as Edge);
      if (!outline) return no('not-found', 'There is no closed room here. Click inside a room with walls all around it.');
      const type = a.type && checkType(look, spec, a.type);
      if (type && typeof type !== 'string') return type;
      ensureDefaults(tx, spec);
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), ...(type && { type }), shape: { base: 'area', outline }, set });
    }),
    model('slab.attach', 'els:elements', (tx, a, look) => {
      for (const { el: id } of a.els as PartRef[]) {
        const el = tx.element(id)!;
        if (el.k !== KIND) return no('not-for-this-element', `${nameOf(el)} isn't a slab.`);
        const old = (el.shape as { outline: Ring }).outline;
        if (!roomAround(look, el.story, inside(old), old, 'inner face')) return no('not-found', `There is no closed room around the middle of ${nameOf(el)}.`);
        tx.patchSettings(id, { [FOLLOW.key]: 'inner face' });
      }
    }),
    model('slab.detach', 'els:elements', (tx, a) => {
      for (const { el: id } of a.els as PartRef[]) if (tx.element(id)!.k === KIND) tx.patchSettings(id, { [FOLLOW.key]: 'off' });
    }),
    model('slab.draw', 'path:points turns?:object type?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const path = a.path as Pt[], turns = a.turns as number[] | undefined, ring = (l: readonly Pt[]) => ({ pts: l, ...(turns && { turns }) }), pts = path.filter((p, i) => !path.slice(0, i).some(q => same(p, q)));
      const { roomEdge: _, ...set } = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      // Two points add one corner to the slab that ends at the first of them: the polygon tool, click by click.
      if (path.length === 2) {
        const el = [...look.store.project.records.values()].reverse().find((r): r is ElementRecord => r.k === KIND && same((r as any).shape.outline.pts.at(-1), path[0]!));
        if (!el) return no('not-found', 'No slab ends at that point. Give three points or more to start one.');
        const old = (el.shape as { outline: Ring }).outline;
        if (!old.pts.some(q => same(q, path[1]!))) tx.patchShape(el.id, { outline: { pts: [...old.pts, path[1]!], ...(old.turns && { turns: [...old.turns, 0] }) } });
        return;
      }
      if (turns && (!Array.isArray(turns) || turns.length !== pts.length || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340)))) return no('bad-argument', 'turns is one number per side, from -340 to 340.');
      if (pts.length < 3 || Math.abs(loopArea(piecesOf(ring(pts), true))) < 1e4) return no('zero-size', 'A slab needs three corners that are not in one line.');
      const type = a.type && checkType(look, spec, a.type);
      if (type && typeof type !== 'string') return type;
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), ...(type && { type }), shape: { base: 'area', outline: ring(pts) }, set: { ...set, [FOLLOW.key]: 'off' } });
    }),
    model('slab.hole', 'el:element path?:points remove?:count', (tx, a, look) => {
      const el = tx.element((a.el as PartRef).el)!;
      if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a slab.`);
      const s = el.shape as { outline: Ring; holes?: readonly Ring[] }, holes = s.holes ?? [];
      if (a.remove !== undefined) {
        if (!holes[a.remove]) return no('not-found', `There is no hole ${a.remove}. Holes are counted from 0.`);
        return tx.patchShape(el.id, { holes: holes.filter((_, i) => i !== a.remove) });
      }
      const pts = (a.path ?? []) as Pt[];
      if (pts.length < 3 || Math.abs(loopArea(piecesOf({ pts }, true))) < 1e4) return no('zero-size', 'A hole needs three corners that are not in one line.');
      const outer = piecesOf(s.outline, true);
      if (!pts.every(p => inLoop(outer, p[0], p[1]))) return no('bad-argument', 'A hole must lie inside the slab.');
      tx.patchShape(el.id, { holes: [...holes, { pts }] });
    }),
  ],
  tools,
  contextMenu: [
    { label: 'Add a hole', tool: 'slab.hole' },
    { label: 'Follow the walls', cmd: 'slab.attach', when: { key: 'followWalls', is: 'off' } },
    { label: 'Let go of walls', cmd: 'slab.detach', when: { key: 'followWalls', not: 'off' } },
  ],
};

export default spec;
