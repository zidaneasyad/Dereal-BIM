import type { AnyRecord, FileHeader, FormatApi, Issue, ModuleSet, OpenResult, PartRef, Project, Settings } from '../contracts';
import { migrate, VERSION } from './migrate';

type Obj = Record<string, any>;

/** Record kinds that aren't elements, in the order of the file, each with its key order. */
const ORDER: Record<string, readonly string[]> = {
  story: ['name', 'level', 'height'],
  layer: ['name', 'hidden', 'locked'],
  material: ['name', 'priority', 'hatch', 'colour', 'picture', 'product'],
  hatch: ['name', 'size', 'lines'],
  composite: ['name', 'for', 'skins'],
  defaults: ['for', 'type', 'set'],
  combo: ['name', 'hidden', 'locked'],
  scene: ['set'],
  guide: ['at', 'angle'],
  group: ['group'],
  favorite: ['name', 'for', 'type', 'layer', 'set'],
  view: ['name', 'order', 'folder', 'view', 'story', 'combo', 'style', 'scale', 'centre', 'mmPerPixel', 'orbit', 'crop', 'section'],
  sheet: ['number', 'name', 'order', 'paper', 'portrait', 'master', 'placed', 'title'],
  master: ['name', 'order', 'paper', 'portrait', 'size', 'margins', 'area', 'logos', 'numbering'],
  publisher: ['name', 'sheets', 'files', 'fileName', 'colour'],
  data: ['for', 'name', 'set'],
};
const KINDS = Object.keys(ORDER);
const SHAPE_KEYS = ['head', 'path', 'area', 'at', 'in', 'also', 'turns', 'heights', 'holes', 'angle', 'hold', 'dist', 'on'];

const sorted = (v: any): any =>
  Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])]))
  : v;

const refText = (r: PartRef) => r.part ? `${r.el}:${r.part}` : r.el;
function refOf(s: string): PartRef {
  const i = s.indexOf(':');
  return i < 0 ? { el: s } : { el: s.slice(0, i), part: s.slice(i + 1) };
}

/** "w2" before "w10". */
function byId(a: string, b: string): number {
  const x = a.split(/(\d+)/), y = b.split(/(\d+)/);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i], q = y[i];
    if (p === q) continue;
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    if (i % 2 && +p !== +q) return +p - +q;
    return p < q ? -1 : 1;
  }
  return 0;
}

function shapeKeys(s: Obj): Obj {
  const on = s.on && refText(s.on);
  switch (s.base) {
    case 'path': return { path: s.pts, turns: s.turns, heights: s.heights, on };
    case 'area': return { area: s.outline.pts, turns: s.outline.turns, holes: s.holes?.map(sorted), on };
    case 'point': return { at: s.at, head: s.head, angle: s.angle, on };
    default: return { in: s.host, also: s.also, hold: s.hold, dist: s.dist, area: s.outline?.pts, turns: s.outline?.turns };
  }
}

function line(r: AnyRecord): string {
  const o = r as Obj;
  const out: Obj = { k: o.k, id: o.id };
  if ('shape' in o) {
    for (const k of ['story', 'layer', 'label', 'type', 'note', 'group']) out[k] = o[k];
    Object.assign(out, shapeKeys(o.shape));
    if (o.links) out.links = sorted(Object.fromEntries(Object.entries(o.links as Obj).map(([n, l]) => [n, refText(l)])));
    out.edges = sorted(o.edges);
    out.set = sorted(o.set);
  } else {
    for (const k of ORDER[o.k] ?? []) {
      out[k] = k === 'skins' ? o.skins.map((s: Obj) => [s.mat, s.t, s.role]) : sorted(o[k]);
    }
  }
  // Keys a newer app added are written back after the known ones.
  for (const k of Object.keys(o)) if (k !== 'shape' && !(k in out)) out[k] = o[k];
  return JSON.stringify(out);
}

/** The record of one line, or null when this app can't read it. */
function record(o: Obj): AnyRecord | null {
  if (!o || typeof o.k !== 'string' || typeof o.id !== 'string') return null;
  if (KINDS.includes(o.k)) {
    if (o.k !== 'composite') return o as AnyRecord;
    return { ...o, skins: o.skins.map(([mat, t, role]: any[]) => ({ mat, t, role })) } as AnyRecord;
  }
  let shape: Obj;
  if (o.in !== undefined) shape = { base: 'hole', host: o.in, also: o.also, hold: o.hold, dist: o.dist, outline: o.area && clean({ pts: o.area, turns: o.turns }) };
  else if (Array.isArray(o.path)) shape = { base: 'path', pts: o.path, turns: o.turns, heights: o.heights };
  else if (Array.isArray(o.area)) shape = { base: 'area', outline: clean({ pts: o.area, turns: o.turns }), holes: o.holes };
  else if (Array.isArray(o.at)) shape = { base: 'point', at: o.at, head: o.head, angle: o.angle };
  else return null;
  if (typeof o.story !== 'string') return null;
  if (o.on !== undefined && shape.base !== 'hole') shape.on = refOf(o.on);
  const el: Obj = { k: o.k, id: o.id, story: o.story, shape: clean(shape) };
  for (const [k, v] of Object.entries(o)) if (!(k in el) && !SHAPE_KEYS.includes(k)) el[k] = v;
  if (o.links) el.links = Object.fromEntries(Object.entries(o.links as Obj).map(([n, s]) => [n, refOf(s)]));
  return el as unknown as AnyRecord;
}

