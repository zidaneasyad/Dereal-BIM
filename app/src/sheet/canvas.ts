/**
 * The open sheet on screen, painted into the two canvases of the drawing. base: paper and views. live: selection and ghost.
 * The view counts in paper mm here. Two clicks move and resize, never hold and drag.
 */
import { effect, signal } from '@preact/signals';
import type { App } from '../app-types';
import type { Id, Mm, PlacedView, Pt, SheetRecord, ViewRecord } from '../contracts';
import { toPath2D } from '../draw/paths';
import { palettes, type Theme } from '../draw/style';
import { context } from '../ui/later';
import { call, gear, menu, modelView, openSaved, pendingFrame, run, setting } from '../ui/state';
import { placedAt } from './layout';
import { drawingArea, frameRect, paperSize, type Op, type Rect } from './paper';
import { centreOf, centreZOf, defaultFrame, isFlat, panned, scaleOf, sheetOps, shot } from './view';

/** The key of the selected frame, and the view waiting to be placed. */
export const chosen = signal<string | null>(null);
export const placing = signal<Id | null>(null);
/** "Move drawing": the next two clicks slide the drawing inside the chosen frame. */
export const panning = signal(false);

/** Moving (no side) or resizing (hx, hy: the side that follows the pointer). */
interface Drag { readonly key: string; readonly from: Pt; readonly start: Rect; readonly hx: -1 | 0 | 1; readonly hy: -1 | 0 | 1 }
interface Picture { key: string; bitmap?: ImageBitmap; busy?: boolean; wait?: ReturnType<typeof setTimeout> }

const paths = new WeakMap<object, Path2D>();
const path = (cmds: Extract<Op, { t: 'fill' }>['cmds']) => { let p = paths.get(cmds); if (!p) paths.set(cmds, p = toPath2D(cmds)); return p; };

function paint(ctx: CanvasRenderingContext2D, ops: readonly Op[], mmpp: number): void {
  for (const op of ops) {
    if (op.t === 'fill') { ctx.fillStyle = op.colour; ctx.fill(path(op.cmds)); }
    else if (op.t === 'stroke') {
      if (op.gap !== undefined && op.gap / mmpp < 2.5) continue;
      ctx.strokeStyle = op.colour;
      ctx.lineWidth = Math.max(op.width, 0.6 * mmpp);
      ctx.lineCap = (['butt', 'round', 'square'] as const)[op.cap ?? 0];
      ctx.setLineDash(op.dash ? [...op.dash] : []);
      ctx.stroke(path(op.cmds));
      ctx.setLineDash([]);
    } else if (op.t === 'clip') {
      ctx.save();
      ctx.clip(path(op.cmds));
      paint(ctx, op.ops, mmpp);
      ctx.restore();
    } else if (op.t === 'text' ? op.size / mmpp >= 3 : op.bitmap) {
      ctx.save();
      ctx.translate(op.at[0], op.at[1] + (op.t === 'image' ? op.size[1] : 0));
      ctx.scale(1, -1);
      if (op.t === 'image') ctx.drawImage(op.bitmap!, 0, 0, op.size[0], op.size[1]);
      else {
        ctx.rotate(-(op.angle ?? 0) * Math.PI / 180);
        ctx.fillStyle = op.colour;
        ctx.font = `${op.bold ? 'bold ' : ''}${op.size}px Helvetica, Arial, sans-serif`;
        ctx.textAlign = op.align === 'centre' ? 'center' : op.align ?? 'left';
        ctx.fillText(op.text, 0, 0);
      }
      ctx.restore();
    }
  }
}

