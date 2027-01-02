/**
 * Shell: a vault along a line, a dome around a point, or a surface between two lines.
 * All three are one grid of points over a surface; only surfaceOf knows which. The surface is the inside face, the thickness grows outward.
 */
import { heightAt, isUnderUnderside } from '../../abilities/underside';
import type { Underside } from '../../abilities/underside';
import type { ArgValue, Ask, CommandCall, CompositeRecord, ElementRecord, Handle, Id, Json, LayerRecord, Mesh, Mm, ModelView, ModuleSpec, PathShape, Piece, Placed, PlanItem, Pt, Quantity, ResolvedElement, Solid, StoryRecord, ToolInput, ToolStep, Tx } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { elementsOf, gap, no, piecesOf, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { cutMesh } from '../../core/geo/mesh';
import type { P3 } from '../../core/hidden';
import { boxOf, regionsOf } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'shell', FIRST = 'c-shell-80';
const num = (el: ResolvedElement, key: string) => el.set[key] as number;
type Open = readonly [u0: number, v0: number, u1: number, v1: number];
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The line across, from -half to half, as a place and a height for s from -1 to 1. */
function across(profile: unknown, h: Mm, r: Mm): (s: number) => Pt {
  if (profile === 'parabola') return (s) => [h * s, r * (1 - s * s)];
  if (profile === 'pointed') {
    if (r < h) return (s) => [h * s, r * (1 - Math.abs(s) ** 1.6)];
    const R = (h * h + r * r) / (2 * h), end = Math.acos((R - h) / R);
    return (s) => { const a = (1 - Math.abs(s)) * end; return [Math.sign(s) * (h - R + R * Math.cos(a)), R * Math.sin(a)]; };
  }
  // Higher than half its width, a part of a circle no longer fits: then half an ellipse.
  if (r > h) return (s) => [h * Math.sin(s * Math.PI / 2), r * Math.cos(s * Math.PI / 2)];
  const R = (h * h + r * r) / (2 * r), a = Math.asin(Math.min(1, h / R));
  return (s) => [R * Math.sin(a * s), R * Math.cos(a * s) - (R - r)];
}
interface Surface { readonly at: (u: number, v: number) => P3; readonly nu: number; readonly nv: number; /** Round and round: the last column is the first. */ readonly round: boolean; /** Its rows begin in one point. */ readonly tip: boolean; /** Sides that are not flat are cut in two. */ readonly warped: boolean }
function surfaceOf(el: ResolvedElement, level: Mm): Surface {
  const s = el.shape as PathShape, a = s.pts[0]!, b = s.pts.at(-1)!, z = level + num(el, 'baseOffset'), rise = num(el, 'rise'), L = gap(a, b) || 1, d: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  if (el.set.form === 'dome') {
    const curve = across(el.set.profile, L, rise), sweep = num(el, 'sweep') * Math.PI / 180;
    return { at: (u, v) => { const [x, h] = curve(v), c = Math.cos(u * sweep), n = Math.sin(u * sweep); return [a[0] + x * (d[0] * c - d[1] * n), a[1] + x * (d[0] * n + d[1] * c), z + h]; }, nu: Math.max(3, Math.ceil(num(el, 'sweep') / 10)), nv: 10, round: num(el, 'sweep') >= 360, tip: true, warped: false };
  }
  if (el.set.form === 'ruled' && s.pts.length > 3) {
    const line = piecesOf(s, false), one = line[0]!, two = band.reverse(line[2]!), l1 = band.length(one), l2 = band.length(two), h = [0, 1, 2, 3].map((i) => z + (s.heights?.[i] ?? 0)), curved = !!(one.turn || two.turn);
    return { at: (u, v) => { const p = band.at(one, l1 * u, 0), q = band.at(two, l2 * u, 0), zp = lerp(h[0]!, h[1]!, u), zq = lerp(h[3]!, h[2]!, u); return [lerp(p[0], q[0], v), lerp(p[1], q[1], v), lerp(zp, zq, v)]; }, nu: curved ? 20 : 12, nv: 12, round: false, tip: false, warped: true };
  }
  const curve = across(el.set.profile, num(el, 'width') / 2, rise);
  return { at: (u, v) => { const [x, h] = curve(v * 2 - 1); return [a[0] + d[0] * L * u - d[1] * x, a[1] + d[1] * L * u + d[0] * x, z + h]; }, nu: 1, nv: 24, round: false, tip: false, warped: false };
}
interface Grid {
  readonly s: Surface; readonly us: readonly number[]; readonly vs: readonly number[];
  readonly keep: (i: number, j: number) => boolean;
  /** Inside face, and which way is out. */
  readonly p: readonly (readonly P3[])[]; readonly n: readonly (readonly P3[])[];
}
function gridOf(s: Surface, open: readonly Open[]): Grid {
  const marks = (n: number, own: readonly number[]) => [...own, ...Array.from({ length: n + 1 }, (_, i) => i / n).filter((x) => x === 0 || x === 1 || own.every((o) => Math.abs(o - x) > 0.2 / n))].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1]! > 1e-6);
  const us = marks(s.nu, open.flatMap((o) => [o[0], o[2]])), vs = marks(s.nv, open.flatMap((o) => [o[1], o[3]]));
  const keep = (i: number, j: number) => { const u = (us[i]! + us[i + 1]!) / 2, v = (vs[j]! + vs[j + 1]!) / 2; return !open.some((o) => u > o[0] && u < o[2] && v > o[1] && v < o[3]); };
  const normal = (u: number, v: number): P3 => {
    const e = 1e-4, a = s.at(u + e, v), b = s.at(u - e, v), c = s.at(u, clamp(v + e)), d = s.at(u, clamp(v - e)), p = [0, 1, 2].map((k) => a[k]! - b[k]!), q = [0, 1, 2].map((k) => c[k]! - d[k]!);
    const n = [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!], l = Math.hypot(...n);
    return s.tip && v < 1e-3 || l < 1e-9 ? [0, 0, 1] : [n[0]! / l, n[1]! / l, n[2]! / l];
  };
  const p = us.map((u) => vs.map((v) => s.at(u, v))), raw = us.map((u) => vs.map((v) => normal(u, v)));
  const up = raw.flat().reduce((t, n, i) => t + (s.tip && i % vs.length === 0 ? 0 : n[2]), 0) < 0 ? -1 : 1;
  return { s, us, vs, keep, p, n: raw.map((row) => row.map((n, j): P3 => (s.tip && !j ? n : [n[0] * up, n[1] * up, n[2] * up]))) };
}
const out = (g: Grid, i: number, j: number, t: Mm): P3 => { const a = g.p[i]![j]!, n = g.n[i]![j]!; return [a[0] + n[0] * t, a[1] + n[1] * t, a[2] + n[2] * t]; };

