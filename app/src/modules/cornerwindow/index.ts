/** Corner window: one window in the two walls of a corner. It is measured from the outer corner along each wall, so it follows both. */
import type { Ask, HoleShape, Id, LayerRecord, ModelView, ModuleSpec, Piece, PlanItem, Pt, ResolvedElement, SettingDef, Settings, Solid, ZRange } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { barsIn, barsSetting, drawIn, frameIn, frameSettings, gapItem, ledgeSetting, markSetting, panes, type Spot, typeMark } from '../../core/edit/openings';
import { hostAt } from '../../core/edit/holes';
import { elementsOf, nameOf, no, piecesOf, show } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'cornerwindow', GLASS = 'm-kaca', OVER = 40;
const width = (key: string): SettingDef => ({ key, type: 'mm', initial: 1200, min: 300, max: 20000, group: 'shape' });
const settings: readonly SettingDef[] = [
  { key: 'sill', type: 'mm', initial: 900, min: -20000, max: 30000, group: 'position', rises: true },
  width('width'), width('width2'),
  { key: 'height', type: 'mm', initial: 1200, min: 100, max: 20000, group: 'shape', rises: true },
  { key: 'panels', type: 'count', initial: 1, min: 1, max: 10, group: 'shape' },
  { key: 'post', type: 'yes-no', initial: true, group: 'shape', pictured: { values: [[true, 'Corner post'], [false, 'Glass to glass']], closeUp: [0, -150, 900] } },
  ...frameSettings('centre'), ledgeSetting, barsSetting,
  markSetting,
];

/** A wall as the window sees it. */
interface Wall { readonly id: Id; readonly line: Piece; readonly across: readonly [number, number]; readonly z: ZRange }
/** One side of the corner. s runs along the wall's line, k into the wall from its outer face. */
interface Leg {
  readonly wall: Wall; readonly d: Pt; readonly n: Pt; readonly L: number;
  /** 1 when s grows away from the corner. */
  readonly way: 1 | -1;
  /** t of the outer face, and 1 when that is the left one. */
  readonly out: number; readonly sign: 1 | -1; readonly thick: number;
  /** s of the outer and of the inner corner. */
  sP: number; sQ: number;
}
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const pt = (g: Pick<Leg, 'wall' | 'd' | 'n'>, s: number, t: number): Pt => [g.wall.line.a[0] + g.d[0] * s + g.n[0] * t, g.wall.line.a[1] + g.d[1] * s + g.n[1] * t];
const sOf = (g: Leg, p: Pt) => dot([p[0] - g.wall.line.a[0], p[1] - g.wall.line.a[1]], g.d);
/** Where two straight lines cross. */
function cross(a: Pt, u: Pt, b: Pt, v: Pt): Pt {
  const k = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / (u[0] * v[1] - u[1] * v[0]);
  return [a[0] + u[0] * k, a[1] + u[1] * k];
}
/** Where depth i of one wall meets depth j of the other. */
const meet = (a: Leg, i: number, b: Leg, j: number): Pt => cross(pt(a, 0, a.out - a.sign * i), a.d, pt(b, 0, b.out - b.sign * j), b.d);

/** The corner two straight walls make at an end of both, or null. */
function corner(one: Wall, two: Wall): readonly [Leg, Leg] | null {
  if (one.id === two.id || one.line.turn || two.line.turn) return null;
  const dirs = [one, two].map(w => band.directionAt(w.line, 0) as Pt), thick = [one, two].map(w => w.across[1] - w.across[0]);
  if (Math.abs(dirs[0]![0] * dirs[1]![1] - dirs[0]![1] * dirs[1]![0]) < 0.25) return null;
  const X = cross(one.line.a, dirs[0]!, two.line.a, dirs[1]!);
  const ends = [one, two].map((w, i) => {
    const L = band.length(w.line), s = dot([X[0] - w.line.a[0], X[1] - w.line.a[1]], dirs[i]!), end = s < L / 2 ? 0 : L;
    return Math.abs(s - end) <= thick[0]! + thick[1]! + 1 ? { L, way: end ? -1 : 1 } as const : null;
  });
  if (!ends[0] || !ends[1]) return null;
  const legs = [one, two].map((wall, i): Leg => {
    const d = dirs[i]!, n: Pt = [-d[1], d[0]], o = dirs[1 - i]!, away = ends[1 - i]!.way;
    // The inner face looks at the other wall.
    const sign = (o[0] * n[0] + o[1] * n[1]) * away > 0 ? -1 : 1;
    return { wall, d, n, ...ends[i]!, out: wall.across[sign > 0 ? 1 : 0], sign, thick: thick[i]!, sP: 0, sQ: 0 };
  }) as [Leg, Leg];
  const [a, b] = legs, P = meet(a, 0, b, 0), Q = meet(a, a.thick, b, b.thick);
  for (const g of legs) { g.sP = sOf(g, P); g.sQ = sOf(g, Q); }
  return legs;
}

