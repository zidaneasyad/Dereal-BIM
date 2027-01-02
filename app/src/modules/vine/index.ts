/** Climbing and hanging plants. Drawn along a line: a climber fills the plane above it, a curtain hangs down from it. */
import type { ElementRecord, ArgValue, CommandCall, LayerRecord, Loop, Mesh, ModelView, ModuleSpec, PathShape, Piece, PlanItem, Pt, ResolvedElement, Solid, StoryRecord, ToolInput, ToolStep } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, idsOf, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { bodiesOf, LEAF, OWN, type Body } from '../../library/plants/bodies';
import { leafAt, type Leaf, type Plant } from '../../library/plants/grow';
import { CLIMBERS, grow, SPECIES } from '../../library/plants/species';
import { ensureDefaults } from '../../library/start';

const KIND = 'vine', gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
interface Grown extends Plant { readonly bodies: readonly Body[]; readonly marks: readonly Leaf[] }
/** Plants grown last, straight. Bending them round the line is quick. */
const kept = new Map<string, Grown>();
const down = (el: { readonly set?: Readonly<Record<string, unknown>> }) => { const s = SPECIES[String(el.set?.species ?? CLIMBERS[0])]!; return s.way === 'hanging' && s.grows === 'down'; };
function vineOf(el: ResolvedElement) {
  const s = SPECIES[String(el.set.species)]!, height = (el.set.height as number) || s.size[0], pieces = piecesOf(el.shape as PathShape, false), lengths = pieces.map(band.length), length = Math.round(lengths.reduce((n, l) => n + l, 0));
  const key = [el.set.species, height, length, el.set.seed].join();
  let plant = kept.get(key);
  if (!plant) {
    const g = grow(s, height, length, el.set.seed as number), marks: Leaf[] = [];
    for (const r of g.rosettes) if (marks.length < 400 && marks.every((o) => Math.abs(o.at[0] - r.at[0]) > 70)) marks.push(...r.leaves.slice(0, 2));
    if (kept.size > 40) kept.delete(kept.keys().next().value!);
    kept.set(key, plant = { ...g, bodies: bodiesOf(g), marks });
  }
  const side = el.set.toward === 'right' ? -1 : 1;
  /** A place along the line and off it, on the side it grows. */
  const put = (x: number, y: number): Pt => { let k = 0, s0 = x; while (k < pieces.length - 1 && s0 > lengths[k]!) s0 -= lengths[k++]!; return band.at(pieces[k]!, s0, y * side); };
  return { plant, height, length, pieces, put, side };
}
/** The upright face this line runs along: the line moved onto it, the side of the open air, its bottom and top. */
function faceAlong(a: Pt, b: Pt, story: string | undefined, look: ModelView) {
  const L = gap(a, b), u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let best = 400, found: { path: [Pt, Pt]; side: 'left' | 'right'; z: readonly [number, number] } | null = null;
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || r.story !== story) continue;
    const d = look.derive.of(r.id), box = d?.placed.box;
    if (!box || m[0] < box[0] - best || m[0] > box[2] + best || m[1] < box[1] - best || m[1] > box[3] + best) continue;
    for (const { line, open, z } of d.built.offers.faces ?? []) {
      const F = band.length(line), v: Pt = [(line.b[0] - line.a[0]) / F, (line.b[1] - line.a[1]) / F], along = u[0] * v[0] + u[1] * v[1];
      if (line.turn || Math.abs(along) < 0.9994) continue;
      const [s, t] = band.st(line, m);
      if (s < -50 || s > F + 50 || Math.abs(t) >= best) continue;
      const on = (p: Pt): Pt => band.at(line, band.st(line, p)[0], 0);
      best = Math.abs(t) || 0.01; found = { path: [on(a), on(b)], side: (open === 'left') === (along > 0) ? 'left' : 'right', z };
    }
  }
  return found;
}
/** Bottom and height in that face: a climber fills it from its foot, a curtain hangs from its top as long as it usually grows. */
const inFace = (hangs: boolean, z: readonly [number, number], level: number) => (hangs ? { offset: Math.round(z[1] - level), height: 0 } : { offset: Math.round(z[0] - level), height: Math.round(z[1] - z[0]) });
const spec: ModuleSpec = {
  kind: KIND, name: 'Climbing plant', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true }, idPrefix: 'vn', labelPrefix: 'VN', defaultLayer: 'l-lanskap',
  offers: ['volume'],
  settings: [
    { key: 'species', type: 'choice', choices: CLIMBERS, initial: CLIMBERS[0]!, group: 'shape' },
    { key: 'height', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape', rises: true },
    { key: 'seed', type: 'count', initial: 1, min: 1, max: 9999, group: 'shape' },
    { key: 'leaves', type: 'yes-no', initial: true, group: 'look' },
    { key: 'toward', type: 'choice', choices: ['left', 'right'], initial: 'left', group: 'position' },
    { key: 'offset', type: 'mm', initial: 0, min: -30000, max: 60000, group: 'position', rises: true },
  ],
  place(el, ask) {
    const { plant, height, length, pieces, put } = vineOf(el), z = ask.story.level + (el.set.offset as number), low = down(el) ? z - height : z;
    const all = [...plant.crown, [0, 0], [length, 0]].flatMap(([x, y]) => [put(x!, y!), put(x!, 0)]), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    return { box: [Math.min(...xs) - 60, Math.min(...ys) - 60, Math.max(...xs) + 60, Math.max(...ys) + 60], z: [low, low + height], drawnBy: pieces, bounds: pieces, refZ: z, offers: {} };
  },
  build(el, placed) {
    const { plant, length, pieces, put, side } = vineOf(el), z0 = placed.z[0], whole = put(length / 2, 0), n = pieces.length, deep = plant.crown.reduce((m, p) => m + p[1], 0) / (plant.crown.length || 1);
    const volume = plant.bodies.filter((b) => b.mesh.faces.length && (b.what === 'wood' || el.set.leaves)).map(({ mesh }): Solid => {
      const at = new Array<number>(mesh.at.length);
      for (let i = 0; i < at.length; i += 3) { const p = put(mesh.at[i]!, mesh.at[i + 1]!); at[i] = p[0]; at[i + 1] = p[1]; at[i + 2] = z0 + mesh.at[i + 2]!; }
      // On the other side everything is mirrored, so faces run the other way round.
      return { solid: 'mesh', ...mesh, at, whole, ...(side < 0 && { faces: mesh.faces.map((f) => [...f].reverse()) }) } as Mesh & { readonly solid: 'mesh' };
    });
    // The nodes of a climber stand at its top, those of a curtain on the edge it hangs from.
    const z = placed.z[1], acts = [{ name: 'Move this end', icon: 'node' }, { name: down(el) ? 'Edge up and down' : 'Height', icon: 'updown', rises: true as const }];
    return {
      offers: { ...placed.offers, volume }, issues: [],
      // A front line of its own: along a wall the line it was drawn by is also the face of that wall.
      parts: pieces.flatMap((at, k) => [{ name: n > 1 ? `edge.${k}` : 'ref', at }, { name: n > 1 ? `front.${k}` : 'front', at: band.parallel(at, deep * side) ?? at }]),
      handles: [...[pieces[0]!.a, ...pieces.map((p) => p.b)].map((at, k) => (!k || k === n ? { name: k ? 'end.end' : 'end.start', at, kind: 'end' as const, z, acts } : { name: `corner.${k}`, at, kind: 'corner' as const, z })), ...(n > 1 ? pieces.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const })) : [])],
      quantities: [{ key: 'length', unit: 'mm', value: length }, { key: 'area', unit: 'm2', value: Math.round(length * (placed.z[1] - placed.z[0]) / 1e4) / 100 }],
    };
  },
  plan(el, placed, _joined, cut) {
    const { plant, pieces, put } = vineOf(el), out: PlanItem[] = [], over = true as const;
    const front = plant.crown.map(([x, y]) => put(x, y)), edge = front.slice(1).map((b, i): Piece => ({ a: front[i]!, b, turn: (55 + (i * 37) % 45) * (el.set.toward === 'right' ? -1 : 1) }));
    if (!front.length) return [{ t: 'line', pieces, pen: 'edge' }];
    if (placed.z[0] > cut.z) return [{ t: 'line', pieces: edge, pen: 'above' }];
    const join = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 }), loop: Loop = [...pieces, join(pieces.at(-1)!.b, front[0]!), ...edge, join(front.at(-1)!, pieces[0]!.a)];
    out.push({ t: 'fill', fill: 'white', region: [loop], mat: LEAF }, { t: 'line', pieces: loop.slice(pieces.length), pen: 'edge' });
    if (el.set.leaves) for (const leaf of plant.marks) out.push({ t: 'line', pieces: piecesOf({ pts: leafAt({ ...leaf, rise: 0.4 }).map((p) => put(p[0], Math.max(0, p[1]))) }, true), pen: 'skin', over, when: 'fine' });
    return out;
  },
  // Another species that grows the other way: from the foot of the same wall instead of its top, or back.
  follow(tx, look, changed) {
    for (const [id, { before, after }] of changed) {
      const a = before as ElementRecord | undefined, b = after as ElementRecord | undefined, el = tx.element(id);
      if (!el || a?.k !== KIND || b?.k !== KIND || down(a) === down(b) || a.set?.offset !== b.set?.offset) continue;
      const s = b.shape as PathShape, level = (look.store.get(b.story) as StoryRecord).level, face = s.turns?.some((t) => t) ? null : faceAlong(s.pts[0]!, s.pts[1]!, b.story, look);
      const h = Number(a.set?.height) || SPECIES[String(a.set?.species ?? CLIMBERS[0])]!.size[0], low = level + Number(a.set?.offset ?? 0) - (down(a) ? h : 0);
      tx.patchSettings(id, inFace(down(b), face?.z ?? [low, low + h], level));
    }
  },
  pull(tx, el, part, { z }, look) {
    if (z === undefined) return false;
    const seen = look.derive.of(el.id)?.placed, level = (look.store.get(el.story) as StoryRecord).level;
    if (!seen || !/^(end|corner)/.test(part)) return false;
    if (down(el)) { tx.patchSettings(el.id, { offset: Math.round(z - level) }); return; }
    if (z - seen.z[0] < 200) return no('zero-size', 'A climbing plant needs a height of at least 200.');
    tx.patchSettings(el.id, { height: Math.round(z - seen.z[0]) });
  },
  commands: [
    model('vine.draw', 'path:points turns?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string | number>, bad = checkSet(spec, set), pts = (a.path ?? []) as Pt[], turns = (a.turns ?? []) as number[];
      if (bad) return bad;
      const layer = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 50)) return no('zero-size', 'A climbing plant needs a line of at least 50.');
      if (!Array.isArray(turns) || turns.some((t) => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per piece, from -340 to 340.');
      ensureDefaults(tx, spec);
      for (const [id, name, priority, hatch, colour] of OWN) if (!tx.get(id)) tx.put({ k: 'material', id, name, priority, hatch, colour });
      const story = a.story as string ?? [...look.store.project.records.values()].find((r) => r.k === 'story')?.id, level = (look.store.get(story!) as StoryRecord).level;
      const face = turns.some((t) => t) ? null : faceAlong(pts[0]!, pts[1]!, story, look), id = tx.newId(spec.idPrefix), seed = 1 + ([...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0) % 9999;
      // Along a wall or an edge it takes the side, the bottom and the top of that face, unless it was told otherwise.
      const fit = !face ? {} : { toward: face.side, ...inFace(down({ set }), face.z, level) };
      tx.add({ k: KIND, id, story, ...(a.layer && { layer: a.layer as string }), shape: { base: 'path', pts: face && pts.length === 2 ? face.path : pts, ...(turns.some((t) => t) && { turns }) }, set: { ...fit, ...set, seed: set.seed ?? seed } });
    }),
    model('vine.flip', 'els:elements', (tx, a) => {
      for (const id of idsOf(a.els)) { const el = tx.element(id); if (el?.k === KIND) tx.patchSettings(id, { toward: el.set?.toward === 'right' ? 'left' : 'right' }); }
    }),
    model('vine.another', 'els:elements', (tx, a) => {
      for (const id of idsOf(a.els)) { const el = tx.element(id); if (el?.k === KIND) tx.patchSettings(id, { seed: 1 + (Number(el.set?.seed ?? 1) * 31 + 17) % 9999 }); }
    }),
  ],
  contextMenu: [{ label: 'Grow on the other side', cmd: 'vine.flip' }, { label: 'Grow another one', cmd: 'vine.another' }],
  tools: (() => {
    const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the line it grows along' }, end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the line' };
    const draw = (k: ToolInput, more: Record<string, ArgValue>): CommandCall[] => [{ cmd: 'vine.draw', args: { story: k.story, set: k.settings.set, ...(k.settings.layer && { layer: k.settings.layer }), ...more } }];
    const seg = (k: ToolInput, c: Pt | null) => { const b = k.points.end ?? c; return k.points.start && b && gap(k.points.start, b) >= 50 ? draw(k, { path: [k.points.start, b] }) : null; };
    return [{ id: 'vine.single', command: 'vine.draw', mode: 'single', then: 'again', steps: [start, end], calls: seg }, circleTool('vine.draw', 'path', draw, { least: 50 })];
  })(),
};
export default spec;
