/** Two stacked canvases. base: background, backdrop, drawing. live: guides, preview, selection, hover, snap marker. */
import type { App } from '../app-types';
import type { Box, Piece, CanvasApi, DeriveApi, Derived, DrawStyle, Grip, GuideRecord, HatchRecord, Id, MasterRecord, MaterialRecord, LayerRecord, ModelView, PlanItem, Pt, Region, SnapHit, Solid, StoryRecord, ViewState } from '../contracts';
import { planScene } from '../core/shadow-scene';
import { looksOf } from '../core/looks';
import { attachedFor, followersOf } from '../core/edit/stretch';
import { outer, whole } from '../core/group';
import { blueOf, flatBlue } from '../core/tool/box';
import { boxOfAll, cornersOf, lookLine, refInSection } from '../core/tool/grip';
import { resolveTrace } from '../core/stories';
import { masterHooks } from './hooks';
import { createBackdrop } from './backdrop';
import type { Picture } from '../core/section';
import { inkAt, onWhite, widthAt } from './fade';
import { commands, prepare, toPath2D, type Cmd, type Look, type Sheet } from './paths';
import { fillColour, fillOrder, fillPass, palettes, penColour, penOrder, penPx, type Theme } from './style';

export interface SectionHeightGuide { readonly at: Pt; readonly height: number; readonly caught: string | null; readonly stories: readonly { readonly z: number; readonly name: string }[] }
let sectionHeightGuide: SectionHeightGuide | null = null;
export const setSectionHeightGuide = (g: SectionHeightGuide | null) => { sectionHeightGuide = g; };
export type MeasurePainter = (ctx: CanvasRenderingContext2D, pts: readonly import('../contracts').Pt[], cursor: import('../contracts').Pt | null, p: { readonly accent: string; readonly handle: string; readonly floor: string }, X: (x: number) => number, Y: (y: number) => number) => void;
let measurePainter: MeasurePainter | null = null;
export const setMeasurePainter = (fn: MeasurePainter) => { measurePainter = fn; };

export interface Canvas extends CanvasApi {
  /** The element under the pointer, from hit(). */
  hover(id: Id | null): void;
  /** What a click would take hold of on something that is selected. */
  grip(g: Grip | null): void;
  /** The stretch a click would trim away; width is how thick it is. */
  light(piece: { readonly lines: readonly Piece[]; readonly width: number } | null): void;
  /** Something that hangs on the pointer until the next click. */
  carry(items: readonly PlanItem[] | null): void;
}

/** A sheet with its paths made once. */
interface Entry {
  readonly id: Id;
  readonly plans: Derived['plans'];
  readonly box: Box;
  readonly fills: readonly (Sheet['fills'][number] & { readonly path: Path2D })[];
  readonly hatches: readonly { readonly gap: number; readonly count: number; readonly path: Path2D }[];
  readonly lines: readonly { readonly pen: Sheet['lines'][number]['pen']; readonly over?: true; readonly depth?: number; readonly path: Path2D }[];
  readonly inside: Path2D | null;
  readonly texts: Sheet['texts'];
}

const snapName: Record<SnapHit['kind'], string> = {
  end: 'End', corner: 'Corner', middle: 'Middle', centre: 'Centre', crossing: 'Crossing', edge: 'On edge', guide: 'On guide',
  horizontal: 'Horizontal', vertical: 'Vertical', diagonal: 'Diagonal', parallel: 'Parallel', perpendicular: 'Perpendicular', locked: 'Locked',
};
const pointSnaps: readonly SnapHit['kind'][] = ['end', 'corner', 'middle', 'centre', 'crossing'];

type Colours = { readonly accent: string; readonly handle: string; readonly floor: string };
/** The square on a node; a circle in the middle of something. */
export function node(ctx: CanvasRenderingContext2D, p: Colours, x: number, y: number, r: number, on: boolean, round = false): void {
  ctx.fillStyle = on ? p.accent : p.handle;
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (round) ctx.arc(x, y, r, 0, Math.PI * 2);
  else ctx.rect(x - r, y - r, r * 2, r * 2);
  ctx.fill();
  ctx.stroke();
}
/** Crisp small plus beside the pointer while copying. */
export function plusBadge(ctx: CanvasRenderingContext2D, p: Colours, x: number, y: number): void {
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y);
  ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4);
  ctx.lineWidth = 3.5; ctx.strokeStyle = p.floor; ctx.stroke();
  ctx.lineWidth = 1.6; ctx.strokeStyle = p.accent; ctx.stroke();
}
/** What the pointer caught, with its name. Without a name: a dot, for a place that was clicked. */
export function marker(ctx: CanvasRenderingContext2D, p: Colours, x: number, y: number, name: string | null, square: boolean): void {
  ctx.strokeStyle = ctx.fillStyle = p.accent;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  if (name === null) { ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); return; }
  if (square || pointSnaps.includes(name as SnapHit['kind'])) ctx.rect(x - 5.5, y - 5.5, 11, 11);
  else {
    ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5);
    ctx.moveTo(x + 7, y); ctx.arc(x, y, 7, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.font = '11.5px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = p.floor;
  const words = snapName[name as SnapHit['kind']] ?? name, room = x - 16 > ctx.measureText(words).width, at = room ? x - 12 : x + 12;
  if (!room) ctx.textAlign = 'left';
  ctx.strokeText(words, at, y - 14);
  ctx.fillText(words, at, y - 14);
}

