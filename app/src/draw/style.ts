/** Turns pen roles and fills into width and colour, for a drawing style, a paper scale and a theme. */
import type { DrawStyle, Mm, PenRole } from '../contracts';
import { GREYS } from './hatch';

export type Theme = 'light' | 'dark';

/** Screen colours, the same as ui/tokens.css. */
export const palettes = {
  light: {
    canvas: '#fafaf9', floor: '#ffffff', plaster: '#ffffff', core: '#ececea', solid: '#161617', dot: '#d3d3d0', fine: '#8b8b91',
    accent: '#2354d8', soft: '#dfe7fc', selectHatch: '#7d99e8', handle: '#ffffff', refLine: '#d9730d',
  },
  dark: {
    canvas: '#1f1f21', floor: '#252527', plaster: '#262628', core: '#38383b', solid: '#dededb', dot: '#3a3a3e', fine: '#7d7d83',
    accent: '#86a6ff', soft: '#2f3b5e', selectHatch: '#6b86d2', handle: '#1f1f21', refLine: '#ffb35c',
  },
} as const;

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

export function fillColour(f: { fill: 'cut' | 'surface' | 'white'; solid: boolean; empty: boolean; colour?: string }, theme: Theme, selected = false): string {
  const p = palettes[theme];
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
