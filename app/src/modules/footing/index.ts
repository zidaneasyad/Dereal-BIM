/** Pad foundation: what a column becomes in the ground. Blinding, plate, pedestal, and piles when it needs them. It never says that a size is strong enough. */
import '../../abilities/frame';
import { findPostAt } from '../../abilities/frame';
import type { Ask, ElementRecord, Id, LayerRecord, Loop, Mesh, ModelView, ModuleSpec, Piece, Placed, PlanItem, PointShape, Pt, ResolvedElement, Solid, StoryRecord, ZRange } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { gap, no, piecesOf } from '../../core/edit/transform';
import { boxOf, growBox } from '../../core/geo/region';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';

const KIND = 'footing';
const turn = (x: number, y: number, deg: number): Pt => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };
const num = (el: ResolvedElement, key: string) => el.set[key] as number;

/** Centres of the piles from the middle of the cap: 3 in a triangle, 5 with one in the middle, otherwise in rows. */
function spread(n: number, w: number, d: number, edge: number): Pt[] {
  const x = Math.max(0, w / 2 - edge), y = Math.max(0, d / 2 - edge);
  if (n < 1) return [];
  if (n === 1) return [[0, 0]];
  if (n === 2) return w >= d ? [[-x, 0], [x, 0]] : [[0, -y], [0, y]];
  if (n === 3) return [[-x, -y], [x, -y], [0, y]];
  if (n === 5) return [[-x, -y], [x, -y], [0, 0], [-x, y], [x, y]];
  const long = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / long), [cols, lines] = w >= d ? [long, rows] : [rows, long];
  return Array.from({ length: n }, (_, i): Pt => {
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols);
    return [inRow === 1 ? 0 : -x + (i % cols) * 2 * x / (inRow - 1), lines === 1 ? 0 : -y + r * 2 * y / (lines - 1)];
  });
}
/** A block whose top is smaller than its foot. */
function taper(low: readonly Pt[], high: readonly Pt[], z: ZRange, mat: Id): Solid {
  const at = [...low.flatMap((p) => [...p, z[0]]), ...high.flatMap((p) => [...p, z[1]])];
  return { solid: 'mesh', mat, at, faces: [[3, 2, 1, 0], [4, 5, 6, 7], ...[0, 1, 2, 3].map((i) => { const j = (i + 1) % 4; return [i, j, j + 4, i + 4]; })], built: true } as Solid & Mesh;
}

const heart = (c: readonly Piece[]): Pt => (c.length === 2 ? [(c[0]!.a[0] + c[0]!.b[0]) / 2, (c[0]!.a[1] + c[0]!.b[1]) / 2] : c.reduce<Pt>((m, p) => [m[0] + p.a[0] / c.length, m[1] + p.a[1] / c.length], [0, 0]));

