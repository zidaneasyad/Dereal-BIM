/** Master layouts: built-in master as data, anchor transforms, and op generation shared by screen and PDF. */
import type { AnyRecord, AreaShape, Ask, CommandSpec, DefaultsRecord, DrawStyle, ElementRecord, HatchRecord, Id, MasterAnchor, MasterAnchorY, MasterLogo, MasterRecord, MaterialRecord, Mm, ModuleSpec, PathShape, Project, Pt, ResolvedElement, Ring, SheetRecord, Tx } from '../contracts';
import { model } from '../core/command/list';
import { elementsOf, newIdFor, no } from '../core/edit/transform';
import { findModules } from '../core/module/find';
import { initial } from '../core/resolve';
import { prepare, type Cmd, type Look } from '../draw/paths';
import { styles } from '../library/start';
import { PAPER, projectFields, rectCmds, textWidth, titleFields, type Op, type Rect } from './paper';
import { planOps } from './view';

export const BUILTIN_MASTER_ID: Id = 'm-default';
export const MAX_LOGO_BYTES = 1024 * 1024;
const INK = '#161617', GREY = '#77777d', FIELD_INK = '#6e6e73';
const LEFT = 20, EDGE = 10, STRIP = 20, LOGO = 18, LAST = 34;
const W0 = 420, H0 = 297, REST0 = W0 - LEFT - EDGE - LOGO - LAST; // 338 mm on A3 landscape

type AnchorPair = readonly [MasterAnchor, MasterAnchorY];

const mLine = (id: string, pts: readonly Pt[], width: Mm, anchors: readonly AnchorPair[], colour = INK): ElementRecord => ({
  k: 'line', id, story: BUILTIN_MASTER_ID,
  shape: { base: 'path', pts },
  set: { pen: width >= 0.35 ? 'medium' : 'thin', width, colour, anchors: anchors as unknown as any },
});

const mText = (
  id: string, at: Pt, text: string, size: Mm, colour: string, anchor: AnchorPair,
  opts?: { bold?: boolean; align?: 'left' | 'centre' | 'right'; fitTo?: readonly [Mm, MasterAnchor] },
): ElementRecord => ({
  k: 'text', id, story: BUILTIN_MASTER_ID,
  shape: { base: 'point', at },
  set: {
    text, size, colour, align: opts?.align ?? 'left', bold: !!opts?.bold,
    anchor: anchor as unknown as any,
    ...(opts?.fitTo && { fitTo: opts.fitTo as unknown as any }),
  },
});

const colX = (f: number) => LEFT + LOGO + REST0 * f;
const cellPair = (id: string, f0: number, f1: number, bottom: Mm, height: Mm, label: string, field: string, size: Mm, bold = false): ElementRecord[] => {
  const x0 = f0 < 0 ? W0 - EDGE - LAST : colX(f0), ax0 = f0 < 0 ? 1 : f0;
  const rx0 = f1 < 0 ? W0 - EDGE : colX(f1), ax1 = f1 < 0 ? 1 : f1;
  return [
    mText(`${id}-l`, [x0 + 2, bottom + height - 3.2], label, 1.8, GREY, [ax0, 0]),
    mText(`${id}-v`, [x0 + 2, bottom + 3], `{${field}}`, size, INK, [ax0, 0], { bold, fitTo: [rx0, ax1] }),
  ];
};

export const BUILTIN_MASTER: MasterRecord = {
  k: 'master',
  id: BUILTIN_MASTER_ID,
  name: 'Built-in',
  order: 0,
  paper: 'A3',
  margins: { left: LEFT, right: EDGE, top: EDGE, bottom: EDGE },
  area: [LEFT + 5, EDGE + STRIP + 9, W0 - LEFT - EDGE - 10, H0 - 2 * EDGE - STRIP - 14],
};

