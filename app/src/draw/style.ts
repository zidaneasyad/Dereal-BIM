/** Turns pen roles and fills into width and colour, for a drawing style, a paper scale and a theme. */
import type { CommandSpec, DataRecord, DrawStyle, Id, Json, Mm, PenRole, Store } from '../contracts';
import { styles } from '../library/start';
import { GREYS } from './hatch';

export type Theme = 'light' | 'dark';

/** Screen colours, the same as ui/tokens.css. */
export const palettes = {
  light: {
    canvas: '#fafaf9', floor: '#ffffff', plaster: '#ffffff', core: '#ececea', solid: '#161617', dot: '#d3d3d0', fine: '#8b8b91',
    accent: '#2354d8', soft: '#dfe7fc', selectHatch: '#7d99e8', handle: '#ffffff', refLine: '#d9730d', axisX: '#c8322b', axisY: '#2f8a3c',
  },
  dark: {
    canvas: '#1f1f21', floor: '#252527', plaster: '#262628', core: '#38383b', solid: '#dededb', dot: '#3a3a3e', fine: '#7d7d83',
    accent: '#86a6ff', soft: '#2f3b5e', selectHatch: '#6b86d2', handle: '#1f1f21', refLine: '#ffb35c', axisX: '#ff7a70', axisY: '#74c77f',
  },
} as const;
export type Colours = { readonly [K in keyof (typeof palettes)['light']]: string };

/** Drawn light on dark: the lightness is turned over and the hue kept. */
export function onDark(colour: string): string {
  const n = parseInt(colour.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  const move = 255 - Math.max(...c) - Math.min(...c);
  return '#' + c.map(v => (v + move).toString(16).padStart(2, '0')).join('');
}

/** A chosen fill on the dark canvas: its tint on a dark floor, so text and lines on it stay readable. */
function tintOnDark(colour: string): string {
  const n = parseInt(colour.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], grey = (c[0]! + c[1]! + c[2]!) / 3;
  return `rgb(${c.map(v => Math.round(Math.max(0, 47 + (v - grey) * 0.8))).join()})`;
}

/** Paper output passes 'light' and gets the style's own colours. */
export const penColour = (style: DrawStyle, role: PenRole, theme: Theme): string => {
  const base = style.colour?.lines && role !== 'problem' && role !== 'placeholder' ? style.colour.lines : style.pens[role].colour;
  return theme === 'dark' ? onDark(base) : base;
};

/** CSS px per paper mm where lines stop getting thicker (100 % zoom: 0.50 is 1.7 px). */
const FULL = 3.4;
/** Screen width in CSS px. */
export const penPx = (width: Mm, scale: number, mmPerPixel: number, dpr: number): number =>
  Math.max(0.6 / dpr, width * Math.min(FULL, scale / mmPerPixel));

export function fillColour(f: { fill: 'cut' | 'surface' | 'white'; solid: boolean; empty: boolean; colour?: string }, theme: Theme, selected = false, p: Colours = palettes[theme]): string {
  if (f.fill === 'cut' && f.solid) return selected ? p.accent : p.solid;
  if (selected) return p.soft;
  if (f.colour) return theme !== 'dark' ? f.colour : Object.values(GREYS).includes(f.colour) ? onDark(f.colour) : tintOnDark(f.colour);
  return f.fill === 'surface' ? p.floor : f.fill === 'white' || f.empty ? p.plaster : p.core;
}

/** Fills from bottom to top. A surface with its own colour, such as a room, lies on plain floors whichever was drawn first. */
export const fillOrder = ['floor', 'surface', 'shadow', 'white', 'cut'] as const;
export const fillPass = (f: { fill: 'cut' | 'surface' | 'white'; colour?: string; shadow?: true }): typeof fillOrder[number] =>
  f.shadow && f.fill === 'surface' ? 'shadow' : f.fill === 'surface' && !f.colour ? 'floor' : f.fill;

/** Lines from bottom to top. */
export const penOrder: readonly PenRole[] = ['below', 'hatch', 'skin', 'edge', 'above', 'cut', 'reference', 'placeholder', 'problem'];

const BUILTIN_NAMES: Record<string, string> = {
  'st-ded': 'Working drawing',
  'st-presentasi': 'Presentation',
  'st-sketsa': 'Sketch',
};

const isLookRecord = (r: unknown): r is DataRecord =>
  !!r && typeof r === 'object' && (r as DataRecord).k === 'data' && (r as DataRecord).for === 'look';

/** Built-in styles plus any user-saved looks stored as DataRecord(for='look') in the project. */
export function allStyles(store?: Store): readonly DrawStyle[] {
  if (!store) return styles;
  const custom: DrawStyle[] = [];
  for (const r of store.project.records.values()) {
    if (!isLookRecord(r)) continue;
    const d = r.set as unknown as DrawStyle | undefined;
    if (d && typeof d.id === 'string' && d.pens) custom.push(d);
  }
  return custom.length ? [...styles, ...custom] : styles;
}

export function styleById(id: Id, store?: Store): DrawStyle | undefined {
  const builtin = styles.find(s => s.id === id);
  if (builtin) return builtin;
  if (!store) return undefined;
  const rec = store.get(id);
  if (isLookRecord(rec)) {
    const d = rec.set as unknown as DrawStyle | undefined;
    if (d && typeof d.id === 'string' && d.pens) return d;
  }
  return undefined;
}

export function styleLabel(id: Id, store?: Store): string {
  const s = styleById(id, store);
  if (s?.name) return s.name;
  if (BUILTIN_NAMES[id]) return BUILTIN_NAMES[id]!;
  return id.replace(/^st-/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
}

/** Registers style.save and style.delete lazily so UI edits go through undoable commands. */
export function ensureStyleCommands(specs: ReadonlyMap<string, CommandSpec>): void {
  if (specs.has('style.save')) return;
  const map = specs as Map<string, CommandSpec>;
  map.set('style.save', {
    name: 'style.save',
    scope: 'model',
    ai: 'yes',
    args: [
      { name: 'id', type: 'text' },
      { name: 'name', type: 'text' },
      { name: 'style', type: 'object' },
    ],
    run(tx, args) {
      const id = String(args.id ?? '').trim() as Id;
      const name = String(args.name ?? '').trim();
      const raw = args.style as unknown as DrawStyle | undefined;
      if (!id || !name || !raw || !raw.pens) return { refused: 'bad-argument', say: 'Style id, name, and pens are required.' };
      if (styles.some(s => s.id === id)) return { refused: 'bad-argument', say: 'Built-in looks cannot be overwritten. Save under a new name.' };
      const saved: DrawStyle = { ...raw, id, name };
      tx.put({ k: 'data', id, for: 'look', name, set: saved as unknown as Record<string, Json> });
    },
  });
  map.set('style.delete', {
    name: 'style.delete',
    scope: 'model',
    ai: 'yes',
    args: [{ name: 'id', type: 'text' }],
    run(tx, args) {
      const id = String(args.id ?? '').trim() as Id;
      if (!id || styles.some(s => s.id === id)) return { refused: 'bad-argument', say: 'Only saved custom looks can be deleted.' };
      if (!tx.get(id)) return { refused: 'not-found', say: 'That look does not exist.' };
      tx.remove(id);
    },
  });
}