const wallFrom = (id: Id, h: { readonly axis: readonly Piece[]; readonly across: readonly [number, number]; readonly z: ZRange } | null | undefined): Wall | null =>
  h?.axis.length === 1 ? { id, line: h.axis[0]!, across: h.across, z: h.z } : null;

interface Made {
  readonly legs: readonly [Leg, Leg] | null;
  readonly z: ZRange;
  /** What each wall loses. */
  readonly spots: readonly [Spot, Spot];
  readonly why: string | null;
}
function madeOf(el: ResolvedElement, ask: Ask): Made {
  const s = el.shape as HoleShape, walls = [s.host, s.also ?? s.host].map(id => wallFrom(id, ask.of(id, 'hosting')));
  const [one, two] = walls;
  if (!one || !two) throw new Error('one of its walls is missing or is not a single straight or curved piece');
  const sill = ask.story.level + (el.set.sill as number), z: ZRange = [sill, sill + (el.set.height as number)], legs = corner(one, two);
  const wide = [el.set.width as number, el.set.width2 as number];
  const hz: ZRange = [Math.max(one.z[0], two.z[0]), Math.min(one.z[1], two.z[1])];
  let why = !legs ? 'The two walls of this corner window no longer meet in a corner. Join them again, or delete the window.'
    : z[1] > hz[1] + 0.05 ? `This corner window reaches ${show(z[1] - ask.story.level)} and a wall stops at ${show(hz[1] - ask.story.level)}. Make it lower, or the wall higher.`
    : z[0] < hz[0] - 0.05 ? 'This corner window starts below its walls. Raise it.' : null;
  const spots = [one, two].map((wall, i): Spot => {
    const g = legs?.[i];
    let span: readonly [number, number] = [0, Math.min(wide[i]!, band.length(wall.line))];
    if (g) {
      const far = g.sP + g.way * wide[i]!, need = (g.sQ - g.sP) * g.way + 200;
      span = g.way > 0 ? [Math.min(g.sP, g.sQ) - 1, far] : [far, Math.max(g.sP, g.sQ) + 1];
      if (!why && wide[i]! < need) why = `This corner window is narrower than its corner takes. Make it at least ${show(Math.ceil(need))} on each wall.`;
      // Nothing may meet the wall between the corner and the far jamb.
      const clear = !why && ([[g.sP, g.out], [g.sQ, g.out - g.sign * g.thick]] as const).every(([face, t]) => {
        const r = ask.clearRun(wall.id, t === wall.across[1] ? 'left' : 'right', far);
        return !!r && (g.way > 0 ? r[0] <= Math.max(face, 0) + 1 : r[1] >= Math.min(face, g.L) - 1);
      });
      if (!why && (!clear || far < 0 || far > g.L)) why = 'This corner window runs into another wall or past the end of one. Make it narrower on that side.';
    }
    return { span, z, t: wall.across, hostZ: wall.z, line: wall.line, why: null };
  }) as [Spot, Spot];
  return { legs, z, spots, why };
}

/** A closed outline with its material inside, whichever way the corners were listed. */
function loop(pts: readonly Pt[]): Piece[] {
  const turn = pts.reduce((n, p, i) => { const q = pts[(i + 1) % pts.length]!; return n + p[0] * q[1] - q[0] * p[1]; }, 0);
  return piecesOf({ pts: turn < 0 ? [...pts].reverse() : [...pts] }, true);
}

