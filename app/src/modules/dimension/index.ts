/** Dimension: a chain of points on parts of other elements, measured along one direction. It follows what it is linked to. */
import type { Looks } from '../../abilities/looks';
import type { Ask, ElementRecord, Id, Issue, LayerRecord, ModelView, ModuleSpec, Part, PartRef, Piece, PlanItem, Pt, ResolvedElement, Solid, StoryRecord, Vec, ViewRecord, ZRange } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { gap, no, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, growBox } from '../../core/geo/region';
import { looksOf } from '../../core/looks';
import { units } from '../../core/units';
import { ensureDefaults } from '../../library/start';

const EYE = 1200, FOV = 40;
const axes3 = (o: { readonly around: number; readonly up: number }) => {
  const a = o.around * Math.PI / 180, u = o.up * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a), cu = Math.cos(u), su = Math.sin(u);
  return { r: [-sa, ca, 0] as const, up: [-su * ca, -su * sa, cu] as const, back: [cu * ca, cu * sa, su] as const };
};

const KIND = 'dimension';
const NEAR = 0.5;
const SEC_NEAR = 2;
/** A click on a wall may miss its body by this much. */
const REACH = 300;
/** Where on a section or elevation edge the dimension holds on. */
type SectionOn =
  | { readonly s: 'cut'; readonly z: 'low' | 'high'; readonly dx?: number; readonly dz?: number }
  | { readonly s: 'seen'; readonly end?: 'a' | 'b' | null; readonly z: 'low' | 'high'; readonly dx?: number; readonly dz?: number }
  | { readonly s: 'datum' }
  | { readonly s: 'story'; readonly id: Id }
  | { readonly s: 'zero' };
/** Where on a 3D/isometric saved view the dimension holds on (stores 3D endpoint for true-length readout). */
type View3dOn = { readonly v3: 'end'; readonly end?: 'a' | 'b' | null; readonly z: 'low' | 'high' };
/** Where on the part: its own point, an end of its line, the distance along it, a section link, or a 3D view link. */
type On = 'a' | 'b' | number | SectionOn | View3dOn | null;
const isSectionOn = (v: On | undefined): v is SectionOn => !!v && typeof v === 'object' && 's' in v;
const isView3dOn = (v: On | undefined): v is View3dOn => !!v && typeof v === 'object' && 'v3' in v;

const v3Orbit = (v: ViewRecord) => v.orbit ?? (v.view === 'iso' ? { around: 225, up: 35.264 } : { around: 238, up: 32 });
function projectV3(p3: readonly [number, number, number], v: ViewRecord): Pt {
  const { r, up, back } = axes3(v3Orbit(v));
  const dx = p3[0] - v.centre[0], dy = p3[1] - v.centre[1], dz = p3[2] - (v.centreZ ?? EYE);
  const cx = dx * r[0] + dy * r[1] + dz * r[2], cy = dx * up[0] + dy * up[1] + dz * up[2];
  if (v.view === 'iso') return [cx, cy];
  const far = Math.max(1000, (100 * v.scale) / (2 * Math.tan((FOV * Math.PI) / 360)));
  const depth = Math.max(10, far - (dx * back[0] + dy * back[1] + dz * back[2]));
  return [(cx / depth) * far, (cy / depth) * far];
}
function partPoint3d(part: Part, on: View3dOn): readonly [number, number, number] {
  const z = on.z === 'high' ? (part.z?.[1] ?? 0) : (part.z?.[0] ?? 0);
  if (!('turn' in part.at)) return [part.at[0], part.at[1], z];
  const p = on.end === 'b' ? part.at.b : part.at.a;
  return [p[0], p[1], z];
}
function v3PartAt(p: Pt, v: ViewRecord, look: ModelView): { readonly ref: PartRef; readonly on: View3dOn; readonly p3: readonly [number, number, number] } | null {
  let best: { ref: PartRef; on: View3dOn; p3: readonly [number, number, number]; d: number } | null = null;
  const test = (el: Id, part: Part, end: 'a' | 'b' | null, z: 'low' | 'high') => {
    const on: View3dOn = { v3: 'end', ...(end && { end }), z };
    const p3 = partPoint3d(part, on), proj = projectV3(p3, v), d = gap(proj, p);
    const score = d + (part.name === 'ref' ? 5 : 0);
    if (d < REACH && (!best || score < best.d)) best = { ref: { el, part: part.name }, on, p3, d: score };
  };
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || look.store.element(r.story) || ['view', 'master'].includes(look.store.get(r.story)?.k ?? '')) continue;
    const d = look.derive.of(r.id);
    if (!d) continue;
    for (const part of d.built.parts) {
      const full: Part = { ...part, z: part.z ?? d.placed.z };
      if ('turn' in full.at) {
        test(r.id, full, 'a', 'low'); test(r.id, full, 'b', 'low');
        test(r.id, full, 'a', 'high'); test(r.id, full, 'b', 'high');
      } else {
        test(r.id, full, null, 'low'); test(r.id, full, null, 'high');
      }
    }
  }
  return best;
}

