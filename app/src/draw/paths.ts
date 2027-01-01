/** PlanItem to plain path commands. No browser here, except toPath2D. Everything is in plan mm, y up. */
import type { DrawStyle, Fade, HatchId, HatchRecord, Id, PenRole, Piece, PlanItem, Pt, Box, Loop } from '../contracts';
import { loopArea } from '../core/geo/region';
import { GREYS, hatch, type Seg } from './hatch';
import { blendHex, onWhite } from './fade';

/** A: centre, radius, start and end angle in radians; end < start runs clockwise. C: cubic Bezier cp1, cp2, end. */
export type Cmd =
  | readonly ['M' | 'L', number, number]
  | readonly ['A', number, number, number, number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['Z'];

export interface Arc { readonly c: Pt; readonly r: number; readonly a0: number; readonly a1: number }

export function arcOf(p: Piece): Arc | null {
  const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], chord = Math.hypot(dx, dy), turn = p.turn * Math.PI / 180;
  if (Math.abs(turn) < 1e-6 || chord < 1e-9) return null;
  const h = chord / 2 / Math.tan(turn / 2);
  const c: Pt = [(p.a[0] + p.b[0]) / 2 - dy / chord * h, (p.a[1] + p.b[1]) / 2 + dx / chord * h];
  const a0 = Math.atan2(p.a[1] - c[1], p.a[0] - c[0]);
  return { c, r: Math.hypot(p.a[0] - c[0], p.a[1] - c[1]), a0, a1: a0 + turn };
}

/** The outline as points; arcs stay within tol mm. The end of the last piece is not repeated. */
export function flatten(pieces: Loop, tol = 0.5): Pt[] {
  const out: Pt[] = [];
  for (const p of pieces) {
    out.push(p.a);
    const arc = arcOf(p);
    if (!arc) continue;
    const n = Math.ceil(Math.abs(arc.a1 - arc.a0) / (2 * Math.acos(Math.max(0, 1 - tol / arc.r))));
    for (let i = 1; i < n; i++) {
      const a = arc.a0 + (arc.a1 - arc.a0) * i / n;
      out.push([arc.c[0] + arc.r * Math.cos(a), arc.c[1] + arc.r * Math.sin(a)]);
    }
  }
  return out;
}

export function commands(pieces: readonly Piece[], closed = false, out: Cmd[] = []): Cmd[] {
  let at: Pt | null = null;
  for (const p of pieces) {
    if (!at || Math.abs(at[0] - p.a[0]) > 1e-6 || Math.abs(at[1] - p.a[1]) > 1e-6) out.push(['M', p.a[0], p.a[1]]);
    const arc = arcOf(p);
    out.push(arc ? ['A', arc.c[0], arc.c[1], arc.r, arc.a0, arc.a1] : ['L', p.b[0], p.b[1]]);
    at = p.b;
  }
  if (closed && pieces.length) out.push(['Z']);
  return out;
}

export function segCommands(segs: readonly Seg[]): Cmd[] {
  // Pieces that go on from each other are one line, so curves have no seams.
  const out: Cmd[] = [];
  let px = NaN, py = NaN;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]!;
    if (s[0] !== px || s[1] !== py) out.push(['M', s[0], s[1]]);
    out.push(['L', s[2], s[3]]);
    px = s[2]; py = s[3];
  }
  return out;
}

/** A canvas context, a Path2D or anything else that can be drawn on. */
export interface PathTarget {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number, anticlockwise?: boolean): void;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
  closePath(): void;
}
export function trace(to: PathTarget, cmds: readonly Cmd[]): void {
  for (const c of cmds) {
    if (c[0] === 'M') to.moveTo(c[1], c[2]);
    else if (c[0] === 'L') to.lineTo(c[1], c[2]);
    else if (c[0] === 'A') to.arc(c[1], c[2], c[3], c[4], c[5], c[5] < c[4]);
    else if (c[0] === 'C') to.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
    else to.closePath();
  }
}
export function toPath2D(cmds: readonly Cmd[]): Path2D {
  const p = new Path2D();
  trace(p, cmds);
  return p;
}

// ───────────── one element, ready to be painted

export interface Sheet {
  /** hatch: of the material, only for fill 'cut'. 'none' when this scale shows no hatch. */
  readonly fills: readonly { readonly fill: 'cut' | 'surface' | 'white'; readonly solid: boolean; readonly empty: boolean; readonly cmds: Cmd[]; readonly colour?: string; readonly over?: true; readonly shadow?: true }[];
  readonly hatches: readonly { readonly gap: number; readonly count: number; readonly cmds: Cmd[] }[];
  readonly lines: readonly { readonly pen: PenRole; readonly cmds: Cmd[]; readonly over?: true; readonly depth?: number }[];
  /** Heavy lines on a core face: stroked twice as wide and clipped to the cut fills, so they stay inside the core. */
  readonly inside: Cmd[];
  readonly texts: readonly Extract<PlanItem, { t: 'text' }>[];
  readonly box: Box;
}

