/**
 * Vector 3D/isometric drawing on a layout sheet, built from core/hidden.ts.
 * Zero raster images. Cached in a Web Worker keyed without frame position or zoom.
 */
import type { App } from '../app-types';
import type { DrawStyle, ElementRecord, HatchRecord, Id, LayerComboRecord, LayerRecord, MaterialRecord, Piece, PlacedView, PlanItem, Pt, StoryRecord, ViewRecord } from '../contracts';
import { clipLinesAgainstFaces, computeHidden, pointInFace, type HiddenCamera, type HiddenCut, type HiddenDrawing, type HiddenFace, type HiddenOptions, type HiddenSolid } from '../core/hidden';
import type { HiddenResponse } from '../core/hidden.worker';
import { looksOf } from '../core/looks';
import type { Picture } from '../core/section';
import { hatch } from '../draw/hatch';
import { merged, type Cmd } from '../draw/paths';
import { cutOfStory } from '../core/stories';
import { styles } from '../library/start';
import { EYE } from '../view3d/orbit';
import type { Op } from './paper';
import { centreOf, centreZOf, scaleOf } from './view';

const styleOf = (app: App, v: ViewRecord): DrawStyle => styles.find(x => x.id === v.style) ?? app.style.value;
const orbitOf = (v: ViewRecord) => v.orbit ?? (v.view === 'iso' ? { around: 225, up: 35.264 } : { around: 238, up: 32 });

