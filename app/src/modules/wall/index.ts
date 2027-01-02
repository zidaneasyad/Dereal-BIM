/** Wall: a straight or curved path with layers. Joints come from the core; this file turns them into drawing, solids and numbers. */
import '../../abilities/ledges';
import { heightAt, undersideAt } from '../../abilities/underside';
import type { Ask, CompositeRecord, EdgeChange, Face, HoleCut, Joined, JoinedSlice, ModuleSpec, Part, PathShape, Piece, PlanItem, Prism, Quantity, Region, ResolvedElement, Side, SlopePlane, Solid, Strip, StripEnd, StripLayer, ZRange } from '../../contracts';
import { type Track, at, band, loc, locate, meetAt, track } from '../../core/geo/band';
import { combine } from '../../core/geo/combine';
import { boxOf, centroid, clipPieces, clipRegion, region, regionsOf } from '../../core/geo/region';
import { commands } from './commands';
import { tools } from './tools';

const FAR = 1e6;

interface Values {
  readonly refLine: 'outside' | 'centre' | 'inside' | 'core'; readonly flip: boolean; readonly refOffset: number;
  readonly baseOffset: number; readonly height: number; readonly linkTop: boolean; readonly topOffset: number; readonly showLines: boolean; readonly underRoof: boolean;
  readonly endFinish: readonly [StripEnd['finish'], StripEnd['finish']]; readonly joint: readonly [string, string];
}
const values = (el: ResolvedElement) => el.set as unknown as Values;
const axisOf = (el: ResolvedElement): Piece => { const s = el.shape as PathShape; return { a: s.pts[0]!, b: s.pts[1]!, turn: s.turns?.[0] ?? 0 }; };

/** The first skin is the outside: left of the path, or right when flipped. */
function layersOf(el: ResolvedElement, ask: Ask): StripLayer[] {
  const { refLine, flip, refOffset } = values(el), c: CompositeRecord | null = el.type ? ask.composite(el.type) : null;
  const skins = c?.skins.length ? c.skins : [{ mat: 'missing', t: 100, role: 'core' as const }], total = skins.reduce((n, s) => n + s.t, 0);
  const first = skins.findIndex(s => s.role === 'core'), last = skins.findLastIndex(s => s.role === 'core');
  let t = refOffset + (refLine === 'centre' ? total / 2 : refLine === 'inside' ? total : refLine === 'core' ? skins.slice(0, Math.max(0, first)).reduce((n, s) => n + s.t, 0) : 0);
  const layers = skins.map((s, i): StripLayer => {
    const from = t;
    t -= s.t;
    return { t0: flip ? -from : t, t1: flip ? -t : from, mat: s.mat, priority: ask.material(s.mat).priority, core: first < 0 || (i >= first && i <= last) };
  });
  return flip ? layers : layers.reverse();
}

/** Height of the top or bottom along the wall: z = at + rise * s on each stretch. */
interface Stretch { readonly from: number; readonly to: number; readonly at: number; readonly rise: number; /** Under a roof: its real plane, and the highest point the wall reaches. */ readonly roof?: SlopePlane; readonly high?: number }
function edgeOf(change: EdgeChange | undefined, story: number, flat: number, T: Track): Stretch[] {
  if (change && 'slope' in change && !T.arc) {
    const [a, b] = change.slope;
    return [{ from: -FAR, to: FAR, at: story + a, rise: (b - a) / T.L }];
  }
  // A curved wall can't have one sloped plane on top; it takes the highest point.
  if (change && 'slope' in change) return [{ from: -FAR, to: FAR, at: story + Math.max(...change.slope), rise: 0 }];
  if (change && 'steps' in change && change.steps.length) {
    const steps = [...change.steps].sort((a, b) => a.s - b.s), out = steps.map((x, i) => ({ from: x.s, to: steps[i + 1]?.s ?? FAR, at: story + x.z, rise: 0 }));
    return out[0]!.from > 0 ? [{ from: -FAR, to: out[0]!.from, at: flat, rise: 0 }, ...out] : [{ ...out[0]!, from: -FAR }, ...out.slice(1)];
  }
  return [{ from: -FAR, to: FAR, at: flat, rise: 0 }];
}
const zAt = (e: readonly Stretch[], s: number) => { const x = e.find(x => s < x.to) ?? e.at(-1)!; return x.at + x.rise * s; };
const ends = (e: readonly Stretch[], L: number) => e.flatMap(x => [Math.max(0, x.from), Math.min(L, x.to)].filter(s => s >= x.from && s <= x.to).map(s => x.at + x.rise * s));

