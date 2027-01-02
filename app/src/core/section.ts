/**
 * The picture of a section or an elevation, worked out from the volumes of all elements. Never stored.
 * x runs to the right along the line, y is the height above zero, depth is the distance behind the plane.
 * Lines behind something nearer are left out here, so every way of painting shows the same picture.
 */
import type { Box, DeriveApi, DrawShadow, ElementRecord, Id, MaterialRecord, Mm, ModuleHost, Piece, PlanItem, Pt, Region, Solid, Store, StoryRecord, Vec } from '../contracts';
import type { DatumLine } from '../abilities/datum';
import type { Looks } from '../abilities/looks';
import type { Room } from '../abilities/room';
import { STEPS as FADE_STEPS } from '../draw/fade';
import { decimateStep, hatch } from '../draw/hatch';
import { formatCeiling, formatElev, sectionLevelSign } from '../draw/level-sign';
import type { SurfaceLook } from '../draw/paths';
import { boxOf, region } from './geo/region';
import { looksOf } from './looks';
import { surfaceAt } from './paint';
import { faceShadows, sunDir, type ShadowReceiver } from './shadow';
import { joined, kinds, loopOf, sliceItems, straight, TOL, type Patch } from './slice';

/** soft: the edge that leaves this corner lies in a curve, so it only shows as an outline. */
export interface Corner { readonly p: readonly [Mm, Mm, Mm]; readonly soft?: boolean }
/** A flat side of a solid. n points into the open; seen from there the outside runs left round, holes right round. */
export interface Flat { readonly rings: readonly (readonly Corner[])[]; readonly n: readonly [number, number, number] }
/** What a kind of solid brings to a section. One file in core/cut/ per kind, found by itself, like view3d/solids/. */
export interface CutKind<S> {
  readonly solid: string;
  faces(s: S): readonly Flat[];
  /** What an upright plane through a in direction u cuts: outlines as [distance along u, height], left round, without holes. */
  cut(s: S, a: Pt, u: Vec): readonly (readonly Pt[])[];
  /** What a level plane cuts, in plan. */
  level(s: S, z: Mm): readonly Region[];
}

export interface RoomLabelHit { readonly id: Id; readonly at: Pt; readonly moved: boolean; readonly items: readonly PlanItem[]; /** The label as it is drawn when it is put there by hand. */ drawn(at: Pt): readonly PlanItem[] }
export interface Picture {
  readonly items: readonly PlanItem[];
  /** Around the building, without the level marks. */
  readonly box: Box;
  /** What is seen of one element. */
  of(id: Id): readonly PlanItem[];
  /** The element that is seen at this place. */
  at(p: Pt): Id | null;
  readonly points: readonly Pt[];
  readonly lines: readonly Piece[];
  readonly pointIds?: readonly (Id | undefined)[];
  readonly lineIds?: readonly (Id | undefined)[];
  boxOf?(id: Id): Box | null;
  readonly roomLabels?: readonly RoomLabelHit[];
}

interface V { readonly x: number; readonly y: number; readonly d: number; readonly ink: 0 | 1 | 2 } // ink: of the edge that leaves this corner; 2 = soft
/** Something that hides what is behind it. Its depth is A x + B y + C. */
interface Cover { readonly rings: readonly (readonly V[])[]; readonly A: number; readonly B: number; readonly C: number; readonly near: number; readonly far: number; readonly box: Box; readonly convex: boolean; readonly slack: number }
interface Face extends Cover { readonly id: Id; readonly mat: Id; readonly plane: string; readonly fine?: true; readonly tone: 0 | 1 | 2; readonly n?: readonly [number, number, number]; readonly w3?: number; readonly rings3?: readonly (readonly (readonly [number, number, number])[])[] }
interface Edge { readonly p: V; readonly q: V; readonly id: Id; readonly fine?: true }

const SUN_LEN = Math.hypot(0.45, -0.55, 0.7);
const SUN_DIR = [0.45 / SUN_LEN, -0.55 / SUN_LEN, 0.7 / SUN_LEN] as const;
const faceTone = (nx: number, ny: number, nz: number, sun?: readonly [number, number, number]): 0 | 1 | 2 => {
  if (sun) return nz > 0.7 ? 2 : nx * sun[0] + ny * sun[1] + nz * sun[2] > 0.05 ? 1 : 0;
  return nz > 0.7 ? 2 : nx * SUN_DIR[0] + ny * SUN_DIR[1] + nz * SUN_DIR[2] >= 0.15 ? 1 : 0;
};

const BEHIND = 1;
const boxAround = (pts: readonly { readonly x: number; readonly y: number }[]): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { x, y } of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
};

/** The part of an outline where f is not negative. The new side gets no line. */
function clip(r: readonly V[], f: (v: V) => number): readonly V[] {
  const all = r.map(f);
  if (all.every(x => x >= 0)) return r;
  const out: V[] = [];
  r.forEach((v, i) => {
    const w = r[(i + 1) % r.length]!, a = all[i]!, b = all[(i + 1) % r.length]!;
    if (a >= 0) out.push(v);
    if (a >= 0 === b >= 0) return;
    const t = a / (a - b), m = { x: v.x + (w.x - v.x) * t, y: v.y + (w.y - v.y) * t, d: v.d + (w.d - v.d) * t };
    out.push({ ...m, ink: a >= 0 ? 0 : v.ink });
  });
  return out;
}

const flats = new WeakMap<Solid, readonly Flat[]>();
const flatsOf = (s: Solid) => { let f = flats.get(s); if (!f) flats.set(s, f = kinds.get(s.solid)?.faces(s) ?? []); return f; };