const overlaps = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function entry(id: Id, plans: Derived['plans'], look: Look): Entry {
  const s = prepare(plans.flatMap(p => p.items), look);
  return {
    id, plans, box: s.box, texts: s.texts,
    fills: s.fills.map(f => ({ ...f, path: toPath2D(f.cmds) })),
    hatches: s.hatches.map(h => ({ gap: h.gap, count: h.count, path: toPath2D(h.cmds) })),
    lines: s.lines.map(l => ({ pen: l.pen, over: l.over, depth: l.depth, path: toPath2D(l.cmds) })),
    inside: s.inside.length ? toPath2D(s.inside) : null,
  };
}

export function createCanvas(app: App): Canvas {
  const session = app.session;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const theme = (): Theme => {
    const t = session.settings.get('theme');
    return t === 'system' ? (dark.matches ? 'dark' : 'light') : t;
  };
  const backdrop = createBackdrop(session.settings, theme);

  let base: HTMLCanvasElement, live: HTMLCanvasElement, bc: CanvasRenderingContext2D, lc: CanvasRenderingContext2D;
  let dpr = 1, frame = 0, hovered: Id | null = null, held: Grip | null = null;
  let entries = new Map<Id, Entry>(), traceEntries: Entry[] = [], extraEntries: Entry[] = [];
  let styleRev = 0;
  const entryCache = new WeakMap<Derived['plans'], { readonly rev: number; readonly entry: Entry }>();
  const cachedEntry = (id: Id, plans: Derived['plans'], l: Look): Entry => {
    const hit = entryCache.get(plans);
    if (hit && hit.rev === styleRev) return hit.entry;
    const e = entry(id, plans, l);
    entryCache.set(plans, { rev: styleRev, entry: e });
    return e;
  };
  let carried: readonly PlanItem[] | null = null;
  let lit: Parameters<Canvas['light']>[0] = null;
  /** The picture of the section on screen, and what it shows of the elements that were pointed at. */
  let picture: { readonly of: Picture; readonly entry: Entry; readonly parts: Map<Id, Entry> } | null = null;
  let sectionMod: typeof import('../core/section') | null = null;
  let shaded: { readonly key: string; readonly of: Picture | null } | null = null, shadeDue = '', shadeTimer = 0;
  let shadowEntry: { readonly of: readonly Region[]; readonly entry: Entry | null } | null = null, shadowKey = '';
  let shadowMod: typeof import('../sheet/hidden-doc') | null = null;
  /** What the next frame has to do. */
  let model = true, restyle = true, liveDue = true;
  let dirty: Box[] | 'all' = 'all';
  /** The view of the last sharp paint. */
  let drawn: ViewState | null = null;
  let cost = 0, segments = 0, count = 0, sharpTimer = 0;
  let glowIds: readonly Id[] = [], glowTimer = 0;
  /** A copy of the last sharp picture, shown shifted and scaled while the view moves on a heavy drawing. */
  let still: { canvas: HTMLCanvasElement; view: ViewState } | null = null;
  const previews = new WeakMap<DeriveApi, Set<Id>>();
  const sectionPreviews = new WeakMap<DeriveApi, DeriveApi>();
  /** Left out of the base while a preview shows them elsewhere, or removes them. */
  let away: ReadonlySet<Id> = new Set();

  const ask = () => { if (!frame && base) frame = requestAnimationFrame(render); };
  const all = () => { dirty = 'all'; liveDue = true; still = null; ask(); };

  const activeMaster = (): MasterRecord | null => {
    const st = session.stage.value;
    if (st.at !== 'master') return null;
    const r = app.store.get(st.master) as MasterRecord | undefined;
    return r && r.k === 'master' ? r : { k: 'master', id: st.master, name: 'Built-in', order: 0, paper: 'A3', margins: { left: 20, right: 10, top: 10, bottom: 10 }, area: [25, 39, 380, 243] };
  };
  const look = (): Look => {
    const v = session.view.value;
    return {
      scale: session.stage.value.at === 'master' ? 1 : v.scale,
      style: app.style.value,
      fade: v.fade ?? app.style.value.fade ?? 'off',
      hatchOf(mat) {
        if (mat.startsWith('h-')) return { id: mat as `h-${string}`, record: app.store.get(mat) as HatchRecord | undefined };
        const id = (app.store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
        return { id, record: id.startsWith('h-') ? app.store.get(id) as HatchRecord | undefined : undefined };
      },
      surfaceOf(mat) {
        const m = app.store.get(mat) as MaterialRecord | undefined;
        if (!m?.surface || m.surface === 'none') return null;
        return { id: m.surface, record: m.surface.startsWith('h-') ? app.store.get(m.surface) as HatchRecord | undefined : undefined, size: m.surfaceSize, dir: m.surfaceDir };
      },
      matColourOf: mat => (app.store.get(mat) as MaterialRecord | undefined)?.colour ?? '#d89b56',
    };
  };

  /** Brings the entries up to date and returns the areas that changed. */
  function refresh(): Box[] {
    const m = activeMaster(), l = look(), v = session.view.value, inPlan = !m && v.name === 'plan', story = m ? m.id : inPlan ? v.story : v.section ?? '', next = new Map<Id, Entry>(), areas: Box[] = [];
    const traceId = inPlan && v.traceOn ? resolveTrace(app.store, v.story, v.traceStory) : null;
    const nextTrace: Entry[] = [], nextExtra: Entry[] = [];
    for (const c of app.derive.takeChanged()) for (const b of [c.before, c.after]) if (b) areas.push(b);
    for (const r of app.store.project.records.values()) {
      if (!('shape' in r)) continue;
      const layer = r.layer ?? app.host.modules.get(r.k)?.defaultLayer;
      if (layer && (app.store.get(layer) as LayerRecord | undefined)?.hidden) continue;
      if (inPlan && v.showGrid === false && app.host.modules.get(r.k)?.offers.includes('datum')) continue;
      if (r.story === story) {
        const d = app.derive.of(r.id);
        if (!d) continue;
        const old = entries.get(r.id);
        if (old && old.plans === d.plans && !restyle) { next.set(r.id, old); continue; }
        const e = cachedEntry(r.id, d.plans, { ...l, elId: r.id, elKind: r.k });
        next.set(r.id, e);
        if (old) areas.push(old.box);
        areas.push(e.box);
      } else if (inPlan) {
        if (traceId && r.story === traceId) {
          const d = app.derive.of(r.id);
          if (d) nextTrace.push(cachedEntry(r.id, d.plans, l));
        }
        if (app.derive.planOn) {
          const items = app.derive.planOn(r.id, story);
          const kept = v.showAbove === false ? items.filter(i => i.t !== 'line' || i.pen !== 'above') : items;
          if (kept.length) nextExtra.push(entry(r.id, [{ cut: { z: 0 }, items: kept }], l));
        }
      }
    }
    for (const [id, old] of entries) if (!next.has(id)) areas.push(old.box);
    if (nextTrace.length !== traceEntries.length || nextExtra.length !== extraEntries.length || restyle) dirty = 'all';
    entries = next;
    traceEntries = nextTrace;
    extraEntries = nextExtra;
    const st = app.style.value;
    if (inPlan && st.shadow?.on && st.shadow.strength > 0) {
      if (!shadowMod) import('../sheet/hidden-doc').then(m => { shadowMod = m; model = true; ask(); });
      else {
        const key = `${app.store.rev}:${story}:${JSON.stringify(st.shadow)}`;
        if (shadowKey !== key) {
          const shown = function* () { for (const id of next.keys()) { const e = app.store.element(id); if (e) yield e; } };
          const { solids, groundZ, rooms } = planScene(app.store, story, shown(), id => app.derive.of(id));
          // The last shadow stays until the new one is ready.
          const { regions } = shadowMod.requestPlanShadow(app, `plan ${story}`, solids, groundZ, st.shadow, rooms, () => { shadowKey = ''; model = true; ask(); });
          shadowKey = key;
          if (shadowEntry?.of !== regions || restyle) {
            shadowEntry = { of: regions, entry: regions.length ? entry('', flat(regions.map(region => ({ t: 'fill' as const, fill: 'surface' as const, mat: '', shadow: true as const, region }))), l) : null };
            dirty = 'all';
          }
        }
      }
    } else if (shadowEntry) {
      shadowEntry = null;
      shadowKey = '';
      dirty = 'all';
    }
    let now = app.sections.now();
    if (!m && v.name === 'section' && v.section && v.showGrid === false) {
      if (!sectionMod) import('../core/section').then(mod => { sectionMod = mod; model = true; dirty = 'all'; ask(); });
      else {
        const secRec = app.store.get(v.section);
        if (secRec?.k !== 'view') now = sectionMod.pictureOf(app.store, app.derive, app.host, v.section, { scale: v.scale, showGrid: false });
      }
    } else if (!m && v.name === 'section' && v.section && st.shadow?.on && st.shadow.strength > 0) {
      if (!sectionMod) import('../core/section').then(mod => { sectionMod = mod; model = true; dirty = 'all'; ask(); });
      else {
        const secRec = app.store.get(v.section);
        if (secRec?.k !== 'view') {
          // The section shows at once; its shadow comes when nothing has changed for a moment.
          const key = `${app.store.rev}:${v.section}:${v.scale}:${JSON.stringify(st.shadow)}`;
          if (shaded?.key === key) now = shaded.of;
          else if (shadeDue !== key) {
            shadeDue = key;
            clearTimeout(shadeTimer);
            const section = v.section, scale = v.scale, shadow = st.shadow, mod = sectionMod;
            shadeTimer = window.setTimeout(() => {
              shadeDue = '';
              const at = session.view.value;
              if (app.store.rev !== +key.split(':')[0]! || at.name !== 'section' || at.section !== section) return;
              shaded = { key, of: mod.pictureOf(app.store, app.derive, app.host, section, { scale, shadow, showGrid: at.showGrid !== false }) };
              model = true; dirty = 'all'; ask();
            }, 500);
          }
        }
      }
    }
    if (now !== (picture?.of ?? null) || restyle) { dirty = 'all'; picture = now && { of: now, entry: entry('', flat(now.items), l), parts: new Map() }; }
    return areas;
  }

  const flat = (items: Picture['items']): Derived['plans'] => [{ cut: { z: 0 }, items }];
  /** One element as it is drawn now: in the plan, or as far as the section shows it. */
  function drawnOf(id: Id): Entry | undefined {
    const own = entries.get(id);
    if (own || !picture) return own;
    let part = picture.parts.get(id);
    if (!part) picture.parts.set(id, part = entry(id, flat(picture.of.of(id)), look()));
    return part;
  }

  function previewIds(d: DeriveApi): Set<Id> {
    let ids = previews.get(d);
    if (!ids) previews.set(d, ids = new Set());
    for (const c of d.takeChanged()) ids.add(c.id);
    return ids;
  }

  function hideMoved(): void {
    const d = app.tools.state.value.preview, now = new Set<Id>();
    if (d) for (const id of previewIds(d)) { const e = entries.get(id); if (e && d.of(id)?.plans !== e.plans) now.add(id); }
    for (const [a, b] of [[now, away], [away, now]] as const)
      for (const id of a) if (!b.has(id)) { const e = entries.get(id); if (e && dirty !== 'all') dirty.push(e.box); }
    away = now;
  }

  // ───────────── painting

  /** Plan mm to device pixels, y up. */
  function planView(ctx: CanvasRenderingContext2D, v: ViewState): void {
    const k = dpr / v.mmPerPixel;
    ctx.setTransform(k, 0, 0, -k, ctx.canvas.width / 2 - v.centre[0] * k, ctx.canvas.height / 2 + v.centre[1] * k);
  }
  function seen(v: ViewState): Box {
    const w = base.width / dpr / 2 * v.mmPerPixel, h = base.height / dpr / 2 * v.mmPerPixel;
    return [v.centre[0] - w, v.centre[1] - h, v.centre[0] + w, v.centre[1] + h];
  }

  /** Every pass over all elements before the next, so joints and crossings stack the same way everywhere. */
  function draw(ctx: CanvasRenderingContext2D, list: readonly Entry[], v: ViewState, selected: boolean, forcedTheme?: Theme): void {
    const style: DrawStyle = app.style.value, t = forcedTheme ?? theme(), p = palettes[t], mpp = v.mmPerPixel, sc = activeMaster() ? 1 : v.scale;
    const width = (mm: number) => penPx(mm, sc, mpp, dpr) * mpp;
    const alpha = ctx.globalAlpha;
    for (const kind of fillOrder) {
      // A selected floor is only tinted, or it would hide what stands on it.
      ctx.globalAlpha = selected && (kind === 'surface' || kind === 'floor') ? alpha * 0.4 : alpha;
      for (const e of list) for (const f of e.fills) if (fillPass(f) === kind && !f.over) { ctx.fillStyle = fillColour(f, t, selected); ctx.fill(f.path); }
    }
    ctx.globalAlpha = alpha;

    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = selected ? p.selectHatch : penColour(style, 'hatch', t);
    ctx.lineWidth = width(style.pens.hatch.width);
    for (const e of list) for (const h of e.hatches) if (h.gap / mpp >= 2.5) { ctx.stroke(h.path); segments += h.count; }

    ctx.lineCap = 'square';
    const fade = v.fade ?? style.fade ?? 'off';
    for (const role of penOrder) {
      const pen = style.pens[role], w = width(pen.width), baseCol = selected && role !== 'problem' ? p.accent : penColour(style, role, t);
      ctx.strokeStyle = baseCol;
      ctx.lineWidth = w;
      ctx.setLineDash(pen.dash?.map(d => d * sc) ?? []);
      for (const e of list) for (const l of e.lines) if (l.pen === role && !l.over) {
        if (fade !== 'off' && l.depth !== undefined) {
          ctx.strokeStyle = selected && role !== 'problem' ? p.accent : onWhite(baseCol, inkAt(fade, l.depth));
          ctx.lineWidth = width(widthAt(fade, pen.width, l.depth));
          ctx.stroke(l.path);
          ctx.strokeStyle = baseCol;
          ctx.lineWidth = w;
        } else ctx.stroke(l.path);
      }
      if (role !== 'cut' || !list.some(e => e.inside)) continue;
      // One clip for the whole picture: 300 separate clips would be far too slow.
      const core = new Path2D();
      for (const e of list) for (const f of e.fills) if (f.fill === 'cut') core.addPath(f.path);
      ctx.save();
      ctx.clip(core);
      ctx.lineWidth = w * 2;
      for (const e of list) if (e.inside) ctx.stroke(e.inside);
      ctx.restore();
    }
    ctx.setLineDash([]);

    // What covers everything else, such as columns over wall lines.
    for (const kind of ['white', 'cut'] as const)
      for (const e of list) for (const f of e.fills) if (f.over && f.fill === kind) { ctx.fillStyle = fillColour(f, t, selected); ctx.fill(f.path); }
    for (const role of penOrder) {
      ctx.strokeStyle = selected ? p.accent : penColour(style, role, t);
      ctx.lineWidth = width(style.pens[role].width);
      for (const e of list) for (const l of e.lines) if (l.over && l.pen === role) ctx.stroke(l.path);
    }

    ctx.fillStyle = selected ? p.accent : penColour(style, 'cut', t);
    ctx.textBaseline = 'alphabetic';
    for (const e of list) for (const x of e.texts) {
      const size = x.size * sc;
      if (size / mpp < 7) continue;
      ctx.save();
      ctx.translate(x.at[0], x.at[1]);
      ctx.scale(1, -1);
      ctx.rotate(-x.angle * Math.PI / 180);
      ctx.font = `${x.bold ? '600 ' : ''}${size}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = x.align === 'centre' ? 'center' : x.align;
      if (x.clear) {
        const w = ctx.measureText(x.text).width / 2 + size * 0.2, ink: string | CanvasGradient | CanvasPattern = ctx.fillStyle;
        ctx.fillStyle = t === 'light' && style.colour?.paper ? style.colour.paper : p.plaster;
        ctx.fillRect(-w, -size * 0.9, w * 2, size * 1.2);
        ctx.fillStyle = ink;
      }
      ctx.fillText(x.text, 0, 0);
      ctx.restore();
    }
  }

  /** The whole base canvas, or only some areas of it. */
  function paintBase(v: ViewState, areas: readonly Box[] | 'all'): void {
    const start = performance.now(), ctx = bc;
    ctx.save();
    let box = seen(v);
    if (areas !== 'all') {
      const pad = 8 * v.mmPerPixel;
      const grown = areas.filter(a => a[0] <= a[2]).map((a): Box => [a[0] - pad, a[1] - pad, a[2] + pad, a[3] + pad]).filter(a => overlaps(a, box));
      if (!grown.length) { ctx.restore(); return; }
      // Whole device pixels, so no seam is left around a repainted patch.
      planView(ctx, v);
      const m = ctx.getTransform(), clip = new Path2D();
      for (const a of grown) {
        const x = Math.floor(a[0] * m.a + m.e), y = Math.floor(a[3] * m.d + m.f);
        clip.rect(x, y, Math.ceil(a[2] * m.a + m.e) - x, Math.ceil(a[1] * m.d + m.f) - y);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clip(clip);
      box = grown.reduce((u, a): Box => [Math.min(u[0], a[0]), Math.min(u[1], a[1]), Math.max(u[2], a[2]), Math.max(u[3], a[3])]);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = theme() === 'light' && app.style.value.colour?.paper ? app.style.value.colour.paper : palettes[theme()].canvas;
    ctx.fillRect(0, 0, base.width, base.height);
    const m = activeMaster();
    if (m) {
      planView(ctx, v);
      masterHooks.paintBase?.(ctx, m, v, dpr, () => { dirty = 'all'; ask(); }, away);
      ctx.restore();
      if (areas === 'all') { cost = performance.now() - start; count = entries.size; }
      return;
    }
    backdrop.paint(ctx, v);
    planView(ctx, v);
    segments = 0;
    const trace = traceEntries.filter(e => overlaps(e.box, box));
    if (trace.length) { ctx.globalAlpha = 0.26; draw(ctx, trace, v, false); ctx.globalAlpha = 1; }
    const list = [...entries.values()].filter(e => !away.has(e.id) && overlaps(e.box, box));
    const extra = extraEntries.filter(e => overlaps(e.box, box));
    // What is drawn on top of a section never goes under its faces.
    if (picture) { draw(ctx, [picture.entry], v, false); segments += picture.of.lines.length; }
    const baseList = shadowEntry?.entry && overlaps(shadowEntry.entry.box, box)
      ? [shadowEntry.entry, ...extra, ...list]
      : (extra.length ? [...extra, ...list] : list);
    draw(ctx, baseList, v, false);
    ctx.restore();
    if (areas === 'all') { cost = performance.now() - start; count = list.length; }
  }

  /** The moved picture would show an empty edge or look blurred, so this frame is painted sharp. */
  function tooFar(v: ViewState): boolean {
    const from = still?.view ?? drawn!, k = from.mmPerPixel / v.mmPerPixel;
    return k < 0.8 || k > 1.6 || Math.abs(from.centre[0] - v.centre[0]) / v.mmPerPixel * dpr > base.width * 0.12 || Math.abs(from.centre[1] - v.centre[1]) / v.mmPerPixel * dpr > base.height * 0.12;
  }

  /** The last sharp picture, moved and scaled to the new view. */
  function paintMoving(v: ViewState): void {
    if (!still) {
      const canvas = document.createElement('canvas');
      canvas.width = base.width;
      canvas.height = base.height;
      canvas.getContext('2d')!.drawImage(base, 0, 0);
      still = { canvas, view: drawn! };
    }
    const from = still.view, k = from.mmPerPixel / v.mmPerPixel;
    bc.setTransform(1, 0, 0, 1, 0, 0);
    bc.fillStyle = palettes[theme()].canvas;
    bc.fillRect(0, 0, base.width, base.height);
    backdrop.paint(bc, v);
    const x = base.width / 2 + (from.centre[0] - v.centre[0]) * dpr / v.mmPerPixel - still.canvas.width / 2 * k;
    const y = base.height / 2 - (from.centre[1] - v.centre[1]) * dpr / v.mmPerPixel - still.canvas.height / 2 * k;
    bc.drawImage(still.canvas, x, y, still.canvas.width * k, still.canvas.height * k);
  }

  function paintLive(v: ViewState): void {
    const ctx = lc, t = theme(), p = palettes[t], mpp = v.mmPerPixel, state = app.tools.state.value;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, live.width, live.height);
    planView(ctx, v);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = mpp;
    const dashed = (path: Path2D) => { ctx.setLineDash([3 * mpp, 4 * mpp]); ctx.stroke(path); ctx.setLineDash([]); };

    const reach = (base.width + base.height) / dpr * mpp;
    for (const r of app.store.project.records.values()) {
      if (r.k !== 'guide') continue;
      const g = r as GuideRecord, a = g.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
      const s = (v.centre[0] - g.at[0]) * dx + (v.centre[1] - g.at[1]) * dy, x = g.at[0] + dx * s, y = g.at[1] + dy * s;
      const path = new Path2D();
      path.moveTo(x - dx * reach, y - dy * reach);
      path.lineTo(x + dx * reach, y + dy * reach);
      dashed(path);
    }

    /** The line or point an element was drawn by, in its own colour over the blue. It stays when the element is put on another side of it. */
    const refPoints: Pt[] = [];
    const refLines = (d: DeriveApi, list: readonly Entry[]) => {
      const out: Cmd[] = [], from = picture && looksOf(app.store, app.host, v.section ?? '')?.line, long = from ? Math.hypot(from.b[0] - from.a[0], from.b[1] - from.a[1]) || 1 : 1;
      for (const { id } of list) {
        const at = d.of(id)?.placed;
        if (picture) {
          // Seen from the side a plane is one level line.
          if (!from || at?.refZ === undefined || !at.drawnBy?.length) continue;
          const xs = at.drawnBy.map(l => ((l.a[0] - from.a[0]) * (from.b[0] - from.a[0]) + (l.a[1] - from.a[1]) * (from.b[1] - from.a[1])) / long);
          commands([{ a: [Math.min(...xs), at.refZ], b: [Math.max(...xs), at.refZ], turn: 0 }], false, out);
          continue;
        }
        for (const l of at?.strip ? [at.strip.axis] : at?.drawnBy ?? []) if (l.a[0] === l.b[0] && l.a[1] === l.b[1]) refPoints.push(l.a); else commands([l], false, out);
      }
      ctx.strokeStyle = p.refLine;
      ctx.lineWidth = 1.75 * mpp;
      ctx.stroke(toPath2D(out));
    };
    const selection = session.selection.value, groups = !session.suspended.value, chosen = selection.flatMap(id => (!away.has(id) && drawnOf(id)) || []);
    draw(ctx, chosen, v, true);
    refLines(app.derive, chosen);
    // What takes all of it, in blue: the box around it, and its own line from the side.
    const spots: Pt[] = [], eye = { store: app.store, derive: app.derive, modules: app.host.modules, ...(picture && v.section && { within: { id: v.section } }) } as unknown as ModelView;
    if (!state.tool) {
      const from = picture ? lookLine(eye) : null, out: Cmd[] = [], own: Cmd[] = [], all = boxOfAll(eye, selection);
      if (all && !picture) { const ring = cornersOf(all.box); spots.push(...ring); commands(ring.map((a, i) => ({ a, b: ring[(i + 1) % 4]!, turn: 0 })), true, out); }
      else if (chosen.length <= 50) for (const { id } of chosen) {
        const el = app.store.element(id), d = el && app.derive.of(id);
        if (!el || !d) continue;
        const inside = el.story === v.section;
        if (picture && !inside && !from) continue;
        const seen = flatBlue(blueOf(el, d), inside ? null : from), ref = picture && !inside ? refInSection(eye, id) : null;
        spots.push(...seen.nodes);
        for (const l of seen.box) commands([l], false, out);
        if (ref) commands([ref], false, own);
      }
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = mpp;
      ctx.setLineDash([4 * mpp, 4 * mpp]);
      ctx.stroke(toPath2D(out));
      ctx.setLineDash([]);
      ctx.strokeStyle = p.refLine;
      ctx.lineWidth = 1.75 * mpp;
      ctx.stroke(toPath2D(own));
    }

    if (state.preview && v.name === 'section') {
      // What changes, cut and seen as the section itself would show it. Its plan has no meaning here.
      const to = state.preview, changed = new Set([...previewIds(to)].filter(id => { const d = to.of(id); return d && d.built !== app.derive.of(id)?.built; }));
      if (!sectionMod) import('../core/section').then(mod => { sectionMod = mod; ask(); });
      else if (changed.size && v.section) {
        let only = sectionPreviews.get(to);
        if (!only) sectionPreviews.set(to, only = { ...to, of: id => (changed.has(id) ? to.of(id) : undefined) } as DeriveApi);
        const seen = sectionMod.pictureOf(app.store, only, app.host, v.section, { scale: v.scale, showGrid: false, roomLabels: false });
        // What was cut is joined and no longer says whose it is, but only what changes is in here. The ground and the storey marks stay as they are.
        const level = (i: PlanItem) => i.t === 'line' && i.pen === 'cut' && i.pieces.every(l => l.a[1] === i.pieces[0]!.a[1] && l.b[1] === l.a[1]);
        const items = seen?.items.filter(i => i.t !== 'text' && !('paper' in i && i.paper) && !level(i)) ?? [];
        ctx.globalAlpha = 0.85;
        if (items.length) draw(ctx, [entry('', flat(items), look())], v, true);
        ctx.globalAlpha = 1;
      }
    } else if (state.preview) {
      const l = look(), ink: Entry[] = [], blue: Entry[] = [], ghost: Entry[] = [];
      for (const id of previewIds(state.preview)) {
        const d = state.preview.of(id);
        if (!d || d.plans === entries.get(id)?.plans) continue;
        // New or selected elements are blue; neighbours that only follow keep their ink.
        // What isn't there yet is see-through.
        (!app.store.get(id) ? ghost : selection.includes(id) ? blue : ink).push(entry(id, d.plans, l));
      }
      ctx.globalAlpha = 0.85;
      draw(ctx, ink, v, false, activeMaster() ? 'light' : undefined);
      draw(ctx, blue, v, true, activeMaster() ? 'light' : undefined);
      ctx.globalAlpha = 0.65;
      draw(ctx, ghost, v, true, activeMaster() ? 'light' : undefined);
      ctx.globalAlpha = 0.85;
      refLines(state.preview, [...blue, ...ghost]);
      ctx.globalAlpha = 1;
    }

    if (carried) draw(ctx, [entry('', flat(carried), look())], v, true);

    const trace = (g: ReturnType<typeof drawnOf>) => {
      if (!g) return;
      for (const f of g.fills) ctx.stroke(f.path);
      for (const l of g.lines) ctx.stroke(l.path);
    };
    const overIds = hovered && !selection.includes(hovered) ? groups ? whole(app.store, [hovered]) : [hovered] : [];
    if (overIds.length) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5 * mpp;
      ctx.globalAlpha = 0.7;
      for (const id of overIds) trace(drawnOf(id));
      ctx.globalAlpha = 1;
    }

    if (glowIds.length) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 3 * mpp;
      ctx.globalAlpha = 0.4;
      for (const id of glowIds) trace(drawnOf(id));
      ctx.globalAlpha = 1;
    }

    if (!state.tool && held) {
      const mates = followersOf({ store: app.store, derive: app.derive, modules: app.host.modules } as unknown as ModelView, held, attachedFor(app.store, held.id, !groups));
      if (mates.length) {
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 3.5 * mpp;
        ctx.globalAlpha = 0.28;
        for (const id of mates) trace(drawnOf(id));
        ctx.globalAlpha = 1;
      }
    }

    if (!state.tool && lit) {
      ctx.strokeStyle = p.accent;
      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(lit.width, 5 * mpp);
      ctx.globalAlpha = 0.4;
      ctx.stroke(toPath2D(commands(lit.lines)));
      ctx.globalAlpha = 1;
    }

    const line = !state.tool && held?.line;
    ctx.strokeStyle = held && !held.blue ? p.refLine : p.accent;
    if (line) {
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.5 * mpp;
      ctx.stroke(toPath2D(commands([line])));
    }
    ctx.strokeStyle = p.accent;
    if (state.from && state.axis) {
      const [ox, oy] = state.from, { name, locked } = state.axis, far = (live.width + live.height) * mpp / dpr;
      ctx.strokeStyle = name === 'x' ? p.axisX : name === 'y' ? p.axisY : p.accent;
      ctx.lineWidth = (locked ? 1.75 : 1) * mpp;
      ctx.stroke(toPath2D(commands([name === 'x' ? { a: [ox - far, oy], b: [ox + far, oy], turn: 0 } : { a: [ox, oy - far], b: [ox, oy + far], turn: 0 }])));
      ctx.strokeStyle = p.accent;
    }
    for (const m of state.hoverMarks ?? []) {
      if (m.what !== 'line') continue;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5 * mpp;
      ctx.setLineDash([4 * mpp, 4 * mpp]);
      ctx.stroke(toPath2D(commands([m.line])));
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    const snapGuides = state.snap?.guides ?? (state.snap?.guide ? [state.snap.guide] : []);
    if (snapGuides.length) {
      ctx.lineWidth = mpp;
      ctx.setLineDash([2 * mpp, 4 * mpp]);
      for (const sg of snapGuides) ctx.stroke(toPath2D(commands([sg])));
      ctx.setLineDash([]);
    }

    // Handles and the snap marker have a fixed size on screen.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = live.width / dpr / 2, cy = live.height / dpr / 2;
    const X = (x: number) => cx + (x - v.centre[0]) / mpp, Y = (y: number) => cy - (y - v.centre[1]) / mpp;

    if (!state.tool && groups) {
      // One quiet frame around each selected group says why several elements are blue.
      const frames = new Map<Id, Box>();
      for (const { id, box: b } of chosen) {
        const g = outer(app.store, id), u = g && (frames.get(g) ?? b);
        if (g && u) frames.set(g, [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])]);
      }
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      for (const b of frames.values()) ctx.strokeRect(X(b[0]) - 10, Y(b[3]) - 10, (b[2] - b[0]) / mpp + 20, (b[3] - b[1]) / mpp + 20);
      ctx.setLineDash([]);
    }
    if (!state.tool && selection.length <= 50) {
      ctx.lineWidth = 1.5;
      for (const id of selection) {
        if (!entries.has(id)) continue;
        for (const h of app.derive.of(id)?.built.handles ?? []) {
          const x = X(h.at[0]), y = Y(h.at[1]), on = held?.what === 'node' && held.at[0] === h.at[0] && held.at[1] === h.at[1], r = on ? 6.5 : h.kind === 'edge' ? 3.5 : 4.5;
          node(ctx, { ...p, accent: p.refLine }, x, y, r, on, h.kind === 'middle');
        }
      }
      for (const at of spots) { const on = held?.blue === 'node' && Math.abs(held.at[0] - at[0]) < 1 && Math.abs(held.at[1] - at[1]) < 1; node(ctx, p, X(at[0]), Y(at[1]), on ? 6 : 3.5, on); }
    }

    ctx.fillStyle = p.refLine;
    for (const at of refPoints) { ctx.beginPath(); ctx.arc(X(at[0]), Y(at[1]), 3, 0, Math.PI * 2); ctx.fill(); }

    for (const m of state.hoverMarks ?? []) {
      if (m.what !== 'point') continue;
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(X(m.at[0]), Y(m.at[1]), 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (state.snap?.lookAt) {
      const lx = X(state.snap.lookAt[0]), ly = Y(state.snap.lookAt[1]);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lx, ly, 5, 0, Math.PI * 2);
      ctx.moveTo(lx - 3, ly); ctx.lineTo(lx + 3, ly);
      ctx.moveTo(lx, ly - 3); ctx.lineTo(lx, ly + 3);
      ctx.stroke();
    }
    for (const m of state.marks ?? []) marker(ctx, p, X(m[0]), Y(m[1]), null, false);
    if (state.tool && state.snap) marker(ctx, p, X(state.snap.at[0]), Y(state.snap.at[1]), state.snap.label ?? state.snap.kind, false);
    if (state.tool === 'edit.height' && sectionHeightGuide && v.name === 'section') {
      const sh = sectionHeightGuide, w = live.width / dpr;
      for (const st of sh.stories) {
        const sy = Y(st.z), hot = Math.abs(st.z - sh.height) < 1;
        ctx.strokeStyle = hot ? p.accent : p.fine;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '11px "Segoe UI Variable Text", system-ui, sans-serif';
        ctx.fillStyle = hot ? p.accent : p.fine;
        ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText(st.name, Math.max(12, Math.min(w - 90, X(sh.at[0]) + 18)), sy - 3);
      }
      marker(ctx, p, X(sh.at[0]), Y(sh.height), [`${Math.round(sh.height)}`, ...(sh.caught ? [sh.caught] : [])].join('   '), true);
    }
    if (state.tool && state.copying) { const pt = state.snap?.at ?? state.cursor; if (pt) plusBadge(ctx, p, X(pt[0]) + 14, Y(pt[1]) + 14); }
    const am = activeMaster();
    if (am) masterHooks.paintLive?.(ctx, am, v, p, X, Y, !!state.tool);
    if (state.tool === 'measure') measurePainter?.(ctx, state.marks ?? [], state.snap?.at ?? state.cursor ?? null, p, X, Y);
  }

  function sharpen(): void { sharpTimer = 0; still = null; dirty = 'all'; drawn = null; liveDue = true; ask(); }

  function render(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    const v = session.view.value;
    // While a sheet is open these canvases are the sheet's.
    if (session.stage.value.at === 'sheet' || (session.stage.value.at !== 'master' && v.name !== 'plan' && v.name !== 'section') || !base.width || !base.height) return;
    if (model || restyle) {
      const areas = refresh();
      if (restyle) dirty = 'all';
      else if (dirty !== 'all') dirty.push(...areas);
      model = restyle = false;
      liveDue = true;
    }
    hideMoved();
    const moved = !!drawn && (drawn.mmPerPixel !== v.mmPerPixel || drawn.centre[0] !== v.centre[0] || drawn.centre[1] !== v.centre[1]);
    // Heavy drawings follow the hand with a picture and sharpen 100 ms after it stops.
    // Most of the painting happens on the graphics card, where it can't be timed, so the amount decides as well.
    if (moved && dirty !== 'all' && !dirty.length && (still || cost > 9 || segments > 4000 || count > 60) && !tooFar(v)) {
      paintMoving(v);
      clearTimeout(sharpTimer);
      sharpTimer = setTimeout(sharpen, 100);
      paintLive(v);
      // drawn stays at the sharp view, so later frames still count as moving.
      liveDue = false;
      return;
    }
    // A patch can only go onto a sharp picture, never onto a shifted one.
    if (moved || !drawn || (still && dirty.length)) dirty = 'all';
    if (dirty === 'all') { clearTimeout(sharpTimer); still = null; }
    if (dirty === 'all' || dirty.length) {
      paintBase(v, dirty);
      drawn = v;
      liveDue = true;
    }
    dirty = [];
    if (liveDue) paintLive(v);
    liveDue = false;
  }

  /** A resized canvas is empty, so it is painted in the same turn: never blank. */
  function resize(): void {
    dpr = devicePixelRatio || 1;
    const w = Math.round(base.clientWidth * dpr), h = Math.round(base.clientHeight * dpr);
    if (!w || !h || (base.width === w && base.height === h && live.width === w)) return;
    for (const c of [base, live]) { c.width = w; c.height = h; }
    dirty = 'all';
    still = null;
    liveDue = true;
    render();
  }

  // Callbacks only note what changed; all reading happens in the frame.
  let scale = 0, story = '', section: Id | undefined, name = '', style: DrawStyle | null = null, traceOn: boolean | undefined, traceStory: ViewState['traceStory'], showAbove: boolean | undefined, showGrid: boolean | undefined;
  function listen(): void {
    session.view.subscribe(v => {
      if (v.scale !== scale) { styleRev++; restyle = true; dirty = 'all'; }
      else if (v.story !== story || v.section !== section || v.name !== name || v.traceOn !== traceOn || v.traceStory !== traceStory || v.showAbove !== showAbove || v.showGrid !== showGrid) { model = true; dirty = 'all'; }
      if (v.name !== name || v.section !== section || v.story !== story) liveDue = true;
      scale = v.scale; story = v.story; section = v.section; name = v.name; traceOn = v.traceOn; traceStory = v.traceStory; showAbove = v.showAbove; showGrid = v.showGrid;
      ask();
    });
    session.stage.subscribe(() => { model = restyle = true; styleRev++; drawn = null; all(); });
    app.sections.ready.subscribe(() => { model = true; all(); });
    app.style.subscribe(s => { if (s !== style) { style = s; styleRev++; restyle = true; all(); } });
    app.store.onCommit(c => {
      model = true;
      const touched: Id[] = [];
      // A material, hatch, layer or story can change paths of elements that did not change themselves.
      for (const [id, { before, after }] of c.changes) {
        const k = (after ?? before)!.k;
        if (k === 'material' || k === 'hatch') { styleRev++; restyle = true; }
        else if (k === 'layer' || k === 'story' || k === 'master') { restyle = true; dirty = 'all'; }
        else if (after && 'shape' in after) touched.push(id);
      }
      if (touched.length && touched.length <= 24) {
        glowIds = touched;
        clearTimeout(glowTimer);
        glowTimer = setTimeout(() => { glowIds = []; liveDue = true; ask(); }, 120);
      }
      liveDue = true;
      ask();
    });
    const repaintLive = () => { liveDue = true; ask(); };
    session.selection.subscribe(repaintLive);
    session.suspended.subscribe(repaintLive);
    app.tools.state.subscribe(repaintLive);
    for (const key of ['theme', 'backdrop.look', 'backdrop.spacing', 'backdrop.strength'] as const) session.settings.watch(key).subscribe(all);
    dark.addEventListener('change', all);
    // A change of screen density does not always change the size in CSS px.
    addEventListener('resize', resize);
  }

  let watcher: ResizeObserver | null = null;
  return {
    attach(b, l) {
      const first = !watcher;
      watcher?.disconnect();
      base = b;
      live = l;
      bc = b.getContext('2d', { alpha: false })!;
      lc = l.getContext('2d')!;
      drawn = null;
      dirty = 'all';
      watcher = new ResizeObserver(resize);
      watcher.observe(b);
      if (first) listen();
      resize();
      ask();
    },
    repaint(areas) {
      if (areas === 'all') dirty = 'all';
      else if (dirty !== 'all') dirty.push(...areas);
      model = true;
      ask();
    },
    repaintLive() { liveDue = true; ask(); },
    carry(items) { if (items || carried) { carried = items; liveDue = true; ask(); } },
    light(piece) { if (piece || lit) { lit = piece; liveDue = true; ask(); } },
    grip(g) { if (g?.id !== held?.id || g?.part !== held?.part || g?.what !== held?.what || g?.blue !== held?.blue || (g?.blue && (g.line?.a !== held!.line?.a || g.line?.b !== held!.line?.b || (g.blue === 'node' && (g.at[0] !== held!.at[0] || g.at[1] !== held!.at[1]))))) { held = g; liveDue = true; ask(); } },
    hover(id) { if (id !== hovered) { hovered = id; liveDue = true; ask(); } },
  };
}
