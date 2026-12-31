/**
 * Grows a plant from the rules of its species and a number. The same number always gives the same plant,
 * so the project only keeps the number. All in mm around the foot of the trunk.
 */
import type { Pt } from '../../contracts';

export type P3 = readonly [number, number, number];
/** A stem or branch along points, with its radius at each. order: 0 leaves the trunk, 1 leaves a branch, 2 a twig. */
export interface Limb { readonly path: readonly P3[]; readonly r: readonly number[]; readonly order: number; readonly tier: number }
/** A leaf from its stalk, pointing to dir and rising by `rise` per mm. */
export interface Leaf { readonly at: P3; readonly dir: number; readonly rise: number; readonly long: number; /** 1 = a narrow leaf, 2 = nearly round. */ readonly wide?: number }
/** Leaves around one tip. young: at the end of a branch, lighter. old: about to fall. */
export interface Rosette { readonly at: P3; readonly leaves: readonly Leaf[]; readonly age: 'young' | 'full' | 'old' | 'flower' }
/** A big leaf or a torn strip of one, by its own outline. */
export interface Flap { readonly at: readonly P3[]; readonly age: Rosette['age'] }
export interface Plant {
  /** Shrubs and climbers have none. */
  readonly trunk?: Limb;
  /** How the foot spreads into roots: number of roots and where the first one points. */
  readonly roots: readonly [count: number, turn: number];
  readonly limbs: readonly Limb[];
  readonly rosettes: readonly Rosette[];
  readonly flaps?: readonly Flap[];
  /** Its stalks are green, not bark. */
  readonly green?: true;
  /** Marks in the bark: where on the trunk, how long. */
  readonly bark: readonly { readonly z: number; readonly turn: number; readonly long: number }[];
  /** On the ground, and a few still in the air. */
  readonly fallen: readonly Leaf[];
  /** The edge of the crown from above, left round. */
  readonly crown: readonly Pt[];
  /** It grows against something: its back is the line y = 0 and it faces +y. */
  readonly flat?: true;
}

/** Even numbers from 0 to 1 that follow from the seed. */
export function dice(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const RAD = Math.PI / 180, RAYS = 40;

/** The edge of the crown, from how far the leaves reach in every direction. */
export function edgeOf(reach: readonly number[], crown: number, rnd: () => number): Pt[] {
  const about = (v: number, by: number) => v * (1 + (rnd() * 2 - 1) * by);
  // Soft between the rays, then leafy bumps of uneven width.
  let rays: readonly number[] = reach;
  for (let k = 0; k < 2; k++) rays = rays.map((v, i) => { const m = (rays[(i + 1) % RAYS]! + rays[(i + RAYS - 1) % RAYS]!) / 2; return Math.max(v * 0.55 + m * 0.45, m * 0.88); });
  const edge: Pt[] = [];
  for (let a = 0; a < Math.PI * 2 - 0.05;) {
    const f = a / (2 * Math.PI) * RAYS, i = Math.floor(f) % RAYS, r = (rays[i]! + (rays[(i + 1) % RAYS]! - rays[i]!) * (f % 1)) * about(0.985, 0.035);
    edge.push([Math.cos(a) * r, Math.sin(a) * r]);
    a += (rnd() < 0.3 ? 90 + rnd() * 90 : 190 + rnd() * 230) * (crown / 5800) ** 0.5 / r;
  }
  return edge;
}

/** The outline of a leaf, wider towards its tip, folded a little along its middle. */
const LEAF = [[0, 0], [0.55, -0.19], [0.86, -0.2], [1, 0], [0.86, 0.2], [0.55, 0.19]] as const;
export const leafAt = ({ at, dir, rise, long, wide = 1 }: Leaf): P3[] => {
  const c = Math.cos(dir), n = Math.sin(dir), flat = 1 / Math.hypot(1, rise);
  return LEAF.map(([u, w]) => { const v = w * wide; return [at[0] + (u * c * flat - v * n) * long, at[1] + (u * n * flat + v * c) * long, at[2] + u * rise * flat * long]; });
};
