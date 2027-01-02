/** What the app wears now: light, dark, or a theme from themes/. The drawing stays light or dark; a theme only adds its own colours for the screen. */
import { signal } from '@preact/signals';
import { type Colours, palettes, type Theme } from '../draw/style';
import { THEMES } from './list';

export interface Skin {
  /** Whether the drawing on its canvas is dark on light, or the other way round. */
  readonly mode: Theme;
  /** By the names in ui/icons.tsx. What isn't here falls back to the normal icon. */
  readonly icons: { readonly [name: string]: string };
  readonly canvas?: Partial<Colours>;
  /** For document.fonts.load: what the interface is written with. */
  readonly fonts?: readonly string[];
  /** Colour of what is selected in 3D: face, cut face and edge. */
  readonly selected?: readonly [face: string, cut: string, edge: string];
}
const system = typeof matchMedia === 'undefined' ? { matches: false } : matchMedia('(prefers-color-scheme: dark)');
const known = new Map<string, Skin>();
export const worn = signal<{ readonly id: string; readonly skin: Skin | null }>({ id: 'system', skin: null });
/** For the first paint of the next start, see index.html. */
const FIRST = 'bim-studio.first';

export async function skinOf(id: string): Promise<Skin | null> {
  const card = THEMES[id];
  if (card && !known.has(id)) try { known.set(id, (await card.load()).default); } catch { return null; }
  return known.get(id) ?? null;
}
let last = '';
/** keep: also the next start. Without it, it is only looked at. */
export async function wear(id: string, keep = true): Promise<void> {
  last = id;
  const skin = known.get(id) ?? await skinOf(id), root = document.documentElement;
  // No flash of another lettering either. Without the font the theme still works.
  if (skin?.fonts && last === id && !skin.fonts.every((f) => document.fonts.check(f))) await Promise.allSettled(skin.fonts.map((f) => document.fonts.load(f)));
  if (last !== id) return;
  const mode = skin?.mode ?? (id === 'light' || id === 'dark' ? id : null);
  if (mode) root.dataset.theme = mode; else delete root.dataset.theme;
  if (skin) root.dataset.skin = id; else delete root.dataset.skin;
  root.style.background = '';
  if (keep) try { if (skin) localStorage.setItem(FIRST, JSON.stringify([id, mode, THEMES[id]!.colours[4]])); else localStorage.removeItem(FIRST); } catch { /* No storage: the next start begins plain. */ }
  if (worn.value.id !== id) worn.value = { id, skin };
}
export const mode = (): Theme => worn.value.skin?.mode ?? (worn.value.id === 'light' || worn.value.id === 'dark' ? worn.value.id : system.matches ? 'dark' : 'light');
/** Colours for the screen. Paper asks palettes itself and never sees a theme. */
export function onScreen(t: Theme): Colours {
  const { skin } = worn.value;
  return skin?.canvas && skin.mode === t ? { ...palettes[t], ...skin.canvas } : palettes[t];
}