/** Everything of the frame that both plan and 3D draw from: depths, panes and outlines along one leg. */
function parts(el: ResolvedElement, made: Made) {
  const legs = made.legs!, post = !!el.set.post;
  const frames = legs.map((g, i) => frameIn({ ...el, set: { ...el.set, side: g.sign > 0 ? 'left' : 'right' } }, made.spots[i]!));
  const deep = frames.map((f, i) => f.t.map(t => Math.abs(legs[i]!.out - t)).sort((a, b) => a - b) as [number, number]);
  const { w, mat } = frames[0]!, wide = [el.set.width as number, el.set.width2 as number];
  const side = ([0, 1] as const).map(i => {
    const g = legs[i], o = legs[1 - i]!, [k0, k1] = deep[i]!, [j0, j1] = deep[1 - i]!;
    // Where this side starts: against the post, or mitred with the other one.
    const near: [Pt, Pt] = [meet(g, k0, o, post ? j1 : j0), meet(g, k1, o, j1)];
    const at = (v: number, k: number) => pt(g, g.sP + g.way * v, g.out - g.sign * k), vOf = (p: Pt) => (sOf(g, p) - g.sP) * g.way;
    const start = (k: number): Pt => { const f = (k - k0) / (k1 - k0); return [near[0][0] + (near[1][0] - near[0][0]) * f, near[0][1] + (near[1][1] - near[0][1]) * f]; };
    /** v0 null: from the corner. */
    const quad = (v0: number | null, v1: number, a: number, b: number) => loop([v0 === null ? start(a) : at(v0, a), at(v1, a), at(v1, b), v0 === null ? start(b) : at(v0, b)]);
    const from = Math.max(vOf(near[0]), vOf(near[1])), each = panes(wide[i]! - from + w, w, el.set.panels as number).map(p => ({ from: p.from - w + from, to: p.to - w + from }));
    return { g, k0, k1, mid: (k0 + k1) / 2, wide: wide[i]!, at, start, quad, each };
  });
  const [a, b] = legs, [a0, a1] = deep[0]!, [b0, b1] = deep[1]!;
  const postLoop = post ? loop([meet(a, a0, b, b0), meet(a, a1, b, b0), meet(a, a1, b, b1), meet(a, a0, b, b1)]) : null;
  /** The sill outside, mitred round the corner. */
  const ledge = (i: 0 | 1) => {
    const out = el.set.ledge as number, s = side[i]!, g = legs[i], o = legs[1 - i]!;
    return out ? loop([meet(g, -out, o, -out), s.at(s.wide + OVER, -out), s.at(s.wide + OVER, 0), meet(g, 0, o, 0)]) : null;
  };
  return { side, postLoop, ledge, w, mat };
}

const base = { kind: KIND, name: 'Corner window', idPrefix: 'o', labelPrefix: 'CW', defaultLayer: 'l-pintu', settings };

/** Every corner this wall makes with another one on its storey. */
function corners(look: ModelView, id: Id, story: Id): (readonly [Leg, Leg])[] {
  const wall = (x: Id) => { const d = look.derive.of(x); return d?.placed.strip ? wallFrom(x, d.placed.offers.hosting) : null; };
  const one = wall(id);
  return one ? elementsOf(look.store).flatMap(e => { const two = e.story === story && e.shape.base === 'path' ? wall(e.id) : null, c = two && corner(one, two); return c ? [c] : []; }) : [];
}
const nearest = (list: (readonly [Leg, Leg])[], p: Pt) => list.map(c => ({ c, d: Math.hypot(...(([x, y]) => [x - p[0], y - p[1]] as const)(meet(c[0], 0, c[1], 0))) })).sort((a, b) => a.d - b.d)[0]?.c;