export interface SurfaceLook {
  readonly id: HatchId;
  readonly record?: HatchRecord;
  readonly size?: readonly [number] | readonly [number, number];
  readonly dir?: 'level' | 'along';
}
export interface Look {
  readonly scale: number;
  readonly style: DrawStyle;
  readonly hatchOf: (mat: Id) => { readonly id: HatchId; readonly record?: HatchRecord };
  readonly surfaceOf?: (mat: Id) => SurfaceLook | null;
  readonly fade?: Fade;
  /** Element metadata & material colour lookup for DrawColour.only selective colouring. */
  readonly elId?: Id;
  readonly elKind?: string;
  readonly matColourOf?: (mat: Id) => string;
}

/** True at 1:100 and smaller: finishes are not drawn apart. */
export const merged = (scale: number, style: DrawStyle): boolean => scale >= style.mergeFinishFrom;
/** Geometry given in paper millimetres around `paper`, brought to plan millimetres for this scale. */
function onPaper(i: PlanItem, scale: number): PlanItem {
  const o = i.paper;
  if (!o) return i;
  const q = (p: Pt): Pt => [o[0] + (p[0] - o[0]) * scale, o[1] + (p[1] - o[1]) * scale];
  const all = (l: Loop): Loop => l.map(x => ({ a: q(x.a), b: q(x.b), turn: x.turn }));
  return i.t === 'line' ? { ...i, pieces: all(i.pieces) } : i.t === 'fill' ? { ...i, region: i.region.map(all) } : { ...i, at: q(i.at) };
}
export const shown = (items: readonly PlanItem[], scale: number, style: DrawStyle) =>
  items.filter(i => !i.when || i.when === (merged(scale, style) ? 'merged' : 'fine')).map(i => onPaper(i, scale));

function onEdge(q: Pt, loops: readonly (readonly Pt[])[]): boolean {
  return loops.some(l => l.some((a, i) => {
    const b = l[(i + 1) % l.length]!, dx = b[0] - a[0], dy = b[1] - a[1], d = dx * dx + dy * dy;
    const t = d ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / d)) : 0;
    return Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1]) < 0.8;
  }));
}