/** The stretches of p-q, as parts of 1, inside a cover and behind it. */
function hiddenBy(c: Cover, p: V, q: V): readonly (readonly [number, number])[] {
  // How far behind the cover the two ends lie; the depth changes evenly in between.
  const e = BEHIND + c.slack, g0 = p.d - (c.A * p.x + c.B * p.y + c.C) - e, g1 = q.d - (c.A * q.x + c.B * q.y + c.C) - e;
  if (g0 <= 0 && g1 <= 0) return [];
  let lo = 0, hi = 1;
  if (g0 <= 0) lo = g0 / (g0 - g1); else if (g1 <= 0) hi = g0 / (g0 - g1);
  const dx = q.x - p.x, dy = q.y - p.y;
  if (c.convex) {
    const r = c.rings[0]!;
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!, ex = b.x - a.x, ey = b.y - a.y, L = Math.sqrt(ex * ex + ey * ey);
      if (L < 1e-6) continue;
      const s0 = (ex * (p.y - a.y) - ey * (p.x - a.x)) / L + TOL, k = (ex * dy - ey * dx) / L;
      if (Math.abs(k) < 1e-9) { if (s0 < 0) return []; continue; }
      const t = -s0 / k;
      if (k > 0) { if (t > lo) lo = t; } else if (t < hi) hi = t;
      if (lo >= hi) return [];
    }
    return [[lo, hi]];
  }
  const L = Math.sqrt(dx * dx + dy * dy) || 1, ts = [lo, hi];
  for (const r of c.rings) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length]!, sa = (dx * (a.y - p.y) - dy * (a.x - p.x)) / L, sb = (dx * (b.y - p.y) - dy * (b.x - p.x)) / L;
    const t = (v: V) => ((v.x - p.x) * dx + (v.y - p.y) * dy) / L / L;
    if (Math.abs(sa) < TOL) ts.push(t(a));
    if (Math.abs(sb) < TOL) ts.push(t(b));
    if (sa > 0 !== sb > 0) ts.push(t(a) + (t(b) - t(a)) * sa / (sa - sb));
  });
  const all = ts.filter(t => t >= lo && t <= hi).sort((a, b) => a - b), out: [number, number][] = [];
  for (let i = 0; i + 1 < all.length; i++) {
    const a = all[i]!, b = all[i + 1]!, m = (a + b) / 2;
    if (b - a < 1e-9 || !within(c, p.x + dx * m, p.y + dy * m, TOL)) continue;
    const last = out.at(-1);
    if (last && a - last[1] < 1e-9) last[1] = b; else out.push([a, b]);
  }
  return out;
}
function within(c: Cover, x: number, y: number, tol = 0): boolean {
  let is = false;
  for (const r of c.rings) for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, ex = b.x - a.x, ey = b.y - a.y;
    if (tol) { const k = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1))); if (Math.hypot(a.x + ex * k - x, a.y + ey * k - y) < tol) return true; }
    if (a.y > y !== b.y > y && x < a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x)) is = !is;
  }
  return is;
}
const isConvex = (r: readonly V[]) => r.length < 4 || r.every((a, i) => { const b = r[(i + 1) % r.length]!, c = r[(i + 2) % r.length]!; return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > -1e-3; });
/** What is left of 0 to 1 without these stretches. */
function rest(gone: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  let at = 0;
  for (const [a, b] of [...gone].sort((x, y) => x[0] - y[0])) { if (a > at) out.push([at, a]); if (b > at) at = b; }
  if (at < 1) out.push([at, 1]);
  return out;
}

/** Edges of flush faces of one material that lie against each other the other way round, and curves seen from the front, get no line. */
function edgesOf(faces: readonly Face[], thin: readonly (readonly [V, V])[]): Edge[] {
  const out: Edge[] = [], groups = new Map<string, Face[]>(), soft = new Map<string, Edge | null>(), seen = new Set<string>();
  for (const f of faces) { const g = groups.get(f.plane); if (g) g.push(f); else groups.set(f.plane, [f]); }
  const place = ({ x, y, d }: V) => `${Math.round(x * 5 + 0.23)},${Math.round(y * 5 + 0.23)},${Math.round(d + 0.23)}`;
  const add = (e: Edge) => { const a = place(e.p), b = place(e.q), key = a < b ? a + b : b + a; if (!seen.has(key)) { seen.add(key); out.push(e); } };
  // Beside a piece seen exactly from the side a curve doesn't end.
  for (const [p, q] of thin) { const a = place(p), b = place(q); soft.set(a < b ? a + b : b + a, null); }
  for (const list of groups.values()) {
    const own = list.flatMap(f => f.rings.flatMap(r => r.flatMap((p, i) => {
      const q = r[(i + 1) % r.length]!, L = Math.hypot(q.x - p.x, q.y - p.y);
      return p.ink && L > 0.05 ? [{ p, q, id: f.id, ...(f.fine && { fine: f.fine }), f, L, ux: (q.x - p.x) / L, uy: (q.y - p.y) / L, soft: p.ink === 2 }] : [];
    })));
    // Only edges on the same line can lie against each other.
    const lineOf = (e: typeof own[number]) => { const k = e.ux < -1e-6 || (e.ux < 1e-6 && e.uy < 0) ? -1 : 1; return Math.round((e.p.y * e.ux - e.p.x * e.uy) * k / 4); };
    const onLine = new Map<number, typeof own>();
    if (list.length > 1) for (const e of own) { const k = lineOf(e), l = onLine.get(k); if (l) l.push(e); else onLine.set(k, [e]); }
    for (const e of own) {
      if (e.soft) { const a = place(e.p), b = place(e.q), key = a < b ? a + b : b + a; const was = soft.get(key); soft.set(key, was === undefined || (was && place(was.p) === a) ? e : null); continue; }
      const gone: [number, number][] = [];
      const k = list.length > 1 ? lineOf(e) : 0;
      if (list.length > 1) for (const at of [k - 1, k, k + 1]) for (const o of onLine.get(at) ?? []) {
        if (o.f === e.f || o.ux * e.ux + o.uy * e.uy > -0.99999) continue;
        const s = (v: V) => (v.x - e.p.x) * e.ux + (v.y - e.p.y) * e.uy, t = (v: V) => (v.y - e.p.y) * e.ux - (v.x - e.p.x) * e.uy;
        if (Math.abs(t(o.p)) < TOL && Math.abs(t(o.q)) < TOL && s(o.p) > 0 && s(o.q) < e.L) gone.push([Math.max(0, s(o.q) / e.L), Math.min(1, s(o.p) / e.L)]);
      }
      for (const [a, b] of gone.length ? rest(gone) : [[0, 1]] as const) if ((b - a) * e.L > 0.5) add({ p: mix(e, a), q: mix(e, b), id: e.id, ...(e.fine && { fine: e.fine }) });
    }
  }
  for (const e of soft.values()) if (e) add(e);
  return out;
}
const mix = ({ p, q }: { readonly p: V; readonly q: V }, t: number): V => t === 0 ? p : t === 1 ? q : { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, d: p.d + (q.d - p.d) * t, ink: 1 };

/** What one element shows from the line it was seen from last, so a change in one place leaves the rest as it is. */
const views = new WeakMap<readonly Solid[], { readonly from: string; readonly raw: readonly Patch[]; readonly faces: readonly Face[]; readonly thin: readonly (readonly [V, V])[] }>();