function edgesOf(el: ResolvedElement, ask: Ask, T: Track): { readonly top: Stretch[]; readonly bottom: Stretch[]; readonly hitRoof: boolean } {
  const { baseOffset, height, linkTop, topOffset, underRoof } = values(el), story = ask.story.level, low = story + baseOffset, bottom = edgeOf(el.edges.bottom, story, low, T);
  const flatTop = linkTop ? Math.max(low + 1, (ask.storyAbove ? ask.storyAbove.level : story + ask.story.height) + topOffset) : low + height;
  const top = edgeOf(el.edges.top, story, flatTop, T);
  if (!underRoof) return { bottom, top, hitRoof: false };
  const r = roofed(el, ask, T, top, Math.max(...ends(bottom, T.L)));
  return { bottom, top: r.top, hitRoof: r.hitRoof };
}
/** The top where a roof is over the wall: one stretch per roof face, so a gable wall rises to a point at the ridge. */
function roofed(el: ResolvedElement, ask: Ask, T: Track, top: readonly Stretch[], low: number): { readonly top: Stretch[]; readonly hitRoof: boolean } {
  const layers = layersOf(el, ask), t0 = layers[0]!.t0, t1 = layers.at(-1)!.t1, t = (t0 + t1) / 2, sides = [t0 + 0.1, t1 - 0.1];
  const roofs = ask.around(boxOf([t0, t1].map(x => ({ a: at(T, 0, x), b: at(T, T.L, x), turn: axisOf(el).turn }))), 'underside').map(r => r.value), marks = [0, T.L, ...top.map(e => e.from)];
  for (const p of roofs.flat().flatMap(u => u.region.flat())) for (const q of meetAt(T, t, track(p), 0)) { locate(T, q[0], q[1]); marks.push(loc.s); }
  const s = marks.filter(m => m >= 0 && m <= T.L).sort((a, b) => a - b).filter((m, i, l) => !i || m - l[i - 1]! > 0.01), out: Stretch[] = [];
  let hitRoof = false;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!, b = s[i]!, m = (a + b) / 2, from = i === 1 ? -FAR : a, to = i === s.length - 1 ? FAR : b;
    const over = roofs.flatMap(r => { const u = undersideAt(r, at(T, m, t)); return u && u.z > low + 1 ? [{ r, ...u }] : []; }).sort((x, y) => x.z - y.z)[0];
    if (!over) { out.push({ ...top.find(e => m < e.to)!, from, to }); continue; }
    hitRoof = true;
    const z0 = heightAt(over.plane, at(T, a, t)), z1 = heightAt(over.plane, at(T, b, t)), spots = [a + 0.1, m, b - 0.1].flatMap(x => sides.map(y => at(T, x, y)));
    // Right under a ridge the other half of the wall would stick out above the roof: there it stays level across, below both faces.
    const out1 = Math.max(0, ...spots.map(p => heightAt(over.plane, p) - (undersideAt(over.r, p)?.z ?? Infinity))), rise = (z1 - z0) / (b - a);
    if (out1 > 1) {
      const drop = Math.max(...[a + 0.1, m, b - 0.1].flatMap(x => sides.map(y => z0 + rise * (x - a) - (undersideAt(over.r, at(T, x, y))?.z ?? Infinity))));
      out.push({ from, to, at: z0 - rise * a - Math.max(0, drop), rise });
    } else out.push({ from, to, at: z0 - rise * a, rise, roof: over.plane, high: Math.max(...spots.map(p => heightAt(over.plane, p)), z0, z1) });
  }
  return { top: out, hitRoof };
}

