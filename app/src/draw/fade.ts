/** Distance in a drawing: what is further away gets thinner and lighter, in steps. */
import type { Fade, Mm } from '../contracts';

export const STEPS = 6;
const END: Record<Fade, readonly [ink: number, width: number]> = { off: [1, 1], soft: [0.5, 0.7], strong: [0.2, 0.45] };
/** t: 0 nearest, 1 farthest. */
export const inkAt = (fade: Fade, t: number) => 1 - (1 - END[fade][0]) * t;
export const widthAt = (fade: Fade, width: Mm, t: number) => Math.max(0.05, width * (1 - (1 - END[fade][1]) * t));
/** A colour with so much of it left on white paper. */
export function onWhite(colour: string, ink: number): string {
  if (ink >= 1 || !/^#[0-9a-f]{6}$/i.test(colour)) return colour;
  return '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(colour.slice(i, i + 2), 16)) * ink).toString(16).padStart(2, '0')).join('');
}

/** Opaque RGB blend for identical shadow output across Canvas, SVG, and PDF (no alpha ExtGState needed). */
export function blendHex(base: string, shadowCol: string, strength: number): string {
  const parse = (h: string, fb: number): [number, number, number] => {
    if (!/^#[0-9a-f]{6}$/i.test(h)) return [fb, fb, fb];
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  };
  const s = Math.max(0, Math.min(1, strength));
  const [br, bg, bb] = parse(base, 255);
  const [sr, sg, sb] = parse(shadowCol, 34);
  const mix = (a: number, b: number) => Math.max(0, Math.min(255, Math.round(a * (1 - s) + b * s)));
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(mix(br, sr))}${hex(mix(bg, sg))}${hex(mix(bb, sb))}`;
}