/** Exact data form of the built-in frame and title strip on A3 landscape (420 × 297 mm). */
export const BUILTIN_ELEMENTS: readonly ElementRecord[] = [
  mLine('md-frame', [[LEFT, EDGE], [W0 - EDGE, EDGE], [W0 - EDGE, H0 - EDGE], [LEFT, H0 - EDGE], [LEFT, EDGE]], 0.5, [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]),
  mLine('md-top', [[LEFT, EDGE + STRIP], [W0 - EDGE, EDGE + STRIP]], 0.18, [[0, 0], [1, 0]]),
  ...[0, 0.27, 0.58, 0.75, 0.87].map((f, i) => {
    const x = colX(f);
    return mLine(`md-v${i}`, [[x, EDGE], [x, EDGE + STRIP]], 0.18, [[f, 0], [f, 0]]);
  }),
  mLine('md-mid', [[colX(0.87), EDGE + STRIP / 2], [W0 - EDGE - LAST, EDGE + STRIP / 2]], 0.18, [[0.87, 0], [1, 0]]),
  mLine('md-v5', [[W0 - EDGE - LAST, EDGE], [W0 - EDGE - LAST, EDGE + STRIP]], 0.18, [[1, 0], [1, 0]]),
  ...cellPair('md-proj', 0, 0.27, EDGE, STRIP, 'PROJECT', 'project', 4),
  ...cellPair('md-draw', 0.27, 0.58, EDGE, STRIP, 'DRAWING', 'drawing', 4.2, true),
  ...cellPair('md-clnt', 0.58, 0.75, EDGE, STRIP, 'CLIENT', 'client', 3.2),
  ...cellPair('md-drwn', 0.75, 0.87, EDGE, STRIP, 'DRAWN BY', 'drawnBy', 3.2),
  ...cellPair('md-scal', 0.87, -2, EDGE + STRIP / 2, STRIP / 2, 'SCALE', 'scale', 2.8),
  ...cellPair('md-date', 0.87, -2, EDGE, STRIP / 2, 'DATE', 'date', 2.8),
  ...cellPair('md-shno', -1, -1, EDGE, STRIP, 'SHEET', 'number', 8, true),
].map((e) => {
  if (e.id === 'md-scal-v' || e.id === 'md-date-v') return { ...e, set: { ...e.set, fitTo: [W0 - EDGE - LAST, 1] as unknown as any } };
  return e;
});

const axNum = (a: MasterAnchor | MasterAnchorY | 'both' | undefined, pos?: number, span?: number): number => {
  if (a === 'both') return pos !== undefined && span !== undefined && pos >= span / 2 ? 1 : 0;
  if (typeof a === 'number') return a;
  if (a === 'right' || a === 'top') return 1;
  if (a === 'center' || a === 'middle') return 0.5;
  return 0;
};

export function parseAnchor(v: unknown): readonly [MasterAnchor | 'both', MasterAnchorY | 'both'] {
  if (Array.isArray(v) && v.length === 2) return [v[0] as MasterAnchor | 'both', v[1] as MasterAnchorY | 'both'];
  if (typeof v === 'string' && v.includes(',')) {
    const [x, y] = v.split(',');
    return [x as MasterAnchor | 'both', y as MasterAnchorY | 'both'];
  }
  return [0, 0];
}

export function mapPt(p: Pt, anchor: readonly [MasterAnchor | 'both', MasterAnchorY | 'both'] | readonly [number, number], base: readonly [Mm, Mm], target: readonly [Mm, Mm]): Pt {
  return [p[0] + axNum(anchor[0], p[0], base[0]) * (target[0] - base[0]), p[1] + axNum(anchor[1], p[1], base[1]) * (target[1] - base[1])];
}

export function masterBaseSize(m: MasterRecord): readonly [Mm, Mm] {
  if (m.paper === 'custom' && m.size) return [m.size[0], m.size[1]];
  const [a, b] = PAPER[m.paper === 'custom' ? 'A3' : m.paper];
  return m.portrait ? [b, a] : [a, b];
}

export function resolveMaster(project: Project | undefined, sheet?: Pick<SheetRecord, 'master'>): MasterRecord {
  const id = sheet?.master;
  const r = id && project?.records.get(id);
  return r && r.k === 'master' ? r as MasterRecord : BUILTIN_MASTER;
}

export function masterFrameRect(m: MasterRecord, target: readonly [Mm, Mm]): Rect {
  const { left, right, top, bottom } = m.margins;
  return [left, bottom, Math.max(10, target[0] - left - right), Math.max(10, target[1] - top - bottom)];
}