export function prepare(all: readonly PlanItem[], look: Look): Sheet {
  const items = shown(all, look.scale, look.style), one = merged(look.scale, look.style);
  const fade = look.fade ?? look.style.fade ?? 'off';
  const fills: Sheet['fills'][number][] = [], hatches: Sheet['hatches'][number][] = [];
  const lines = new Map<string, { pen: PenRole; depth?: number; cmds: Cmd[] }>(), top = new Map<string, { pen: PenRole; depth?: number; cmds: Cmd[] }>(), inside: Cmd[] = [], texts: Sheet['texts'][number][] = [];
  const core: Pt[][] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };

  const only = look.style.colour?.only, hasOnly = !!only?.length;
  const paperCol = look.style.colour?.paper;
  for (const item of items) {
    if (item.t !== 'fill') continue;
    let solid = false, empty = false, colour = item.colour;
    if (item.shadow) {
      if (!look.style.shadow?.on || look.style.shadow.strength <= 0) continue;
      const sh = look.style.shadow;
      const base = item.fill === 'white' && item.tone !== undefined && look.style.tone
        ? (item.tone === 2 ? look.style.tone.top : item.tone === 1 ? look.style.tone.light : look.style.tone.dark)
        : (item.colour ?? paperCol ?? '#ffffff');
      colour = blendHex(base, sh.colour, sh.strength);
      const cmds: Cmd[] = [];
      for (const loop of item.region) commands(loop, true, cmds);
      fills.push({ fill: item.fill, solid: false, empty: false, cmds, colour, over: item.over, shadow: true });
      for (const loop of item.region) for (const p of flatten(loop, 1)) grow(p[0], p[1]);
      continue;
    }
    if (item.roomBand && !look.style.tone?.roomBand) continue;
    const ownerId = item.el ?? look.elId;
    const onlyHit = hasOnly && ((ownerId !== undefined && only!.includes(ownerId)) || (look.elKind !== undefined && only!.includes(look.elKind)));
    if (hasOnly) {
      if (onlyHit && item.mat) {
        colour = look.matColourOf?.(item.mat) ?? colour ?? '#d89b56';
      } else {
        colour = paperCol ?? '#ffffff';
      }
      const cmds: Cmd[] = [];
      for (const loop of item.region) commands(loop, true, cmds);
      fills.push({ fill: item.fill, solid: false, empty: false, cmds, colour, over: item.over });
      for (const loop of item.region) for (const p of flatten(loop, 1)) grow(p[0], p[1]);
      continue;
    }
    if (item.roomBand && look.style.tone?.roomBand) {
      colour = onWhite(look.style.tone.dark, 0.22);
      const cmds: Cmd[] = [];
      for (const loop of item.region) commands(loop, true, cmds);
      fills.push({ fill: 'surface', solid: false, empty: false, cmds, colour });
      for (const loop of item.region) for (const p of flatten(loop, 1)) grow(p[0], p[1]);
      continue;
    }
    if (item.fill === 'white' && item.tone !== undefined && look.style.tone) {
      const T = look.style.tone;
      colour = item.tone === 2 ? T.top : item.tone === 1 ? T.light : T.dark;
    } else if (item.fill === 'white' && paperCol) {
      colour = paperCol;
    }
    if (item.hatch && item.hatch !== 'none') {
      const ownRec = item.hatch.startsWith('h-') ? look.hatchOf(item.hatch).record : undefined;
      const h = hatch(item.region, item.hatch, look.scale, ownRec);
      colour = h.grey ?? colour;
      if (h.lines.length) hatches.push({ gap: h.gap, count: h.lines.length, cmds: segCommands(h.lines) });
    } else if (item.fill === 'surface' && !item.hatch && item.mat && look.surfaceOf) {
      const s = look.surfaceOf(item.mat);
      if (s && s.id !== 'none') {
        const h = hatch(item.region, s.id, look.scale, s.record, 1, { size: s.size, dir: s.dir, surface: true });
        if (h.lines.length) hatches.push({ gap: h.gap, count: h.lines.length, cmds: segCommands(h.lines) });
      }
    }
    if (item.fill === 'cut' && look.style.poche === 'colour') {
      const m = look.hatchOf(item.mat);
      colour = look.style.cutColour ?? '#c83e3b';
      solid = false;
      empty = false;
      if (!item.bare) core.push(...item.region.map(l => flatten(l)));
      if (look.style.cutHatch && m.id !== 'none') {
        const h = hatch(item.region, m.id, look.scale, m.record, 1, item.run && { run: item.run });
        if (h.lines.length) hatches.push({ gap: h.gap, count: h.lines.length, cmds: segCommands(h.lines) });
      }
    } else if (item.fill === 'cut' && item.bare) {
      const m = look.hatchOf(item.mat), around = item.region.flat().reduce((sum, p) => sum + Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), 0);
      empty = true;
      // A thin layer of plaster or tiles stays white: marks that size would only be dirt.
      if (look.style.poche !== 'white' && item.region.reduce((sum, l) => sum + loopArea(l), 0) * 2 > around * look.scale) {
        const h = hatch(item.region, m.id, look.scale, m.record, 1, item.run && { run: item.run });
        colour = GREYS[m.id] ?? colour;
        solid = h.solid;
        if (h.solid) empty = false;
        if (h.lines.length) hatches.push({ gap: h.gap, count: h.lines.length, cmds: segCommands(h.lines) });
      }
    }
    else if (item.fill === 'cut' && item.over) solid = true;
    else if (item.fill === 'cut') {
      const loops = item.region.map(l => flatten(l));
      core.push(...loops);
      const m = look.hatchOf(item.mat);
      if (look.style.poche === 'white' && !one) empty = true;
      else if (GREYS[m.id]) colour = GREYS[m.id];
      else if (one || look.style.poche === 'solid') solid = true;
      else {
        const h = hatch(item.region, m.id, look.scale, m.record, 1, item.run && { run: item.run });
        solid = h.solid;
        empty = m.id === 'none' || m.id === 'studs';
        if (h.lines.length) hatches.push({ gap: h.gap, count: h.lines.length, cmds: segCommands(h.lines) });
      }
    }
    const cmds: Cmd[] = [];
    for (const loop of item.region) commands(loop, true, cmds);
    fills.push({ fill: item.fill, solid, empty, cmds, colour, over: item.over });
    for (const loop of item.region) for (const p of flatten(loop, 1)) grow(p[0], p[1]);
  }
  for (const item of items) {
    if (item.t === 'line') {
      for (const p of flatten(item.pieces, 1)) grow(p[0], p[1]);
      for (const p of item.pieces) {
        grow(p.b[0], p.b[1]);
        const arc = arcOf(p);
        const a = arc && (arc.a0 + arc.a1) / 2;
        const mid: Pt = arc ? [arc.c[0] + arc.r * Math.cos(a!), arc.c[1] + arc.r * Math.sin(a!)] : [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
        if (!one && item.pen === 'cut' && !item.over && onEdge(mid, core)) commands([p], false, inside);
        else {
          const by = item.over ? top : lines;
          const d = fade !== 'off' ? item.depth : undefined;
          const key = d === undefined ? item.pen : `${item.pen}|${d}`;
          let to = by.get(key);
          if (!to) by.set(key, to = { pen: item.pen, ...(d !== undefined && { depth: d }), cmds: [] });
          commands([p], false, to.cmds);
        }
      }
    } else if (item.t === 'text') {
      texts.push(item);
      const reach = item.size * look.scale * Math.max(1, item.text.length * 0.6);
      grow(item.at[0] - reach, item.at[1] - reach);
      grow(item.at[0] + reach, item.at[1] + reach);
    }
  }
  const orderLines = (m: Map<string, { pen: PenRole; depth?: number; cmds: Cmd[] }>, over?: true) =>
    [...m.values()]
      .sort((a, b) => (b.depth ?? -1) - (a.depth ?? -1))
      .map(l => ({ pen: l.pen, cmds: l.cmds, ...(over && { over }), ...(l.depth !== undefined && { depth: l.depth }) }));
  return { fills, hatches, lines: [...orderLines(lines), ...orderLines(top, true)], inside, texts, box: [x0, y0, x1, y1] };
}