/** What stands above one stretch of the wall, between s and s: full height, or what holes, steps and slopes leave of it. */
interface Block { readonly from: number; readonly to: number; readonly z: ZRange; readonly top?: Stretch; readonly bottom?: Stretch; readonly roof?: SlopePlane }
function blocks(z: ZRange, top: readonly Stretch[], bottom: readonly Stretch[], holes: readonly HoleCut[]): Block[] {
  const cuts = holes.filter(h => h.z[0] < z[1] && h.z[1] > z[0]), marks = new Set([-FAR, FAR, ...cuts.flatMap(h => h.s!)]);
  for (const e of [...top, ...bottom]) {
    marks.add(e.from).add(e.to);
    if (e.rise) for (const h of [...z, ...cuts.flatMap(c => c.z)]) { const s = (h - e.at) / e.rise; if (s > e.from && s < e.to) marks.add(s); }
  }
  const s = [...marks].sort((a, b) => a - b), out: Block[] = [];
  for (let i = 1; i < s.length; i++) {
    const from = s[i - 1]!, to = s[i]!, m = (from + to) / 2;
    if (to - from < 0.01) continue;
    const up = top.find(e => m < e.to)!, down = bottom.find(e => m < e.to)!, hi = Math.min(z[1], up.high ?? up.at + up.rise * m), lo = Math.max(z[0], down.at + down.rise * m);
    const slopesUp = up.rise !== 0 && !up.roof && hi < z[1], slopesDown = down.rise !== 0 && lo > z[0];
    let floor = lo;
    const add = (a: number, b: number) => {
      if (b - a < 0.05) return;
      const t = slopesUp && b === hi ? up : undefined, u = slopesDown && a === lo ? down : undefined;
      const zs = (e: Stretch) => [e.at + e.rise * Math.max(from, -FAR), e.at + e.rise * Math.min(to, FAR)];
      out.push({ from, to, z: [u ? Math.max(z[0], Math.min(...zs(u))) : a, t ? Math.min(z[1], Math.max(...zs(t))) : b], ...(t && { top: t }), ...(up.roof && { roof: up.roof }), ...(u && { bottom: u }) });
    };
    for (const h of cuts.filter(h => h.s![0] < m && h.s![1] > m).sort((a, b) => a.z[0] - b.z[0])) { if (h.z[0] > floor) add(floor, Math.min(hi, h.z[0])); floor = Math.max(floor, h.z[1]); }
    if (floor < hi) add(floor, hi);
  }
  return out;
}
const plane = (e: Stretch, T: Track): SlopePlane => ({ at: at(T, 0, 0), z: e.at, rise: [T.dx * e.rise, T.dy * e.rise] });
const planeAt = (p: SlopePlane, q: readonly [number, number]) => p.z + (q[0] - p.at[0]) * p.rise[0] + (q[1] - p.at[1]) * p.rise[1];

/** What is left of a block under a sloping roof: level where the roof is higher, sloped where it cuts through, nothing where it is lower. */
function underRoof(r: Region, p: SlopePlane, [lo, hi]: ZRange): { readonly r: Region; readonly up?: SlopePlane }[] {
  const zs = r[0]!.map(q => heightAt(p, q.a)), low = Math.min(...zs), high = Math.max(...zs), g = Math.hypot(...p.rise);
  if (low >= hi - 0.05) return [{ r }];
  if (high <= lo + 0.05) return [];
  /** Without the ground where the roof is above z (side 1) or below it (side -1). */
  const less = (all: readonly Region[], z: number, side: 1 | -1) => {
    if (side > 0 ? high <= z + 0.05 : low >= z - 0.05) return all;
    const ux = p.rise[0] / g, uy = p.rise[1] / g, k = (z - p.z) / g, c = r[0]![0]!.a, s = (c[0] - p.at[0]) * -uy + (c[1] - p.at[1]) * ux;
    const spot = (n: number, t: number): [number, number] => [p.at[0] + ux * n - uy * (s + t), p.at[1] + uy * n + ux * (s + t)], far = 1e5 * side;
    const q = [spot(k, -1e5), spot(k + far, -1e5), spot(k + far, 1e5), spot(k, 1e5)], l = q.map((a, i) => ({ a, b: q[(i + 1) % 4]!, turn: 0 }));
    return all.flatMap(x => combine(x, [side > 0 ? l : [...l].reverse().map(band.reverse)], 'cut'));
  };
  const over = less([r], lo, -1);
  return [...less(over, hi, 1).map(r => ({ r, up: p })), ...(high > hi + 0.05 ? less(over, hi, -1).map(r => ({ r })) : [])];
}