/** One layer, from t0 to t1 outward: a closed body. Points that fall together are one. */
function layer(g: Grid, t0: Mm, t1: Mm, mat: Id): Solid {
  const at: number[] = [], known = new Map<string, number>(), faces: number[][] = [], I = g.us.length - 1, J = g.vs.length - 1;
  const point = (q: P3) => { const key = q.map((x) => Math.round(x * 20)).join(), old = known.get(key); if (old !== undefined) return old; known.set(key, at.length / 3); at.push(...q); return at.length / 3 - 1; };
  const face = (...q: P3[]) => { const f = q.map(point).filter((x, i, all) => x !== all[(i + 1) % all.length]); if (new Set(f).size < 3) return; if (f.length === 4 && g.s.warped) faces.push([f[0]!, f[1]!, f[2]!], [f[0]!, f[2]!, f[3]!]); else faces.push(f); };
  // Seen from outside the grid may run either way round.
  const a = g.p[0]![J]!, b = g.p[1]![J]!, c = g.p[0]![J - 1]!, n = g.n[0]![J]!, turn = ((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) * n[0] + ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) * n[1] + ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * n[2] > 0;
  const quad = (...q: [P3, P3, P3, P3]) => (turn ? face(q[3], q[2], q[1], q[0]) : face(...q));
  const there = (i: number, j: number) => { const k = g.s.round ? (i + I) % I : i; return k >= 0 && k < I && j >= 0 && j < J && g.keep(k, j); };
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
    if (!g.keep(i, j)) continue;
    const k = g.s.round && i === I - 1 ? 0 : i + 1, lo = (x: number, y: number) => out(g, x, y, t0), hi = (x: number, y: number) => out(g, x, y, t1);
    quad(hi(i, j), hi(k, j), hi(k, j + 1), hi(i, j + 1));
    quad(lo(i, j), lo(i, j + 1), lo(k, j + 1), lo(k, j));
    if (!there(i, j - 1)) quad(lo(i, j), lo(k, j), hi(k, j), hi(i, j));
    if (!there(i, j + 1)) quad(hi(i, j + 1), hi(k, j + 1), lo(k, j + 1), lo(i, j + 1));
    if (!there(i - 1, j)) quad(lo(i, j + 1), lo(i, j), hi(i, j), hi(i, j + 1));
    if (!there(i + 1, j)) quad(lo(k, j), lo(k, j + 1), hi(k, j + 1), hi(k, j));
  }
  return { solid: 'mesh', mat, at, faces, smooth: true, built: true } as Solid & Mesh;
}
/** The edges of the kept cells in plan: its outline and its openings. */
function outline(g: Grid): Piece[] {
  const I = g.us.length - 1, J = g.vs.length - 1, lines: Piece[] = [], flat = (i: number, j: number): Pt => [g.p[i]![j]![0], g.p[i]![j]![1]];
  const there = (i: number, j: number) => { const k = g.s.round ? (i + I) % I : i; return k >= 0 && k < I && j >= 0 && j < J && g.keep(k, j); }, add = (a: Pt, b: Pt) => { if (gap(a, b) > 0.5) lines.push({ a, b, turn: 0 }); };
  for (let i = 0; i <= I; i++) for (let j = 0; j <= J; j++) {
    if (i < I && there(i, j) !== there(i, j - 1)) add(flat(i, j), flat(i + 1, j));
    if (j < J && there(i, j) !== there(i - 1, j) && !(g.s.round && i === I)) add(flat(i, j), flat(i, j + 1));
  }
  return lines;
}
/** What walls under it end against: the inside face, flat piece by flat piece. */
function under(g: Grid): Underside {
  const all: { region: Piece[][]; plane: { at: Pt; z: Mm; rise: Pt } }[] = [];
  for (let i = 0; i + 1 < g.us.length; i++) for (let j = 0; j + 1 < g.vs.length; j++) {
    if (!g.keep(i, j)) continue;
    const q = [g.p[i]![j]!, g.p[i + 1]![j]!, g.p[i + 1]![j + 1]!, g.p[i]![j + 1]!];
    for (const [a, b, c, ...more] of g.s.warped || (g.s.tip && !j) ? [[q[0]!, q[1]!, q[2]!], [q[0]!, q[2]!, q[3]!]] : [q]) {
      const d = (b![0] - a![0]) * (c![1] - a![1]) - (b![1] - a![1]) * (c![0] - a![0]);
      if (Math.abs(d) < 100) continue;
      const x = ((b![2] - a![2]) * (c![1] - a![1]) - (c![2] - a![2]) * (b![1] - a![1])) / d, y = ((c![2] - a![2]) * (b![0] - a![0]) - (b![2] - a![2]) * (c![0] - a![0])) / d;
      all.push({ region: [piecesOf({ pts: [a!, b!, c!, ...more].map((p): Pt => [p[0], p[1]]) }, true)], plane: { at: [a![0], a![1]], z: a![2], rise: [x, y] } });
    }
  }
  return all;
}
/** Place on the surface over a point in plan. */
function find(s: Surface, p: Pt): { readonly u: number; readonly v: number; readonly off: Mm } {
  let u = 0.5, v = 0.5, off = Infinity;
  for (let step = 1, pass = 0; pass < 9; pass++, step /= 4) {
    const cu = u, cv = v, n = pass ? 5 : 24;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = clamp(cu + i / n * step / 2), y = clamp(cv + j / n * step / 2), q = s.at(x, y), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < off) { off = d; u = x; v = y; }
    }
  }
  return { u, v, off };
}
const openOf = (set: { readonly [k: string]: Json }): readonly Open[] => Object.values((set.openings ?? {}) as unknown as Record<string, Open>);
interface Skin { readonly mat: Id; readonly t: Mm }
/** From the inside out. */
function skins(el: ResolvedElement, c: CompositeRecord | null): readonly Skin[] {
  const t = num(el, 'thickness');
  return t || !c ? [{ mat: c?.skins.find((s) => s.role === 'core')?.mat ?? 'm-beton', t: t || 80 }] : [...c.skins].reverse();
}
type Solved = Placed & { readonly g: Grid; readonly skins: readonly Skin[] };
const shellOf = (tx: Tx, id: Id) => { const el = tx.element(id); return el?.k === KIND ? el : null; };
const levelOf = (el: ElementRecord, look: ModelView) => (look.store.get(el.story) as StoryRecord).level;
const resolved = (tx: Tx, el: ElementRecord, look: ModelView) => ({ ...el, set: Object.fromEntries(look.modules.get(KIND)!.settings.map((d) => [d.key, valueOf(tx, el, d)])) }) as unknown as ResolvedElement;
const closing = (i: string): CommandCall => ({ cmd: 'shell.close', args: { opening: i } });