export interface Part { readonly id: Id; readonly solids: readonly Solid[] }
export interface RoomInput { readonly id: Id; readonly room: Room }
export interface Around {
  readonly priority: (mat: Id) => number;
  readonly stories: readonly Pick<StoryRecord, 'name' | 'level'>[];
  readonly ground: Mm;
  readonly rooms?: readonly RoomInput[];
  readonly roomLabelAt?: { readonly [id: Id]: Pt };
  readonly showRoomLabels?: boolean;
  readonly scale?: number;
  readonly surfaceOf?: (mat: Id) => SurfaceLook | null;
  readonly shadow?: DrawShadow;
  readonly datums?: readonly { readonly id: Id; readonly datum: DatumLine }[];
  readonly elevation?: boolean;
}

/** Room labels in a section/interior elevation: only where the line cuts the room, no outline, no area. */
function placeRoomLabels(
  line: Looks['line'], lo: number, hi: number,
  done: readonly { readonly r: Region; readonly box: Box }[],
  rooms: readonly RoomInput[],
  labelAt: { readonly [id: Id]: Pt },
): { readonly items: PlanItem[]; readonly hits: RoomLabelHit[] } {
  const [ax, ay] = line.a, L = Math.hypot(line.b[0] - ax, line.b[1] - ay) || 1, ux = (line.b[0] - ax) / L, uy = (line.b[1] - ay) / L;
  const items: PlanItem[] = [], hits: RoomLabelHit[] = [];
  for (const { id, room } of rooms) {
    const show = room.secShow;
    if (!show || (!show.name && !show.floor && !show.ceiling && !show.clear)) continue;
    const xs: number[] = [];
    for (const loop of room.region) for (const p of loop) {
      const da = (p.a[1] - ay) * ux - (p.a[0] - ax) * uy, db = (p.b[1] - ay) * ux - (p.b[0] - ax) * uy;
      if ((da > 0) !== (db > 0)) {
        const t = da / (da - db);
        const ix = p.a[0] + (p.b[0] - p.a[0]) * t, iy = p.a[1] + (p.b[1] - p.a[1]) * t;
        xs.push((ix - ax) * ux + (iy - ay) * uy);
      }
    }
    xs.sort((a, b) => a - b);
    // Pair into inside intervals, clip to [lo, hi], merge tiny gaps, drop slivers < 200 mm.
    const raw: [number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.max(lo, xs[i]!), b = Math.min(hi, xs[i + 1]!);
      if (b - a < 200) continue;
      const last = raw.at(-1);
      if (last && a - last[1] < 150) last[1] = b; else raw.push([a, b]);
    }
    if (!raw.length) continue;
    const floor = room.floor, ceilLow = room.ceiling ? room.ceiling[0] : floor + room.height, ceilHi = room.ceiling ? room.ceiling[1] : ceilLow;
    const yEye = floor + Math.min(1550, Math.max(400, (ceilLow - floor) * 0.55));
    const movedPos = labelAt[id];
    const itemsAt = (pos: Pt, W: number, moved: boolean) => {
      const items: PlanItem[] = [];
      const sz = show.textSize;
      // Narrow room fallback: full name -> smaller step -> number -> nothing.
      const fits = (t: string, s: number) => t.length * s * 0.58 * 50 <= W;
      let labelText = '', labelSize = sz;
      if (show.name && room.name) {
        if (moved || fits(room.name, sz)) labelText = room.name;
        else if (fits(room.name, Math.max(1.6, sz * 0.75))) { labelText = room.name; labelSize = Math.max(1.6, sz * 0.75); }
        else if (room.number && fits(room.number, sz)) labelText = room.number;
      }
      if (labelText) items.push({ t: 'text', at: pos, text: labelText, size: labelSize, angle: 0, align: 'centre', paper: pos, bold: true, clear: true });
      if (show.clear && room.ceiling) {
        const ch = formatCeiling([ceilLow, ceilHi], floor, 'ch');
        items.push({ t: 'text', at: [pos[0], pos[1] - labelSize * 1.45], text: ch, size: Math.max(1.8, sz * 0.85), angle: 0, align: 'centre', paper: pos, clear: true });
      }
      // A level sign stands on what it measures, wherever the name goes.
      if (show.floor) {
        const fo: Pt = [pos[0], floor], fsz = Math.max(1.8, sz * 0.85);
        items.push(...sectionLevelSign(fo, false, fsz), { t: 'text', at: [fo[0] + fsz * 0.9, fo[1] + fsz * 0.35], text: formatElev(floor), size: fsz, angle: 0, align: 'left', paper: fo });
      }
      if (show.ceiling && room.ceiling) {
        const co: Pt = [pos[0], ceilLow], csz = Math.max(1.8, sz * 0.85);
        items.push(...sectionLevelSign(co, true, csz), { t: 'text', at: [co[0] + csz * 0.9, co[1] - csz * 0.9], text: formatCeiling([ceilLow, ceilHi], floor, show.ceilingFmt), size: csz, angle: 0, align: 'left', paper: co });
      }
      return items;
    };
    const emitAt = (pos: Pt, W: number, moved: boolean) => {
      const own = itemsAt(pos, W, moved);
      items.push(...own);
      hits.push({ id, at: pos, moved, items: own, drawn: at => itemsAt(at, Infinity, true) });
    };
    if (movedPos) { emitAt(movedPos, Infinity, true); continue; }
    for (const [a, b] of raw) {
      // Subtract cut solids overlapping [floor + 300, ceilLow - 300] so labels stay clear of cut walls/columns/stairs.
      let clear: [number, number][] = [[a, b]];
      for (const d of done) {
        if (d.box[3] <= floor + 300 || d.box[1] >= ceilLow - 300) continue;
        const x0 = d.box[0] - 100, x1 = d.box[2] + 100;
        clear = clear.flatMap(([s, t]): [number, number][] => x1 <= s || x0 >= t ? [[s, t]] : [...(x0 > s ? [[s, x0] as [number, number]] : []), ...(x1 < t ? [[x1, t] as [number, number]] : [])]);
      }
      const best = clear.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0] ?? [a, b];
      if (best[1] - best[0] < 150) continue;
      emitAt([(best[0] + best[1]) / 2, yEye], best[1] - best[0], false);
    }
  }
  return { items, hits };
}