interface Form {
  /** Where the column stands: the anchor. */
  readonly at: Pt; readonly angle: number;
  /** The side of the plate the pedestal stands at: -1, 0 or 1 each way. */
  readonly to: readonly [number, number]; readonly w: number; readonly d: number; readonly pw: number; readonly pd: number;
  /** Underside, where the slope begins, top of the plate, top of the pedestal. */
  readonly z: readonly [low: number, edge: number, plate: number, top: number];
  readonly round: boolean;
  /** Middle of the pedestal: under the column, also when the plate stands aside. */
  readonly mid: Pt;
  readonly piles: readonly Pt[];
  box(w: number, d: number, mid?: Pt): Pt[];
}
function formOf(el: ResolvedElement, ask: Ask): Form {
  const { at, angle = 0 } = el.shape as PointShape, on = el.links?.on?.el, post = on ? ask.of(on, 'frame') : null, w = num(el, 'width'), d = num(el, 'depth');
  const box = (a: number, b: number, m = c): Pt[] => [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => { const p = turn(x! / 2, y! / 2, angle); return [m[0] + p[0], m[1] + p[1]]; });
  // The column's own size, seen along the plate.
  const along = (k: 0 | 1) => { const v = post!.boundary.flatMap((p) => [p.a, [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] as Pt]).map((p) => turn(p[0], p[1], -angle)[k]); return Math.max(...v) - Math.min(...v); };
  const round = post?.boundary.length === 2, size = round ? Math.hypot(post!.boundary[0]!.b[0] - post!.boundary[0]!.a[0], post!.boundary[0]!.b[1] - post!.boundary[0]!.a[1]) : 0;
  const own = (k: 0 | 1) => (round ? size : post ? along(k) : 300);
  const pw = Math.min(w, num(el, 'pedestalWidth') || own(0)), pd = Math.min(d, num(el, 'pedestalDepth') || own(1));
  // At an edge the pedestal lies flush with it, as on the border of a site.
  const name = String(el.set.anchor), to = [name.endsWith('left') ? -1 : name.endsWith('right') ? 1 : 0, name.startsWith('bottom') ? -1 : name.startsWith('top') ? 1 : 0] as const;
  const off = turn(to[0] * (w - pw) / 2, to[1] * (d - pd) / 2, angle), c: Pt = [at[0] - off[0], at[1] - off[1]];
  const low = num(el, 'underside'), plate = low + num(el, 'thickness'), edge = num(el, 'rim');
  const top = Math.max(plate, post ? post.z[0] : ask.story.level);
  return {
    at, angle, to, w, d, box, mid: post ? heart(post.boundary) : at, round: !!round, pw, pd,
    z: [low, edge > 0 && edge < plate - low ? low + edge : plate, plate, el.set.pedestal ? top : plate],
    piles: spread(num(el, 'piles'), w, d, num(el, 'pileEdge')).map(([x, y]) => { const p = turn(x, y, angle); return [c[0] + p[0], c[1] + p[1]]; }),
  };
}
const ring = (pts: readonly Pt[]): Loop => piecesOf({ pts: [...pts] }, true);
const circle = ([x, y]: Pt, r: number): Loop => [{ a: [x - r, y], b: [x + r, y], turn: 180 }, { a: [x + r, y], b: [x - r, y], turn: 180 }];
const pile = (el: ResolvedElement, f: Form, p: Pt): Loop => {
  const s = num(el, 'pileSize') / 2;
  return el.set.pileForm === 'round' ? circle(p, s) : ring([[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, y]) => { const q = turn(x!, y!, f.angle); return [p[0] + q[0], p[1] + q[1]]; }));
};
const stemOf = (el: ResolvedElement, f: Form): Loop => (f.round && !num(el, 'pedestalWidth') ? circle(f.mid, f.pw / 2) : ring(f.box(f.pw, f.pd, f.mid)));
type Solved = Placed & { readonly f: Form };