const holesIn = (ask: Ask): HoleCut[] => ask.holes().filter(h => h.fits && h.s);
const isOn = (p: Piece, T: Track, t: number): boolean => { const m = band.at(p, band.length(p) / 2, 0); locate(T, m[0], m[1]); return Math.abs(loc.t - t) < 0.1; };

/** The two outer faces by name. The outside is on the left unless flipped. */
function facesOf(strip: Strip, flip: boolean): readonly { readonly part: string; readonly core: string; readonly t: number; readonly tc: number; readonly open: Side }[] {
  const L = strip.layers, c0 = L.findIndex(l => l.core), c1 = L.findLastIndex(l => l.core);
  const right = { t: L[0]!.t0, tc: L[c0]!.t0, open: 'right' as const }, left = { t: L.at(-1)!.t1, tc: L[c1]!.t1, open: 'left' as const };
  return [{ part: 'face.out', core: 'core.out', ...(flip ? right : left) }, { part: 'face.in', core: 'core.in', ...(flip ? left : right) }];
}
const sliceAt = (j: Joined, z: number): JoinedSlice | undefined => j.slices.find(s => s.z[0] <= z && s.z[1] > z);

const wall: ModuleSpec = {
  kind: 'wall', name: 'Wall', version: 1, api: 1, base: 'path', shapeRule: { segments: 'one', curved: true },
  idPrefix: 'w', labelPrefix: 'WL', defaultLayer: 'l-dinding', joins: true,
  typeFrom: { library: 'composite', first: 'c-ringan-100' },
  cuts: true, offers: ['axis', 'hosting', 'footprint', 'faces', 'volume', 'ledges'], faced: true,
  picture: {
    views: ['section'],
    dims: [
      { key: 'height', view: 'section', axis: 'y', side: 'right' },
      { key: 'thickness', view: 'section', axis: 'x', side: 'bottom', readOnly: true },
    ],
    hotspots: [
      { id: 'ref', view: 'section', key: 'refLine', kind: 'ref', choices: ['outside', 'core', 'centre', 'inside'], tip: 'Click reference line (right-click: move only the line)' },
      { id: 'layer', view: 'section', key: 'type', kind: 'layer', tip: 'Edit composite' },
    ],
  },
  settings: [
    { key: 'refLine', type: 'choice', initial: 'outside', choices: ['outside', 'centre', 'inside', 'core'], group: 'position' },
    { key: 'flip', type: 'yes-no', initial: false, group: 'position' },
    { key: 'refOffset', type: 'mm', initial: 0, min: -5000, max: 5000, group: 'position' },
    { key: 'baseOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
    { key: 'linkTop', type: 'yes-no', initial: false, group: 'position' },
    { key: 'topOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
    { key: 'height', type: 'mm', initial: 3500, min: 1, max: 30000, group: 'shape', rises: true },
    { key: 'underRoof', type: 'yes-no', initial: false, group: 'position' },
    { key: 'role', type: 'choice', initial: 'interior', choices: ['exterior', 'interior', 'partition'], group: 'info' },
    { key: 'endFinish', type: 'choice', initial: 'wrap', choices: ['wrap', 'flush', 'bare'], per: 'end', group: 'build-up' },
    { key: 'joint', type: 'text', initial: 'auto', per: 'end', group: 'build-up', quiet: true },
    { key: 'showLines', type: 'yes-no', initial: true, group: 'look' },
  ],

  place(el, ask) {
    const { flip, endFinish, joint } = values(el), axis = axisOf(el), T = track(axis), layers = layersOf(el, ask), { top, bottom } = edgesOf(el, ask, T);
    const t0 = layers[0]!.t0, t1 = layers.at(-1)!.t1, z: ZRange = [Math.min(...ends(bottom, T.L)), Math.max(...ends(top, T.L), ...top.map(e => e.high ?? -FAR))];
    if (z[1] - z[0] < 1) throw new Error('its top is not above its bottom');
    const end = (i: 0 | 1): StripEnd => ({ finish: endFinish[i], ...(joint[i] === 'apart' ? { apart: true } : joint[i] !== 'auto' && { through: joint[i] }) });
    const side = (t: number): Piece => ({ a: at(T, 0, t), b: at(T, T.L, t), turn: axis.turn }), right = side(t0), left = band.reverse(side(t1));
    const outline: Region = [[right, { a: right.b, b: left.a, turn: 0 }, left, { a: left.b, b: right.a, turn: 0 }]];
    return {
      box: boxOf(outline[0]!), z,
      strip: { id: el.id, axis, layers, z, ends: [end(0), end(1)], wrapFrom: flip ? 'right' : 'left' },
      offers: { axis: { pieces: [axis], z: [zAt(bottom, 0), zAt(bottom, T.L)] }, hosting: { axis: [axis], across: [t0, t1], z }, footprint: { region: outline, z: z[0] },
        // Along its middle. One that ends under a roof or in steps has no top to stand on.
        ledges: top.length === 1 && !top[0]!.roof ? [{ part: 'top', pieces: [{ a: at(T, 0, (t0 + t1) / 2), b: at(T, T.L, (t0 + t1) / 2), turn: axis.turn }], z: [zAt(top, 0), zAt(top, T.L)], half: (t1 - t0) / 2 }] : [] },
    };
  },

  build(el, placed, joined, ask) {
    const strip = placed.strip!, axis = strip.axis, T = track(axis), { top, bottom, hitRoof } = edgesOf(el, ask, T), holes = holesIn(ask), slices = joined?.slices ?? [];
    const solids: Solid[] = [], volumes = new Map<string, number>(), sides = facesOf(strip, values(el).flip), area = [0, 0], reach = sides.map(() => [Infinity, -Infinity]);
    for (const slice of slices) {
      const all = blocks(slice.z, top, bottom, holes), whole = all.length === 1 && all[0]!.from === -FAR && all[0]!.to === FAR;
      for (const skin of slice.skins) for (const b of all) for (const own of whole ? [skin.region] : clipRegion(skin.region, T, b.from, b.to, 'inside').regions) for (const { r, up } of b.roof ? underRoof(own, b.roof, b.z) : [{ r: own, up: b.top && plane(b.top, T) }]) {
        const down = b.bottom && plane(b.bottom, T), prism: Prism = { region: r, z: b.z, mat: skin.mat, ...(up && { top: up }), ...(down && { bottom: down }) };
        const c = up || down ? centroid(r) : null, h = (up ? planeAt(up, c!) : b.z[1]) - (down ? planeAt(down, c!) : b.z[0]);
        solids.push({ solid: 'prism', ...prism });
        volumes.set(skin.mat, (volumes.get(skin.mat) ?? 0) + region.area(r) * h);
      }
      sides.forEach(({ t }, i) => {
        const lines = slice.lines.filter(l => l.open && isOn(l.piece, T, t)).map(l => l.piece);
        for (const p of lines) for (const q of [p.a, p.b]) { locate(T, q[0], q[1]); reach[i]![0] = Math.min(reach[i]![0]!, loc.s); reach[i]![1] = Math.max(reach[i]![1]!, loc.s); }
        for (const b of all) for (const p of whole ? lines : clipPieces(lines, T, b.from, b.to, 'inside')) {
          const m = band.at(p, band.length(p) / 2, 0);
          locate(T, m[0], m[1]);
          area[i]! += band.length(p) * ((b.roof ? Math.min(b.z[1], Math.max(b.z[0], heightAt(b.roof, m))) : b.top ? b.top.at + b.top.rise * loc.s : b.z[1]) - (b.bottom ? b.bottom.at + b.bottom.rise * loc.s : b.z[0]));
        }
      });
    }

    const faces = sides.flatMap(({ part, t, open }, i): Face[] => {
      // From corner to corner after joining. A curve is measured between its own ends.
      const free = reach[i]![0]! < reach[i]![1]! && !T.arc, s0 = free ? reach[i]![0]! : 0, s1 = free ? reach[i]![1]! : T.L;
      if (T.arc && !band.parallel(axis, t)) return [];
      const line: Piece = { a: at(T, s0, t), b: at(T, s1, t), turn: axis.turn }, k = T.arc ? (T.R - T.sg * t) / T.R : 1;
      const gaps = holes.map(h => ({ s: [(h.s![0] - s0) * k, (h.s![1] - s0) * k] as const, z: h.z }));
      return [{ part, line, z: placed.z, open, ...(gaps.length && { gaps }) }];
    });
    const middle = at(T, T.L / 2, 0), parts: Part[] = [{ name: 'ref', at: axis }, ...faces.map(f => ({ name: f.part, at: f.line }))];
    for (const s of sides) { const line = band.parallel(axis, s.tc); if (line) parts.push({ name: s.core, at: line }); }
    parts.push({ name: 'top', at: axis }, { name: 'bottom', at: axis }, { name: 'end.start', at: axis.a }, { name: 'end.end', at: axis.b }, { name: 'middle', at: middle });

    const quantities: Quantity[] = [{ key: 'length', unit: 'mm', value: T.L }, ...sides.map((s, i): Quantity => ({ key: s.part.replace('face', 'area'), unit: 'm2', value: area[i]! / 1e6 }))];
    for (const [mat, v] of volumes) quantities.push({ key: 'volume', unit: 'm3', value: v / 1e9, mat });
    return {
      offers: { faces, volume: solids }, parts, quantities,
      handles: [{ name: 'end.start', at: axis.a, kind: 'end' }, { name: 'end.end', at: axis.b, kind: 'end' }, { name: 'middle', at: middle, kind: 'middle' }],
      issues: [
        ...(el.type && ask.composite(el.type) ? [] : [{ code: 'type-missing' as const, level: 'warning' as const, els: [el.id], say: `The composite of ${el.id} is missing, so it is drawn as one layer of 100.` }]),
        ...(values(el).underRoof && !hitRoof ? [{ code: 'no-roof' as const, level: 'warning' as const, els: [el.id], say: 'There is no roof over this wall.' }] : []),
      ],
    };
  },

  plan(el, placed, joined, cut, ask) {
    if (!joined) return [];
    const strip = placed.strip!, T = track(strip.axis), { showLines, flip } = values(el), out: PlanItem[] = [], sides = facesOf(strip, flip);
    const partOf = (p: Piece) => sides.find(s => isOn(p, T, s.t))?.part;
    const line = (pieces: readonly Piece[], pen: 'cut' | 'edge' | 'skin' | 'above', when?: 'fine' | 'merged') => {
      const by = new Map<string | undefined, Piece[]>();
      for (const p of pieces) { const k = partOf(p), l = by.get(k); if (l) l.push(p); else by.set(k, [p]); }
      for (const [part, ps] of by) out.push({ t: 'line', pieces: ps, pen, ...(when && { when }), ...(part && { part }) });
    };
    const main = strip.layers.find(l => l.core)!.mat;
    const wholeOf = (s: JoinedSlice): Region[] => {
      const whole = (s as JoinedSlice & { readonly whole?: Region }).whole;
      return whole ? regionsOf(whole) : s.skins.map(k => k.region);
    };

    // Top view (roof plan) shows walls below quietly without cut fill.
    if (cut.mode === 'top') {
      const s = joined.slices.at(-1);
      if (!s) return [];
      return [{ t: 'line', pieces: s.lines.filter(l => l.open).map(l => l.piece), pen: 'below' }];
    }
    // Not cut: only the outline, seen from above or dashed when it hangs over the cut.
    if (placed.z[1] <= cut.z || placed.z[0] > cut.z) {
      const low = placed.z[1] <= cut.z, s = low ? joined.slices.at(-1) : joined.slices[0];
      if (!s || (!low && !showLines)) return [];
      if (low && cut.mode !== 'down') for (const r of wholeOf(s)) out.push({ t: 'fill', region: r, fill: 'white', mat: main });
      line(s.lines.filter(l => l.open).map(l => l.piece), low ? 'edge' : 'above');
      return out;
    }

    const s = sliceAt(joined, cut.z);
    if (!s) return [];
    const edges = edgesOf(el, ask, T), bottom = edges.bottom, top = edges.top.map(({ roof: _, high: __, ...e }) => e), holes = holesIn(ask).filter(h => h.z[0] <= cut.z && h.z[1] > cut.z);
    // Under a lowered top the cut misses the wall, just as in an opening.
    const gaps: { readonly s: readonly [number, number]; readonly sill: boolean }[] = holes.map(h => ({ s: h.s!, sill: h.z[0] > placed.z[0] + 1 }));
    if (top.length > 1 || bottom.length > 1 || top[0]!.rise || bottom[0]!.rise) {
      const solid = blocks([cut.z, cut.z + 0.1], top, bottom, []), free: [number, number][] = [];
      let from = -FAR;
      for (const b of solid) { if (b.from > from + 0.01) free.push([from, b.from]); from = b.to; }
      if (from < FAR) free.push([from, FAR]);
      for (const f of free) gaps.push({ s: f, sill: true });
    }
    // The stretches that are left between the gaps: each is cut out once, so many doors stay quick.
    const left: [number, number][] = [];
    let end = -FAR;
    for (const { s: [a, b] } of [...gaps].sort((x, y) => x.s[0] - y.s[0])) { if (a > end) left.push([end, a]); end = Math.max(end, b); }
    if (end < FAR) left.push([end, FAR]);
    const clip = (r: Region) => {
      const all = gaps.length ? left.map(([a, b]) => clipRegion(r, T, a, b, 'inside')) : [{ regions: [r], ends: [] as Piece[] }];
      return { regions: all.flatMap(n => n.regions), ends: all.flatMap(n => n.ends) };
    };
    const pieces = (kind: string, open: boolean) => { const all = s.lines.filter(l => l.kind === kind && l.open === open).map(l => l.piece); return gaps.length ? left.flatMap(([a, b]) => clipPieces(all, T, a, b, 'inside')) : all; };

    for (const w of wholeOf(s)) {
      const c = clip(w);
      for (const r of c.regions) out.push({ t: 'fill', region: r, fill: 'cut', mat: main, run: strip.axis, when: 'merged' });
      line(c.ends, 'cut', 'merged');
    }
    for (const skin of s.skins) {
      const c = clip(skin.region), core = strip.layers[skin.layer]!.core;
      for (const r of c.regions) out.push({ t: 'fill', region: r, fill: 'cut', mat: skin.mat, run: strip.axis, ...(!core && { bare: true as const }), when: 'fine' });
      line(c.ends, core ? 'cut' : 'edge', 'fine');
    }
    line(pieces('core', true), 'cut');
    line(pieces('core', false), 'cut', 'fine');
    line(pieces('face', true), 'edge', 'fine');
    line(pieces('face', true), 'cut', 'merged');
    line(pieces('skin', false), 'skin', 'fine');
    // The wall that goes on below a window.
    if (showLines) for (const g of gaps) if (g.sill) line(clipPieces(s.lines.filter(l => l.open).map(l => l.piece), T, g.s[0], g.s[1], 'inside'), 'edge');
    return out;
  },

  commands, tools,
  contextMenu: [
    { label: 'Swap outside and inside', cmd: 'wall.reverse' },
    { label: 'Under roof', cmd: 'wall.underRoof', icon: 'underroof', toggle: 'underRoof' },
    { label: 'Split here', split: true },
  ],
};
export default wall;