const dot = (p: Pt, v: Vec) => p[0] * v[0] + p[1] * v[1];
const mean = (pts: readonly Pt[], v: Vec) => pts.reduce((n, p) => n + dot(p, v), 0) / pts.length;
function direction(along: unknown, pts: readonly Pt[]): Vec {
  if (along === 'vertical') return [0, 1];
  if (along !== 'aligned') return [1, 0];
  const d = band.directionAt({ a: pts[0]!, b: pts[1]!, turn: 0 }, 0);
  return d[0] < -1e-9 || (Math.abs(d[0]) < 1e-9 && d[1] < 0) ? [-d[0], -d[1]] : d;
}

// ───────────── section projection helpers (never calls pictureOf)

const inSec = (looks: Looks, x: number, d: number) =>
  d >= -1 && (!looks.depth || d <= looks.depth + 1) && (!looks.cropped || (x >= -1 && x <= band.length(looks.line) + 1));
const secCross = (looks: Looks, piece: Piece) => {
  const { line, cropped } = looks, L = band.length(line) || 1;
  const ux = (line.b[0] - line.a[0]) / L, uy = (line.b[1] - line.a[1]) / L;
  const ext: Piece = cropped ? line : { a: [line.a[0] - ux * 1e7, line.a[1] - uy * 1e7], b: [line.a[0] + ux * 1e7, line.a[1] + uy * 1e7], turn: 0 };
  const pts: Pt[] = [...band.meet(piece, ext, false)];
  if (!pts.length && Math.abs(piece.turn) < 1e-3 && Math.abs(band.st(line, piece.a)[1]) < 0.5 && Math.abs(band.st(line, piece.b)[1]) < 0.5) pts.push(piece.a, piece.b);
  const out: { q: Pt; x: number }[] = [];
  for (const q of pts) {
    const [x, d] = band.st(line, q);
    if (Math.abs(d) <= 1 && (!cropped || (x >= -1 && x <= L + 1)) && !out.some(o => Math.abs(o.x - x) < 0.5)) out.push({ q, x });
  }
  return out.sort((a, b) => a.x - b.x);
};
const zAt = (solids: readonly Solid[] | null | undefined, q: Pt, fallback?: ZRange): ZRange | null => {
  const prisms = solids?.filter(s => s.solid === 'prism') ?? [];
  if (!prisms.length) return fallback ?? null;
  const hit = prisms.filter(s => { const b = growBox(boxOf(s.region[0] ?? []), 5); return q[0] >= b[0] && q[0] <= b[2] && q[1] >= b[1] && q[1] <= b[3]; });
  let lo = Infinity, hi = -Infinity;
  const ev = (pl: { at: Pt; z: number; rise: Vec } | undefined, flat: number) => pl ? pl.z + pl.rise[0] * (q[0] - pl.at[0]) + pl.rise[1] * (q[1] - pl.at[1]) : flat;
  for (const s of hit.length ? hit : prisms) { lo = Math.min(lo, ev(s.bottom, s.z[0])); hi = Math.max(hi, ev(s.top, s.z[1])); }
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : fallback ?? null;
};
const mkOn = (s: 'cut' | 'seen', z: 'low' | 'high', end: 'a' | 'b' | null | undefined, dx: number, dz: number): SectionOn =>
  s === 'cut'
    ? { s, z, ...(Math.abs(dx) >= 0.5 && { dx }), ...(Math.abs(dz) >= 0.5 && { dz }) }
    : { s, ...(end && { end }), z, ...(Math.abs(dx) >= 0.5 && { dx }), ...(Math.abs(dz) >= 0.5 && { dz }) };