const clean = (o: Obj): Obj => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

function write(p: Project): string {
  const { denah, name, next, modules } = p.header;
  const rank = (r: AnyRecord) => 'shape' in r ? KINDS.length : KINDS.indexOf(r.k);
  const records = [...p.records.values()].sort((a, b) => rank(a) - rank(b) || byId(a.id, b.id));
  return [JSON.stringify({ denah, name, next, modules: sorted(modules) }), ...records.map(line), ...p.keptLines].join('\n') + '\n';
}

function read(text: string, modules: ModuleSet): OpenResult {
  const [first = '', ...lines] = text.replace(/^﻿/, '').split(/\r?\n/);
  let header: FileHeader;
  try { header = JSON.parse(first); } catch { return { ok: false, reason: 'This is not a project file.' }; }
  if (typeof header?.denah !== 'number') return { ok: false, reason: 'This is not a project file.' };

  const notes: Issue[] = [];
  const note = (code: Issue['code'], say: string) => notes.push({ code, level: 'warning', els: [], say });
  const readOnly = header.denah > VERSION;
  const versions: Obj = { ...header.modules };
  for (const [kind, v] of Object.entries(header.modules ?? {})) {
    const spec = modules.get(kind);
    if (!spec) note('module-missing', `The module "${kind}" is missing; its elements are kept as they are.`);
    else if (v > spec.version) note('module-newer', `The module "${kind}" is version ${v} in this file, newer than ${spec.version} here.`);
  }

  /** Brings a settings object of an older module version up to date. */
  const upgrade = (kind: string, set: Settings): Settings => {
    const spec = modules.get(kind), from = header.modules?.[kind];
    if (!spec || from === undefined || from >= spec.version) return set;
    versions[kind] = spec.version;
    return (spec.migrations ?? []).filter(m => m.from >= from).sort((a, b) => a.from - b.from).reduce((s, m) => m.run(s), set);
  };

  const validMaster = (m: Obj): boolean => {
    const mg = m.margins as Obj | undefined;
    if (!mg || typeof mg.left !== 'number' || typeof mg.right !== 'number' || typeof mg.top !== 'number' || typeof mg.bottom !== 'number') return false;
    if (!Array.isArray(m.area) || m.area.length !== 4 || m.area.some(n => typeof n !== 'number' || !Number.isFinite(n))) return false;
    return true;
  };

  const records = new Map<string, AnyRecord>();
  const keptLines: string[] = [];
  for (const text of lines) {
    if (!text.trim()) continue;
    let r: AnyRecord | null = null;
    try {
      let parsed = migrate(JSON.parse(text), header.denah);
      // A bad logo or master never keeps someone out of their drawing.
      if (parsed?.k === 'master') {
        if (!validMaster(parsed)) throw 0;
        if (parsed.logos) parsed = { ...parsed, logos: Array.isArray(parsed.logos) ? parsed.logos.filter((lg: any) => isValidLogoData(lg?.data)) : [] };
      }
      r = record(parsed);
      if (r && 'set' in r && r.set) {
        const kind = 'shape' in r ? r.k : r.k === 'defaults' || r.k === 'favorite' ? r.for : null;
        if (kind) r = { ...r, set: upgrade(kind, r.set) } as AnyRecord;
      }
    } catch { r = null; }
    if (r && !records.has(r.id)) records.set(r.id, r);
    else keptLines.push(text);
  }
  if (keptLines.length) note('kept-line', `${keptLines.length} line(s) could not be read; they are kept unchanged.`);

  return {
    ok: true,
    project: {
      header: { denah: Math.max(header.denah, VERSION), name: header.name ?? '', next: header.next ?? 1, modules: versions },
      records,
      keptLines,
    },
    notes,
    readOnly,
  };
}

const through = (data: BlobPart, s: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(s));

export const MAX_LOGO_BYTES = 1024 * 1024;
/** Only base64 JPEG/PNG data URLs up to 1 MB. */
export function isValidLogoData(data: unknown): data is string {
  if (typeof data !== 'string') return false;
  const m = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=\s]+)$/.exec(data);
  if (!m) return false;
  const b = m[1]!.replace(/\s+/g, ''), n = Math.floor(b.length * 3 / 4) - (b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0);
  return n > 0 && n <= MAX_LOGO_BYTES;
}

/** Ending of a project file, and the one used until 29 December 2026. */
export const EXT = '.dbim', OLD_EXT = '.denah';
export const format: FormatApi = {
  write,
  read,
  zip: async text => new Uint8Array(await (await through(text, new CompressionStream('gzip'))).arrayBuffer()),
  unzip: async bytes => (await through(bytes as Uint8Array<ArrayBuffer>, new DecompressionStream('gzip'))).text(),
};