export function masterDrawingArea(m: MasterRecord, target: readonly [Mm, Mm]): Rect {
  const base = masterBaseSize(m), [x, y, w, h] = m.area;
  const [x0, y0] = mapPt([x, y], [0, 0], base, target);
  const [x1, y1] = mapPt([x + w, y + h], [1, 1], base, target);
  return [x0, y0, Math.max(10, x1 - x0), Math.max(10, y1 - y0)];
}

export function masterElements(project: Project | undefined, m: MasterRecord): readonly ElementRecord[] {
  if (!project) return m.id === BUILTIN_MASTER_ID ? BUILTIN_ELEMENTS : [];
  const stored = [...project.records.values()].filter((r): r is ElementRecord => 'shape' in r && r.story === m.id);
  if (stored.length || m.id !== BUILTIN_MASTER_ID) return stored;
  return BUILTIN_ELEMENTS;
}

/** Validates logo data URLs: only base64 JPEG or PNG, decoded size <= 1 MB. */
export function isValidLogoData(data: unknown): data is string {
  if (typeof data !== 'string') return false;
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=\s]+)$/.exec(data);
  if (!m) return false;
  const b64 = m[2]!.replace(/\s+/g, '');
  const bytes = Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  return bytes > 0 && bytes <= MAX_LOGO_BYTES;
}

const logoCache = new Map<string, HTMLImageElement>();
const logoWaiters = new Map<string, Set<() => void>>();

/** Returns cached HTMLImageElement for a valid logo data URL, calling onLoad once decoded. */
export function logoSource(logo: MasterLogo, onLoad?: () => void): HTMLImageElement | undefined {
  if (!isValidLogoData(logo.data)) return undefined;
  let img = logoCache.get(logo.data);
  if (!img && typeof Image !== 'undefined') {
    img = new Image();
    img.onload = () => {
      const ws = logoWaiters.get(logo.data);
      logoWaiters.delete(logo.data);
      ws?.forEach(fn => fn());
    };
    img.onerror = () => { logoWaiters.delete(logo.data); };
    img.src = logo.data;
    logoCache.set(logo.data, img);
  }
  if (!img) return undefined;
  if (img.complete && img.naturalWidth > 0) return img;
  if (onLoad) {
    let set = logoWaiters.get(logo.data);
    if (!set) logoWaiters.set(logo.data, set = new Set());
    set.add(onLoad);
  }
  return undefined;
}

/** Returns unique `{field}` keys used inside a master's text elements (excluding graphic-only fields). */
export function fieldsInMaster(project: Project | undefined, m: MasterRecord): string[] {
  const seen = new Set<string>();
  for (const el of masterElements(project, m)) {
    if (el.k !== 'text') continue;
    const raw = String(el.set?.text ?? '');
    for (const match of raw.matchAll(/\{([^{}]+)\}/g)) {
      const k = match[1]!.trim();
      if (k && k !== 'north' && k !== 'scaleBar') seen.add(k);
    }
  }
  return [...seen];
}

/** Returns keys referenced by the master whose resolved value on this sheet is empty. */
export function missingFields(project: Project, m: MasterRecord, sheet: SheetRecord, scale: string): string[] {
  const values = masterFieldValues(project, sheet, scale);
  return fieldsInMaster(project, m).filter(k => !values[k]);
}

function graphicFieldOps(kind: 'north' | 'scaleBar', at: Pt, size: Mm, scaleStr: string): Op[] {
  if (kind === 'north') {
    const r = Math.max(2, size);
    return [
      { t: 'stroke', cmds: [['M', at[0] + r, at[1]], ['A', at[0], at[1], r, 0, Math.PI * 2]], colour: INK, width: 0.15 },
      { t: 'fill', cmds: [['M', at[0], at[1] + r], ['L', at[0] - r * 0.45, at[1] - r * 0.55], ['L', at[0], at[1] - r * 0.28], ['Z']], colour: INK },
      { t: 'stroke', cmds: [['M', at[0], at[1] + r], ['L', at[0] + r * 0.45, at[1] - r * 0.55], ['L', at[0], at[1] - r * 0.28]], colour: INK, width: 0.15 },
      { t: 'text', at: [at[0] + r + 0.8, at[1] - r * 0.3], text: 'N', size: Math.max(1.8, r * 0.85), colour: INK },
    ];
  }
  const num = Number(/1:([\d.]+)/.exec(scaleStr)?.[1]) || 100;
  const metres = [200, 100, 50, 20, 10, 5, 2, 1, 0.5].find(m => m * 1000 / num <= 30) ?? 1;
  const long = metres * 1000 / num, h = Math.max(1, size * 0.4);
  return [
    { t: 'stroke', cmds: rectCmds([at[0], at[1], long, h]), colour: INK, width: 0.15 },
    { t: 'fill', cmds: rectCmds([at[0], at[1], long / 4, h]), colour: INK },
    { t: 'fill', cmds: rectCmds([at[0] + long / 2, at[1], long / 4, h]), colour: INK },
    { t: 'text', at: [at[0] - 0.8, at[1]], text: '0', size: 2, align: 'right', colour: INK },
    { t: 'text', at: [at[0] + long + 0.8, at[1]], text: `${metres} m`, size: 2, colour: INK },
  ];
}

