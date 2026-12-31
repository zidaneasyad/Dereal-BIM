/**
 * Vector 3D/isometric drawing on a layout sheet, built from core/hidden.ts.
 * Zero raster images. Cached in a Web Worker keyed without frame position or zoom.
 */
import type { App } from '../app-types';
import type { DrawShadow, DrawStyle, ElementRecord, HatchRecord, Id, LayerComboRecord, LayerRecord, MaterialRecord, Mm, Piece, PlacedView, PlanItem, Pt, Region, Solid, StoryRecord, ViewRecord } from '../contracts';
import { clipLinesAgainstFaces, computeHidden, makeProjector, pointInFace, type HiddenCamera, type HiddenDrawing, type HiddenFace, type HiddenOptions, type HiddenSolid, type P3 } from '../core/hidden';
import type { LookRequest, LookResponse } from '../core/look.worker';
import { faceShadows, planShadows, sunDir, type ShadowReceiver } from '../core/shadow';
import { behind, inSpace, joined, loopOf, patchesOf, planesOf, sliceItems, type Plane } from '../core/slice';
import type { Picture } from '../core/section';
import { blendHex, inkAt, onWhite, STEPS, widthAt } from '../draw/fade';
import { decimateStep, hatch } from '../draw/hatch';
import { flatten, merged, prepare, type Cmd } from '../draw/paths';
import { penColour, styleById } from '../draw/style';
import { EYE } from '../view3d/orbit';
import type { Op } from './paper';
import { centreOf, centreZOf, planOps, scaleOf } from './view';

const styleOf = (app: App, v: ViewRecord): DrawStyle => styleById(v.style, app.store) ?? app.style.value;
const orbitOf = (v: ViewRecord) => v.orbit ?? (v.view === 'iso' ? { around: 225, up: 35.264 } : { around: 238, up: 32 });

/** What the 3D view shows see-through as well. */
const GLASS = 'm-kaca';
const planesIn = (app: App, v: ViewRecord) => planesOf(app.store, app.host, v.cut3d);

function collectSolids(app: App, v: ViewRecord): HiddenSolid[] {
  const combo = app.store.get(v.combo) as LayerComboRecord | undefined;
  const hiddenSet = new Set(combo ? combo.hidden : []);
  const useCombo = !!combo;
  const lvl = (id: Id) => (app.store.get(id) as StoryRecord | undefined)?.level ?? 0;
  const maxLvl = lvl(v.story);
  const out: HiddenSolid[] = [];
  for (const r of app.store.project.records.values()) {
    if (!('shape' in r)) continue;
    const e = r as ElementRecord;
    if (app.store.element(e.story) || app.store.get(e.story)?.k === 'view' || app.store.get(e.story)?.k === 'master') continue;
    const layer = e.layer ?? app.host.modules.get(e.k)?.defaultLayer;
    if (layer && (useCombo ? hiddenSet.has(layer) : !!(app.store.get(layer) as LayerRecord | undefined)?.hidden)) continue;
    if (v.stories3d === 'up-to' && lvl(e.story) > maxLvl) continue;
    const d = app.derive.of(e.id);
    if (!d?.built.offers.volume?.length) continue;
    out.push({ id: e.id, solids: d.built.offers.volume, ...(layer && { layer }) });
  }
  return out;
}

export function cameraOf(app: App, v: ViewRecord, p: PlacedView): HiddenCamera {
  return {
    mode: v.view === 'iso' ? 'iso' : '3d',
    orbit: orbitOf(v),
    centre: centreOf(app, p, v),
    centreZ: centreZOf(app, p, v) ?? EYE,
    scale: scaleOf(app, p),
    size: p.size,
  };
}

/** Cache key deliberately omits frame position (p.at) and canvas zoom (mmPerPixel). */
export function hiddenDocCacheKey(app: App, v: ViewRecord, p: PlacedView): string {
  const cam = cameraOf(app, v, p);
  const sh = styleOf(app, v).shadow;
  return JSON.stringify([
    app.store.rev, v.id, v.view, v.combo, v.style, v.stories3d ?? 'all',
    v.look3d ?? 'shaded', !!v.pattern3d, v.cutFill3d ?? 'hatch', v.cut3d ?? null, v.fade ?? 'off', !!v.showGrid,
    sh?.on ? [sh.from, sh.up, sh.colour, sh.strength] : null,
    cam.orbit.around, cam.orbit.up, cam.centre[0], cam.centre[1], cam.centreZ,
    cam.scale, cam.size[0], cam.size[1],
  ]);
}