/** Finds the best element edge, storey level, or ±0.00 datum at point p in a section/elevation. */
function sectionPartAt(p: Pt, u: Vec, looks: Looks, look: ModelView): { readonly ref?: PartRef; readonly on: SectionOn } | null {
  const [px, py] = p, vert = Math.abs(u[1]) > 0.7, horiz = Math.abs(u[0]) > 0.7;
  let best: { ref?: PartRef; on: SectionOn; score: number } | null = null;
  const offer = (el: Id, part: string, s: 'cut' | 'seen', z: 'low' | 'high', end: 'a' | 'b' | null | undefined, depth: number, dx: number, dz: number, hole: boolean) => {
    const score = (s === 'cut' ? 0 : 1000 + Math.max(0, depth) * 0.001) + (vert && Math.abs(dz) >= 0.5 ? 500 : 0) + (horiz && Math.abs(dx) >= 0.5 ? 500 : 0) + (Math.abs(dx) < 0.5 && Math.abs(dz) < 0.5 ? 0 : 10) + (part === 'ref' || part === 'middle' ? 20 : 0) - (hole ? 5 : 0);
    if (!best || score < best.score) best = { ref: { el, part }, on: mkOn(s, z, end, dx, dz), score };
  };
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || look.store.element(r.story) || (look.store.get(r.layer ?? look.modules.get(r.k)?.defaultLayer ?? '') as LayerRecord | undefined)?.hidden) continue;
    const d = look.derive.of(r.id), solids = d?.built.offers.volume;
    if (!d) continue;
    const datum = d.placed.offers.datum;
    if (datum && horiz) {
      const [ax, ay] = looks.line.a, L = band.length(looks.line) || 1, ux = (looks.line.b[0] - ax) / L, uy = (looks.line.b[1] - ay) / L;
      const p = datum.piece, dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], lD = Math.hypot(dx, dy) || 1;
      const cross = ux * dy - uy * dx;
      let xPos: number | null = null;
      if (Math.abs(cross / lD) >= 0.15) {
        const s = ((p.a[0] - ax) * uy - (p.a[1] - ay) * ux) / cross;
        if (s >= -0.05 && s <= 1.05) xPos = ((p.a[0] - ax) * dy - (p.a[1] - ay) * dx) / cross;
      } else if (Math.abs((-uy * dx + ux * dy) / lD) > 0.7) {
        xPos = ((p.a[0] + p.b[0]) / 2 - ax) * ux + ((p.a[1] + p.b[1]) / 2 - ay) * uy;
      }
      if (xPos !== null && Math.abs(px - xPos) <= SEC_NEAR && (!looks.cropped || (xPos >= -1 && xPos <= L + 1))) {
        const score = 1 + Math.abs(px - xPos) * 0.01;
        if (!best || score < best.score) best = { ref: { el: r.id, part: 'ref' }, on: { s: 'datum' }, score };
      }
      continue;
    }
    if (!solids?.length) continue;
    const isHole = r.shape.base === 'hole';
    const cut: { part: string; end?: 'a' | 'b' | null; x: number; d: number; z: ZRange }[] = [], seen: typeof cut = [];
    for (const part of d.built.parts) {
      if ('turn' in part.at) {
        for (const c of secCross(looks, part.at)) { const z = zAt(solids, c.q, part.z ?? d.placed.z); if (z) cut.push({ part: part.name, x: c.x, d: 0, z }); }
        for (const [end, q] of [['a', part.at.a], ['b', part.at.b]] as const) { const [x, dp] = band.st(looks.line, q), z = inSec(looks, x, dp) && zAt(solids, q, part.z ?? d.placed.z); if (z) seen.push({ part: part.name, end, x, d: dp, z }); }
      } else { const [x, dp] = band.st(looks.line, part.at), z = inSec(looks, x, dp) && zAt(solids, part.at, part.z ?? d.placed.z); if (z) seen.push({ part: part.name, end: null, x, d: dp, z }); }
    }
    for (const [how, list] of [['cut', cut], ['seen', seen]] as const) {
      if (!list.length) continue;
      let minX = Infinity, maxX = -Infinity;
      for (const e of list) {
        minX = Math.min(minX, e.x); maxX = Math.max(maxX, e.x);
        if (Math.abs(px - e.x) <= SEC_NEAR) {
          if (Math.abs(py - e.z[0]) <= SEC_NEAR) offer(r.id, e.part, how, 'low', e.end, e.d, 0, 0, isHole);
          if (Math.abs(py - e.z[1]) <= SEC_NEAR) offer(r.id, e.part, how, 'high', e.end, e.d, 0, 0, isHole);
          if (py >= e.z[0] - SEC_NEAR && py <= e.z[1] + SEC_NEAR) offer(r.id, e.part, how, 'low', e.end, e.d, 0, py - e.z[0], isHole);
        }
      }
      if (px >= minX - SEC_NEAR && px <= maxX + SEC_NEAR) {
        const near = list.reduce((a, b) => Math.abs(b.x - px) < Math.abs(a.x - px) ? b : a), dx = px - near.x;
        if (Math.abs(py - near.z[0]) <= SEC_NEAR) offer(r.id, near.part, how, 'low', near.end, near.d, dx, 0, isHole);
        if (Math.abs(py - near.z[1]) <= SEC_NEAR) offer(r.id, near.part, how, 'high', near.end, near.d, dx, 0, isHole);
      }
    }
  }
  if (best) return best;
  for (const r of look.store.project.records.values()) if (r.k === 'story' && Math.abs((r as StoryRecord).level - py) <= SEC_NEAR) return { on: { s: 'story', id: r.id } };
  return Math.abs(py) <= SEC_NEAR ? { on: { s: 'zero' } } : null;
}

