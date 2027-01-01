/** Object: a block of furniture or sanitary ware. Its shape point is its middle; angle is where its front faces. */
import type { LayerRecord, Loop, ModelView, ModuleSpec, Piece, PlanItem, Pt, ResolvedElement, Solid, StoryRecord } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';
import { BLOCKS, type Shape } from './blocks';

const KIND = 'object';
/** How far beyond the block a face may be and still catch it; and how far behind the face the click may fall. */
const REACH = 300, INSIDE = 150;
/** The white stays this far inside the outline, so it doesn't eat half of a wall line it touches. */
const INSET = 25;

/** A rounded rectangle, counterclockwise. */
function rounded(x0: number, y0: number, x1: number, y1: number, r: number, at: (x: number, y: number) => Pt): Loop {
  const k = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  if (!k) return piecesOf({ pts: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)] }, true);
  const sides: [number, number, number, number][] = [[x0 + k, y0, x1 - k, y0], [x1, y0 + k, x1, y1 - k], [x1 - k, y1, x0 + k, y1], [x0, y1 - k, x0, y0 + k]];
  return sides.flatMap(([ax, ay, bx, by], i): Piece[] => {
    const next = sides[(i + 1) % 4]!, b = at(bx, by);
    return [...(Math.abs(bx - ax) + Math.abs(by - ay) > 0.1 ? [{ a: at(ax, ay), b, turn: 0 }] : []), { a: b, b: at(next[0], next[1]), turn: 90 }];
  });
}

function shapeOf(el: ResolvedElement) {
  const s = el.shape as { at: Pt; angle?: number }, set = el.set, block = BLOCKS[String(set.block)]!;
  const w = (set.width as number) || block.size[0], d = (set.depth as number) || block.size[1];
  const r = (s.angle ?? 0) * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
  // Local x points to the front, so the shared mirror (which only changes the angle) stays right.
  const at = (x: number, y: number): Pt => [s.at[0] + x * c - y * n, s.at[1] + x * n + y * c];
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  const parts = block.parts(w, d).map(([u0, v0, u1, v1, k = 0, z1, z0 = 0]: Shape) => {
    let a = clamp(u0, w), b = clamp(u1, w);
    if (set.flip) [a, b] = [w - b, w - a];
    const x0 = clamp(v0, d) - d / 2, x1 = clamp(v1, d) - d / 2, y0 = a - w / 2, y1 = b - w / 2;
    const line = x1 - x0 < 0.1 || y1 - y0 < 0.1;
    return {
      z1, z0,
      loop: line ? [{ a: at(x0, y0), b: at(x1, y1), turn: 0 }] : rounded(x0, y0, x1, y1, k, at),
      white: z1 === undefined || line ? null : rounded(x0 + INSET, y0 + INSET, Math.max(x0 + INSET, x1 - INSET), Math.max(y0 + INSET, y1 - INSET), k - INSET, at),
    };
  });
  const corners = [at(-d / 2, -w / 2), at(d / 2, -w / 2), at(d / 2, w / 2), at(-d / 2, w / 2)];
  return {
    at: s.at, block, parts, corners, back: at(-d / 2, 0), outline: piecesOf({ pts: corners }, true),
    offset: set.offset as number, height: Math.max(...parts.map(p => p.z1 ?? 0)),
  };
}

/** A face or floor edge near p, with the way out of it towards p. */
interface Side { readonly line: Piece; readonly s: number; readonly out: number; readonly u: Pt; readonly n: Pt; readonly rank: number }

/**
 * Where the block goes when p is near something: its back on the nearest face, and its side on a second one where two make a corner.
 * half is how far it reaches along the face and away from it; nothing for a block that is held by its middle.
 */