const spec: ModuleSpec = {
  ...base, version: 1, api: 1, base: 'hole', shapeRule: {}, offers: ['volume'], typeMark: typeMark(KIND, settings, base.labelPrefix),
  place(el, ask) {
    const m = madeOf(el, ask), out = (el.set.ledge as number) + OVER;
    const reach = m.spots.flatMap(s => { const L = band.length(s.line); return [s.t[0] - out, s.t[1] + out].flatMap(t => [Math.max(0, s.span[0]) - OVER, Math.min(L, s.span[1]) + OVER].map(x => band.at(s.line, x, t))); });
    const [x0, y0, x1, y1] = boxOf(reach.map((p, i) => ({ a: p, b: reach[(i + 1) % reach.length]!, turn: 0 })));
    const [one, two] = m.spots.map(s => ({ id: el.id, s: s.span, z: m.z, fits: !m.why }));
    return { box: [x0, y0, x1, y1], z: m.z, hole: one!, also: two!, offers: {} };
  },
  build(el, placed, _joined, ask) {
    const m = madeOf(el, ask), [z0, z1] = m.z, solids: Solid[] = [];
    const why = m.why ?? (placed.hole!.fits ? null : 'This corner window overlaps another opening, so its wall stays closed there.');
    const mids = m.spots.map((s, i) => { const g = m.legs?.[i]; return band.at(s.line, g ? g.sP + g.way * (i ? el.set.width2 as number : el.set.width as number) : s.span[1], (s.t[0] + s.t[1]) / 2); }) as [Pt, Pt];
    const heart: Pt = m.legs ? meet(m.legs[0], m.legs[0].thick / 2, m.legs[1], m.legs[1].thick / 2) : mids[0];
    if (placed.hole!.fits && m.legs) {
      const { side, postLoop, ledge, w, mat } = parts(el, m);
      const add = (r: Piece[], z: ZRange, of = mat) => solids.push({ solid: 'prism', region: [r], z, mat: of });
      if (postLoop) add(postLoop, m.z);
      side.forEach((s, i) => {
        add(s.quad(null, s.wide, s.k0, s.k1), [z1 - w, z1]);
        add(s.quad(null, s.wide, s.k0, s.k1), [z0, z0 + w]);
        add(s.quad(s.wide - w, s.wide, s.k0, s.k1), [z0 + w, z1 - w]);
        s.each.forEach((p, n) => {
          add(s.quad(n ? p.from : null, p.to, s.mid - 4, s.mid + 4), [z0 + w, z1 - w], GLASS);
          if (n) add(s.quad(p.from - w, p.from, s.k0, s.k1), [z0 + w, z1 - w]);
          for (const [u0, u1, low, high] of barsIn(String(el.set.bars), [p.from, p.to, z0 + w, z1 - w])) add(s.quad(!n && u0 === p.from ? null : u0, u1, s.mid - 12, s.mid + 12), [low, high]);
        });
        const out = ledge(i as 0 | 1);
        if (out) add(out, [Math.max(s.g.wall.z[0], z0 - 40), z0], 'm-plester');
      });
    }
    return {
      offers: { volume: solids },
      issues: why ? [{ code: 'hole-does-not-fit', level: 'warning', els: [el.id], at: heart, say: why }] : [],
      parts: [{ name: 'jamb.a', at: mids[0] }, { name: 'jamb.b', at: mids[1] }, { name: 'middle', at: heart }],
      handles: [{ name: 'middle', at: heart, kind: 'middle' }, { name: 'jamb.a', at: mids[0], kind: 'edge' }, { name: 'jamb.b', at: mids[1], kind: 'edge' }],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: 'area', unit: 'm2', value: ((el.set.width as number) + (el.set.width2 as number)) * (z1 - z0) / 1e6 }],
    };
  },
  plan(el, placed, _joined, cut, ask) {
    const m = madeOf(el, ask), fits = placed.hole!.fits && !!m.legs, made = fits ? parts(el, m) : null;
    return m.spots.flatMap((spot, i) => drawIn(i ? { ...el, set: { ...el.set, mark: false } } : { ...el, set: { ...el.set, side: m.legs && m.legs[0].sign < 0 ? 'right' : 'left' } }, spot, fits, cut.z, () => {
      if (!made) return [];
      const { side, postLoop, ledge, w, mat } = made, s = side[i]!, out: PlanItem[] = [gapItem(spot, mat)];
      const box = (r: Piece[]) => out.push({ t: 'fill', region: [r], fill: 'white', mat, when: 'fine' }, { t: 'line', pieces: r, pen: 'edge', when: 'fine' });
      if (!i && postLoop) box(postLoop);
      box(s.quad(s.wide - w, s.wide, s.k0, s.k1));
      s.each.forEach((p, n) => {
        if (n) box(s.quad(p.from - w, p.from, s.k0, s.k1));
        // The two long sides of the pane of glass.
        const glass = s.quad(n ? p.from : null, p.to, s.mid - 9, s.mid + 9).filter(e => Math.abs(sOf(s.g, e.a) - sOf(s.g, e.b)) > (p.to - p.from) / 2);
        out.push({ t: 'line', pieces: glass, pen: 'edge', when: 'fine' });
        for (const [u0, u1, low, high] of barsIn(String(el.set.bars), [p.from, p.to, m.z[0] + w, m.z[1] - w])) if (u1 - u0 < 40 && low < cut.z && high > cut.z) box(s.quad(u0, u1, s.mid - 12, s.mid + 12));
      });
      out.push({ t: 'line', pieces: [{ a: s.start(s.mid), b: s.at(s.wide, s.mid), turn: 0 }], pen: 'edge', when: 'merged' });
      const sill = ledge(i as 0 | 1);
      // The wall draws the line at its own face.
      if (sill) out.push({ t: 'line', pieces: sill.filter(e => Math.max(Math.abs(e.a[0] - e.b[0]), Math.abs(e.a[1] - e.b[1])) > 2 * (el.set.ledge as number)), pen: 'below', when: 'fine' });
      return out;
    }));
  },
  pull(tx, el, part, { at: to }, look) {
    const now = look.derive.of(el.id), s = el.shape as HoleShape;
    if (!to || !now) return false;
    if (part === 'middle') {
      const wall = hostAt(look, to, 500, el.story), c = wall && nearest(corners(look, wall.host.id, el.story), to);
      if (!c) return no('not-for-this-element', `There is no corner there. Drag ${nameOf(el)} to where two walls meet.`);
      return tx.patchShape(el.id, { host: c[0].wall.id, also: c[1].wall.id });
    }
    const i = part === 'jamb.b' ? 1 : 0, ids = [s.host, s.also!];
    const walls = ids.map(id => wallFrom(id, look.derive.of(id)?.placed.offers.hosting)), legs = walls[0] && walls[1] && corner(walls[0], walls[1]);
    if (!legs) return no('not-for-this-element', `${nameOf(el)} has no corner to be measured from.`);
    const g = legs[i]!, key = i ? 'width2' : 'width', value = Math.round((sOf(g, to) - g.sP) * g.way);
    if (value < 300 || value > 20000) return no('out-of-range', `The width of ${nameOf(el)} must be from 300 to 20000.`);
    tx.patchSettings(el.id, { [key]: value });
  },
  commands: [
    model('cornerwindow.place', 'host:element at?:point layer?:layer label?:text set?:settings', (tx, a, look) => {
      const given = (a.set ?? {}) as Settings, bad = checkSet(spec, given), host = look.store.element(a.host.el)!;
      if (bad) return bad;
      const layer = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const c = nearest(corners(look, host.id, host.story), (a.at as Pt) ?? [0, 0]);
      if (!c) return no('not-for-this-element', 'There is no corner here. Click a straight wall near where it meets another one at an angle.');
      ensureDefaults(tx, { kind: KIND, settings });
      const label = a.label as string ?? typeMark(KIND, settings, base.labelPrefix)(tx, given, elementsOf(look.store).filter(e => e.k === KIND));
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story: host.story, label, ...(a.layer && { layer: a.layer as string }), shape: { base: 'hole', host: c[0].wall.id, also: c[1].wall.id }, set: given });
    }),
  ],
  tools: [{
    id: 'cornerwindow.place', command: 'cornerwindow.place', mode: 'one click', then: 'again',
    steps: [{ key: 'at', ask: 'point', only: { base: ['path'] }, prompt: 'Click a wall near its corner' }],
    calls(k, cursor) {
      const host = k.parts.at?.el, p = k.points.at ?? cursor, { set, layer } = k.settings;
      return host && p ? [{ cmd: 'cornerwindow.place', args: { host, at: p, set, ...(layer && { layer }) } }] : null;
    },
  }],
  onHostMenu: { label: 'Add corner window here', cmd: 'cornerwindow.place', requiresStrip: true },
};
export default spec;