function resolveSectionPoint(
  storedPt: Pt, link: PartRef | undefined, meta: SectionOn, looks: Looks,
  getPart: (ref: PartRef) => Part | null | undefined,
  getVolume: (id: Id) => readonly Solid[] | null | undefined,
  getStory: (id: Id) => StoryRecord | null | undefined,
): { readonly pt: Pt; readonly lost: boolean } {
  if (meta.s === 'zero') return { pt: [storedPt[0], 0], lost: false };
  if (meta.s === 'story') { const st = getStory(meta.id); return st ? { pt: [storedPt[0], st.level], lost: false } : { pt: storedPt, lost: true }; }
  if (!link) return { pt: storedPt, lost: false };
  const part = getPart(link), lost = { pt: storedPt, lost: true };
  if (!part) return lost;
  if (meta.s === 'datum') {
    if (!('turn' in part.at)) return lost;
    const [ax, ay] = looks.line.a, L = band.length(looks.line) || 1, ux = (looks.line.b[0] - ax) / L, uy = (looks.line.b[1] - ay) / L;
    const p = part.at, dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], lD = Math.hypot(dx, dy) || 1, cross = ux * dy - uy * dx;
    if (Math.abs(cross / lD) >= 0.15) return { pt: [((p.a[0] - ax) * dy - (p.a[1] - ay) * dx) / cross, storedPt[1]], lost: false };
    return { pt: [((p.a[0] + p.b[0]) / 2 - ax) * ux + ((p.a[1] + p.b[1]) / 2 - ay) * uy, storedPt[1]], lost: false };
  }
  let q: Pt, x: number;
  if (meta.s === 'cut') {
    const crosses = 'turn' in part.at ? secCross(looks, part.at) : [];
    if (!crosses.length) return lost;
    const want = storedPt[0] - (meta.dx ?? 0), c = crosses.reduce((a, b) => Math.abs(b.x - want) < Math.abs(a.x - want) ? b : a);
    q = c.q; x = c.x;
  } else {
    q = 'turn' in part.at ? (meta.end === 'b' ? part.at.b : part.at.a) : part.at;
    const [px, pd] = band.st(looks.line, q);
    if (!inSec(looks, px, pd)) return lost;
    x = px;
  }
  const zr = zAt(getVolume(link.el), q, part.z);
  return zr ? { pt: [x + (meta.dx ?? 0), (meta.z === 'high' ? zr[1] : zr[0]) + (meta.dz ?? 0)], lost: false } : lost;
}