export function expandFields(text: string, values: Record<string, string>, raw = false): string {
  if (raw) return text;
  return text.replace(/\{([^{}]+)\}/g, (_, key: string) => values[key.trim()] ?? '');
}

export function masterFieldValues(project: Project, sheet: SheetRecord, scale: string): Record<string, string> {
  const base = titleFields(project, sheet, scale);
  const shared = projectFields(project);
  const sheets = [...project.records.values()].filter((r): r is SheetRecord => r.k === 'sheet').sort((a, b) => a.order - b.order);
  const idx = sheets.findIndex(s => s.id === sheet.id);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(shared)) if (v != null) out[k] = String(v);
  for (const [k, v] of Object.entries(sheet.title ?? {})) if (v != null) out[k] = String(v);
  Object.assign(out, base, { name: sheet.name, sheetOf: idx >= 0 ? `${idx + 1} of ${sheets.length}` : '' });
  return out;
}

/** Converts a base64 JPEG data URL into raw bytes for PDF embedding. */
function dataUrlBytes(data: string): Uint8Array | undefined {
  const i = data.indexOf(',');
  if (i < 0 || !/^data:image\/jpeg;base64$/i.test(data.slice(0, i))) return undefined;
  try {
    const bin = atob(data.slice(i + 1));
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  } catch { return undefined; }
}

let cachedMods: ReadonlyMap<string, ModuleSpec> | null = null;
const defaultModules = (): ReadonlyMap<string, ModuleSpec> => {
  if (!cachedMods) {
    const m = new Map<string, ModuleSpec>();
    for (const spec of findModules()) m.set(spec.kind, spec);
    cachedMods = m;
  }
  return cachedMods;
};

const neutralMat = (id: Id): MaterialRecord => ({ k: 'material', id, name: id, priority: 0, hatch: 'none', colour: '#c8c8c8' });
function makeAsk(project: Project): Ask {
  const mat = (id: Id): MaterialRecord => {
    const r = project.records.get(id);
    return r?.k === 'material' ? r as MaterialRecord : neutralMat(id);
  };
  return {
    story: { k: 'story', id: 's-paper', name: 'Paper', level: 0, height: 3000 },
    storyAbove: null,
    material: mat,
    composite: () => null,
    of: () => null,
    around: () => [],
    linkedBy: () => [],
    data: () => null,
    part: () => null,
    clearRun: () => null,
    holes: () => [],
  };
}

/** Closes a path command sequence when endpoints match and there are no arcs (keeps built-in frame parity). */
function closeIfLoop(cmds: readonly Cmd[], hasArc: boolean): readonly Cmd[] {
  if (hasArc || cmds.length < 4) return cmds;
  // Compact consecutive duplicate M/L segments emitted per piece by commands()
  const out: Cmd[] = [];
  for (const c of cmds) {
    const prev = out.at(-1);
    if (c[0] === 'M' && prev && prev[0] === 'L' && Math.hypot(prev[1] - c[1], prev[2] - c[2]) < 1e-6) continue;
    out.push(c);
  }
  const first = out[0]!, last = out.at(-1)!;
  if (first[0] === 'M' && last[0] === 'L' && Math.hypot(first[1] - last[1], first[2] - last[2]) < 0.01) {
    return [...out.slice(0, -1), ['Z']];
  }
  return out;
}