export function draw(parts: readonly Part[], { line, depth, cropped }: Pick<Looks, 'line' | 'depth' | 'cropped'>, { priority, stories, ground, rooms, roomLabelAt, showRoomLabels, scale = 100, surfaceOf, shadow, datums, elevation }: Around): Picture {
  const [ax, ay] = line.a, L = Math.hypot(line.b[0] - ax, line.b[1] - ay) || 1, ux = (line.b[0] - ax) / L, uy = (line.b[1] - ay) / L, u: Vec = [ux, uy];
  const [lo, hi] = cropped ? [0, L] : [-1e7, 1e7];
  const shadowOn = !!(shadow?.on && shadow.strength > 0);
  const sun = shadowOn ? sunDir(shadow!.from, shadow!.up) : undefined;

  // ───────────── what the plane cuts
  const raw: Patch[] = [], faces: Face[] = [], thin: (readonly [V, V])[] = [], from0 = shadowOn ? `${line.a[0]},${line.a[1]},${line.b[0]},${line.b[1]},${depth},${cropped},${shadow!.from},${shadow!.up}` : `${line.a[0]},${line.a[1]},${line.b[0]},${line.b[1]},${depth},${cropped}`;
  for (const { id, solids } of parts) {
    let own = views.get(solids);
    if (own?.from !== from0) views.set(solids, own = { from: from0, ...look(id, solids) });
    raw.push(...own.raw); faces.push(...own.faces); thin.push(...own.thin);
  }
  function look(id: Id, solids: readonly Solid[]) {
    const raw: Patch[] = [], faces: Face[] = [], thin: [V, V][] = [];
    const place = ([x, y, z]: Corner['p']): V => ({ x: (x - ax) * ux + (y - ay) * uy, y: z, d: (y - ay) * ux - (x - ax) * uy, ink: 2 });
    const first = solids[0], whole = first?.solid === 'mesh' ? first.whole : undefined;
    if (whole) { const { d } = place([...whole, 0]); if (d < 0 || (depth && d > depth)) return { raw, faces, thin }; }
    for (const s of solids) {
      for (const loop of whole ? [] : kinds.get(s.solid)?.cut(s, line.a, u) ?? []) {
        const kept = clip(clip(loop.map(([x, y]): V => ({ x, y, d: 0, ink: 1 })), v => v.x - lo), v => hi - v.x);
        if (kept.length > 2) { const r = [loopOf(kept.map((v): Pt => [v.x, v.y]))]; raw.push({ id, mat: s.mat, r, box: boxOf(r[0]!) }); }
      }

      // ───────────── what is behind it and faces this way
      for (const { rings, n: [nx, ny, nz] } of flatsOf(s)) {
        const r = nx * ux + ny * uy, v = ny * ux - nx * uy, len = Math.hypot(nx, ny, nz);
        if (v > -1e-3 * len) {
          if (v < 1e-3 * len) for (const r of rings) r.forEach((c, i) => { if (c.soft) thin.push([place(c.p), place(r[(i + 1) % r.length]!.p)]); });
          continue;
        }
        const seen = rings.map(ring => {
          let c: readonly V[] = ring.map(({ p: [x, y, z], soft }) => ({ x: (x - ax) * ux + (y - ay) * uy, y: z, d: (y - ay) * ux - (x - ax) * uy, ink: soft ? 2 : 1 }));
          if (!whole) c = clip(c, w => w.d);
          if (depth && !whole) c = clip(c, w => depth - w.d);
          return clip(clip(c, w => w.x - lo), w => hi - w.x);
        }).filter(c => c.length > 2);
        if (!seen.length || !rings.length) continue;
        const box = boxAround(seen[0]!);
        if (box[2] - box[0] < 0.2 || box[3] - box[1] < 0.2) continue;
        const o = seen[0]![0]!, A = -r / v, B = -nz / v, C = o.d - A * o.x - B * o.y, ds = seen.flat().map(w => w.d);
        const mat = surfaceAt(s, nx, ny, nz, rings[0]!), surf = surfaceOf?.(mat);
        const nUnit: readonly [number, number, number] = [nx / len, ny / len, nz / len];
        const need3 = !!(surf || shadowOn);
        const rings3 = need3 && rings[0]?.[0] ? rings.map(rg => rg.map(c => c.p)) : undefined;
        const w3 = rings3 ? nUnit[0] * rings3[0]![0]![0] + nUnit[1] * rings3[0]![0]![1] + nUnit[2] * rings3[0]![0]![2] : undefined;
        faces.push({ id, mat, ...(s.solid === 'mesh' && s.fine && { fine: true as const }), rings: seen, box, A, B, C, near: Math.min(...ds), far: Math.max(...ds), convex: seen.length === 1 && isConvex(seen[0]!), slack: TOL * (Math.abs(A) + Math.abs(B)),
          tone: faceTone(nUnit[0], nUnit[1], nUnit[2], sun),
          plane: `${mat}/${Math.round(r / len * 2000 + 0.23)}/${Math.round(nz / len * 2000 + 0.23)}/${Math.round((r * o.x + nz * o.y + v * o.d) / len * 2 + 0.23)}`,
          ...(rings3 && { n: nUnit, w3, rings3 }) });
      }
    }
    return { raw, faces, thin };
  }

  const done = joined(raw, priority);

  // ───────────── hiding
  const covers: Cover[] = done.map(({ r, box }) => ({ rings: r.map(l => l.map(({ a }): V => ({ x: a[0], y: a[1], d: 0, ink: 1 }))), A: 0, B: 0, C: 0, near: 0, far: 0, box, convex: false, slack: 0 }));
  // Seen from outside, the soil hides what is under it. A section shows the basement.
  if (!done.length) covers.push({ rings: [[[lo, -1e6], [hi, -1e6], [hi, ground], [lo, ground]].map(([x, y]): V => ({ x: x!, y: y!, d: -2, ink: 0 }))], A: 0, B: 0, C: -2, near: -2, far: -2, box: [lo, -1e6, hi, ground], convex: true, slack: 0 });
  covers.push(...faces);
  covers.sort((a, b) => a.near - b.near);
  const STEPS = 64, left0 = Math.min(...faces.map(f => f.box[0])), step = (Math.max(...faces.map(f => f.box[2])) - left0) / STEPS || 1, slot = (x: number) => Math.max(0, Math.min(STEPS - 1, Math.floor((x - left0) / step) || 0));
  const slots: Cover[][] = Array.from({ length: STEPS }, () => []);
  for (const c of covers) for (let i = slot(c.box[0] - TOL); i <= slot(c.box[2] + TOL); i++) slots[i]!.push(c);

  const seen = new Map<Id, Piece[]>(), leaves: Piece[] = [], depthEdges: { p: V; q: V }[] = [], points: Pt[] = [], lines: Piece[] = [], pointIds: (Id | undefined)[] = [], lineIds: (Id | undefined)[] = [];
  for (const e of edgesOf(faces, thin)) {
    const x0 = Math.min(e.p.x, e.q.x), x1 = Math.max(e.p.x, e.q.x), y0 = Math.min(e.p.y, e.q.y), y1 = Math.max(e.p.y, e.q.y), far = Math.max(e.p.d, e.q.d) - BEHIND;
    const done = new Set<Cover>(), i1 = slot(x1);
    let left: [number, number][] = [[0, 1]];
    for (let i = slot(x0); i <= i1 && left.length; i++) for (const c of slots[i]!) {
      if (c.near >= far) break;
      if (c.box[0] - TOL > x1 || c.box[2] + TOL < x0 || c.box[1] - TOL > y1 || c.box[3] + TOL < y0 || done.has(c)) continue;
      done.add(c);
      for (const [a, b] of hiddenBy(c, e.p, e.q)) left = left.flatMap(([s, t]): [number, number][] => b <= s || a >= t ? [[s, t]] : [...(a > s ? [[s, a] as [number, number]] : []), ...(b < t ? [[b, t] as [number, number]] : [])]);
      if (!left.length) break;
    }
    const long = Math.hypot(x1 - x0, y1 - y0);
    for (const [a, b] of left) {
      if ((b - a) * long < 1) continue;
      const p = mix(e, a), q = mix(e, b), piece = straight([p.x, p.y], [q.x, q.y]), own = seen.get(e.id);
      // Nobody measures to a leaf.
      if (e.fine) { leaves.push(piece); continue; }
      if (own) own.push(piece); else seen.set(e.id, [piece]);
      depthEdges.push({ p, q });
      lines.push(piece); lineIds.push(e.id);
      points.push(piece.a, piece.b); pointIds.push(e.id, e.id);
    }
  }
  for (const { id, r } of raw) for (const p of r.flat()) { lines.push(p); lineIds.push(id); points.push(p.a); pointIds.push(id); }

  // Skip faces completely hidden behind a single nearer convex cover (exact for planar convex covers).
  const isOccluded = (f: Face): boolean => {
    const outer = f.rings[0]!;
    const fx0 = f.box[0], fy0 = f.box[1], fx1 = f.box[2], fy1 = f.box[3];
    const list = slots[slot(fx0)]!;
    for (let i = 0; i < list.length; i++) {
      const c = list[i]!;
      if (c === f || !c.convex) continue;
      if (c.near >= f.far) break;
      if (c.box[0] - TOL > fx0 || c.box[2] + TOL < fx1 || c.box[1] - TOL > fy0 || c.box[3] + TOL < fy1) continue;
      const e = BEHIND + c.slack;
      let all = true;
      for (let j = 0; j < outer.length; j++) {
        const v = outer[j]!;
        if (v.d - (c.A * v.x + c.B * v.y + c.C) <= e || !within(c, v.x, v.y, TOL)) { all = false; break; }
      }
      if (all) return true;
    }
    return false;
  };
  const visibleFaces = faces.filter(f => !isOccluded(f));

  // Surface pattern lines on visible faces behind the cut, drawn in the finest pen.
  const depthSurface: { p: V; q: V }[] = [];
  if (surfaceOf) {
    const dot3 = (a: readonly [number, number, number], b: readonly [number, number, number]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const toV = ([x, y, z]: readonly [number, number, number]): V => ({ x: (x - ax) * ux + (y - ay) * uy, y: z, d: (y - ay) * ux - (x - ax) * uy, ink: 1 });
    for (const f of visibleFaces) {
      if (!f.rings3 || !f.n || f.w3 === undefined) continue;
      const surf = surfaceOf(f.mat);
      if (!surf || surf.id === 'none') continue;
      const n = f.n, flat = Math.hypot(n[0], n[1]);
      const tU: readonly [number, number, number] = flat > 1e-3 ? [-n[1] / flat, n[0] / flat, 0] : [1, 0, 0];
      const tV: readonly [number, number, number] = [n[1] * tU[2] - n[2] * tU[1], n[2] * tU[0] - n[0] * tU[2], n[0] * tU[1] - n[1] * tU[0]];
      const w3 = f.w3;
      const back = (su: number, sv: number): V => toV([tU[0] * su + tV[0] * sv + n[0] * w3, tU[1] * su + tV[1] * sv + n[1] * w3, tU[2] * su + tV[2] * sv + n[2] * w3]);
      const reg = f.rings3.map(rg => loopOf(rg.map((p): Pt => [dot3(p, tU), dot3(p, tV)])));
      const { lines: segs, gap } = hatch(reg, surf.id, scale, surf.record, 1, { size: surf.size, dir: surf.dir, surface: true });
      for (const l of segs) {
        const long = Math.hypot(l[2] - l[0], l[3] - l[1]) || 1, px = -(l[3] - l[1]) / long, py = (l[2] - l[0]) / long;
        const mx = (l[0] + l[2]) / 2, my = (l[1] + l[3]) / 2;
        const p0 = back(l[0], l[1]), p1 = back(l[2], l[3]), m = back(mx, my), o = back(mx + px * gap, my + py * gap);
        const wide = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
        const apart = Math.abs((o.x - m.x) * (p1.y - p0.y) - (o.y - m.y) * (p1.x - p0.x)) / wide;
        const every = decimateStep(apart / scale);
        if (every === 0 || (every > 1 && Math.round((mx * px + my * py) / gap) % every)) continue;
        // Clip to view depth & bounds first.
        let a = p0, b = p1;
        if (depth) {
          const g0 = depth - a.d, g1 = depth - b.d;
          if (g0 <= 0 && g1 <= 0) continue;
          if (g0 < 0) a = mix({ p: a, q: b }, g0 / (g0 - g1));
          else if (g1 < 0) b = mix({ p: a, q: b }, g0 / (g0 - g1));
        }
        const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
        if (x1 < lo || x0 > hi) continue;
        const far = Math.max(a.d, b.d) - BEHIND, seenCovers = new Set<Cover>(), i1 = slot(x1);
        let left: [number, number][] = [[0, 1]];
        for (let i = slot(x0); i <= i1 && left.length; i++) for (const c of slots[i]!) {
          if (c === f) continue;
          if (c.near >= far) break;
          if (c.box[0] - TOL > x1 || c.box[2] + TOL < x0 || c.box[1] - TOL > y1 || c.box[3] + TOL < y0 || seenCovers.has(c)) continue;
          seenCovers.add(c);
          for (const [s0, s1] of hiddenBy(c, a, b)) left = left.flatMap(([s, t]): [number, number][] => s1 <= s || s0 >= t ? [[s, t]] : [...(s0 > s ? [[s, s0] as [number, number]] : []), ...(s1 < t ? [[s1, t] as [number, number]] : [])]);
          if (!left.length) break;
        }
        for (const [s0, s1] of left) {
          const u0 = mix({ p: a, q: b }, s0), u1 = mix({ p: a, q: b }, s1);
          if (u0.x < lo && u1.x < lo) continue;
          if (u0.x > hi && u1.x > hi) continue;
          if (Math.hypot(u1.x - u0.x, u1.y - u0.y) >= 0.5 * scale) {
            const cx0 = Math.max(lo, Math.min(hi, u0.x)), cx1 = Math.max(lo, Math.min(hi, u1.x));
            const cd0 = u1.x !== u0.x ? u0.d + (u1.d - u0.d) * ((cx0 - u0.x) / (u1.x - u0.x)) : u0.d;
            const cd1 = u1.x !== u0.x ? u0.d + (u1.d - u0.d) * ((cx1 - u0.x) / (u1.x - u0.x)) : u1.d;
            depthSurface.push({ p: { ...u0, x: cx0, d: cd0 }, q: { ...u1, x: cx1, d: cd1 } });
          }
        }
      }
    }
  }

  // Normalize depths across behind-cut edges and surface lines into STEPS fade buckets (farthest first).
  let nearD = Infinity, farD = -Infinity;
  for (const seg of depthEdges) { nearD = Math.min(nearD, seg.p.d, seg.q.d); farD = Math.max(farD, seg.p.d, seg.q.d); }
  for (const seg of depthSurface) { nearD = Math.min(nearD, seg.p.d, seg.q.d); farD = Math.max(farD, seg.p.d, seg.q.d); }
  const emitFaded = (segs: readonly { p: V; q: V }[], pen: 'edge' | 'hatch'): PlanItem[] => {
    if (!segs.length) return [];
    const spanD = farD - nearD;
    if (!(spanD > 0)) {
      const pieces: Piece[] = new Array(segs.length);
      for (let i = 0; i < segs.length; i++) { const s = segs[i]!; pieces[i] = straight([s.p.x, s.p.y], [s.q.x, s.q.y]); }
      return [{ t: 'line', pieces, pen, depth: 0 }];
    }
    const buckets: Piece[][] = Array.from({ length: FADE_STEPS }, () => []);
    for (let k = 0; k < segs.length; k++) {
      const { p, q } = segs[k]!;
      const da = Math.max(0, Math.min(1, (p.d - nearD) / spanD));
      const db = Math.max(0, Math.min(1, (q.d - nearD) / spanD));
      const sa = Math.min(FADE_STEPS - 1, Math.floor(da * FADE_STEPS));
      const sb = Math.min(FADE_STEPS - 1, Math.floor(db * FADE_STEPS));
      if (sa === sb) { buckets[sa]!.push(straight([p.x, p.y], [q.x, q.y])); continue; }
      const loS = sa < sb ? sa : sb, hiS = sa < sb ? sb : sa;
      const loD = da <= db ? da : db, hiD = da <= db ? db : da;
      const p0 = da <= db ? p : q, p1 = da <= db ? q : p;
      const span = hiD - loD || 1;
      for (let i = loS; i <= hiS; i++) {
        const bLo = i / FADE_STEPS, bHi = (i + 1) / FADE_STEPS;
        const t0 = Math.max(0, ((loD > bLo ? loD : bLo) - loD) / span);
        const t1 = Math.min(1, ((hiD < bHi ? hiD : bHi) - loD) / span);
        if (t1 <= t0 + 1e-6) continue;
        const a = mix({ p: p0, q: p1 }, t0), b = mix({ p: p0, q: p1 }, t1);
        buckets[i]!.push(straight([a.x, a.y], [b.x, b.y]));
      }
    }
    const out: PlanItem[] = [];
    for (let i = FADE_STEPS - 1; i >= 0; i--) {
      if (buckets[i]!.length) out.push({ t: 'line', pieces: buckets[i]!, pen, depth: i / (FADE_STEPS - 1) });
    }
    return out;
  };

  // ───────────── the drawing, from far to near
  const items: PlanItem[] = [], x = [...faces.map(f => f.box), ...done.map(d => d.box)];
  const box: Box = x.length ? [Math.min(...x.map(b => b[0])), Math.min(ground, ...x.map(b => b[1])), Math.max(...x.map(b => b[2])), Math.max(...x.map(b => b[3]))] : [0, ground, L, ground + 3000];
  // Behind-cut faces ordered far-to-near so toned or selective-colour faces stack accurately.
  if (visibleFaces.length) {
    const ordered = [...visibleFaces].sort((a, b) => (b.far + b.near) - (a.far + a.near));
    let shadowMap: Map<number, readonly (readonly (readonly [number, number, number][])[])[]> | null = null;
    if (shadowOn) {
      const receivers: ShadowReceiver[] = [];
      ordered.forEach((f, idx) => {
        if (f.n && f.rings3 && f.tone !== 0) receivers.push({ id: idx, n: f.n, rings3: f.rings3 });
      });
      if (receivers.length) {
        const allSolids = parts.flatMap(p => p.solids);
        shadowMap = faceShadows(allSolids, receivers, shadow!) as Map<number, readonly (readonly (readonly [number, number, number][])[])[]>;
      }
    }
    for (let idx = 0; idx < ordered.length; idx++) {
      const f = ordered[idx]!;
      const reg: ReturnType<typeof loopOf>[] = new Array(f.rings.length);
      for (let ri = 0; ri < f.rings.length; ri++) {
        const rv = f.rings[ri]!, pts: Pt[] = new Array(rv.length);
        for (let pi = 0; pi < rv.length; pi++) { const v = rv[pi]!; pts[pi] = [v.x, v.y]; }
        reg[ri] = loopOf(pts);
      }
      items.push({ t: 'fill', fill: 'white', mat: f.mat, tone: f.tone, el: f.id, region: reg });
      if (!shadowMap) continue;
      const shRegs = shadowMap.get(idx);
      if (!shRegs) continue;
      for (const rings3 of shRegs) {
        const region2 = rings3.map(rg => {
          let c: readonly V[] = rg.map(([x, y, z]): V => ({ x: (x - ax) * ux + (y - ay) * uy, y: z, d: (y - ay) * ux - (x - ax) * uy, ink: 1 }));
          c = clip(c, w => w.d);
          if (depth) c = clip(c, w => depth - w.d);
          return clip(clip(c, w => w.x - lo), w => hi - w.x);
        }).filter(c => c.length > 2).map(c => loopOf(c.map((v): Pt => [v.x, v.y])));
        if (region2.length) items.push({ t: 'fill', fill: 'white', mat: f.mat, tone: f.tone, shadow: true, el: f.id, region: region2 });
      }
    }
  }
  // Subtle floor and ceiling tone bands for rooms cut by the section (shown only when DrawStyle.tone.roomBand is true).
  if (rooms?.length) {
    const [la, lb] = line.a, lLen = Math.hypot(line.b[0] - la, line.b[1] - lb) || 1, lux = (line.b[0] - la) / lLen, luy = (line.b[1] - lb) / lLen;
    for (const { id, room } of rooms) {
      const xs: number[] = [];
      for (const loop of room.region) for (const p of loop) {
        const da = (p.a[1] - lb) * lux - (p.a[0] - la) * luy, db = (p.b[1] - lb) * lux - (p.b[0] - la) * luy;
        if ((da > 0) !== (db > 0)) {
          const t = da / (da - db);
          xs.push(((p.a[0] + (p.b[0] - p.a[0]) * t) - la) * lux + ((p.a[1] + (p.b[1] - p.a[1]) * t) - lb) * luy);
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(lo, xs[i]!), b = Math.min(hi, xs[i + 1]!);
        if (b - a < 200) continue;
        const fl = room.floor, cl = room.ceiling ? room.ceiling[0] : fl + room.height, bandH = Math.min(260, Math.max(80, (cl - fl) * 0.12));
        items.push({ t: 'fill', fill: 'surface', mat: '', roomBand: true, el: id, region: [loopOf([[a, fl], [b, fl], [b, fl + bandH], [a, fl + bandH]])] });
        items.push({ t: 'fill', fill: 'surface', mat: '', roomBand: true, el: id, region: [loopOf([[a, cl - bandH], [b, cl - bandH], [b, cl], [a, cl]])] });
      }
    }
  }
  items.push(...emitFaded(depthSurface, 'hatch'));
  if (leaves.length) items.push({ t: 'line', pieces: leaves, pen: 'skin' });
  items.push(...emitFaded(depthEdges, 'edge'));
  items.push(...sliceItems(done, priority));

  const from = box[0] - 1500, to = box[2] + 1500, soil: [number, number][] = [];
  for (const { r } of done) {
    const xs = r.flat().flatMap(({ a, b }) => a[1] > ground !== b[1] > ground ? [a[0] + (b[0] - a[0]) * (ground - a[1]) / (b[1] - a[1])] : []).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) soil.push([(xs[i]! - from) / (to - from), (xs[i + 1]! - from) / (to - from)]);
  }
  items.push({ t: 'line', pen: 'cut', pieces: rest(soil).map(([a, b]) => straight([from + (to - from) * a, ground], [from + (to - from) * b, ground])) });
  // Level marks in paper mm: a line, a triangle that stands on it, the height above and the name below.
  let hasZero = false;
  for (const s of stories) {
    if (Math.abs(s.level) < 1) hasZero = true;
    const o: Pt = [from, s.level], p = (dx: number, dy: number): Pt => [o[0] + dx, o[1] + dy];
    points.push(o); pointIds.push(undefined);
    lines.push(straight([from - 1500, s.level], [to, s.level])); lineIds.push(undefined);
    items.push({ t: 'line', pen: 'reference', paper: o, pieces: [straight(p(-24, 0), p(-1, 0))] }, { t: 'line', pen: 'edge', paper: o, pieces: loopOf([p(-20, 0), p(-18.5, 2.4), p(-21.5, 2.4)]) },
      { t: 'text', paper: o, at: p(-17, 0.9), text: metres(s.level), size: 2.5, angle: 0, align: 'left' }, { t: 'text', paper: o, at: p(-17, -2.9), text: s.name, size: 2, angle: 0, align: 'left' });
  }
  if (!hasZero) {
    points.push([from, 0]); pointIds.push(undefined);
    lines.push(straight([from - 1500, 0], [to, 0])); lineIds.push(undefined);
  }
  const rl = showRoomLabels !== false && rooms?.length ? placeRoomLabels(line, lo, hi, done, rooms, roomLabelAt ?? {}) : null;
  if (rl) items.push(...rl.items);

  // Datum / axis lines shown upright from below lowest storey to above highest storey.
  const datumHits: { id: Id; x: number; y0: number; y1: number; piece: Piece; items: PlanItem[] }[] = [];
  if (datums?.length) {
    const lowZ = stories.length ? Math.min(ground, ...stories.map(s => s.level)) : ground;
    const highZ = stories.length ? Math.max(box[3], ...stories.map(s => s.level + ((s as { height?: Mm }).height ?? 3500))) : box[3];
    const y0 = lowZ - 800, y1 = highZ + 1000;
    const circlePts = (cx: number, cy: number, r: number) => {
      const a: Pt = [cx - r, cy], b: Pt = [cx + r, cy];
      return [{ a, b, turn: 180 }, { a: b, b: a, turn: 180 }];
    };
    for (const { id: did, datum } of datums) {
      const p = datum.piece, dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], lD = Math.hypot(dx, dy);
      if (lD < 1) continue;
      let xPos: number | null = null;
      if (elevation) {
        if (Math.abs((-uy * dx + ux * dy) / lD) > 0.7) {
          xPos = ((p.a[0] + p.b[0]) / 2 - ax) * ux + ((p.a[1] + p.b[1]) / 2 - ay) * uy;
        }
      } else {
        const cross = ux * dy - uy * dx;
        if (Math.abs(cross / lD) >= 0.15) {
          const rx = p.a[0] - ax, ry = p.a[1] - ay;
          const t = (rx * dy - ry * dx) / cross;
          const s = (rx * uy - ry * ux) / cross;
          if (s >= -0.05 && s <= 1.05) xPos = t;
        }
      }
      if (xPos === null || (cropped && (xPos < -1 || xPos > L + 1))) continue;
      const linePiece = straight([xPos, y0], [xPos, y1]);
      const dItems: PlanItem[] = [{ t: 'line', pen: 'reference', pieces: [linePiece] }];
      const r = datum.bubble / 2, ts = datum.bubble * 0.45;
      for (const [which, atY, k] of [['top', y1, 1], ['bottom', y0, -1]] as const) {
        if (datum.secBubbles !== 'both' && datum.secBubbles !== which) continue;
        const anchor: Pt = [xPos, atY], c: Pt = [xPos, atY + k * r], ring = circlePts(c[0], c[1], r);
        dItems.push(
          { t: 'fill', fill: 'white', mat: '', region: [ring], paper: anchor },
          { t: 'line', pen: 'edge', pieces: ring, paper: anchor },
          { t: 'text', at: [c[0], c[1] - ts * 0.35], text: datum.label, size: ts, angle: 0, align: 'centre', paper: anchor },
        );
      }
      items.push(...dItems);
      lines.push(linePiece); lineIds.push(did);
      points.push([xPos, y0], [xPos, y1]); pointIds.push(did, did);
      datumHits.push({ id: did, x: xPos, y0, y1, piece: linePiece, items: dItems });
    }
  }

  const boxes = new Map<Id, Box | null>();
  const boxOfId = (id: Id): Box | null => {
    if (boxes.has(id)) return boxes.get(id)!;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (b: Box) => { if (b[0] < x0) x0 = b[0]; if (b[1] < y0) y0 = b[1]; if (b[2] > x1) x1 = b[2]; if (b[3] > y1) y1 = b[3]; };
    for (const c of raw) if (c.id === id) grow(c.box);
    const sp = seen.get(id);
    if (sp) for (const pc of sp) grow([Math.min(pc.a[0], pc.b[0]), Math.min(pc.a[1], pc.b[1]), Math.max(pc.a[0], pc.b[0]), Math.max(pc.a[1], pc.b[1])]);
    const dh = datumHits.find(d => d.id === id);
    if (dh) grow([dh.x, dh.y0, dh.x, dh.y1]);
    const res: Box | null = Number.isFinite(x0) ? [x0, y0, x1, y1] : null;
    boxes.set(id, res);
    return res;
  };

  return {
    items, box, points, lines, pointIds, lineIds, boxOf: boxOfId, ...(rl && { roomLabels: rl.hits }),
    of: id => {
      const dh = datumHits.find(d => d.id === id);
      if (dh) return dh.items;
      return [...raw.filter(c => c.id === id).map((c): PlanItem => ({ t: 'fill', region: c.r, fill: 'cut', mat: c.mat })), ...(seen.has(id) ? [{ t: 'line', pieces: seen.get(id)!, pen: 'edge' } as const] : [])];
    },
    at([x, y]) {
      let best: { id: Id; size: number } | null = null;
      for (const c of raw) if (region.contains(c.r, [x, y])) { const size = priority(c.mat); if (!best || size > best.size) best = { id: c.id, size }; }
      if (best) return best.id;
      let id: Id | null = null, near = Infinity;
      for (const f of faces) { const d = f.A * x + f.B * y + f.C; if (d < near && x >= f.box[0] && x <= f.box[2] && y >= f.box[1] && y <= f.box[3] && within(f, x, y)) { near = d; id = f.id; } }
      if (id) return id;
      for (const dh of datumHits) if (Math.abs(x - dh.x) <= 120 && y >= dh.y0 && y <= dh.y1) return dh.id;
      return null;
    },
  };
}
/** "+3.50" */
const metres = (v: Mm) => `${Math.abs(v) < 5 ? '\u00b1' : v > 0 ? '+' : '\u2212'}${(Math.abs(v) / 1000).toFixed(2)}`;