/** What a clicked point sits on. A face that runs across the measuring direction wins, because it decides the figure. */
function partAt(p: Pt, u: Vec, story: Id, look: ModelView): { ref?: PartRef; on: On } | null {
  const looks = looksOf(look.store, { modules: look.modules } as never, story);
  if (looks) return sectionPartAt(p, u, looks, look);
  const vRec = look.store.get(story) as ViewRecord | undefined;
  if (vRec?.k === 'view' && (vRec.view === 'iso' || vRec.view === '3d')) {
    const f = v3PartAt(p, vRec, look);
    return f ? { ref: f.ref, on: f.on } : null;
  }
  let best: { ref: PartRef; on: On; score: number } | null = null;
  const offer = (el: Id, part: string, on: On, score: number) => { if (!best || score < best.score) best = { ref: { el, part }, on, score }; };
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || (r as ElementRecord).story !== story) continue;
    for (const { name, at } of look.derive.of(r.id)?.built.parts ?? []) {
      if (!('turn' in at)) { if (gap(at, p) < NEAR) offer(r.id, name, null, 0.5); continue; }
      const [s, t] = band.st(at, p), L = band.length(at);
      if (Math.abs(t) >= NEAR || s < -NEAR || s > L + NEAR) continue;
      const end: On = gap(at.a, p) < NEAR ? 'a' : gap(at.b, p) < NEAR ? 'b' : s;
      const d = band.directionAt(at, Math.max(0, Math.min(L, s)));
      // The reference line of an element counts only when there is no face, and the edge of a floor only when no wall stands there.
      offer(r.id, name, end, Math.abs(d[0] * u[0] + d[1] * u[1]) + (name === 'ref' ? 0.3 : 0) + (r.shape.base === 'area' ? 0.05 : 0) + (typeof end === 'number' ? 0.1 : 0));
    }
  }
  return best;
}

/** The two ends of a clicked wall when it runs along the measuring direction, otherwise its two faces there. Both ends and both faces without a direction. */
function wallPoints(p: Pt, u: Vec | null, story: Id, look: ModelView): Pt[] {
  let best = [p], near = REACH;
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || (r as ElementRecord).story !== story) continue;
    const d = look.derive.of(r.id), strip = d?.placed.strip;
    if (!strip) continue;
    const { axis, layers } = strip, [s, t] = band.st(axis, p), t0 = layers[0]!.t0, t1 = layers.at(-1)!.t1, L = band.length(axis);
    // The wall under the click, or the closest one beside it.
    const off = Math.hypot(Math.max(0, t0 - t, t - t1), Math.max(0, -s, s - L));
    if (off >= near) continue;
    near = off;
    const at = Math.max(0, Math.min(L, s)), v = band.directionAt(axis, at), faces = d.built.parts.flatMap(x => 'turn' in x.at && x.name.startsWith('face.') ? [x.at] : []);
    const face = faces.sort((a, b) => Math.abs(band.st(a, p)[1]) - Math.abs(band.st(b, p)[1]))[0] ?? axis;
    const ends = [face.a, face.b], sides = [band.at(axis, at, t0), band.at(axis, at, t1)];
    best = !u ? [...ends, ...sides] : Math.abs(v[0] * u[0] + v[1] * u[1]) > 0.7 ? ends : sides;
  }
  return best;
}

/** The measured points where their elements are now. */
const pointsNow = (
  stored: readonly Pt[],
  on: readonly On[],
  links: ElementRecord['links'],
  partOf: (ref: PartRef) => Part | null | undefined,
  looks?: Looks | null,
  volumeOf?: (id: Id) => readonly Solid[] | null | undefined,
  storyOf?: (id: Id) => StoryRecord | null | undefined,
): { readonly pts: Pt[]; readonly lost: boolean } => {
  let lost = false;
  const pts = stored.map((p, i): Pt => {
    const link = links?.[`to.${i}`], where = on[i];
    if (looks && isSectionOn(where)) {
      const r = resolveSectionPoint(p, link, where, looks, partOf, volumeOf ?? (() => null), storyOf ?? (() => null));
      if (r.lost) lost = true;
      return r.pt;
    }
    const part = link && partOf(link);
    if (!part) return p;
    if (!('turn' in part.at)) return part.at;
    const line = part.at as Piece;
    return where === 'a' || where == null ? line.a : where === 'b' ? line.b : typeof where === 'number' ? band.at(line, where, 0) : p;
  });
  return { pts, lost };
};

