/** Object: a block of furniture or sanitary ware. Its shape point is its middle; angle is where its front faces. */
import type { DataRecord, LayerRecord, Loop, ModelData, ModelView, ModuleSpec, Piece, PlanItem, Pt, ResolvedElement, Solid, StoryRecord } from '../../contracts';
import { bodiesOf } from '../../core/body';
import { checkSet, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';
import { BLOCKS, GROUPS, type Block, type Shape } from './blocks';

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

/** Two round faces and the tread between them. The loop's first side runs along the direction it rolls. */
function wheel(loop: Loop, low: number, high: number, mat: string): Solid {
  const N = 20, r = (high - low) / 2, [a, b, c, d] = loop.map(p => p.a) as [Pt, Pt, Pt, Pt], at: number[] = [];
  for (const [p, q] of [[a, b], [d, c]] as const) for (let i = 0; i < N; i++) {
    const t = i * 2 * Math.PI / N, k = (1 + Math.cos(t)) / 2;
    at.push(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, low + r + r * Math.sin(t));
  }
  const all = Array.from({ length: N }, (_, i) => i);
  return { solid: 'mesh', mat, at, faces: [all, all.map(i => 2 * N - 1 - i), ...all.map(i => { const j = (i + 1) % N; return [j, i, i + N, j + N]; })], built: true } as Solid;
}
const turned = (l: Loop): Loop => [...l].reverse().map(p => ({ a: p.b, b: p.a, turn: -p.turn }));

/** One read from a file that isn't here any more stays as an empty box with a cross. */
const GONE: Block = { group: '', size: [600, 600], parts: (w, d) => [[0, 0, w, d, 0], [0, 0, w, 0], [0, d, w, d]] };
const own = new WeakMap<object, Block & { readonly model: ModelData }>();
type Data = (id: string) => DataRecord | null | undefined;
function blockOf(id: string, data: Data): Block & { readonly model?: ModelData } {
  if (BLOCKS[id]) return BLOCKS[id]!;
  const m = data(id)?.set as unknown as ModelData | undefined;
  if (!m?.bodies) return GONE;
  let b = own.get(m);
  if (!b) own.set(m, b = { group: '', size: [m.size[0], m.size[1]], parts: () => [], model: m });
  return b;
}
function shapeOf(el: ResolvedElement, data: Data) {
  const s = el.shape as { at: Pt; angle?: number }, set = el.set, block = blockOf(String(set.block), data);
  const w = (set.width as number) || block.size[0], d = (set.depth as number) || block.size[1];
  const r = (s.angle ?? 0) * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
  // Local x points to the front, so the shared mirror (which only changes the angle) stays right.
  const at = (x: number, y: number): Pt => [s.at[0] + x * c - y * n, s.at[1] + x * n + y * c];
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
  const box = (u0: number, v0: number, u1: number, v1: number) => (set.flip ? [v0 - d / 2, w / 2 - u1, v1 - d / 2, w / 2 - u0] : [v0 - d / 2, u0 - w / 2, v1 - d / 2, u1 - w / 2]) as [number, number, number, number];
  const parts = block.parts(w, d).map(([a0, b0, a1, b1, k = 0, z1, z0 = 0, more = {}]: Shape) => {
    const u0 = clamp(a0, w), u1 = clamp(a1, w), v0 = clamp(b0, d), v1 = clamp(b1, d);
    // A block made very small may turn a part inside out: it stays as thin as a line.
    const flat = Math.abs(u1 - u0) < 0.1 || Math.abs(v1 - v0) < 0.1 || (z1 !== undefined && (u1 < u0 || v1 < v0));
    const [x0, y0, x1, y1] = box(u0, v0, flat && z1 !== undefined ? u0 : u1, v1), b = more.bowl, c = b && b[2] > b[0] && b[3] > b[1] ? box(b[0], b[1], b[2], b[3]) : null;
    return {
      z1, z0, more, floor: b?.[5] ?? 0,
      loop: flat ? [{ a: at(x0, set.flip ? y1 : y0), b: at(x1, set.flip ? y0 : y1), turn: 0 }] : rounded(x0, y0, x1, y1, k, at),
      bowl: c ? rounded(...c, b![4], at) : null,
      white: z1 === undefined || flat || more.hidden ? null : rounded(x0 + INSET, y0 + INSET, Math.max(x0 + INSET, x1 - INSET), Math.max(y0 + INSET, y1 - INSET), k - INSET, at),
      solid: z1 !== undefined && !flat,
    };
  });
  const corners = [at(-d / 2, -w / 2), at(d / 2, -w / 2), at(d / 2, w / 2), at(-d / 2, w / 2)];
  const m = block.model, solid = parts.filter(p => p.z1 !== undefined), [ku, kv] = m ? [w / m.size[0], d / m.size[1]] : [1, 1];
  return {
    at: s.at, block, parts, corners, back: at(-d / 2, 0), outline: piecesOf({ pts: corners }, true), model: m,
    /** A place of a body from a file: across, and from the back. */
    put: (u: number, v: number): Pt => at(v * kv - d / 2, set.flip ? w / 2 - u * ku : u * ku - w / 2),
    offset: set.offset as number, low: m || !solid.length ? 0 : Math.min(...solid.map(p => p.z0)), height: m ? m.size[2] : Math.max(0, ...solid.map(p => p.z1!)),
  };
}

/** A face or floor edge near p, with the way out of it towards p. */
interface Side { readonly line: Piece; readonly s: number; readonly out: number; readonly u: Pt; readonly n: Pt; readonly rank: number }

/**
 * Where the block goes when p is near something: its back on the nearest face, and its side on a second one where two make a corner.
 * size is its half width and half depth. turn is how it was turned from standing with its back to the face, or in itself (kept): then the edge nearest to the face lies on it.
 */
function against(look: ModelView, p: Pt, size: readonly [number, number], story: string | undefined, turn: { readonly by?: number; readonly kept?: number } = {}): { at: Pt; angle: number; turned: number } | null {
  /** How far it reaches along a face with this way out, and away from it. */
  const reach = (n: Pt): readonly [number, number] => {
    const r = (turn.kept === undefined ? turn.by ?? 0 : turn.kept - Math.atan2(n[1], n[0]) * 180 / Math.PI) * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    return [size[0] * c + size[1] * s, size[1] * c + size[0] * s];
  };
  const rec = story ? look.store.get(story) : undefined, lvl = rec?.k === 'story' ? (rec as StoryRecord).level : 0;
  const near: Side[] = [];
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || r.story !== story) continue;
    // Put on the centre of something, such as a column, it stays there.
    if (r.shape.base === 'point' && Math.hypot(r.shape.at[0] - p[0], r.shape.at[1] - p[1]) < 1) return null;
    for (const f of look.derive.of(r.id)?.built.offers.faces ?? []) {
      // The edge of what one stands on takes a block from both sides; an upright face only from its open side.
      const floor = Math.abs(f.z[1] - lvl) <= 50;
      if (!floor && (f.z[1] <= lvl || f.z[0] >= lvl + 500)) continue;
      const [s, t] = band.st(f.line, p), side = floor ? (t < 0 ? -1 : 1) : f.open === 'left' ? 1 : -1, out = t * side;
      if (s < 0 || s > band.length(f.line) || out < -INSIDE || out > Math.hypot(...size) + REACH) continue;
      const u = band.directionAt(f.line, s);
      near.push({ line: f.line, s, out, u, n: [-u[1] * side, u[0] * side], rank: Math.abs(out) + (floor ? 1 : 0) });
    }
  }
  near.sort((a, b) => a.rank - b.rank);
  const back = near.find(a => a.out <= reach(a.n)[1] + REACH);
  if (!back) return null;
  const { n } = back, [w, d] = reach(n), foot = band.at(back.line, back.s, 0);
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
  const face = look.num.deg(Math.atan2(n[1], n[0]) * 180 / Math.PI), angle = turn.kept ?? (face + (turn.by ?? 0)) % 360;
  return { at, angle, turned: (((angle - face) % 360) + 360) % 360 };
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Object', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'ob', labelPrefix: 'OB', defaultLayer: 'l-furnitur',
  offers: ['footprint', 'volume'],
  settings: [
    { key: 'block', type: 'choice', choices: Object.keys(BLOCKS), initial: 'single-bed', group: 'shape', allowOwnData: true, pictured: { groups: GROUPS } },
    // 0 = the block's own size.
    { key: 'width', type: 'mm', zero: 'Own size', initial: 0, min: 0, max: 8000, group: 'shape' },
    { key: 'depth', type: 'mm', zero: 'Own size', initial: 0, min: 0, max: 8000, group: 'shape' },
    { key: 'flip', type: 'yes-no', initial: false, group: 'position' },
    { key: 'offset', type: 'mm', initial: 0, min: -3000, max: 30000, group: 'position', rises: true },
  ],
  place(el, ask) {
    const g = shapeOf(el, ask.data), z0 = ask.story.level + g.offset;
    return { box: boxOf(g.outline), z: [z0 + g.low, z0 + g.height], bounds: g.outline, offers: { footprint: { region: [g.outline], z: z0 } } };
  },
  build(el, placed, _joined, ask) {
    const g = shapeOf(el, ask.data), z0 = ask.story.level + g.offset;
    // Like a plant, a body from a file is shown whole in a section or not at all: most are shells, which make no sense when cut.
    const volume: Solid[] = g.model ? bodiesOf(g.model).map((b): Solid => {
      const pts: number[] = [];
      for (let i = 0; i < b.at.length; i += 3) pts.push(...g.put(b.at[i]!, b.at[i + 1]!), z0 + b.at[i + 2]!);
      return { solid: 'mesh', mat: b.mat, at: pts, faces: el.set.flip ? b.back : b.faces, built: true, smooth: true, fine: true, whole: g.at, ...(b.sheet && { sheet: true as const }) };
    }) : g.parts.flatMap((p): Solid[] => {
      if (!p.solid) return [];
      const mat = p.more.mat ?? 'm-kayu';
      if (p.more.wheel) return [wheel(p.loop, z0 + p.z0, z0 + p.z1!, mat)];
      const body = (region: Loop[], from: number, to: number): Solid => ({ solid: 'prism', region, z: [z0 + from, z0 + to], mat });
      return p.bowl ? [body([p.loop], p.z0, p.floor), body([p.loop, turned(p.bowl)], p.floor, p.z1!)] : [body([p.loop], p.z0, p.z1!)];
    });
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
    const g = shapeOf(el, ask.data), base = ask.story.level + g.offset, first = base + g.low > cut.z;
    const lines: PlanItem[] = [], white: PlanItem[] = [];
    if (g.model) {
      const row = (l: readonly number[], closed = false) => { const pts: Pt[] = []; for (let i = 0; i < l.length; i += 2) pts.push(g.put(l[i]!, l[i + 1]!)); return piecesOf({ pts }, closed); };
      if (!first) for (const l of g.model.white) white.push({ t: 'fill', fill: 'white', mat: g.model.bodies[0]?.mat ?? 'm-kayu', region: [row(l, true)], over: true });
      for (const l of g.model.lines) lines.push({ t: 'line', pieces: row(l), pen: first ? 'above' : 'skin', over: true, when: 'fine' });
      for (const l of g.model.outline) lines.push({ t: 'line', pieces: row(l), pen: first ? 'above' : 'edge', over: true });
    }
    g.parts.forEach((p) => {
      if (p.more.hidden) return;
      const above = p.solid ? base + p.z0 > cut.z : first, when = p.more.fine && { when: 'fine' as const };
      for (const pieces of p.bowl ? [p.loop, p.bowl] : [p.loop]) lines.push({ t: 'line', pieces, pen: above ? 'above' : p.solid && !p.more.fine && pieces === p.loop ? 'edge' : 'skin', over: true, ...when });
      // "over" is the only way the white also hides floor pattern lines.
      if (!above && p.white) white.push({ t: 'fill', fill: 'white', mat: p.more.mat ?? 'm-kayu', region: [p.white], over: true, ...when });
    });
    return [...white, ...lines];
  },
  settle(el, at, look) {
    const s = el.shape as { at: Pt; angle?: number }, angle = s.angle ?? 0, o = look.derive.of(el.id)!.placed.bounds!, size = [band.length(o[1]!) / 2, band.length(o[0]!) / 2] as const;
    // Turned by hand it keeps its turn. It was not when its back was on a wall, or when it still stands as it was first put down.
    const was = against(look, s.at, size, el.story, { kept: angle });
    const free = was ? was.turned < 0.1 || was.turned > 359.9 : Math.abs(((angle + 90) % 360 + 540) % 360 - 180) < 0.1;
    return against(look, at, size, el.story, free ? {} : { kept: angle });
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
      const block = blockOf(String(set.block ?? own?.block ?? 'single-bed'), (id) => look.store.get(id) as DataRecord | undefined);
      const half: [number, number] = [(Number(set.width ?? own?.width) || block.size[0]) / 2, (Number(set.depth ?? own?.depth) || block.size[1]) / 2];
      for (const p of points) {
        const by = a.turn as number ?? 0, given = a.angle as number | undefined, fit = against(look, p, half, story, given === undefined ? { by } : { kept: (given + by) % 360 });
        const turn = fit?.angle ?? ((given ?? -90) + by) % 360;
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