function tintHex(hex: string, tone: 0 | 1 | 2): string {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#e4e4e7';
  const k = tone === 2 ? 1.0 : tone === 1 ? 0.86 : 0.72;
  const ch = (i: number) => Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(i, i + 2), 16) * k)));
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(ch(1))}${h(ch(3))}${h(ch(5))}`;
}

const SHADED_MONO = ['#d2d2d5', '#e7e7ea', '#f7f7f8'] as const;

function faceCmds(face: HiddenFace, mid: Pt): Cmd[] {
  const cmds: Cmd[] = [];
  for (const r of face.rings) {
    if (r.length < 3) continue;
    cmds.push(['M', mid[0] + r[0]![0], mid[1] + r[0]![1]]);
    for (let i = 1; i < r.length; i++) cmds.push(['L', mid[0] + r[i]![0], mid[1] + r[i]![1]]);
    cmds.push(['Z']);
  }
  return cmds;
}

const hatchIn = (app: App, id: Id) => id.startsWith('h-') ? app.store.get(id) as HatchRecord | undefined : undefined;
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Lines of a pattern keep at least this distance on paper. */
const CLOSE = 0.5;
/** The pattern of the material, lying on its face in real size: joints run on over the corner of two faces in one plane. */
function patternOn(app: App, face: HiddenFace, all: readonly HiddenFace[], mode: 'iso' | '3d', to: (p: P3) => Pt, scale: number): (readonly [Pt, Pt])[] {
  const mat = app.store.get(face.mat) as MaterialRecord | undefined, id = mat?.surface ?? (mat?.hatch.startsWith('f-') || mat?.hatch.startsWith('h-') ? mat.hatch : undefined), n = face.normal;
  if (!id || id === 'none' || !face.rings3) return [];
  const flat = Math.hypot(n[0], n[1]), u: P3 = flat > 1e-3 ? [-n[1] / flat, n[0] / flat, 0] : [1, 0, 0], v: P3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const w = dot(face.rings3[0]![0]!, n), back = (x: number, y: number) => to([u[0] * x + v[0] * y + n[0] * w, u[1] * x + v[1] * y + n[1] * w, u[2] * x + v[2] * y + n[2] * w]);
  const { lines, gap } = hatch(face.rings3.map(r => loopOf(r.map((p): Pt => [dot(p, u), dot(p, v)]))), id, scale, hatchIn(app, id), 1, { size: mat?.surfaceSize, dir: mat?.surfaceDir, surface: true });
  // Seen at a sharp angle or from afar the lines would run together into black: then only every second, fourth ... one stays, then none.
  const kept = lines.flatMap((l): (readonly [Pt, Pt])[] => {
    const long = Math.hypot(l[2] - l[0], l[3] - l[1]) || 1, x = -(l[3] - l[1]) / long, y = (l[2] - l[0]) / long, mx = (l[0] + l[2]) / 2, my = (l[1] + l[3]) / 2;
    const a = back(l[0], l[1]), b = back(l[2], l[3]), m = back(mx, my), o = back(mx + x * gap, my + y * gap), wide = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const apart = Math.abs((o[0] - m[0]) * (b[1] - a[1]) - (o[1] - m[1]) * (b[0] - a[0])) / wide;
    const every = decimateStep(apart, CLOSE);
    // A joint shorter than that would only be a dot.
    return wide < CLOSE || every === 0 || (every > 1 && Math.round((mx * x + my * y) / gap) % every) ? [] : [[a, b]];
  });
  return clipLinesAgainstFaces(kept, face.plane, all, mode);
}

interface CurvedSeg { readonly el: Id; readonly a: Pt; readonly b: Pt; readonly ta: Pt; readonly tb: Pt }

const dot2 = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const neg2 = (a: Pt): Pt => [-a[0], -a[1]];
const unit2 = (x: number, y: number): Pt => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const alignTan = (t: Pt, dx: number, dy: number): Pt => (t[0] * dx + t[1] * dy < 0 ? neg2(t) : t);

/** Fits tangent-matched cubic Bezier commands through a polyline within tol mm on paper. */
function fitBezier(pts: readonly Pt[], tans: readonly Pt[], lo: number, hi: number, out: Cmd[], tol = 0.03): void {
  const p0 = pts[lo]!, p1 = pts[hi]!, t0 = tans[lo]!, t1 = tans[hi]!;
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], chord = Math.hypot(dx, dy);
  if (hi - lo <= 1) {
    const k = chord / 3;
    out.push(['C', p0[0] + t0[0] * k, p0[1] + t0[1] * k, p1[0] - t1[0] * k, p1[1] - t1[1] * k, p1[0], p1[1]]);
    return;
  }
  const midIdx = (lo + hi) >> 1, pm = pts[midIdx]!;
  const rx = (8 / 3) * (pm[0] - (p0[0] + p1[0]) / 2);
  const ry = (8 / 3) * (pm[1] - (p0[1] + p1[1]) / 2);
  // Solve a*t0 - b*t1 = r.
  const det = t0[0] * (-t1[1]) - t0[1] * (-t1[0]);
  let a = chord / 3, b = chord / 3;
  if (Math.abs(det) > 1e-4) {
    const sa = (rx * (-t1[1]) - ry * (-t1[0])) / det;
    const sb = (t0[0] * ry - t0[1] * rx) / det;
    if (sa > 0 && sb > 0 && sa <= chord * 1.5 && sb <= chord * 1.5) { a = sa; b = sb; }
  }
  const c1x = p0[0] + t0[0] * a, c1y = p0[1] + t0[1] * a;
  const c2x = p1[0] - t1[0] * b, c2y = p1[1] - t1[1] * b;
  // Chord-length parameterization check at every interior sample.
  let total = 0;
  const acc: number[] = [0];
  for (let i = lo + 1; i <= hi; i++) { total += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]); acc.push(total); }
  let ok = total > 1e-6;
  if (ok) {
    for (let i = lo + 1; i < hi; i++) {
      const t = acc[i - lo]! / total, u = 1 - t;
      const bx = u * u * u * p0[0] + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * p1[0];
      const by = u * u * u * p0[1] + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * p1[1];
      if (Math.hypot(bx - pts[i]![0], by - pts[i]![1]) > tol) { ok = false; break; }
    }
  }
  if (ok) {
    out.push(['C', c1x, c1y, c2x, c2y, p1[0], p1[1]]);
    return;
  }
  fitBezier(pts, tans, lo, midIdx, out, tol);
  fitBezier(pts, tans, midIdx, hi, out, tol);
}

/** Chains touching curved segments with matching tangents and emits smooth cubic Bezier commands. */
function emitCurvedChains(segs: readonly CurvedSeg[], out: Cmd[]): void {
  const used = new Uint8Array(segs.length);
  const eps = 0.05;
  const near = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= eps;
  const findNext = (el: Id, end: Pt, tan: Pt): { idx: number; rev: boolean } | null => {
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      const s = segs[i]!;
      if (s.el !== el) continue;
      if (near(s.a, end) && dot2(s.ta, tan) > 0.85) return { idx: i, rev: false };
      if (near(s.b, end) && dot2(neg2(s.tb), tan) > 0.85) return { idx: i, rev: true };
    }
    return null;
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const first = segs[i]!;
    const pts: Pt[] = [first.a, first.b];
    const tans: Pt[] = [first.ta, first.tb];
    // Grow forward
    for (;;) {
      const nxt = findNext(first.el, pts.at(-1)!, tans.at(-1)!);
      if (!nxt) break;
      used[nxt.idx] = 1;
      const s = segs[nxt.idx]!;
      pts.push(nxt.rev ? s.a : s.b);
      tans.push(nxt.rev ? neg2(s.ta) : s.tb);
    }
    // Grow backward
    for (;;) {
      const prv = findNext(first.el, pts[0]!, neg2(tans[0]!));
      if (!prv) break;
      used[prv.idx] = 1;
      const s = segs[prv.idx]!;
      pts.unshift(prv.rev ? s.b : s.a);
      tans.unshift(prv.rev ? s.tb : neg2(s.ta));
    }
    out.push(['M', pts[0]![0], pts[0]![1]]);
    fitBezier(pts, tans, 0, pts.length - 1, out);
  }
}

/** Turns a computed HiddenDrawing into vector paint Ops centered inside frame p. */
export function drawingToOps(
  app: App,
  v: ViewRecord,
  p: PlacedView,
  d: HiddenDrawing,
  solids = collectSolids(app, v),
  precomputedShadows?: ReadonlyMap<number, readonly (readonly (readonly P3[])[])[]>,
): Op[] {
  const mid: Pt = [p.at[0] + p.size[0] / 2, p.at[1] + p.size[1] / 2];
  const style = styleOf(app, v);
  const look = v.look3d ?? 'shaded', fade = v.fade ?? style.fade ?? 'off';
  const mono = v.style === 'st-ded';
  const mode: 'iso' | '3d' = v.view === 'iso' ? 'iso' : '3d';
  const scale = scaleOf(app, p);
  const ops: Op[] = [];
  const proj = makeProjector(cameraOf(app, v, p)), onPaper = (q: P3): Pt => { const o = proj.projectPoint(q); return [mid[0] + o.x, mid[1] + o.y]; };

  // How far away something is, from 0 to 1, over everything that is seen.
  let near = Infinity, far = -Infinity;
  const away = (q: P3) => -dot(q, proj.back), eye = -dot(proj.eye, proj.back);
  if (fade !== 'off') for (const l of d.lines) for (const q of [l.a3, l.b3]) { const k = away(q); if (k < near) near = k; if (k > far) far = k; }
  const depth = (k: number) => far > near ? Math.max(0, Math.min(1, (k - near) / (far - near))) : 0, faceDepth = (k: number) => depth(mode === 'iso' ? eye + k : eye - 1 / k);
  const steps = fade === 'off' ? 1 : STEPS, step = (t: number) => Math.min(steps - 1, Math.floor(t * steps));
  const inks = <T,>(make: () => T) => Array.from({ length: steps }, make);
  /** One pen in every step of distance, the farthest first. */
  const strokes = (list: readonly Cmd[][], colour: string, width: number) => {
    for (let i = steps - 1; i >= 0; i--) if (list[i]!.length) { const t = steps > 1 ? i / (steps - 1) : 0; ops.push({ t: 'stroke', cmds: list[i]!, colour: onWhite(colour, inkAt(fade, t)), width: widthAt(fade, width, t), cap: 1 }); }
  };

  const planes = planesIn(app, v), open = planes.filter(p => proj.frontFacing([-p.normal[0], -p.normal[1], -p.normal[2]], p.at));
  const only = style.colour?.only, hasOnly = !!only?.length;
  const paperCol = style.colour?.paper;
  if (paperCol) ops.push({ t: 'fill', cmds: [['M', p.at[0], p.at[1]], ['L', p.at[0] + p.size[0], p.at[1]], ['L', p.at[0] + p.size[0], p.at[1] + p.size[1]], ['L', p.at[0], p.at[1] + p.size[1]], ['Z']], colour: paperCol });
  /** Whether it lies on a cut that is seen from its open side. */
  const shown = (q: P3) => open.some(p => Math.abs(behind(p, q)) < 0.5);
  const shadow = style.shadow;
  const shadowOn = !!(shadow?.on && shadow.strength > 0 && !hasOnly);
  let shadowMap = precomputedShadows;
  if (shadowOn && !shadowMap) {
    const receivers: ShadowReceiver[] = [];
    d.faces.forEach((f, idx) => {
      if (!f.cut && f.tone !== 0 && f.rings3) receivers.push({ id: idx, n: f.normal, rings3: f.rings3 });
    });
    if (receivers.length) shadowMap = faceShadows(solids.flatMap(s => s.solids), receivers, shadow!);
  }
  d.faces.forEach((f, idx) => {
    // Seen from the open side, the cut itself is drawn over everything at the end.
    if (f.cut ? open.some(p => dot(p.normal, f.normal) < -0.9999) : look === 'lines' && !style.tone && !hasOnly) return;
    const cmds = faceCmds(f, mid);
    if (!cmds.length) return;
    let colour: string;
    const base = (app.store.get(f.mat) as MaterialRecord | undefined)?.colour ?? '#e4e4e7';
    if (hasOnly) {
      colour = only!.includes(f.el) ? base : (paperCol ?? '#ffffff');
    } else if (f.cut) {
      colour = style.poche === 'colour' ? (style.cutColour ?? '#c83e3b') : mono ? '#4a4a4e' : '#3a3a40';
    } else if (style.tone) {
      colour = onWhite([style.tone.dark, style.tone.light, style.tone.top][f.tone]!, fade === 'off' ? 1 : inkAt(fade, faceDepth(f.depth)));
    } else if (look === 'white') {
      colour = '#ffffff';
    } else {
      colour = onWhite(look === 'colour'
        ? (mono ? '#ededf0' : base)
        : (mono ? SHADED_MONO[f.tone]! : tintHex(base, f.tone)), fade === 'off' ? 1 : inkAt(fade, faceDepth(f.depth)));
    }
    ops.push({ t: 'fill', cmds, colour });
    // Two fills that touch leave a hair of light between them.
    if (f.flush || style.tone) ops.push({ t: 'stroke', cmds, colour, width: f.flush ? 0.15 : 0.1, cap: 1 });
    // Sharp cast shadow immediately after its lit receiver face fill (never on dark/cut faces).
    const shRegs = shadowOn && !f.cut && f.tone !== 0 ? shadowMap?.get(idx) : undefined;
    if (shRegs) {
      const shCol = blendHex(colour, shadow!.colour, shadow!.strength);
      for (const rings3 of shRegs) {
        const scmds: Cmd[] = [];
        for (const rg of rings3) {
          if (rg.length < 3) continue;
          const p0 = onPaper(rg[0]!);
          scmds.push(['M', p0[0], p0[1]]);
          for (let i = 1; i < rg.length; i++) { const pi = onPaper(rg[i]!); scmds.push(['L', pi[0], pi[1]]); }
          scmds.push(['Z']);
        }
        if (scmds.length) ops.push({ t: 'fill', cmds: scmds, colour: shCol });
      }
    }
  });

  if ((v.pattern3d || style.surface3d) && look !== 'lines' && !hasOnly) {
    const lines = inks((): Cmd[] => []);
    for (const f of d.faces) if (!f.cut) for (const [a, b] of patternOn(app, f, d.faces, mode, q => { const o = proj.projectPoint(q); return [o.x, o.y]; }, scale)) {
      const k = f.plane.A * (a[0] + b[0]) / 2 + f.plane.B * (a[1] + b[1]) / 2 + f.plane.C;
      lines[step(faceDepth(k))]!.push(['M', mid[0] + a[0], mid[1] + a[1]], ['L', mid[0] + b[0], mid[1] + b[1]]);
    }
    strokes(lines, penColour(style, 'hatch', 'light'), style.pens.hatch.width);
  }

  const byKind = { edge: inks((): Cmd[] => []), step: inks((): Cmd[] => []), silhouette: inks((): Cmd[] => []), cut: inks((): Cmd[] => []) };
  const curvedByKind = { edge: inks((): CurvedSeg[] => []), step: inks((): CurvedSeg[] => []), silhouette: inks((): CurvedSeg[] => []), cut: inks((): CurvedSeg[] => []) };
  for (const l of d.lines) {
    if (l.kind === 'cut' && shown(l.a3) && shown(l.b3)) continue;
    const a = depth(away(l.a3)), b = depth(away(l.b3)), from = step(Math.min(a, b)), to = l.kind === 'cut' ? from : step(Math.max(a, b));
    const p0: Pt = [mid[0] + l.a[0], mid[1] + l.a[1]], p1: Pt = [mid[0] + l.b[0], mid[1] + l.b[1]];
    if (l.curved && l.ta && l.tb && from === to) {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      curvedByKind[l.kind][from]!.push({
        el: l.el, a: p0, b: p1,
        ta: alignTan(unit2(l.ta[0], l.ta[1]), dx, dy),
        tb: alignTan(unit2(l.tb[0], l.tb[1]), dx, dy),
      });
      continue;
    }
    const put = (i: number, q0: Pt, q1: Pt) => byKind[l.kind][i]!.push(['M', ...q0], ['L', ...q1]);
    if (from === to) { put(from, p0, p1); continue; }
    // A line that runs away from me gets lighter on its way.
    const at = (t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return onPaper([0, 1, 2].map(i => l.a3[i]! + (l.b3[i]! - l.a3[i]!) * k) as unknown as P3); };
    for (let i = from; i <= to; i++) put(i, at(Math.max(Math.min(a, b), i / steps)), at(Math.min(Math.max(a, b), (i + 1) / steps)));
  }
  for (const k of ['edge', 'step', 'silhouette', 'cut'] as const) {
    for (let i = 0; i < steps; i++) if (curvedByKind[k][i]!.length) emitCurvedChains(curvedByKind[k][i]!, byKind[k][i]!);
  }
  // Only the outline against the paper is heavy; what stands before something else is one step finer, folds are finest. Beside a cut only the cut is heavy.
  const { cut, edge, skin } = style.pens;
  const edgeCol = penColour(style, 'edge', 'light');
  const cutCol = penColour(style, 'cut', 'light');
  const lightCol = style.colour?.lightOnDark;
  const isDarkHex = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex) && (0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16)) / 255 < 0.38;
  const paperDark = !!paperCol && isDarkHex(paperCol);
  const darkFaces = lightCol && !paperDark ? d.faces.filter(f => !f.cut && f.tone === 0).map(f => f.rings.map(r => r.map(([x, y]) => ({ x, y })))) : [];
  if (lightCol && (paperDark || darkFaces.length)) {
    const onDarkEdge = inks((): Cmd[] => []), onLightEdge = inks((): Cmd[] => []);
    for (const l of d.lines) {
      if (l.kind !== 'edge' && l.kind !== 'step') continue;
      const mx = (l.a[0] + l.b[0]) / 2, my = (l.a[1] + l.b[1]) / 2;
      const hitDark = paperDark || darkFaces.some(rg => pointInFace(rg, mx, my, 0.2));
      const idx = step(Math.min(depth(away(l.a3)), depth(away(l.b3))));
      (hitDark ? onDarkEdge : onLightEdge)[idx]!.push(['M', mid[0] + l.a[0], mid[1] + l.a[1]], ['L', mid[0] + l.b[0], mid[1] + l.b[1]]);
    }
    strokes(onLightEdge, edgeCol, skin.width);
    strokes(onDarkEdge, lightCol, skin.width);
  } else {
    strokes(byKind.edge, edgeCol, skin.width);
    strokes(byKind.step, edgeCol, edge.width);
  }
  strokes(byKind.silhouette, planes.length ? edgeCol : cutCol, planes.length ? edge.width * 1.2 : cut.width * 1.2);
  strokes(byKind.cut, cutCol, cut.width);

  // Vector datum lines at active storey level (also exported cleanly as lines in PDF).
  if (v.showGrid === true) {
    const zLvl = (app.store.get(v.story) as StoryRecord | undefined)?.level ?? 0;
    const dCmds: Cmd[] = [];
    for (const r of app.store.project.records.values()) {
      if (!('shape' in r)) continue;
      const layer = r.layer ?? app.host.modules.get(r.k)?.defaultLayer;
      if (layer && (app.store.get(layer) as LayerRecord | undefined)?.hidden) continue;
      const dm = app.derive.of(r.id)?.placed.offers.datum;
      if (!dm) continue;
      const a3: P3 = [dm.piece.a[0], dm.piece.a[1], zLvl], b3: P3 = [dm.piece.b[0], dm.piece.b[1], zLvl];
      const pa = proj.projectPoint(a3), pb = proj.projectPoint(b3);
      const clipped = clipLinesAgainstFaces([[[pa.x, pa.y], [pb.x, pb.y]]], { A: 0, B: 0, C: (pa.d + pb.d) / 2, near: Math.min(pa.d, pb.d), far: Math.max(pa.d, pb.d) }, d.faces, mode);
      for (const [q0, q1] of clipped) dCmds.push(['M', mid[0] + q0[0], mid[1] + q0[1]], ['L', mid[0] + q1[0], mid[1] + q1[1]]);
      for (const [which, pt] of [['start', pa], ['end', pb]] as const) {
        if (dm.bubbles !== 'both' && dm.bubbles !== which) continue;
        const cx = mid[0] + pt.x, cy = mid[1] + pt.y, rad = dm.bubble / 2, ts = dm.bubble * 0.45;
        ops.push(
          { t: 'fill', cmds: [['M', cx + rad, cy], ['A', cx, cy, rad, 0, Math.PI * 2]], colour: '#ffffff' },
          { t: 'stroke', cmds: [['M', cx + rad, cy], ['A', cx, cy, rad, 0, Math.PI * 2]], colour: style.pens.reference.colour, width: style.pens.edge.width },
          { t: 'text', at: [cx, cy - ts * 0.35], text: dm.label, size: ts, align: 'centre', colour: style.pens.cut.colour },
        );
      }
    }
    if (dCmds.length) ops.push({ t: 'stroke', cmds: dCmds, colour: style.pens.reference.colour, width: style.pens.reference.width, dash: style.pens.reference.dash, cap: 1 });
  }

  // Nothing that stays lies before a cut, so their order doesn't matter.
  const cutStyle: DrawStyle = v.cutFill3d === 'solid' ? { ...style, poche: 'solid' } : style;
  for (const plane of open) {
    // The same drawing as a section makes of it, laid on the plane.
    const priority = (id: Id) => (app.store.get(id) as MaterialRecord | undefined)?.priority ?? 0;
    const level = (l: readonly Piece[]) => l.flatMap(x => x.turn ? loopOf(flatten([x, { a: x.b, b: x.a, turn: 0 }])).slice(0, -1) : [x]);
    const items = sliceItems(joined(patchesOf(solids, plane, planes.filter(p => p !== plane)), priority).map(j => ({ ...j, r: j.r.map(level) })), priority);
    const sheet = prepare(items, { scale, style: cutStyle, hatchOf: id => { const h = (app.store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal'; return { id: h, record: hatchIn(app, h) }; } });
    ops.push(...planOps([sheet], cutStyle, scale, [0, 0], mid, undefined, (x, y) => onPaper(inSpace(plane, x, y))));
  }
  return ops;
}

/** Layers show or don't at the same scale as in a section. */
function optionsOf(app: App, v: ViewRecord, p: PlacedView): HiddenOptions {
  const planes = planesIn(app, v);
  const st = styleOf(app, v);
  const sh = st.shadow?.on && st.shadow.strength > 0 ? st.shadow : undefined;
  return {
    ...(planes.length && { cut: planes.map(({ at, normal }: Plane) => ({ kind: 'plane' as const, at, normal })) }),
    faces: (v.look3d ?? 'shaded') !== 'lines' || planes.length > 0 || !!st.tone || !!sh,
    ...((v.pattern3d || sh) && { space: true }),
    ...(sh && { sun: sunDir(sh.from, sh.up) }),
    clear: [GLASS],
    solid: merged(scaleOf(app, p), st),
  };
}

const flat = new WeakMap<App['store'], { readonly input: readonly unknown[]; readonly picture: Picture }>();
/** An isometric as a flat picture to work on, in millimetres of its own plane around its centre: what dimensions, texts and lines on it count in.
 *  Lines only, as what is hidden is gone already. */
export function documentPicture(app: Pick<App, 'store' | 'derive' | 'host'>, v: ViewRecord): Picture {
  const own = app as App, solids = collectSolids(own, v), input = [v, JSON.stringify(planesIn(own, v)), ...solids.map(s => s.solids)], old = flat.get(app.store);
  if (old && old.input.length === input.length && old.input.every((x, i) => x === input[i])) return old.picture;
  const p: PlacedView = { key: '', view: v.id, at: [0, 0], size: [140, 100], scale: v.scale, centre: v.centre, centreZ: v.centreZ ?? EYE };
  const d = computeHidden(solids, cameraOf(own, v, p), { ...optionsOf(own, v, p), faces: true }), k = v.scale;
  const big = (q: Pt): Pt => [q[0] * k, q[1] * k], piece = (l: HiddenDrawing['lines'][number]): Piece => ({ a: big(l.a), b: big(l.b), turn: 0 });
  const items = (list: HiddenDrawing['lines']): PlanItem[] => (['edge', 'step', 'silhouette', 'cut'] as const).flatMap((kind): PlanItem[] => {
    const pieces = list.filter(l => l.kind === kind).map(piece);
    return pieces.length ? [{ t: 'line', pieces, pen: kind === 'edge' ? 'skin' : kind === 'step' ? 'edge' : 'cut' }] : [];
  });
  const picture: Picture = {
    items: items(d.lines), box: d.box.map(n => n * k) as unknown as Picture['box'],
    points: d.lines.flatMap(l => [big(l.a), big(l.b)]), lines: d.lines.map(piece),
    of: id => items(d.lines.filter(l => l.el === id)),
    at: q => d.faces.findLast(f => pointInFace(f.rings.map(r => r.map(([x, y]) => ({ x, y }))), q[0] / k, q[1] / k))?.el ?? null,
  };
  flat.set(app.store, { input, picture });
  return picture;
}

/** Synchronous vector 3D ops (used by PDF publish and tests). */
export function hiddenDocOps(app: App, v: ViewRecord, p: PlacedView): Op[] {
  const solids = collectSolids(app, v);
  const camera = cameraOf(app, v, p);
  const d = computeHidden(solids, camera, optionsOf(app, v, p));
  return drawingToOps(app, v, p, d, solids);
}

// ───────────── lazy worker cache for screen layout rendering

interface CacheEntry {
  key: string;
  drawing?: HiddenDrawing;
  shadows?: ReadonlyMap<number, readonly (readonly (readonly P3[])[])[]>;
  pending: boolean;
  reqId: number;
  ops?: { readonly of: HiddenDrawing; readonly look: string; readonly list: Op[] };
}
interface PlanShadowEntry { key: string; regions?: readonly Region[]; pending: boolean; reqId: number }
/** Per open project: two projects may have frames with the same key. */
const caches = new WeakMap<App['store'], Map<string, CacheEntry>>();
const planShadowCaches = new WeakMap<App['store'], Map<string, PlanShadowEntry>>();
const hiddenListeners = new Map<number, { entry: CacheEntry; key: string; onReady(): void }>();
const planListeners = new Map<number, { entry: PlanShadowEntry; key: string; onReady(): void }>();
let worker: Worker | null = null;
let workerFailed = false;
let nextReq = 1;

function getWorker(): Worker | null {
  if (worker || workerFailed || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('../core/look.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<LookResponse>) => {
      const msg = e.data;
      if (msg.kind === 'hidden') {
        const slot = hiddenListeners.get(msg.id);
        if (!slot) return;
        hiddenListeners.delete(msg.id);
        if (slot.entry.reqId !== msg.id) return;
        slot.entry.drawing = msg.drawing;
        slot.entry.shadows = msg.shadows ? new Map(msg.shadows) : undefined;
        slot.entry.key = slot.key;
        slot.entry.pending = false;
        slot.onReady();
        return;
      }
      const slot = planListeners.get(msg.id);
      if (!slot) return;
      planListeners.delete(msg.id);
      if (slot.entry.reqId !== msg.id) return;
      slot.entry.regions = msg.regions;
      slot.entry.key = slot.key;
      slot.entry.pending = false;
      slot.onReady();
    };
    // Without the worker it is worked out here: slower, but never left waiting.
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      const waitingH = [...hiddenListeners.values()];
      const waitingP = [...planListeners.values()];
      hiddenListeners.clear();
      planListeners.clear();
      for (const slot of waitingH) { slot.entry.pending = false; slot.onReady(); }
      for (const slot of waitingP) { slot.entry.pending = false; slot.onReady(); }
    };
  } catch {
    workerFailed = true;
    worker = null;
  }
  return worker;
}

/**
 * Returns the latest cached vector ops for a placed 3D/iso view.
 * When stale, dispatches calculation to look.worker.ts and keeps the previous ops visible until done.
 */
export function requestHiddenDoc(app: App, v: ViewRecord, p: PlacedView, onReady: () => void): { readonly ops: Op[]; readonly pending: boolean } {
  const key = hiddenDocCacheKey(app, v, p);
  let cache = caches.get(app.store);
  if (!cache) caches.set(app.store, cache = new Map());
  let entry = cache.get(p.key);
  if (!entry) cache.set(p.key, entry = { key: '', pending: false, reqId: 0 });
  if (entry.key !== key && !entry.pending) {
    const w = getWorker();
    const solids = collectSolids(app, v);
    const camera = cameraOf(app, v, p);
    const opts = optionsOf(app, v, p);
    const sh = styleOf(app, v).shadow;
    const shadow = sh?.on && sh.strength > 0 ? sh : undefined;
    if (w) {
      const id = nextReq++;
      entry.reqId = id;
      entry.pending = true;
      hiddenListeners.set(id, { entry, key, onReady });
      const msg: LookRequest = { kind: 'hidden', id, solids, camera, options: opts, ...(shadow && { shadow }) };
      w.postMessage(msg);
    } else {
      entry.drawing = computeHidden(solids, camera, opts);
      entry.shadows = undefined;
      entry.key = key;
      entry.pending = false;
    }
  }
  // Asked at every paint, and patterns take time: the same drawing at the same place is kept.
  const look = JSON.stringify([p.at, key]);
  if (entry.drawing && (entry.ops?.of !== entry.drawing || entry.ops.look !== look)) {
    entry.ops = { of: entry.drawing, look, list: drawingToOps(app, v, p, entry.drawing, undefined, entry.shadows) };
  }
  return { ops: entry.ops?.list ?? [], pending: entry.pending };
}

const NONE: readonly Region[] = [];
/** Offloads heavy plan shadow calculation to look.worker.ts, returning cached regions while recomputing. */
export function requestPlanShadow(
  app: App,
  cacheKey: string,
  solids: readonly Solid[],
  groundZ: Mm,
  shadow: DrawShadow,
  rooms: readonly Region[],
  onReady: () => void,
): { readonly regions: readonly Region[]; readonly pending: boolean } {
  let cache = planShadowCaches.get(app.store);
  if (!cache) planShadowCaches.set(app.store, cache = new Map());
  let entry = cache.get(cacheKey);
  const fullKey = `${app.store.rev}:${cacheKey}:${shadow.from}:${shadow.up}:${shadow.strength}:${shadow.insideRooms ? 1 : 0}`;
  if (!entry) cache.set(cacheKey, entry = { key: '', pending: false, reqId: 0 });
  if (entry.key !== fullKey && !entry.pending) {
    const w = getWorker();
    if (w) {
      const id = nextReq++;
      entry.reqId = id;
      entry.pending = true;
      planListeners.set(id, { entry, key: fullKey, onReady });
      const msg: LookRequest = { kind: 'planShadow', id, solids, groundZ, shadow, rooms };
      w.postMessage(msg);
    } else {
      entry.regions = planShadows(solids, groundZ, shadow, rooms);
      entry.key = fullKey;
      entry.pending = false;
    }
  }
  return { regions: entry.regions ?? NONE, pending: entry.pending };
}
