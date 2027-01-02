/** Any colour as accent: its hue stays, its lightness is set so that text on it, and lines drawn in it, can be read in light and dark. */
import type { Colours, Theme } from '../draw/style';

export const BLUE = '#2354d8';
/** Lightness, colour strength and hue (OKLCH). */
function read(hex: string): [l: number, c: number, h: number] {
  const n = parseInt(hex.slice(1), 16), [r, g, b] = [n >> 16, n >> 8 & 255, n & 255].map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), Math.atan2(y, x)];
}
/** The nearest colour a screen can show: as strong as asked, or weaker. */
function make(l0: number, c0: number, h: number): string {
  for (let c = c0; ; c -= 0.004) {
    const x = c * Math.cos(h), y = c * Math.sin(h), l = (l0 + 0.3963377774 * x + 0.2158037573 * y) ** 3, m = (l0 - 0.1055613458 * x - 0.0638541728 * y) ** 3, s = (l0 - 0.0894841775 * x - 1.291485548 * y) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c > 0.004 && rgb.some((v) => v < -0.001 || v > 1.001)) continue;
    return '#' + rgb.map((v) => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');
  }
}
const light = (hex: string): number => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255].reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i]! * ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0); };
export const contrast = (a: string, b: string): number => { const x = light(a) + 0.05, y = light(b) + 0.05; return x > y ? x / y : y / x; };

export interface Dye {
  readonly css: { readonly [token: string]: string };
  /** A selected face in 3D. */
  readonly in3D: string;
  readonly canvas: Pick<Colours, 'accent' | 'soft' | 'selectHatch' | 'refLine'>;
}
const known = new Map<string, Dye>();
/** null: the blue it starts with, as it is in tokens.css. */
export function dye(hex: string, t: Theme): Dye | null {
  if (hex === BLUE) return null;
  const key = hex + t, was = known.get(key);
  if (was) return was;
  const [l, c0, h0] = read(hex), grey = c0 < 0.02, h = grey ? read(BLUE)[2] : h0, c = grey ? 0.05 : Math.max(0.09, c0), dark = t === 'dark', on = dark ? '#1f1f21' : '#ffffff';
  // As near to what was picked as reading allows: 4.7 to 1 on the panel and the drawing.
  let at = dark ? Math.max(l, 0.72) : Math.min(l, 0.6), accent = make(at, c, h);
  while (contrast(accent, on) < 4.7) accent = make(at += dark ? 0.01 : -0.01, c, h);
  const soft = dark ? make(0.355, Math.min(c, 0.06), h) : make(0.935, Math.min(c, 0.035), h), hatch = make(dark ? 0.62 : 0.7, Math.min(c, 0.12), h);
  // The line an element was drawn by is orange. Beside an orange or red accent it is blue, so the two stay apart.
  const warm = Math.cos(h - 0.95) > 0.72, ref = warm ? (dark ? '#86a6ff' : BLUE) : dark ? '#ffb35c' : '#d9730d';
  const made: Dye = {
    css: { '--accent': accent, '--accent-press': make(at + (dark ? 0.07 : -0.08), c, h), '--on-accent': dark ? make(0.22, Math.min(c, 0.05), h) : '#ffffff', '--accent-soft': soft, '--d-select-soft': soft, '--d-select-hatch': hatch, '--d-ref': ref },
    in3D: make(0.865, Math.min(c, 0.07), h),
    canvas: { accent, soft, selectHatch: hatch, refLine: ref },
  };
  known.set(key, made);
  return made;
}