export function createSheetCanvas(app: App, base: HTMLCanvasElement, live: HTMLCanvasElement) {
  const session = app.session;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const theme = (): Theme => { const t = session.settings.get('theme'); return t === 'system' ? (dark.matches ? 'dark' : 'light') : t; };
  const sheet = (): SheetRecord | null => {
    const s = session.stage.value;
    return s.at === 'sheet' ? (app.store.get(s.sheet) as SheetRecord | undefined) ?? null : null;
  };
  const pictures = new Map<string, Picture>();
  /** Where the drawing was taken hold of, and the sheet as it would be after letting go here. */
  let grip: Pt | null = null, preview: SheetRecord | null = null;
  let drag: Drag | null = null, ghost: Rect | null = null, lines: { x?: Mm; y?: Mm } = {}, pointer: Pt | null = null, shiftHeld = false;
  let ctrlHeld = false, copyLatched = false, ctrlDown: { t: number; used: boolean } | null = null;
  let placedCopies: { at: Pt; size: readonly [Mm, Mm]; scale?: number; centre?: Pt; centreZ?: Mm; view: Id }[] = [];
  const isCopy = () => !!drag && !drag.hx && !drag.hy && (ctrlHeld || copyLatched || placedCopies.length > 0);
  const commitCopies = (s: SheetRecord, extra?: { at: Pt; size: readonly [Mm, Mm] }) => {
    const src = drag && s.placed.find(p => p.key === drag!.key);
    const list = [...placedCopies, ...(extra && src ? [{ view: src.view, at: extra.at, size: extra.size, ...(src.scale !== undefined && { scale: src.scale }), ...(src.centre && { centre: src.centre }), ...(src.centreZ !== undefined && { centreZ: src.centreZ }) }] : [])];
    placedCopies = [];
    if (!list.length) return;
    run(...list.map(c => call('sheet.place', { sheet: s.id, view: c.view, at: [...c.at], size: [...c.size], ...(c.scale !== undefined && { scale: c.scale }), ...(c.centre && { centre: [...c.centre] }), ...(c.centreZ !== undefined && { centreZ: c.centreZ }) })));
  };
  let marks: Pt[] = [], dwellTimer: ReturnType<typeof setTimeout> | undefined, dwellAt: Pt | null = null;
  const clearDwell = () => { if (dwellTimer !== undefined) { clearTimeout(dwellTimer); dwellTimer = undefined; } dwellAt = null; };
  const clearMarks = () => { clearDwell(); marks = []; };
  let frame = 0, ops: { of: string; list: Op[] } | null = null, baseDue = true;
  let glowKey: string | null = null, glowTimer = 0;
  const flash = (key: string | null) => {
    glowKey = key;
    clearTimeout(glowTimer);
    if (key) glowTimer = setTimeout(() => { glowKey = null; ask(false); }, 120);
  };

  const ask = (all = true) => { baseDue ||= all; if (!frame) frame = requestAnimationFrame(render); };

  /** A 3D view's picture at screen size. It is kept until the model or the frame changes, or the zoom outgrows it. */
  function picture(p: PlacedView, v: ViewRecord): Op {
    const mmpp = session.view.value.mmPerPixel, k = Math.min((devicePixelRatio || 1) / mmpp, 2048 / Math.max(...p.size));
    const step = Math.pow(1.5, Math.ceil(Math.log(Math.max(k, 0.5)) / Math.log(1.5)));
    const key = `${app.store.rev} ${v.view} ${p.size} ${scaleOf(app, p)} ${p.centre} ${p.centreZ} ${step.toFixed(3)}`;
    let kept = pictures.get(p.key);
    if (!kept) pictures.set(p.key, kept = { key: '' });
    if (kept.key !== key && !kept.busy) {
      const it = kept;
      clearTimeout(it.wait);
      it.wait = setTimeout(async () => {
        it.busy = true;
        try {
          const px = [Math.max(1, Math.round(p.size[0] * step)), Math.max(1, Math.round(p.size[1] * step))] as const;
          const bitmap = await createImageBitmap(await shot(app, v, centreOf(app, p, v), scaleOf(app, p), p.size, px, centreZOf(app, p, v)));
          it.bitmap?.close();
          it.bitmap = bitmap;
        } catch (e) { console.error(e); }
        // Also after a failure, so it isn't tried again and again.
        it.key = key;
        it.busy = false;
        ops = null;
        ask();
      }, it.bitmap ? 150 : 0);
    }
    return { t: 'image', at: p.at, size: p.size, bitmap: kept.bitmap };
  }

  const rectOf = (p: PlacedView): Rect => [p.at[0], p.at[1], p.size[0], p.size[1]];

  function render(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    const s = sheet();
    if (!s || !base.width) return;
    const v = session.view.value, mmpp = v.mmPerPixel, dpr = devicePixelRatio || 1, t = theme(), p = palettes[t];
    const k = dpr / mmpp;
    const onPaper = (ctx: CanvasRenderingContext2D) => ctx.setTransform(k, 0, 0, -k, ctx.canvas.width / 2 - v.centre[0] * k, ctx.canvas.height / 2 + v.centre[1] * k);
    if (baseDue) {
      baseDue = false;
      const ctx = base.getContext('2d')!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = p.canvas;
      ctx.fillRect(0, 0, base.width, base.height);
      onPaper(ctx);
      const [w, h] = paperSize(s);
      ctx.shadowColor = 'rgb(0 0 0 / 0.22)';
      ctx.shadowBlur = 24 * dpr;
      ctx.shadowOffsetY = 6 * dpr;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.shadowColor = 'transparent';
      // Asked on every paint, so that zoom can sharpen 3D pictures.
      const images = new Map<string, Op>();
      for (const x of s.placed) { const view = app.store.get(x.view) as ViewRecord | undefined; if (view && !isFlat(view)) images.set(x.key, picture(x, view)); }
      const of = `${s.id} ${app.store.rev}`;
      if (!preview && ops?.of !== of) ops = { of, list: sheetOps(app, s, x => images.get(x.key) ?? null) };
      paint(ctx, preview ? sheetOps(app, preview, x => images.get(x.key) ?? null) : ops!.list, mmpp);
      ctx.restore();
    }

    const ctx = live.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, live.width, live.height);
    onPaper(ctx);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = mmpp;
    const [px, py, pw, ph] = frameRect(s, app.store.project);
    ctx.setLineDash([3 * mmpp, 4 * mmpp]);
    ctx.beginPath();
    if (lines.x !== undefined) { ctx.moveTo(lines.x, py); ctx.lineTo(lines.x, py + ph); }
    if (lines.y !== undefined) { ctx.moveTo(px, lines.y); ctx.lineTo(px + pw, lines.y); }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const m of marks) {
      ctx.beginPath();
      ctx.arc(m[0], m[1], 6 * mmpp, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (grip && pointer) {
      ctx.beginPath();
      ctx.moveTo(...grip);
      ctx.lineTo(...pointer);
      ctx.stroke();
    }
    if (isCopy() && pointer) {
      const px = pointer[0] + 12 * mmpp, py = pointer[1] - 12 * mmpp, r = 4 * mmpp;
      ctx.beginPath(); ctx.moveTo(px - r, py); ctx.lineTo(px + r, py); ctx.moveTo(px, py - r); ctx.lineTo(px, py + r);
      ctx.lineWidth = 1.6 * mmpp; ctx.stroke();
    }
    const sel = s.placed.find(x => x.key === chosen.value), box = ghost ?? (sel ? rectOf(sel) : null);
    if (!box) return;
    const [x, y, w, h] = box;
    if (glowKey && sel?.key === glowKey) {
      ctx.fillStyle = p.accent;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 1.5 * mmpp;
    ctx.strokeRect(x, y, w, h);
    if (placing.value) return;
    ctx.fillStyle = p.handle;
    for (const hx of [0, 0.5, 1]) for (const hy of [0, 0.5, 1]) {
      if (hx === 0.5 && hy === 0.5) continue;
      const r = 3.5 * mmpp;
      ctx.fillRect(x + w * hx - r, y + h * hy - r, 2 * r, 2 * r);
      ctx.strokeRect(x + w * hx - r, y + h * hy - r, 2 * r, 2 * r);
    }
  }

  // ───────────── snapping

  /** Margins, the middle, hover marks, and the other frames' edges and middles. */
  function targets(s: SheetRecord, axis: 0 | 1, not: string | null): Mm[] {
    const [ax, ay, aw, ah] = drawingArea(s, app.store.project), from = axis ? ay : ax, size = axis ? ah : aw;
    return [from, from + size / 2, from + size, ...marks.map(m => m[axis]), ...s.placed.filter(p => p.key !== not).flatMap(p => [p.at[axis], p.at[axis] + p.size[axis] / 2, p.at[axis] + p.size[axis]])];
  }
  /** How far to shift so that one of `marks` lands on a target, and where the line is. */
  function snap(s: SheetRecord, axis: 0 | 1, not: string | null, pts: readonly Mm[]): [by: Mm, line?: Mm] {
    if (!session.snapOn.value) return [0];
    let by = 0, line: Mm | undefined, near = 7 * session.view.value.mmPerPixel;
    for (const t of targets(s, axis, not)) for (const m of pts) if (Math.abs(t - m) < near) { near = Math.abs(t - m); by = t - m; line = t; }
    return [by, line];
  }
  function moved(s: SheetRecord, key: string | null, x: Mm, y: Mm, w: Mm, h: Mm): Rect {
    const skip = isCopy() ? null : key;
    const [dx, lx] = snap(s, 0, skip, [x, x + w / 2, x + w]), [dy, ly] = snap(s, 1, skip, [y, y + h / 2, y + h]);
    lines = { x: lx, y: ly };
    return [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10, w, h];
  }

  function follow(s: SheetRecord, at: Pt): void {
    const view = placing.value && app.store.get(placing.value) as ViewRecord | undefined;
    if (view) {
      const { size: [w, h] } = defaultFrame(app, s, view);
      ghost = moved(s, null, at[0] - w / 2, at[1] - h / 2, w, h);
    } else if (drag) {
      let [x, y, w, h] = drag.start, dx = at[0] - drag.from[0], dy = at[1] - drag.from[1];
      if (!drag.hx && !drag.hy && shiftHeld) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
      if (!drag.hx && !drag.hy) ghost = moved(s, drag.key, x + dx, y + dy, w, h);
      else {
        const side = (axis: 0 | 1, from: Mm, size: Mm, which: number, by: Mm): [Mm, Mm, Mm?] => {
          if (!which) return [from, size];
          const edge = (which > 0 ? from + size : from) + by, [fix, line] = snap(s, axis, drag!.key, [edge]);
          const to = Math.round((edge + fix) * 10) / 10;
          return which > 0 ? [from, Math.max(10, to - from), line] : [Math.min(to, from + size - 10), Math.max(10, from + size - to), line];
        };
        const [nx, nw, lx] = side(0, x, w, drag.hx, dx), [ny, nh, ly] = side(1, y, h, drag.hy, dy);
        lines = { x: lx, y: ly };
        ghost = [nx, ny, nw, nh];
      }
    } else return;
    ask(false);
  }

  function drop(): void { const was = !!preview; grip = null; preview = null; panning.value = false; clearMarks(); ask(was); }
  function stop(): void { drag = null; ghost = null; lines = {}; placing.value = null; ctrlHeld = false; copyLatched = false; placedCopies = []; drop(); }

  /** The chosen frame's drawing slid from where it was taken hold of to here. */
  function slid(s: SheetRecord, at: Pt): { p: PlacedView; centre: Pt; centreZ?: Mm } | null {
    const p = s.placed.find(x => x.key === chosen.value), v = p && app.store.get(p.view) as ViewRecord | undefined;
    return p && v && grip ? { p, ...panned(app, p, v, at[0] - grip[0], at[1] - grip[1]) } : null;
  }

  function press(at: Pt, twice: boolean): void {
    const s = sheet();
    if (!s) return;
    const view = placing.value && app.store.get(placing.value) as ViewRecord | undefined;
    if (view) {
      follow(s, at);
      const [x, y] = ghost!, { scale, size, centre, centreZ } = defaultFrame(app, s, view), before = new Set(s.placed.map(p => p.key));
      stop();
      run(call('sheet.place', { sheet: s.id, view: view.id, at: [x, y], size: [...size], ...(scale !== view.scale && { scale }), centre: [...centre], ...(centreZ !== undefined && { centreZ }) }));
      chosen.value = sheet()?.placed.find(p => !before.has(p.key))?.key ?? null;
      return;
    }
    const inside = (p: PlacedView) => at[0] >= p.at[0] && at[1] >= p.at[1] && at[0] <= p.at[0] + p.size[0] && at[1] <= p.at[1] + p.size[1];
    if (panning.value) {
      if (!grip) { grip = pointer = at; return ask(false); }
      const to = slid(s, at);
      drop();
      if (to) run(call('sheet.setPlaced', { sheet: s.id, key: to.p.key, centre: to.centre, ...(to.centreZ !== undefined && { centreZ: to.centreZ }) }));
      return;
    }
    if (twice) {
      const hit = s.placed.findLast(inside), v = hit && app.store.get(hit.view) as ViewRecord | undefined;
      stop();
      if (v) openSaved(v, s.id);
      return;
    }
    if (drag) {
      follow(s, at);
      const [x, y, w, h] = ghost!, key = drag.key, resized = drag.hx || drag.hy, same = drag.start.join() === ghost!.join(), src = s.placed.find(p => p.key === key);
      if (!resized && src && (ctrlHeld || copyLatched || placedCopies.length > 0)) {
        if (ctrlHeld) {
          if (!same) placedCopies.push({ view: src.view, at: [x, y], size: [w, h], ...(src.scale !== undefined && { scale: src.scale }), ...(src.centre && { centre: src.centre }), ...(src.centreZ !== undefined && { centreZ: src.centreZ }) });
          clearMarks(); ask(false); return;
        }
        commitCopies(s, same ? undefined : { at: [x, y], size: [w, h] });
        stop(); return;
      }
      stop();
      if (!same) run(call('sheet.setPlaced', { sheet: s.id, key, at: [x, y], ...(resized && { size: [w, h] }) }));
      return;
    }
    const sel = s.placed.find(p => p.key === chosen.value), near = 7 * session.view.value.mmPerPixel;
    if (sel) {
      const side = (v: Mm, from: Mm, size: Mm): -1 | 0 | 1 | null => (Math.abs(v - from) < near ? -1 : Math.abs(v - from - size) < near ? 1 : Math.abs(v - from - size / 2) < near ? 0 : null);
      const hx = side(at[0], sel.at[0], sel.size[0]), hy = side(at[1], sel.at[1], sel.size[1]);
      const handle = hx !== null && hy !== null && !!(hx || hy);
      if (handle || inside(sel)) {
        drag = { key: sel.key, from: at, start: rectOf(sel), hx: handle ? hx : 0, hy: handle ? hy : 0 };
        ghost = drag.start;
        return ask(false);
      }
    }
    chosen.value = s.placed.findLast(inside)?.key ?? null;
  }

  // Before the app's own keys: Esc goes one step back here, Delete removes the frame and never touches the model.
  addEventListener('keydown', e => {
    const s = sheet();
    // An open menu, list or the settings take Esc first.
    if (!s || menu.value || gear.value || context.value?.isOpenContext() || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const remove = e.key === 'Delete' || (e.key === 'Backspace' && !!chosen.value);
    if (e.key === 'Escape' && marks.length) clearMarks(), ask(false);
    else if (e.key === 'Escape' && placedCopies.length) { commitCopies(s); stop(); }
    else if (e.key === 'Escape' && (drag || placing.value || panning.value)) stop();
    else if (e.key === 'Escape' && chosen.value) chosen.value = null;
    else if (remove) {
      const key = chosen.value;
      stop();
      chosen.value = null;
      if (key) run(call('sheet.unplace', { sheet: s.id, key }));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  let open: Id | null = null;
  effect(() => {
    setting('theme');
    const stage = session.stage.value, now = stage.at === 'sheet' ? stage.sheet : null;
    if (now !== open) {
      open = now;
      const want = pendingFrame.peek();
      pendingFrame.value = null;
      chosen.value = want;
      placing.value = null;
      panning.value = false;
      drag = ghost = ops = grip = preview = null;
      lines = {};
      flash(want);
      for (const p of pictures.values()) { clearTimeout(p.wait); p.bitmap?.close(); }
      pictures.clear();
    } else if (pendingFrame.value) {
      const want = pendingFrame.peek();
      pendingFrame.value = null;
      chosen.value = want;
      flash(want);
    }
    ask();
  });
  effect(() => { chosen.value; if (!placing.value && !drag) ghost = null; ask(false); });
  // Cancelled from the panel, or another frame was chosen.
  effect(() => { if (!panning.value && (grip || preview)) { grip = preview = null; ask(); } });
  session.view.subscribe(() => ask());
  app.store.onCommit(() => {
    drag = ghost = grip = preview = null;
    lines = {};
    // The open sheet was deleted or undone away: back to the model.
    if (open && !app.store.get(open)) { session.setStage({ at: 'model' }); if (modelView) session.setView(modelView); }
    ask();
  });
  addEventListener('keydown', e => {
    if (e.key === 'Shift') { shiftHeld = true; const s = sheet(); if (s && pointer && drag) follow(s, pointer); }
    else if (e.key === 'Control') { if (!e.repeat) { ctrlDown = { t: Date.now(), used: false }; ctrlHeld = true; ask(false); } }
    else if (ctrlDown) ctrlDown.used = true;
  });
  addEventListener('keyup', e => {
    if (e.key === 'Shift') { shiftHeld = false; const s = sheet(); if (s && pointer && drag) follow(s, pointer); }
    else if (e.key === 'Control') {
      const tap = !!ctrlDown && !ctrlDown.used && Date.now() - ctrlDown.t <= 300;
      ctrlDown = null; ctrlHeld = false;
      if (tap && drag && !drag.hx && !drag.hy) copyLatched = !copyLatched;
      ask(false);
    }
  });
  addEventListener('pointerdown', () => { if (ctrlDown) ctrlDown.used = true; }, true);
  addEventListener('wheel', () => { if (ctrlDown) ctrlDown.used = true; }, true);
  session.snapOn.subscribe(on => { if (!on) { clearMarks(); lines = {}; ask(false); } });
  dark.addEventListener('change', () => ask());
  // After the drawing's own observer has resized the canvases.
  new ResizeObserver(() => { baseDue = true; render(); }).observe(base);

  return {
    press,
    hitAt(at: Pt): PlacedView | null { const s = sheet(); return s ? placedAt(s, at) : null; },
    move(at: Pt) {
      const s = sheet();
      pointer = at;
      if (s && grip) {
        const to = slid(s, at);
        // A 3D picture is only taken again once it is let go.
        if (to && isFlat(app.store.get(to.p.view) as ViewRecord)) preview = { ...s, placed: s.placed.map(x => (x === to.p ? { ...x, centre: to.centre } : x)) };
        ask(!!preview);
      } else if (s && (drag || placing.value)) {
        if (session.snapOn.value) {
          const r = 7 * session.view.value.mmPerPixel;
          if (!dwellAt || Math.hypot(at[0] - dwellAt[0], at[1] - dwellAt[1]) > r * 0.4) {
            clearDwell();
            dwellAt = at;
            dwellTimer = setTimeout(() => {
              dwellTimer = undefined;
              const cur = sheet();
              if (!cur || (!drag && !placing.value) || !session.snapOn.value) return;
              let best: Pt | null = null, d = r;
              for (const p of cur.placed) if (p.key !== drag?.key) for (const cx of [p.at[0], p.at[0] + p.size[0]]) for (const cy of [p.at[1], p.at[1] + p.size[1]]) {
                const dist = Math.hypot(at[0] - cx, at[1] - cy);
                if (dist < d) { d = dist; best = [cx, cy]; }
              }
              if (!best) return;
              const i = marks.findIndex(m => Math.hypot(m[0] - best![0], m[1] - best![1]) < 1);
              if (i >= 0) marks.splice(i, 1);
              else { marks.push(best); if (marks.length > 3) marks.shift(); }
              ask(false);
            }, 250);
          }
        } else clearMarks();
        follow(s, at);
      }
    },
  };
}