export interface MasterOpsOptions {
  readonly rawFields?: boolean;
  readonly logos?: ReadonlyMap<string, ImageBitmap>;
  readonly logoImage?: (logo: MasterLogo) => ImageBitmap | HTMLImageElement | undefined;
  readonly style?: DrawStyle;
  readonly modules?: ReadonlyMap<string, ModuleSpec>;
  readonly targetSize?: readonly [Mm, Mm];
  readonly exclude?: ReadonlySet<Id>;
}

/** Renders a master layout at target paper size as screen/PDF paint ops by delegating each element to module.plan() -> prepare() -> planOps() at scale 1. */
export function masterOps(
  project: Project,
  master: MasterRecord,
  sheet: SheetRecord,
  scale: string,
  opts?: MasterOpsOptions,
): Op[] {
  const base = masterBaseSize(master);
  const target: readonly [Mm, Mm] = opts?.targetSize ?? (() => {
    const [a, b] = PAPER[sheet.paper];
    return sheet.portrait ? [b, a] : [a, b];
  })();
  const els = masterElements(project, master);
  const values = opts?.rawFields ? {} : masterFieldValues(project, sheet, scale);
  const style = opts?.style ?? styles[0]!;
  const modules = opts?.modules ?? defaultModules();
  const ask = makeAsk(project);
  const look: Look = {
    scale: 1,
    style,
    hatchOf(mat) {
      const id = ask.material(mat).hatch ?? 'diagonal';
      return { id, record: id.startsWith('h-') ? project.records.get(id) as HatchRecord | undefined : undefined };
    },
  };
  const out: Op[] = [];

  const pushStrokeMerged = (op: Extract<Op, { t: 'stroke' }>) => {
    const prev = out.at(-1);
    if (
      prev && prev.t === 'stroke' && prev.gap === undefined && op.gap === undefined &&
      prev.colour === op.colour && prev.width === op.width && prev.cap === op.cap &&
      (prev.dash?.join(',') ?? '') === (op.dash?.join(',') ?? '')
    ) {
      out[out.length - 1] = { ...prev, cmds: [...prev.cmds, ...op.cmds] };
    } else {
      out.push(op);
    }
  };

  for (const el of els) {
    if (opts?.exclude?.has(el.id)) continue;
    const mod = modules.get(el.k);
    if (!mod) continue;
    const defaults = project.records.get(`d-${el.k}`) as DefaultsRecord | undefined;
    const rawSet = { ...initial(mod), ...defaults?.set, ...el.set };
    const fallback = parseAnchor(el.set?.anchor);
    const customWidth = typeof el.set?.width === 'number' && el.set.width > 0 ? el.set.width : undefined;
    const customColour = typeof el.set?.colour === 'string' && el.set.colour ? el.set.colour : undefined;

    let shape = el.shape;
    let isFieldText = false;
    let textSet = rawSet;
    let hasArc = false;

    if (el.k === 'line' && el.shape.base === 'path') {
      const s = el.shape as PathShape;
      const anchors = Array.isArray(el.set?.anchors) ? el.set.anchors as readonly AnchorPair[] : null;
      const pts = s.pts.map((p, i) => mapPt(p, anchors?.[i] ?? fallback, base, target));
      hasArc = !!s.turns?.some(t => Math.abs(t) > 1e-6);
      shape = { ...s, pts };
    } else if (el.k === 'fill' && el.shape.base === 'area') {
      const s = el.shape as AreaShape;
      const mapRing = (r: Ring): Ring => ({ ...r, pts: r.pts.map(p => mapPt(p, fallback, base, target)) });
      shape = { ...s, outline: mapRing(s.outline), ...(s.holes && { holes: s.holes.map(mapRing) }) };
    } else if (el.k === 'text' && el.shape.base === 'point') {
      const s = el.shape as { base: 'point'; at: Pt; angle?: number };
      const raw = String(el.set?.text ?? '');
      const at = mapPt(s.at, fallback, base, target);
      const size = typeof rawSet.size === 'number' ? rawSet.size : 2.5;
      if (!opts?.rawFields && (raw.trim() === '{north}' || raw.trim() === '{scaleBar}')) {
        out.push(...graphicFieldOps(raw.trim() === '{north}' ? 'north' : 'scaleBar', at, size, scale));
        continue;
      }
      isFieldText = /\{[^{}]+\}/.test(raw);
      const text = expandFields(raw, values, opts?.rawFields);
      if (!text) continue;
      const bold = !!rawSet.bold;
      let fit = size;
      const fitTo = el.set?.fitTo;
      if (Array.isArray(fitTo) && fitTo.length === 2) {
        const right = mapPt([Number(fitTo[0]), s.at[1]], [fitTo[1] as MasterAnchor, fallback[1]], base, target)[0];
        const maxW = right - (at[0] - 2) - 4;
        const tw = textWidth(text, size, bold);
        if (maxW > 0 && tw > maxW) fit = size * maxW / tw;
      }
      shape = { ...s, at };
      textSet = { ...rawSet, text, size: fit };
    } else {
      continue;
    }

    const resolved: ResolvedElement = { id: el.id, kind: el.k, shape, links: el.links ?? {}, edges: el.edges ?? {}, set: textSet };
    const placed = mod.place(resolved, ask);
    const items = mod.plan(resolved, placed, null, { z: 0 }, ask);
    const ops = planOps([prepare(items, look)], style, 1, [0, 0], [0, 0]);

    for (const op of ops) {
      if (el.k === 'line' && op.t === 'stroke') {
        const cmds = closeIfLoop(op.cmds, hasArc);
        const colour = customColour ?? op.colour;
        const width = customWidth ?? op.width;
        pushStrokeMerged({ ...op, cmds, colour, width });
      } else if (el.k === 'fill' && op.t === 'fill') {
        out.push(customColour ? { ...op, colour: customColour } : op);
      } else if (el.k === 'fill' && op.t === 'stroke') {
        if (op.gap !== undefined) out.push(op);
        else out.push({ ...op, colour: customColour ? INK : op.colour, width: 0.18 });
      } else if (el.k === 'text' && op.t === 'text') {
        const colour = opts?.rawFields && isFieldText && !customColour ? FIELD_INK : customColour ?? op.colour;
        out.push({ ...op, colour });
      } else {
        out.push(op);
      }
    }
  }

  for (const logo of master.logos ?? []) {
    if (!isValidLogoData(logo.data)) continue;
    const at = mapPt(logo.at, logo.anchor ?? [0, 0], base, target);
    const jpeg = dataUrlBytes(logo.data);
    const bitmap = opts?.logoImage?.(logo) ?? opts?.logos?.get(logo.key);
    out.push({ t: 'image', at, size: logo.size, px: logo.px, ...(jpeg && { jpeg }), ...(bitmap && { bitmap }) });
  }
  return out;
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
const freeName = (name: string, used: readonly string[]) => { let n = 1, t = name; while (used.includes(t)) t = `${name} ${++n}`; return t; };
const nextOrder = (list: readonly { order: number }[]) => list.length ? Math.max(...list.map(x => x.order)) + 1 : 0;
const put = (tx: Tx, r: AnyRecord) => tx.put(r as Exclude<AnyRecord, ElementRecord>);
const allRec = <T extends AnyRecord>(recs: ReadonlyMap<Id, AnyRecord>, k: string): T[] => [...recs.values()].filter(r => r.k === k) as unknown as T[];
const findRec = <T extends AnyRecord>(recs: ReadonlyMap<Id, AnyRecord>, k: string, id: unknown): T | undefined =>
  allRec<T>(recs, k).find(x => x.id === id || ('number' in x && x.number === id) || ('name' in x && x.name === id));

/** Validates a master record and its logos. Returns an error message or null when valid. */
export function validateMaster(master: unknown, elements?: unknown): string | null {
  if (!master || typeof master !== 'object') return 'This is not a valid master layout.';
  const m = master as MasterRecord;
  if (!m.margins || typeof m.margins.left !== 'number' || typeof m.margins.right !== 'number' || typeof m.margins.top !== 'number' || typeof m.margins.bottom !== 'number')
    return 'This master is missing valid margins.';
  if (!Array.isArray(m.area) || m.area.length !== 4 || m.area.some(n => typeof n !== 'number' || !Number.isFinite(n)))
    return 'This master is missing a valid drawing area.';
  if (m.logos !== undefined) {
    if (!Array.isArray(m.logos)) return 'This master has an invalid logo list.';
    for (const lg of m.logos) {
      if (!lg || !isValidLogoData(lg.data)) return 'Logo rejected. Use a JPEG or PNG image up to 1 MB.';
    }
  }
  if (elements !== undefined && !Array.isArray(elements)) return 'This master has invalid elements.';
  return null;
}

function clampSheet(s: SheetRecord, m: MasterRecord | null): SheetRecord {
  const [a, b] = PAPER[s.paper], target: readonly [Mm, Mm] = s.portrait ? [b, a] : [a, b];
  const [ax, ay, aw, ah] = masterDrawingArea(m ?? BUILTIN_MASTER, target);
  let moved = false;
  const placed = s.placed.map(p => {
    const w = Math.min(p.size[0], aw), h = Math.min(p.size[1], ah);
    const x = Math.max(ax, Math.min(ax + aw - w, p.at[0])), y = Math.max(ay, Math.min(ay + ah - h, p.at[1]));
    return x !== p.at[0] || y !== p.at[1] || w !== p.size[0] || h !== p.size[1] ? (moved = true, { ...p, at: [x, y] as Pt, size: [w, h] as readonly [Mm, Mm] }) : p;
  });
  return moved ? { ...s, placed } : s;
}
const copyEls = (tx: Tx, els: unknown, story: Id) => {
  if (Array.isArray(els)) for (const el of els as ElementRecord[]) tx.add({ ...el, id: newIdFor(tx, el, { get: () => undefined } as any), story });
};

/** Model commands for master layouts, loaded lazily with sheet/master.ts. */
export function masterCommands(): CommandSpec[] {
  return [
    model('sheet.master', 'sheet:text master:text', (tx, a, look) => {
      const s = findRec<SheetRecord>(look.store.project.records, 'sheet', a.sheet);
      if (!s) return no('not-found', `There is no sheet ${JSON.stringify(a.sheet)}.`);
      const m = a.master === BUILTIN_MASTER_ID ? null : findRec<MasterRecord>(look.store.project.records, 'master', a.master);
      if (a.master !== BUILTIN_MASTER_ID && !m) return no('not-found', `There is no master ${JSON.stringify(a.master)}.`);
      const { master: _, ...r } = s;
      put(tx, clampSheet({ ...r, ...(m && { master: m.id }) }, m ?? null));
    }),
    model('master.new', 'name?:text paper?:choice=A4|A3|A2|A1|A0|custom portrait?:yes-no size?:object margins?:object area?:object numbering?:object from?:text elements?:object', (tx, a, look) => {
      const list = allRec<MasterRecord>(look.store.project.records, 'master').sort(byOrder);
      const from = a.from === BUILTIN_MASTER_ID ? BUILTIN_MASTER : a.from ? findRec<MasterRecord>(look.store.project.records, 'master', a.from) : undefined;
      if (a.from && !from) return no('not-found', `There is no master ${JSON.stringify(a.from)}.`);
      const paper = a.paper ?? from?.paper ?? 'A3', portrait = a.portrait ?? from?.portrait;
      const margins = a.margins ?? from?.margins ?? { left: 20, right: 10, top: 10, bottom: 10 }, size = a.size ?? from?.size;
      const [bw, bh] = masterBaseSize({ paper, portrait, size } as MasterRecord), id = tx.newId('mr');
      const numbering = a.numbering ?? from?.numbering;
      put(tx, { k: 'master', id, name: a.name || freeName(from?.name ?? 'Master', list.map(m => m.name)), order: nextOrder(list), paper, ...(portrait && { portrait: true }), ...(size && { size }), margins, area: a.area ?? from?.area ?? [margins.left + 5, margins.bottom + 5, Math.max(20, bw - margins.left - margins.right - 10), Math.max(20, bh - margins.top - margins.bottom - 10)], ...(from?.logos && { logos: from.logos }), ...(numbering && { numbering }) });
      copyEls(tx, Array.isArray(a.elements) ? a.elements : from ? elementsOf(look.store).filter(e => e.story === from.id) : [], id);
    }),
    model('master.update', 'master:text name?:text paper?:choice=A4|A3|A2|A1|A0|custom portrait?:yes-no size?:object margins?:object area?:object logos?:object numbering?:object elements?:object', (tx, a, look) => {
      if (a.logos !== undefined && a.logos !== null) {
        if (!Array.isArray(a.logos) || a.logos.some((lg: any) => !lg || !isValidLogoData(lg.data)))
          return no('bad-argument', 'Logo rejected. Use a JPEG or PNG image up to 1 MB.');
      }
      let old = findRec<MasterRecord>(look.store.project.records, 'master', a.master);
      if (!old) {
        if (a.master !== BUILTIN_MASTER_ID) return no('not-found', `There is no master ${JSON.stringify(a.master)}.`);
        old = BUILTIN_MASTER;
        copyEls(tx, a.elements, BUILTIN_MASTER_ID);
      }
      const { portrait, size, logos, numbering, ...rest } = old;
      const next: MasterRecord = { ...rest, name: a.name || old.name, paper: a.paper ?? old.paper, ...((a.portrait ?? portrait) && { portrait: true }), ...((a.size ?? size) && { size: a.size ?? size }), margins: a.margins ?? old.margins, area: a.area ?? old.area, ...((a.logos === null ? 0 : a.logos ?? logos) && { logos: a.logos ?? logos }), ...((a.numbering === null ? 0 : a.numbering ?? numbering) && { numbering: a.numbering ?? numbering }) };
      put(tx, next);
      if ((a.paper || a.portrait !== undefined) && next.paper !== 'custom') {
        for (const s of allRec<SheetRecord>(look.store.project.records, 'sheet')) {
          if ((s.master ?? BUILTIN_MASTER_ID) === next.id && s.paper === old.paper && !!s.portrait === !!old.portrait) {
            put(tx, clampSheet({ ...s, paper: next.paper, ...(next.portrait ? { portrait: true } : { portrait: undefined }) }, next));
          }
        }
      }
    }),
    model('master.delete', 'master:text replace?:text', (tx, a, look) => {
      const m = findRec<MasterRecord>(look.store.project.records, 'master', a.master);
      if (!m) return no('not-found', `There is no master ${JSON.stringify(a.master)}.`);
      const used = allRec<SheetRecord>(look.store.project.records, 'sheet').filter(s => s.master === m.id);
      if (used.length && !a.replace) return no('in-use', `${m.name} is used by ${used.length} layout(s). Choose another master first.`);
      const rep = a.replace && a.replace !== BUILTIN_MASTER_ID ? findRec<MasterRecord>(look.store.project.records, 'master', a.replace) : undefined;
      if (a.replace && a.replace !== BUILTIN_MASTER_ID && !rep) return no('not-found', `There is no master ${JSON.stringify(a.replace)}.`);
      for (const s of used) { const { master: _, ...r } = s; put(tx, clampSheet({ ...r, ...(rep && { master: rep.id }) }, rep ?? null)); }
      for (const e of elementsOf(look.store)) if (e.story === m.id) tx.remove(e.id);
      tx.remove(m.id);
    }),
    model('master.import', 'master:object elements?:object', (tx, a, look) => {
      const err = validateMaster(a.master, a.elements);
      if (err) return no('bad-argument', err);
      const raw = a.master as MasterRecord, list = allRec<MasterRecord>(look.store.project.records, 'master');
      const id = tx.newId('mr');
      put(tx, { ...raw, k: 'master', id, name: freeName(raw.name || 'Imported', list.map(m => m.name)), order: nextOrder(list) });
      copyEls(tx, a.elements, id);
    }),
  ];
}

export function ensureMasterCommands(specs: ReadonlyMap<string, CommandSpec>): void {
  if (specs.has('master.new')) return;
  const map = specs as Map<string, CommandSpec>;
  for (const c of masterCommands()) map.set(c.name, c);
}

export const STD_MASTER_KEY = 'bim-studio.master-std';
export function loadStandardMaster(): { readonly master: MasterRecord; readonly elements: readonly ElementRecord[] } | null {
  try {
    const raw = localStorage.getItem(STD_MASTER_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (p?.kind !== 'bim-master' || validateMaster(p.master, p.elements)) return null;
    return { master: p.master, elements: Array.isArray(p.elements) ? p.elements : [] };
  } catch { return null; }
}