const spec: ModuleSpec = {
  kind: KIND, name: 'Shell', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true, heights: true }, idPrefix: 'sh', labelPrefix: 'SH', defaultLayer: 'l-atap',
  typeFrom: { library: 'composite', first: FIRST }, cuts: true, offers: ['volume', 'underside'],
  settings: [
    { key: 'baseOffset', type: 'mm', initial: 3000, min: -30000, max: 60000, group: 'position', rises: true },
    { key: 'form', type: 'choice', choices: ['vault', 'dome', 'ruled'], initial: 'vault', group: 'shape', quiet: true },
    { key: 'profile', type: 'choice', choices: ['round', 'parabola', 'pointed'], initial: 'round', group: 'shape' },
    { key: 'width', type: 'mm', initial: 6000, min: 200, max: 100000, group: 'shape' },
    { key: 'rise', type: 'mm', initial: 2000, min: 50, max: 60000, group: 'shape' },
    { key: 'sweep', type: 'deg', initial: 360, min: 10, max: 360, group: 'shape' },
    { key: 'thickness', type: 'mm', initial: 0, min: 0, max: 3000, zero: 'as composite', group: 'build-up' },
    { key: 'openings', type: 'object', initial: {}, group: 'shape', quiet: true },
  ],
  hides: (set) => (set.form === 'ruled' ? ['profile', 'width', 'rise', 'sweep'] : set.form === 'dome' ? ['width'] : ['sweep']),
  place(el, ask) {
    const s = surfaceOf(el, ask.story.level), g = gridOf(s, openOf(el.set)), all = skins(el, el.type ? ask.composite(el.type) : null), t = all.reduce((n, x) => n + x.t, 0);
    const pts = g.p.flatMap((row, i) => row.flatMap((q, j) => [q, out(g, i, j, t)])), zs = pts.map((q) => q[2]), line = outline(g);
    const wide = boxOf(pts.map((q): Piece => ({ a: [q[0], q[1]], b: [q[0], q[1]], turn: 0 })));
    return { box: wide, z: [Math.min(...zs), Math.max(...zs)], refZ: ask.story.level + num(el, 'baseOffset'), drawnBy: line, offers: { underside: under(g) }, g, skins: all } as Solved;
  },
  build(el, placed) {
    const { g, skins: all } = placed as Solved, shape = el.shape as PathShape, form = el.set.form, n = shape.pts.length - 1, z0 = placed.refZ!;
    let t = 0;
    const volume = all.map((k) => layer(g, t, t += k.t, k.mat));
    let area = 0;
    for (let i = 0; i + 1 < g.us.length; i++) for (let j = 0; j + 1 < g.vs.length; j++) if (g.keep(i, j)) {
      const a = g.p[i]![j]!, c = g.p[i + 1]![j + 1]!, b = g.p[i + 1]![j]!, d = g.p[i]![j + 1]!, p = [0, 1, 2].map((k) => c[k]! - a[k]!), q = [0, 1, 2].map((k) => d[k]! - b[k]!);
      area += Math.hypot(p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!) / 2;
    }
    const spot = (name: string, u: number, v: number, kind: Handle['kind'], what: string, more: object = {}): Handle => { const q = g.s.at(u, v); return { name, at: [q[0], q[1]], z: q[2], kind, acts: [{ name: what, icon: 'along', part: name }], ...more }; };
    const handles: Handle[] = [
      ...shape.pts.map((at, k): Handle => (!k || k === n ? { name: k ? 'end.end' : 'end.start', at, kind: 'end', z: z0 + (form === 'ruled' ? shape.heights?.[k] ?? 0 : 0) } : { name: `corner.${k}`, at, kind: 'corner', z: z0 + (shape.heights?.[k] ?? 0) })),
      ...(form === 'vault' ? [spot('side.0', 0.5, 0, 'edge', 'Width'), spot('side.1', 0.5, 1, 'edge', 'Width')] : []),
      ...Object.entries((el.set.openings ?? {}) as unknown as Record<string, Open>).flatMap(([i, o]) => [0, 1, 2, 3].map((k) => spot(`hole.${i}.${k}`, o[k & 1 ? 2 : 0], o[k & 2 ? 3 : 1], 'corner', 'Size of the opening', { acts: [{ name: 'Size of the opening', icon: 'along', part: `hole.${i}.${k}` }, { name: 'Close the opening', icon: 'trash', call: { ...closing(i), args: { opening: i, els: [el.id] } } }] }))),
    ];
    const quantities: Quantity[] = [{ key: 'area', unit: 'm2', value: area / 1e6 }, ...all.map((k, i): Quantity => ({ key: all.length > 1 ? `volume.${i}` : 'volume', unit: 'm3', value: area * k.t / 1e9, mat: k.mat }))];
    return { offers: { ...placed.offers, volume }, parts: [...piecesOf(shape, false).map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at })), ...placed.drawnBy!.map((at, k) => ({ name: `rim.${k}`, at }))], handles, quantities, issues: [] };
  },
  plan(el, placed, _joined, cut) {
    const { g, skins: all } = placed as Solved, items: PlanItem[] = [], above = placed.z[1] > cut.z && cut.mode !== 'top';
    let t = 0;
    if (cut.mode !== 'top' && placed.z[0] < cut.z && placed.z[1] > cut.z) for (const k of all) {
      const body = layer(g, t, t += k.t, k.mat) as Solid & Mesh, loops = cutMesh(body, (p) => cut.z - p[2], (p) => [p[0], p[1]]);
      for (const region of regionsOf(loops.map((l) => piecesOf({ pts: l }, true)))) items.push({ t: 'fill', fill: 'cut', mat: k.mat, region });
    }
    return [...items, { t: 'line', pieces: outline(g), pen: above ? 'above' : 'edge' }];
  },
  pull(tx, el, part, { at: to, z }, look) {
    const s = el.shape as PathShape, r = resolved(tx, el, look);
    if (z !== undefined && r.set.form === 'ruled' && /^(end|corner)/.test(part)) {
      const k = part === 'end.start' ? 0 : part === 'end.end' ? s.pts.length - 1 : Number(part.split('.')[1]), base = levelOf(el, look) + num(r, 'baseOffset');
      tx.patchShape(el.id, { heights: s.pts.map((_, i) => (i === k ? Math.round(z - base) : s.heights?.[i] ?? 0)) });
      return;
    }
    if (!to) return false;
    if (part.startsWith('side')) {
      const d = Math.abs(band.st({ a: s.pts[0]!, b: s.pts.at(-1)!, turn: 0 }, to)[1]);
      if (d < 100) return no('zero-size', 'A vault needs a width of at least 200.');
      tx.patchSettings(el.id, { width: Math.round(d * 2) });
      return;
    }
    if (!part.startsWith('hole')) return false;
    const [, i, k] = part.split('.'), all = (r.set.openings ?? {}) as unknown as Record<string, Open>, old = all[i!];
    if (!old) return no('not-found', 'This opening is gone.');
    const f = find(surfaceOf(r, levelOf(el, look)), to), o = [...old];
    o[Number(k) & 1 ? 2 : 0] = f.u; o[Number(k) & 2 ? 3 : 1] = f.v;
    if (o[2]! - o[0]! < 0.005 || o[3]! - o[1]! < 0.005) return no('zero-size', 'An opening needs some size.');
    tx.patchSettings(el.id, { openings: { ...all, [i!]: o } as unknown as Json });
  },
  commands: [
    model('shell.draw', 'path:points turns?:object heights?:object type?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string | number>, bad = checkSet(spec, set), pts = a.path as Pt[], heights = a.heights as number[] | undefined, turns = a.turns as number[] | undefined;
      if (bad) return bad;
      const lay = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (lay?.hidden || lay?.locked) return no('locked', `The layer ${lay.name} is hidden or locked.`);
      if (set.form === 'ruled' ? pts.length !== 4 : pts.length !== 2) return no('bad-argument', set.form === 'ruled' ? 'Give four points: both ends of the first line, then both ends of the second.' : 'Give two points.');
      if (pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 100)) return no('zero-size', 'A shell needs more size.');
      // Smooth: panel joints make no sense on a curved face.
      if (!tx.get('m-cangkang')) tx.put({ k: 'material', id: 'm-cangkang', name: 'Shell concrete', priority: 890, hatch: 'concrete', colour: '#b9bbbc' });
      if (!tx.get(FIRST)) tx.put({ k: 'composite', id: FIRST, name: 'Concrete shell 80', for: [KIND], skins: [{ mat: 'm-cangkang', t: 80, role: 'core' }] });
      ensureDefaults(tx, spec);
      const story = a.story as string ?? [...look.store.project.records.values()].find((r) => r.k === 'story')!.id;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.type && { type: a.type as string }), ...(a.layer && { layer: a.layer as string }), shape: { base: 'path', pts, ...(turns && { turns }), ...(set.form === 'ruled' && { heights: heights ?? [0, 2000, 0, 2000] }) }, set });
    }),
    model('shell.opening', 'a:point b:point story?:story', (tx, a, look) => {
      const spots = elementsOf(look.store).flatMap((el) => { if (el.k !== KIND || (a.story && el.story !== a.story)) return []; const s = surfaceOf(resolved(tx, el, look), levelOf(el, look)), [f, g] = [find(s, a.a as Pt), find(s, a.b as Pt)]; return f.off < 5 && g.off < 5 ? [{ el, f, g, s, high: s.at(f.u, f.v)[2] }] : []; }), best = spots.sort((x, y) => y.high - x.high)[0];
      if (!best) return no('not-found', 'Click two corners on one shell.');
      let u = [best.f.u, best.g.u].sort((x, y) => x - y);
      const v = [best.f.v, best.g.v].sort((x, y) => x - y);
      // All the way round, the short way across the start would need two: the start line keeps its place.
      if (best.s.round && u[1]! - u[0]! > 0.5) return no('out-of-range', "An opening can't cross the line where the dome starts. Turn the dome by its end point.");
      if (u[1]! - u[0]! < 0.005 || v[1]! - v[0]! < 0.005) return no('zero-size', 'An opening needs some size.');
      const all = valueOf(tx, best.el, spec.settings.find((d) => d.key === 'openings')!) as Record<string, Json>, i = 1 + Math.max(0, ...Object.keys(all).map(Number));
      tx.patchSettings(best.el.id, { openings: { ...all, [i]: [u[0]!, v[0]!, u[1]!, v[1]!] } });
    }),
    model('shell.close', 'els:elements opening:text', (tx, a) => {
      for (const id of idsOf(a.els)) { const el = shellOf(tx, id); if (!el) continue; const { [a.opening as string]: _, ...rest } = (el.set?.openings ?? {}) as Record<string, Json>; tx.patchSettings(id, { openings: rest }); }
    }),
    model('shell.trimWalls', 'els:elements', (tx, a, look) => {
      const mine = idsOf(a.els).filter((id) => shellOf(tx, id)), faces = mine.flatMap((id) => look.derive.of(id)?.placed.offers.underside ?? []), stories = new Set(mine.map((id) => tx.element(id)!.story));
      const walls = elementsOf(look.store).flatMap((w) => { const def = w.shape.base === 'path' && stories.has(w.story) ? look.modules.get(w.k)?.settings.find((d) => d.key === 'underRoof') : undefined; return def && isUnderUnderside([faces], w, look.derive.of(w.id)) ? [{ w, def }] : []; });
      if (!walls.length) return no('not-found', 'There are no walls under this shell.');
      const next = !walls.every(({ w, def }) => Boolean(valueOf(tx, w, def)));
      for (const { w } of walls) tx.patchSettings(w.id, { underRoof: next });
    }),
  ],
  contextMenu: [{ label: 'Trim the walls below', cmd: 'shell.trimWalls' }],
  tools: (() => {
    const draw = (k: ToolInput, path: Pt[], set: Record<string, string | number>): CommandCall[] => [{ cmd: 'shell.draw', args: { path, story: k.story, set: { ...k.settings.set, ...set } as ArgValue, ...(k.settings.type && { type: k.settings.type }), ...(k.settings.layer && { layer: k.settings.layer }) } }];
    const step = (key: string, prompt: string, from?: string): ToolStep => ({ key, ask: 'point', prompt, ...(from && { from, fields: ['length', 'angle'] as const }) });
    return [
      { id: 'shell.vault', command: 'shell.draw', mode: 'vault', then: 'again' as const, gives: { form: 'vault' }, steps: [step('a', 'Start of the line in the middle of the vault'), step('b', 'End of the line', 'a'), step('c', 'How wide: click one side', 'b')],
        calls(k, c) { const { a } = k.points, b = k.points.b ?? c, side = k.points.b && (k.points.c ?? c); if (!a || !b || gap(a, b) < 100) return null; const w = side ? Math.round(2 * Math.abs(band.st({ a, b, turn: 0 }, side)[1])) : 0; return draw(k, [a, b], { form: 'vault', ...(w >= 200 && { width: w }) }); } },
      { id: 'shell.dome', command: 'shell.draw', mode: 'dome', then: 'again' as const, gives: { form: 'dome' }, steps: [step('a', 'Centre of the dome'), step('b', 'Its edge', 'a')],
        calls(k, c) { const { a } = k.points, b = k.points.b ?? c; return a && b && gap(a, b) >= 100 ? draw(k, [a, b], { form: 'dome' }) : null; } },
      { id: 'shell.ruled', command: 'shell.draw', mode: 'ruled', then: 'again' as const, gives: { form: 'ruled' }, steps: [step('a', 'Start of the first line'), step('b', 'End of the first line', 'a'), step('c', 'The second line: the end on this side', 'b'), step('d', 'The other end', 'c')],
        calls(k, c) { const p = k.points, path = [p.a, p.b, p.c, p.d].filter((x): x is Pt => !!x); if (c && path.length < 4) path.push(c); const [a, b, e] = path; if (path.length === 3) path.push([a![0] + e![0] - b![0], a![1] + e![1] - b![1]]); return path.length === 4 && path.every((q, i) => !i || gap(q, path[i - 1]!) >= 100) ? draw(k, path, { form: 'ruled' }) : null; } },
      { id: 'shell.opening', command: 'shell.opening', mode: 'opening', then: 'again' as const, steps: [step('a', 'First corner of the opening, on a shell'), step('b', 'Opposite corner')],
        calls(k, c) { const { a } = k.points, b = k.points.b ?? c; return a && b && gap(a, b) > 20 ? [{ cmd: 'shell.opening', args: { a, b, story: k.story } }] : null; } },
    ];
  })(),
};
export default spec;