function against(look: ModelView, p: Pt, [w, d]: readonly [number, number], story: string | undefined): { at: Pt; angle: number } | null {
  const rec = story ? look.store.get(story) : undefined, lvl = rec?.k === 'story' ? (rec as StoryRecord).level : 0;
  const near: Side[] = [];
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || r.story !== story) continue;
    for (const f of look.derive.of(r.id)?.built.offers.faces ?? []) {
      // The edge of what one stands on takes a block from both sides; an upright face only from its open side.
      const floor = Math.abs(f.z[1] - lvl) <= 50;
      if (!floor && (f.z[1] <= lvl || f.z[0] >= lvl + 500)) continue;
      const [s, t] = band.st(f.line, p), side = floor ? (t < 0 ? -1 : 1) : f.open === 'left' ? 1 : -1, out = t * side;
      if (s < 0 || s > band.length(f.line) || out < -INSIDE || out > Math.max(w, d) + REACH) continue;
      const u = band.directionAt(f.line, s);
      near.push({ line: f.line, s, out, u, n: [-u[1] * side, u[0] * side], rank: Math.abs(out) + (floor ? 1 : 0) });
    }
  }
  near.sort((a, b) => a.rank - b.rank);
  const back = near.find(a => a.out <= d + REACH);
  if (!back) return null;
  const { n } = back, foot = band.at(back.line, back.s, 0);
  let at: Pt = [foot[0] + n[0] * d, foot[1] + n[1] * d];
  // The first other face it would stand in or nearly at turns the place into a corner.
  for (const side of near) {
    const u: Pt = [n[1], -n[0]], along = u[0] * side.n[0] + u[1] * side.n[1];
    if (side === back || Math.abs(along) < 0.7 || side.out > w + REACH) continue;
    // The corner of the block that is furthest into the second face comes to lie on it.
    const a = band.at(side.line, side.s, 0);
    const deepest = Math.min(...[-w, w].flatMap(x => [-d, d].map(y => (at[0] + u[0] * x + n[0] * y - a[0]) * side.n[0] + (at[1] + u[1] * x + n[1] * y - a[1]) * side.n[1])));
    const to: Pt = [at[0] - u[0] * deepest / along, at[1] - u[1] * deepest / along];
    const [s] = band.st(side.line, to);
    if (s < -Math.max(w, d) - 1 || s > band.length(side.line) + Math.max(w, d) + 1) continue;
    at = to;
    break;
  }
  return { at, angle: look.num.deg(Math.atan2(n[1], n[0]) * 180 / Math.PI) };
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Object', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'ob', labelPrefix: 'OB', defaultLayer: 'l-furnitur',
  offers: ['footprint', 'volume'],
  settings: [
    { key: 'block', type: 'choice', choices: Object.keys(BLOCKS), initial: 'single-bed', group: 'shape', pictured: { groups: [
      ['Bedroom', ['single-bed', 'double-bed', 'wardrobe']], ['Living', ['sofa-2', 'sofa-3', 'armchair', 'coffee-table']],
      ['Dining and work', ['dining-table-4', 'dining-table-6', 'desk-chair']], ['Kitchen', ['kitchen-counter', 'sink', 'stove', 'fridge']], ['Bathroom', ['toilet', 'basin', 'shower']],
    ] } },
    // 0 = the block's own size.
    { key: 'width', type: 'mm', zero: 'Own size', initial: 0, min: 0, max: 6000, group: 'shape' },
    { key: 'depth', type: 'mm', zero: 'Own size', initial: 0, min: 0, max: 6000, group: 'shape' },
    { key: 'flip', type: 'yes-no', initial: false, group: 'position' },
    { key: 'offset', type: 'mm', initial: 0, min: -3000, max: 30000, group: 'position', rises: true },
  ],
  place(el, ask) {
    const g = shapeOf(el), z0 = ask.story.level + g.offset;
    return { box: boxOf(g.outline), z: [z0, z0 + g.height], offers: { footprint: { region: [g.outline], z: z0 } } };
  },
  build(el, placed, _joined, ask) {
    const g = shapeOf(el), z0 = ask.story.level + g.offset, mat = g.block.ceramic ? 'm-keramik' : 'm-kayu';
    const volume: Solid[] = g.parts.flatMap(p => p.z1 === undefined || !p.white ? [] : [{ solid: 'prism', region: [p.loop], z: [z0 + p.z0, z0 + p.z1], mat }]);
    const corners = g.corners.map((at, i) => ({ name: `corner.${i}`, at }));
    return {
      offers: { ...placed.offers, volume },
      parts: [{ name: 'centre', at: g.at }, { name: 'back', at: g.back }, ...corners, ...g.outline.map((at, i) => ({ name: `side.${i}`, at }))],
      handles: [{ name: 'centre', at: g.at, kind: 'middle' }],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: `count.${el.set.block}`, unit: 'count', value: 1 }],
      issues: [],
    };
  },
  plan(el, _placed, _joined, cut, ask) {
    const g = shapeOf(el), above = ask.story.level + g.offset > cut.z, mat = g.block.ceramic ? 'm-keramik' : 'm-kayu';
    const lines: PlanItem[] = g.parts.map((p, i) => ({ t: 'line', pieces: p.loop, pen: above ? 'above' : i ? 'skin' : 'edge', over: true }));
    // "over" is the only way the white also hides floor pattern lines.
    const white: PlanItem[] = above ? [] : g.parts.flatMap(p => p.white ? [{ t: 'fill', fill: 'white', mat, region: [p.white], over: true }] : []);
    return [...white, ...lines];
  },
  commands: [
    model('object.place', 'at:points angle?:deg turn?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string | number>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const points = a.at as Pt[];
      if (!points.length || !points.every(isPt)) return no('bad-argument', 'Give at (points).');
      const story = a.story as string ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      ensureDefaults(tx, spec);
      const own = (look.store.get(`d-${KIND}`) as { set?: Record<string, string | number> } | undefined)?.set;
      const block = BLOCKS[String(set.block ?? own?.block ?? 'single-bed')]!, middle = block.snap === 'centre';
      const half: [number, number] = middle ? [0, 0] : [(Number(set.width ?? own?.width) || block.size[0]) / 2, (Number(set.depth ?? own?.depth) || block.size[1]) / 2];
      for (const p of points) {
        const wall = against(look, p, half, story), angle = a.angle as number | undefined;
        // A given angle wins; only when it is the wall's own does the block still touch the wall.
        const fit = wall && (angle === undefined || Math.abs(((angle - wall.angle) % 360 + 540) % 360 - 180) < 0.1) ? wall : null;
        const turn = ((fit?.angle ?? angle ?? -90) + (a.turn as number ?? 0)) % 360;
        tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer as string }), shape: { base: 'point', at: fit?.at ?? p, ...(turn && { angle: turn }) }, set });
      }
    }),
  ],
  tools: [{
    id: 'object.place', command: 'object.place', mode: 'single', then: 'again',
    steps: [
      { key: 'at', ask: 'point', prompt: 'Where the block stands' },
      { key: 'to', ask: 'point', from: 'at', fields: ['angle'], prompt: 'Which way it faces. The same place keeps it' },
    ],
    calls(k, cursor) {
      const at = k.points.at ?? cursor, to = k.points.to ?? (k.points.at ? cursor : null), { set, layer } = k.settings;
      if (!at) return null;
      // Steps of 15 degrees; a typed angle is taken as it is. Close to the first click nothing is turned.
      const angle = k.numbers.angle ?? (to && Math.hypot(to[0] - at[0], to[1] - at[1]) >= 100 ? Math.round(Math.atan2(to[1] - at[1], to[0] - at[0]) * 12 / Math.PI) * 15 : undefined);
      return [{ cmd: 'object.place', args: { at: [at], story: k.story, set, ...(angle !== undefined && { angle }), ...(layer && { layer }) } }];
    },
  }],
};
export default spec;