function cutOf(app: App, v: ViewRecord): HiddenCut | undefined {
  const c = v.cut3d;
  if (!c || c.kind === 'off') return undefined;
  if (c.kind === 'z') return { kind: 'z', z: c.z };
  if (c.kind === 'story') {
    const st = app.store.get(c.story) as StoryRecord | undefined;
    return st ? { kind: 'z', z: cutOfStory(st).z } : undefined;
  }
  const lk = looksOf(app.store, app.host, c.section);
  if (!lk) return undefined;
  const { a, b } = lk.line, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  // Looks to the left of lk.line (normal points into the kept half-space).
  const n: readonly [number, number, number] = [-dy / len, dx / len, 0];
  return { kind: 'plane', at: [a[0], a[1], 0], normal: n };
}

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
  return JSON.stringify([
    app.store.rev, v.id, v.view, v.combo, v.style, v.stories3d ?? 'all',
    v.look3d ?? 'shaded', !!v.pattern3d, v.cut3d ?? null,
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

function hatchOpsForFace(
  app: App,
  face: HiddenFace,
  allFaces: readonly HiddenFace[],
  mode: 'iso' | '3d',
  mid: Pt,
  style: DrawStyle,
  scale: number,
): Cmd[] {
  const mat = app.store.get(face.mat) as MaterialRecord | undefined;
  const hid = mat?.hatch ?? 'none';
  if (!hid || hid === 'none' || hid === 'solid') return [];
  const rec = hid.startsWith('h-') ? (app.store.get(hid) as HatchRecord | undefined) : undefined;
  const reg = face.rings.map(r => r.map((pt, i) => ({ a: pt, b: r[(i + 1) % r.length]!, turn: 0 })));
  // Scale pattern spacing to paper mm
  const h = hatch(reg, hid, Math.max(1, scale / 100), rec, 1 / scale);
  if (!h.lines.length) return [];
  const segs: [Pt, Pt][] = h.lines.map(l => [[l[0], l[1]], [l[2], l[3]]]);
  const clipped = clipLinesAgainstFaces(segs, face.plane, allFaces, mode);
  const cmds: Cmd[] = [];
  for (const [a, b] of clipped) cmds.push(['M', mid[0] + a[0], mid[1] + a[1]], ['L', mid[0] + b[0], mid[1] + b[1]]);
  return cmds;
}

/** Turns a computed HiddenDrawing into vector paint Ops centered inside frame p. */
export function drawingToOps(app: App, v: ViewRecord, p: PlacedView, d: HiddenDrawing): Op[] {
  const mid: Pt = [p.at[0] + p.size[0] / 2, p.at[1] + p.size[1] / 2];
  const style = styleOf(app, v);
  const look = v.look3d ?? 'shaded';
  const mono = v.style === 'st-ded';
  const mode: 'iso' | '3d' = v.view === 'iso' ? 'iso' : '3d';
  const scale = scaleOf(app, p);
  const ops: Op[] = [];

  if (look !== 'lines') {
    for (const f of d.faces) {
      const cmds = faceCmds(f, mid);
      if (!cmds.length) continue;
      let colour: string;
      if (f.cut) colour = mono ? '#4a4a4e' : '#3a3a40';
      else if (look === 'white') colour = '#ffffff';
      else {
        const base = (app.store.get(f.mat) as MaterialRecord | undefined)?.colour ?? '#e4e4e7';
        colour = look === 'colour'
          ? (mono ? '#ededf0' : base)
          : (mono ? SHADED_MONO[f.tone]! : tintHex(base, f.tone));
      }
      ops.push({ t: 'fill', cmds, colour });
      // Two fills that touch leave a hair of light between them.
      if (f.flush) ops.push({ t: 'stroke', cmds, colour, width: 0.15, cap: 1 });
    }
  } else {
    // Lines-only still fills cut faces cleanly so cuts read unambiguously.
    for (const f of d.faces) if (f.cut) {
      const cmds = faceCmds(f, mid);
      if (cmds.length) ops.push({ t: 'fill', cmds, colour: '#4a4a4e' });
    }
  }

  if (v.pattern3d && look !== 'lines') {
    const hCmds: Cmd[] = [];
    for (const f of d.faces) if (!f.cut) hCmds.push(...hatchOpsForFace(app, f, d.faces, mode, mid, style, scale));
    if (hCmds.length) ops.push({ t: 'stroke', cmds: hCmds, colour: style.pens.hatch.colour, width: style.pens.hatch.width, cap: 1 });
  }

  const byKind = { edge: [] as Cmd[], step: [] as Cmd[], silhouette: [] as Cmd[], cut: [] as Cmd[] };
  for (const l of d.lines) {
    byKind[l.kind].push(['M', mid[0] + l.a[0], mid[1] + l.a[1]], ['L', mid[0] + l.b[0], mid[1] + l.b[1]]);
  }
  // Only the outline against the paper is heavy; what stands before something else is one step finer, folds are finest.
  const silW = style.pens.cut.width * 1.2;
  if (byKind.edge.length) ops.push({ t: 'stroke', cmds: byKind.edge, colour: style.pens.edge.colour, width: style.pens.skin.width, cap: 1 });
  if (byKind.step.length) ops.push({ t: 'stroke', cmds: byKind.step, colour: style.pens.edge.colour, width: style.pens.edge.width, cap: 1 });
  if (byKind.silhouette.length) ops.push({ t: 'stroke', cmds: byKind.silhouette, colour: style.pens.cut.colour, width: silW, cap: 1 });
  if (byKind.cut.length) ops.push({ t: 'stroke', cmds: byKind.cut, colour: style.pens.cut.colour, width: style.pens.cut.width, cap: 1 });
  return ops;
}

/** Layers show or don't at the same scale as in a section. */
function optionsOf(app: App, v: ViewRecord, p: PlacedView): HiddenOptions {
  const cut = cutOf(app, v);
  return { ...(cut && { cut }), faces: (v.look3d ?? 'shaded') !== 'lines' || !!cut, solid: merged(scaleOf(app, p), styleOf(app, v)) };
}

const flat = new WeakMap<App['store'], { readonly input: readonly unknown[]; readonly picture: Picture }>();
/** An isometric as a flat picture to work on, in millimetres of its own plane around its centre: what dimensions, texts and lines on it count in.
 *  Lines only, as what is hidden is gone already. */
export function documentPicture(app: Pick<App, 'store' | 'derive' | 'host'>, v: ViewRecord): Picture {
  const own = app as App, solids = collectSolids(own, v), input = [v, JSON.stringify(cutOf(own, v)), ...solids.map(s => s.solids)], old = flat.get(app.store);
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
  return drawingToOps(app, v, p, d);
}

// ───────────── lazy worker cache for screen layout rendering

interface CacheEntry { key: string; drawing?: HiddenDrawing; pending: boolean; reqId: number; ops?: { readonly of: HiddenDrawing; readonly look: string; readonly list: Op[] } }
/** Per open project: two projects may have frames with the same key. */
const caches = new WeakMap<App['store'], Map<string, CacheEntry>>();
const listeners = new Map<number, { entry: CacheEntry; key: string; onReady(): void }>();
let worker: Worker | null = null;
let workerFailed = false;
let nextReq = 1;

function getWorker(): Worker | null {
  if (worker || workerFailed || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('../core/hidden.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<HiddenResponse>) => {
      const slot = listeners.get(e.data.id);
      if (!slot) return;
      listeners.delete(e.data.id);
      if (slot.entry.reqId !== e.data.id) return;
      slot.entry.drawing = e.data.drawing;
      slot.entry.key = slot.key;
      slot.entry.pending = false;
      slot.onReady();
    };
    // Without the worker it is worked out here: slower, but never left waiting.
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      const waiting = [...listeners.values()];
      listeners.clear();
      for (const slot of waiting) { slot.entry.pending = false; slot.onReady(); }
    };
  } catch {
    workerFailed = true;
    worker = null;
  }
  return worker;
}

/**
 * Returns the latest cached vector ops for a placed 3D/iso view.
 * When stale, dispatches calculation to the hidden-line worker and keeps the previous ops visible until done.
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
    if (w) {
      const id = nextReq++;
      entry.reqId = id;
      entry.pending = true;
      listeners.set(id, { entry, key, onReady });
      w.postMessage({ id, solids, camera, options: opts });
    } else {
      entry.drawing = computeHidden(solids, camera, opts);
      entry.key = key;
      entry.pending = false;
    }
  }
  // Asked at every paint, and patterns take time: the same drawing at the same place is kept.
  const look = JSON.stringify([p.at, key]);
  if (entry.drawing && (entry.ops?.of !== entry.drawing || entry.ops.look !== look)) entry.ops = { of: entry.drawing, look, list: drawingToOps(app, v, p, entry.drawing) };
  return { ops: entry.ops?.list ?? [], pending: entry.pending };
}
