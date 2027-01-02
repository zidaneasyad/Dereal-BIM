/** What the app wears now: light, dark, or a theme from themes/. The drawing stays light or dark; a theme only adds its own colours for the screen. */
import { signal } from '@preact/signals';
import { type Colours, palettes, type Theme } from '../draw/style';
import { BLUE, dye } from './accent';
import { THEMES } from './list';

export interface Skin {
  /** Whether the drawing on its canvas is dark on light, or the other way round. */
  readonly mode: Theme;
  /** By the names in ui/icons.tsx. What isn't here falls back to the normal icon. */
  readonly icons: { readonly [name: string]: string };
  readonly canvas?: Partial<Colours>;
  /** For document.fonts.load: what the interface is written with. */
  readonly fonts?: readonly string[];
  /** Room its top dock needs at each side, for pieces that stand out. */
  readonly beside?: number;
  /** Colour of what is selected in 3D: face, cut face and edge. */
  readonly selected?: readonly [face: string, cut: string, edge: string];
}
const known = new Map<string, Skin>();
export const worn = signal<{ readonly id: string; readonly skin: Skin | null }>({ id: 'light', skin: null });
/** For the first paint of the next start, see index.html: the setting, light or dark, the canvas, and the style. */
const FIRST = 'bim-studio.first';

/** By chance, and never the one it already is. */
export const another = (not: string | null, ids = Object.keys(THEMES), chance = Math.random()): string => {
  const rest = ids.filter((id) => id !== not);
  return rest[Math.floor(chance * rest.length)] ?? ids[0]!;
};
/** Surprise me: what it wears today, and what was already drawn for the next start. */
let today: string | null = null, next: string | null = null;
export const surprise = (): void => { today = another(THEMES[worn.value.id] ? worn.value.id : actual('surprise')); };
/** The look behind a setting. */
export function actual(id: string): string {
  if (id !== 'surprise') return id;
  if (!today) {
    try { const first = JSON.parse(localStorage.getItem(FIRST) ?? 'null') as string[] | null; if (first?.[0] === id && THEMES[first[3]!]) today = first[3]!; } catch { /* Then a new one. */ }
    today ??= another(null);
  }
  return today;
}
async function remember(set: string): Promise<void> {
  if (set === 'surprise' && (!next || next === today)) next = another(today);
  const id = set === 'surprise' ? next! : set, skin = await skinOf(id);
  try { if (skin) localStorage.setItem(FIRST, JSON.stringify([set, skin.mode, THEMES[id]!.colours[4], id])); else localStorage.removeItem(FIRST); } catch { /* No storage: the next start begins plain. */ }
}

export async function skinOf(id: string): Promise<Skin | null> {
  const card = THEMES[id];
  if (card && !known.has(id)) try { known.set(id, (await card.load()).default); } catch { return null; }
  return known.get(id) ?? null;
}
let accent = BLUE;
/** The accent of Light and Dark. A style keeps its own colours. */
function colour(): void {
  const { style } = document.documentElement, own = worn.peek().skin ? null : dye(accent, mode());
  for (const k of ['--accent', '--accent-press', '--on-accent', '--accent-soft', '--d-select-soft', '--d-select-hatch', '--d-ref']) if (own) style.setProperty(k, own.css[k]!); else style.removeProperty(k);
}
export function tint(hex: string): void {
  if (hex === accent) return;
  accent = hex;
  worn.value = { ...worn.peek() };
  colour();
}
let last = '';
/** keep: also the next start. Without it, it is only looked at. */
export async function wear(set: string, keep = true): Promise<void> {
  const id = last = actual(set);
  const skin = known.get(id) ?? await skinOf(id), root = document.documentElement;
  // No flash of another lettering either. Without the font the theme still works.
  if (skin?.fonts && last === id && !skin.fonts.every((f) => document.fonts.check(f))) await Promise.allSettled(skin.fonts.map((f) => document.fonts.load(f)));
  if (last !== id) return;
  root.dataset.theme = skin?.mode ?? (id === 'dark' ? id : 'light');
  if (skin) root.dataset.skin = id; else delete root.dataset.skin;
  root.style.background = '';
  if (keep) void remember(set);
  if (worn.peek().id !== id) worn.value = { id, skin };
  colour();
}
export const mode = (): Theme => worn.value.skin?.mode ?? (worn.value.id === 'dark' ? 'dark' : 'light');
/** Colours for the screen. Paper asks palettes itself and never sees a theme. */
export function onScreen(t: Theme): Colours {
  const { skin } = worn.value;
  return skin ? (skin.canvas && skin.mode === t ? { ...palettes[t], ...skin.canvas } : palettes[t]) : { ...palettes[t], ...dye(accent, t)?.canvas };
}
/** What is selected in 3D: face, cut face and edge. null: the blue it starts with. */
export const in3D = (): Skin['selected'] | null => { const { skin } = worn.peek(), own = skin ? null : dye(accent, 'light'); return skin?.selected ?? (own && [own.in3D, own.canvas.accent, own.canvas.accent]); };