/** The measured points as they are now, and where the line runs. */
function measure(el: ResolvedElement, ask: Ask) {
  const stored = (el.shape as { pts: readonly Pt[] }).pts, on = el.set.on as readonly On[];
  const vRec = on.some(isView3dOn) ? ask.viewOf(ask.story.id) : null;
  if (vRec && (vRec.view === 'iso' || vRec.view === '3d')) {
    const items = stored.map((p, i) => {
      const link = el.links?.[`to.${i}`], where = on[i];
      const part = link && isView3dOn(where) ? ask.part(link) : null;
      const p3 = part && isView3dOn(where) ? partPoint3d(part, where) : null;
      return { p: p3 ? projectV3(p3, vRec) : p, p3 };
    });
    const u = direction(el.set.along, stored), n: Vec = [-u[1], u[0]], level = mean(stored, n) + (el.set.offset as number);
    const marks = items.map(it => ({ p: it.p, p3: it.p3, q: [it.p[0] + n[0] * (level - dot(it.p, n)), it.p[1] + n[1] * (level - dot(it.p, n))] as Pt })).sort((a, b) => dot(a.q, u) - dot(b.q, u));
    const lengths = marks.slice(1).map((m, i) => {
      const a = marks[i]!;
      return a.p3 && m.p3 ? Math.hypot(m.p3[0] - a.p3[0], m.p3[1] - a.p3[1], m.p3[2] - a.p3[2]) : dot(m.q, u) - dot(a.q, u);
    });
    return { u, n, marks, lost: false, lengths };
  }
  const looks = on.some(isSectionOn) ? ask.of(ask.story.id, 'looks') : null;
  const { pts, lost } = pointsNow(
    stored, on, el.links, ask.part, looks,
    id => ask.of(id, 'volume'),
    id => ask.storyOf(id),
  );
  const u = direction(el.set.along, stored), n: Vec = [-u[1], u[0]], level = mean(stored, n) + (el.set.offset as number);
  const marks = pts.map(p => { const q: Pt = [p[0] + n[0] * (level - dot(p, n)), p[1] + n[1] * (level - dot(p, n))]; return { p, q }; }).sort((a, b) => dot(a.q, u) - dot(b.q, u));
  return { u, n, marks, lost, lengths: undefined as readonly number[] | undefined };
}
const line = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });

function chain(marks: readonly { q: Pt }[], u: Vec, n: Vec, el: ResolvedElement, lost = false, lengths?: readonly number[]): PlanItem[] {
  const out: PlanItem[] = [], size = el.set.textSize as number, angle = Math.atan2(u[1], u[0]) * 180 / Math.PI;
  out.push({ t: 'line', pieces: [line(marks[0]!.q, marks.at(-1)!.q)], pen: lost ? 'above' : 'below' });
  // A 45 degree stroke, 2.4 paper mm, at every point.
  const d: Vec = [(u[0] + n[0]) * 0.85, (u[1] + n[1]) * 0.85];
  for (const { q } of marks) out.push({ t: 'line', pieces: [line([q[0] - d[0], q[1] - d[1]], [q[0] + d[0], q[1] + d[1]])], pen: 'edge', paper: q });
  marks.slice(1).forEach((m, i) => {
    const a = marks[i]!.q, mid: Pt = [(a[0] + m.q[0]) / 2, (a[1] + m.q[1]) / 2], length = lengths?.[i] ?? (dot(m.q, u) - dot(a, u));
    if (length < 0.5) return;
    out.push({ t: 'text', at: [mid[0] + n[0] * 0.8, mid[1] + n[1] * 0.8], text: units.show(length, el.set.unit as 'mm', el.set.unit === 'm' ? 2 : 0), size, angle, align: 'centre', paper: mid });
  });
  return out;
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Dimension', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: false }, idPrefix: 'dm', labelPrefix: 'DM', defaultLayer: 'l-dimensi',
  links: [{ name: 'to', many: true, whenGone: 'let-go' }], offers: [],
  settings: [
    { key: 'offset', type: 'mm', initial: 1000, group: 'position', placed: true },
    // 'auto' is settled when the dimension is drawn, from where the line is put.
    { key: 'along', type: 'choice', choices: ['auto', 'horizontal', 'vertical', 'aligned'], initial: 'auto', group: 'shape' },
    { key: 'unit', type: 'choice', choices: ['mm', 'cm', 'm'], initial: 'mm', group: 'look' },
    { key: 'textSize', type: 'mm', initial: 2.5, min: 1, max: 10, group: 'look' },
    { key: 'total', type: 'yes-no', initial: false, group: 'look' },
    { key: 'totalGap', type: 'mm', initial: 400, min: 1, max: 5000, group: 'look' },
    { key: 'on', type: 'object', initial: [], group: 'info' },
  ],
  place(el, ask) {
    const { marks } = measure(el, ask);
    return { box: growBox(boxOf(marks.map(m => line(m.p, m.q))), 500), z: [0, 0], offers: {} };
  },
  build(el, _placed, _joined, ask) {
    const { marks, lost } = measure(el, ask), a = marks[0]!.q, b = marks.at(-1)!.q;
    const issues: Issue[] = lost ? [{ code: 'reference-lost', level: 'warning', els: [el.id], at: a, say: 'This dimension lost an edge in the section. Move the section line back, or edit its points.' }] : [];
    return {
      offers: {}, quantities: [], issues, parts: [{ name: 'line', at: line(a, b) }],
      handles: [{ name: 'end.start', at: a, kind: 'end' }, { name: 'end.end', at: b, kind: 'end' }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) {
    const { u, n, marks, lost, lengths } = measure(el, ask), out = chain(marks, u, n, el, lost, lengths);
    const legPen = lost ? 'above' : 'below';
    for (const { p, q } of marks) {
      if (gap(p, q) < 1) continue;
      out.push({ t: 'line', pieces: [line(p, q)], pen: legPen });
      const d = band.directionAt(line(p, q), 0);
      out.push({ t: 'line', pieces: [line(q, [q[0] + d[0] * 1.5, q[1] + d[1] * 1.5])], pen: legPen, paper: q });
    }
    if (el.set.total && marks.length > 2) {
      // Further from the measured points than the chain.
      const k = (el.set.totalGap as number) * (dot(marks[0]!.q, n) >= dot(marks[0]!.p, n) ? 1 : -1);
      const ends = [marks[0]!, marks.at(-1)!].map(({ q }) => ({ q: [q[0] + n[0] * k, q[1] + n[1] * k] as Pt }));
      out.push(...chain(ends, u, n, el, lost));
    }
    return out;
  },
  commands: [
    model('dimension.draw', 'points:points sides?:points line:point along?:choice=auto|horizontal|vertical|aligned layer?:layer story?:story set?:settings', (tx, a, look) => {
      const { on: _, offset: __, ...set } = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id, at = a.line as Pt, walls = (a.sides ?? []) as Pt[];
      const inSec = !!looksOf(look.store, { modules: look.modules } as never, story);
      const all = (v: Vec | null) => [...(a.points as Pt[]), ...(inSec ? [] : walls.flatMap(p => wallPoints(p, v, story, look)))].filter((p, i, l) => !l.slice(0, i).some(q => gap(p, q) < 1));
      let pts = all(null);
      if (pts.length < 2) return no('zero-size', 'A dimension needs two different points.');
      let along = a.along ?? set.along ?? 'auto';
      if (along === 'auto') {
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const beside = at[0] < Math.min(...xs) || at[0] > Math.max(...xs), above = at[1] < Math.min(...ys) || at[1] > Math.max(...ys);
        along = above && !beside ? 'horizontal' : beside && !above ? 'vertical' : 'aligned';
        if (above && beside) along = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 'horizontal' : 'vertical';
      }
      // One slanting wall is measured along itself.
      if (!inSec && !a.points.length && walls.length === 1 && Math.abs(pts[1]![0] - pts[0]![0]) > 1 && Math.abs(pts[1]![1] - pts[0]![1]) > 1) along = 'aligned';
      let u = direction(along, pts);
      pts = all(u);
      if (along === 'aligned') u = direction(along, pts);
      pts.sort((p, q) => dot(p, u) - dot(q, u));
      const n: Vec = [-u[1], u[0]];
      const found = pts.map(p => partAt(p, u, story, look));
      ensureDefaults(tx, spec);
      tx.add({
        k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }),
        links: Object.fromEntries(found.flatMap((f, i) => f?.ref ? [[`to.${i}`, f.ref]] : [])),
        shape: { base: 'path', pts },
        set: { ...set, along, offset: dot(at, n) - mean(pts, n), on: found.map(f => f?.on ?? null) },
      });
    }),
    // toggle: takes away the point or the mark that is there, or adds one.
    model('dimension.editPoints', 'el?:element add?:point remove?:count line?:point toggle?:point', (tx, a, look) => {
      const el = a.el ? tx.element((a.el as PartRef).el)! : [...look.store.project.records.values()].filter((r): r is ElementRecord => r.k === KIND)
        .sort((x, y) => Number(y.id.replace(/\D/g, '')) - Number(x.id.replace(/\D/g, '')))[0];
      if (el?.k !== KIND) return no('not-found', 'Name the dimension to change.');
      const value = (key: string) => valueOf(tx, el, spec.settings.find(d => d.key === key)!);
      const stored = (el.shape as { pts: readonly Pt[] }).pts, on = value('on') as readonly On[], u = direction(value('along'), stored), n: Vec = [-u[1], u[0]];
      const looks = looksOf(look.store, { modules: look.modules } as never, el.story);
      let list = stored.map((p, i) => ({ p, ref: el.links?.[`to.${i}`], on: on[i] ?? null }));
      let level = mean(stored, n) + (value('offset') as number);
      if (a.line) level = dot(a.line as Pt, n);
      if (a.toggle) {
        const t = a.toggle as Pt;
        const { pts: now } = pointsNow(
          stored, on, el.links,
          ref => { const p = look.derive.of(ref.el)?.built.parts.find(x => x.name === ref.part); return p ? { ...p, z: p.z ?? look.derive.of(ref.el)?.placed.z } : null; },
          looks,
          id => look.derive.of(id)?.built.offers.volume,
          id => { const r = look.store.get(id); return r?.k === 'story' ? r as StoryRecord : null; },
        );
        // On the dimension line itself the nearest mark is meant.
        const far = (p: Pt) => Math.abs(dot(p, u) - dot(t, u)), i = Math.abs(dot(t, n) - level) < 5 ? now.reduce((k, p, j) => far(p) < far(now[k]!) ? j : k, 0) : now.findIndex(p => gap(p, t) < 5);
        a = { ...a, ...(i < 0 ? { add: t } : { remove: i }) };
      }
      if (a.remove !== undefined) {
        if (!list[a.remove] || list.length < 3) return no('bad-argument', 'A dimension keeps two points or more; points are counted from 0.');
        list = list.filter((_, i) => i !== a.remove);
      }
      if (a.add && !stored.some(q => gap(q, a.add) < 1)) {
        const f = partAt(a.add as Pt, u, el.story, look);
        list.push({ p: a.add as Pt, ref: f?.ref, on: f?.on ?? null });
      }
      const pts = list.map(x => x.p);
      tx.patch(el.id, { links: Object.fromEntries(list.flatMap((x, i) => x.ref ? [[`to.${i}`, x.ref]] : [])) });
      tx.patchShape(el.id, { pts });
      tx.patchSettings(el.id, { on: list.map(x => x.on), offset: level - mean(pts, n) });
    }),
  ],
  tools: [{
    id: 'dimension.chain', command: 'dimension.draw', mode: 'chain', then: 'again',
    steps: [
      { key: 'points', ask: 'point', many: true, prompt: 'Click points or walls to measure. Enter, or a click beside them, ends' },
      { key: 'line', ask: 'point', prompt: 'Click where the line goes' },
    ],
    calls(k, cursor) {
      const at = k.points.line ?? cursor, { set, layer } = k.settings, sides = k.sides ?? [], points = k.chain.filter(p => !sides.includes(p));
      return at && k.chain.length ? [{ cmd: 'dimension.draw', args: { points, sides, line: at, story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }, {
    id: 'dimension.points', command: 'dimension.editPoints', mode: 'change points', then: 'again',
    steps: [{ key: 'el', ask: 'element', only: { base: ['path'] }, prompt: 'Which dimension?' }, { key: 'at', ask: 'point', prompt: 'Click a new point, or a mark on the line to remove it. Esc ends' }],
    calls(k, cursor) {
      const el = k.parts.el?.el, at = k.points.at ?? cursor;
      return el && at ? [{ cmd: 'dimension.editPoints', args: { el, toggle: at } }] : null;
    },
  }],
};
export default spec;