const spec: ModuleSpec = {
  kind: KIND, name: 'Pad foundation', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'fo', labelPrefix: 'P', defaultLayer: 'l-kolom',
  links: [{ name: 'on', needs: 'frame', whenGone: 'let-go', label: 'Carries' }],
  note: 'Check the size with an engineer.',
  cuts: true, offers: ['footprint', 'volume'],
  settings: [
    { key: 'underside', type: 'mm', initial: -1500, min: -60000, max: 60000, group: 'position', rises: true },
    { key: 'anchor', type: 'choice', choices: ['centre', 'left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], initial: 'centre', group: 'position' },
    { key: 'piles', type: 'count', initial: 0, min: 0, max: 64, zero: 'None', group: 'shape' },
    { key: 'width', type: 'mm', initial: 1000, min: 100, max: 20000, group: 'shape' },
    { key: 'depth', type: 'mm', initial: 1000, min: 100, max: 20000, group: 'shape' },
    { key: 'thickness', type: 'mm', initial: 300, min: 50, max: 5000, group: 'shape' },
    // Lower at its edge than at the pedestal.
    { key: 'rim', type: 'mm', initial: 0, min: 0, max: 5000, zero: 'Flat', group: 'shape' },
    { key: 'pedestal', type: 'yes-no', initial: true, group: 'shape' },
    { key: 'pedestalWidth', type: 'mm', initial: 0, min: 0, max: 5000, zero: 'As the column', group: 'shape' },
    { key: 'pedestalDepth', type: 'mm', initial: 0, min: 0, max: 5000, zero: 'As the column', group: 'shape' },
    { key: 'pileForm', type: 'choice', choices: ['square', 'round'], initial: 'square', group: 'shape' },
    { key: 'pileSize', type: 'mm', initial: 250, min: 50, max: 3000, group: 'shape' },
    { key: 'pileLength', type: 'mm', initial: 6000, min: 100, max: 90000, group: 'shape' },
    { key: 'pileEdge', type: 'mm', initial: 250, min: 0, max: 5000, group: 'shape' },
    { key: 'material', type: 'material', initial: 'm-beton', group: 'build-up' },
    { key: 'blinding', type: 'mm', initial: 50, min: 0, max: 1000, zero: 'None', group: 'build-up' },
    { key: 'sand', type: 'mm', initial: 100, min: 0, max: 2000, zero: 'None', group: 'build-up' },
    { key: 'sticksOut', type: 'mm', initial: 50, min: 0, max: 1000, group: 'build-up' },
  ],
  place(el, ask) {
    const f = formOf(el, ask), out = f.box(f.w + 2 * num(el, 'sticksOut'), f.d + 2 * num(el, 'sticksOut')), plate = ring(f.box(f.w, f.d));
    const low = f.z[0] - Math.max(num(el, 'blinding') + num(el, 'sand'), f.piles.length ? num(el, 'pileLength') : 0);
    return { box: growBox(boxOf(ring(out)), f.piles.length ? num(el, 'pileSize') : 0), z: [low, f.z[3]], bounds: plate, drawnBy: [{ a: f.at, b: f.at, turn: 0 }], offers: { footprint: { region: [plate], z: f.z[0] } }, f } as Solved;
  },
  build(el, placed) {
    const { f } = placed as Solved, [low, edge, plate, top] = f.z, mat = String(el.set.material), foot = ring(f.box(f.w, f.d)), stem = stemOf(el, f);
    const prism = (region: Loop, a: number, b: number, m: string): Solid => ({ solid: 'prism', region: [region], z: [a, b], mat: m });
    const volume: Solid[] = [prism(foot, low, edge, mat)];
    if (plate > edge) volume.push(taper(f.box(f.w, f.d), f.box(f.pw, f.pd, f.mid), [edge, plate], mat));
    if (top > plate) volume.push(prism(stem, plate, top, mat));
    for (const p of f.piles) volume.push(prism(pile(el, f, p), low - num(el, 'pileLength'), low, mat));
    const out = num(el, 'sticksOut'), bed = ring(f.box(f.w + 2 * out, f.d + 2 * out)), blind = num(el, 'blinding'), sand = num(el, 'sand');
    if (blind) volume.push(prism(bed, low - blind, low, 'm-spesi'));
    if (sand) volume.push(prism(bed, low - blind - sand, low - blind, 'm-pasir'));
    const full = f.w * f.d, small = f.pw * f.pd, mid = (f.w + f.pw) * (f.d + f.pd) / 4, stemArea = stem.length === 2 ? Math.PI * f.pw ** 2 / 4 : small, under = (f.w + 2 * out) * (f.d + 2 * out);
    const concrete = full * (edge - low) + (plate - edge) * (full + small + 4 * mid) / 6 + stemArea * (top - plate);
    return {
      offers: { ...placed.offers, volume },
      parts: [{ name: 'centre', at: f.at }, ...foot.map((at, i) => ({ name: `side.${i}`, at })), ...f.piles.map((at, i) => ({ name: `pile.${i}`, at }))],
      handles: [{ name: 'centre', at: f.at, kind: 'middle', acts: [{ name: 'Size', icon: 'along', part: 'corner.0', beside: true as const }] }],
      quantities: [
        { key: 'count', unit: 'count', value: 1 }, { key: 'volume', unit: 'm3', value: concrete / 1e9, mat },
        ...(blind ? [{ key: 'volume.blinding', unit: 'm3' as const, value: under * blind / 1e9, mat: 'm-spesi' }] : []), ...(sand ? [{ key: 'volume.sand', unit: 'm3' as const, value: under * sand / 1e9, mat: 'm-pasir' }] : []),
        ...(f.piles.length ? [{ key: 'count.piles', unit: 'count' as const, value: f.piles.length }, { key: 'length.piles', unit: 'mm' as const, value: f.piles.length * num(el, 'pileLength') }] : []),
      ],
      issues: f.z[2] > f.z[3] - 1 && el.set.pedestal && el.links?.on ? [{ code: 'footing:no-pedestal' as const, level: 'warning' as const, els: [el.id], at: f.at, say: 'The plate reaches up to the column, so no pedestal is left. Put the underside lower.' }] : [],
    };
  },
  plan(el, placed, _joined, cut) {
    const { f } = placed as Solved, line = (pieces: readonly Piece[], pen: 'edge' | 'skin' | 'above', more = {}): PlanItem => ({ t: 'line', pieces, pen, ...more });
    const foot = ring(f.box(f.w, f.d)), stem = stemOf(el, f), out = num(el, 'sticksOut');
    // Under the floor of an ordinary storey: dashed, and only its outline.
    if (cut.mode !== 'down') return [line(foot, 'above')];
    const items: PlanItem[] = [line(foot, 'edge')];
    if (out && (num(el, 'blinding') || num(el, 'sand'))) items.push(line(ring(f.box(f.w + 2 * out, f.d + 2 * out)), 'above', { when: 'fine' }));
    if (f.z[2] > f.z[1]) { const a = f.box(f.w, f.d), b = f.box(f.pw, f.pd, f.mid); items.push(line(ring(b), 'skin'), ...a.map((p, i) => line([{ a: p, b: b[i]!, turn: 0 }], 'skin'))); }
    for (const p of f.piles) { const s = num(el, 'pileSize') / 2, q = (x: number, y: number): Pt => { const r = turn(x * s, y * s, f.angle); return [p[0] + r[0], p[1] + r[1]]; }; items.push(line(pile(el, f, p), 'above'), line([{ a: q(-1, 0), b: q(1, 0), turn: 0 }], 'skin'), line([{ a: q(0, -1), b: q(0, 1), turn: 0 }], 'skin')); }
    if (f.z[3] > f.z[2]) items.push({ t: 'fill', fill: 'cut', mat: String(el.set.material), region: [stem], over: true });
    return items;
  },
  /** The plate grows on both sides of the column, or away from it where the pedestal stands at an edge. */
  pull(tx, el, part, { at: to, z }, look) {
    const side = /^(corner|side|edge|end)/.test(part);
    if (!side) return false;
    if (z !== undefined) { tx.patchSettings(el.id, { underside: Math.round(Math.min(z, 60000)) }); return; }
    const now = look.derive.of(el.id)?.placed as Solved | undefined;
    if (!to || !now) return false;
    const { at, angle, w, d, pw, pd, to: side2 } = now.f, p = turn(to[0] - at[0], to[1] - at[1], -angle), i = Number(part.split('.')[1] ?? 0);
    const size = [side2[0] ? Math.abs(p[0]) + pw / 2 : 2 * Math.abs(p[0]), side2[1] ? Math.abs(p[1]) + pd / 2 : 2 * Math.abs(p[1])].map(Math.round) as [number, number];
    const wide = part.startsWith('corner') || i % 2 === 1 ? size[0] : w, deep = part.startsWith('corner') || i % 2 === 0 ? size[1] : d;
    if (wide < 100 || deep < 100) return no('zero-size', 'A foundation needs at least 100 on each side.');
    tx.patchSettings(el.id, { width: wide, depth: deep });
  },
  hides: (set) => [...(set.piles ? [] : ['pileForm', 'pileSize', 'pileLength', 'pileEdge']), ...(set.pedestal ? [] : ['pedestalWidth', 'pedestalDepth']), ...(set.blinding || set.sand ? [] : ['sticksOut'])],
  /** The column moved or turned: so does what it stands on, and what was aside stays as far aside. */
  follow(tx, look, changed) {
    const mine: ElementRecord[] = [];
    for (const r of look.store.project.records.values()) if (r.k === KIND) mine.push(r as ElementRecord);
    if (!mine.length) return;
    for (const [id, { before, after }] of changed) {
      const a = (before as ElementRecord | undefined)?.shape as PointShape | undefined, b = (after as ElementRecord | undefined)?.shape as PointShape | undefined;
      if (a?.base !== 'point' || b?.base !== 'point' || (gap(a.at, b.at) < 0.01 && (a.angle ?? 0) === (b.angle ?? 0))) continue;
      for (const el of mine) {
        const own = changed.get(el.id);
        if (el.links?.on?.el !== id || (own && !own.followed)) continue;
        const s = el.shape as PointShape, by = (b.angle ?? 0) - (a.angle ?? 0), off = turn(s.at[0] - a.at[0], s.at[1] - a.at[1], by);
        tx.patchShape(el.id, { at: [b.at[0] + off[0], b.at[1] + off[1]], ...(by && { angle: ((s.angle ?? 0) + by) % 360 }) } as object);
      }
    }
  },
  commands: [
    model('footing.place', 'els?:elements at?:points angle?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string | number>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const stories = [...look.store.project.records.values()].filter((r): r is StoryRecord => r.k === 'story'), story = a.story as string ?? stories[0]?.id;
      const posts: { id: Id | null; at: Pt; angle?: number | undefined; story: Id }[] = [];
      const under = (id: Id) => { const el = look.store.element(id)!; posts.push({ id, at: heart(look.derive.of(id)!.placed.offers.frame!.boundary), angle: (el.shape as PointShape).angle, story: el.story }); };
      for (const id of a.els ? idsOf(a.els) : []) if (look.derive.of(id)?.placed.offers.frame?.role === 'post' && look.store.element(id)?.shape.base === 'point') under(id);
      for (const p of (a.at ?? []) as Pt[]) {
        if (!isPt(p)) return no('bad-argument', 'Give at (points).');
        const post = findPostAt(look, story!, p);
        if (post) under(post); else posts.push({ id: null, at: p, story: story! });
      }
      const taken = new Set([...look.store.project.records.values()].flatMap((r) => (r.k === KIND ? [(r as ElementRecord).links?.on?.el] : []))), free = posts.filter((p, i) => !p.id || (!taken.has(p.id) && posts.findIndex((q) => q.id === p.id) === i));
      if (!free.length) return no('not-found', posts.length ? 'This column already has a foundation.' : 'Click a column, or select columns first.');
      ensureDefaults(tx, spec);
      for (const p of free) {
        // On the foundation storey below, when there is one.
        const level = stories.find((s) => s.id === p.story)?.level ?? 0, home = stories.filter((s) => s.type === 'foundation' && s.level <= level).sort((x, y) => y.level - x.level)[0]?.id ?? p.story, angle = a.angle as number | undefined ?? p.angle;
        tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story: home, ...(a.layer && { layer: a.layer as string }), ...(p.id && { links: { on: { el: p.id } } }), shape: { base: 'point', at: p.at, ...(angle && { angle }) }, set });
      }
    }),
  ],
  tools: [{
    id: 'footing.place', command: 'footing.place', mode: 'single', then: 'again',
    steps: [{ key: 'at', ask: 'point', prompt: 'Click a column, or a free place' }],
    calls(k, cursor) {
      const at = k.points.at ?? cursor, { set, layer } = k.settings;
      return at ? [{ cmd: 'footing.place', args: { at: [at], story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }, {
    id: 'footing.columns', command: 'footing.place', mode: 'columns', then: 'finish',
    steps: [{ key: 'on', ask: 'element', optional: true, prompt: 'Click a column, or select columns first' }],
    calls(k) {
      const els = k.parts.on ? [k.parts.on.el] : k.selection, { set, layer } = k.settings;
      return els.length ? [{ cmd: 'footing.place', args: { els, story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }],
};
export default spec;