// ───────────── from the model

const known = new WeakMap<DeriveApi, Map<Id, { rev: number; readonly key: string; readonly input: readonly unknown[]; readonly picture: Picture }>>();
/** The picture as the model is now. Worked out again only when something in it changed. */
export function pictureOf(store: Store, derive: DeriveApi, host: ModuleHost, id: Id, opts?: { readonly roomLabels?: boolean; readonly labelAt?: { readonly [id: Id]: Pt }; readonly scale?: number; readonly shadow?: DrawShadow; readonly showGrid?: boolean }): Picture | null {
  const looks = looksOf(store, host, id);
  if (!looks) return null;
  const secEl = store.element(id);
  const scale = opts?.scale ?? 100;
  const showRoomLabels = opts?.roomLabels ?? (secEl?.set?.roomLabels !== false);
  const roomLabelAt = opts?.labelAt ?? ((secEl?.set?.labelAt as { readonly [id: Id]: Pt } | undefined) ?? {});
  const showGrid = opts?.showGrid !== false;
  const shKey = opts?.shadow?.on ? `${opts.shadow.from},${opts.shadow.up},${opts.shadow.colour},${opts.shadow.strength}` : '';
  const key = `${showRoomLabels ? 1 : 0}:${showGrid ? 1 : 0}:${scale}:${shKey}:${JSON.stringify(roomLabelAt)}`;
  let all = known.get(derive);
  if (!all) known.set(derive, all = new Map());
  const old = all.get(id);
  if (old?.rev === store.rev && old.key === key) return old.picture;
  const parts: Part[] = [], rooms: RoomInput[] = [], datums: { id: Id; datum: DatumLine }[] = [], stories: StoryRecord[] = [], input: unknown[] = [secEl, key], records = store.project.records;
  for (const r of records.values()) {
    if (r.k === 'story') { stories.push(r as StoryRecord); input.push(r); }
    else if (r.k === 'material' || r.k === 'scene') input.push(r);
    if (!('shape' in r) || store.element((r as ElementRecord).story)) continue;
    const mod = host.modules.get(r.k);
    if (mod?.offers.includes('volume')) {
      const solids = derive.of(r.id)?.built.offers.volume;
      if (solids?.length) { parts.push({ id: r.id, solids }); input.push(solids); }
    }
    if (showGrid && mod?.offers.includes('datum')) {
      const l = store.get(r.layer ?? mod.defaultLayer) as { hidden?: boolean } | undefined;
      if (!l?.hidden) {
        const datum = derive.of(r.id)?.placed.offers.datum;
        if (datum) { datums.push({ id: r.id, datum }); input.push(datum); }
      }
    }
    if (showRoomLabels && mod?.offers.includes('room')) {
      const l = store.get(r.layer ?? mod.defaultLayer) as { hidden?: boolean } | undefined;
      if (!l?.hidden) {
        const room = derive.of(r.id)?.built.offers.room;
        if (room) { rooms.push({ id: r.id, room }); input.push(room); }
      }
    }
  }
  if (old && old.key === key && old.input.length === input.length && old.input.every((x, i) => x === input[i])) { old.rev = store.rev; return old.picture; }
  const scene = [...records.values()].find(r => r.k === 'scene') as { set?: Record<string, unknown> } | undefined;
  stories.sort((a, b) => a.level - b.level);
  const surfaceOf = (mat: Id): SurfaceLook | null => {
    const m = store.get(mat) as MaterialRecord | undefined;
    if (!m?.surface || m.surface === 'none') return null;
    const record = m.surface.startsWith('h-') ? store.get(m.surface) as import('../contracts').HatchRecord | undefined : undefined;
    return { id: m.surface, record, size: m.surfaceSize, dir: m.surfaceDir };
  };
  const picture = draw(parts, looks, { priority: mat => (store.get(mat) as MaterialRecord | undefined)?.priority ?? 0, stories, ground: Number(scene?.set?.['scene.groundLevel'] ?? -300), rooms, roomLabelAt, showRoomLabels, scale, surfaceOf, shadow: opts?.shadow, datums, elevation: secEl?.set?.marker === 'elevation' });
  all.set(id, { rev: store.rev, key, input, picture });
  return picture;
}
