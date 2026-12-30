/**
 * Grows a plant from the rules of its species and a number. The same number always gives the same plant,
 * so the project only keeps the number. All in mm around the foot of the trunk.
 */
import type { Pt } from '../../contracts';

type P3 = readonly [number, number, number];
/** A stem or branch along points, with its radius at each. order: 0 leaves the trunk, 1 leaves a branch, 2 a twig. */
export interface Limb { readonly path: readonly P3[]; readonly r: readonly number[]; readonly order: number; readonly tier: number }
/** A leaf from its stalk, pointing to dir and rising by `rise` per mm. */
export interface Leaf { readonly at: P3; readonly dir: number; readonly rise: number; readonly long: number }
/** Leaves around one tip. young: at the end of a branch, lighter. old: about to fall. */
export interface Rosette { readonly at: P3; readonly leaves: readonly Leaf[]; readonly age: 'young' | 'full' | 'old' }
export interface Plant {
  readonly trunk: Limb;
  /** How the foot spreads into roots: number of roots and where the first one points. */
  readonly roots: readonly [count: number, turn: number];
  readonly limbs: readonly Limb[];
  readonly rosettes: readonly Rosette[];
  /** Marks in the bark: where on the trunk, how long. */
  readonly bark: readonly { readonly z: number; readonly turn: number; readonly long: number }[];
  /** On the ground, and a few still in the air. */
  readonly fallen: readonly Leaf[];
  /** The edge of the crown from above, left round. */
  readonly crown: readonly Pt[];
}

/** What makes a species of the layered kind. Shares are of the height or of half the crown. */
export interface Species {
  readonly name: string;
  /** Usual height and crown. */
  readonly size: readonly [height: number, crown: number];
  /** Trunk without branches, distance between the storeys of branches, radius of the trunk: shares of the height. */
  readonly clear: number; readonly tier: number; readonly girth: number;
  /** Branches in the lowest and in the highest storey. */
  readonly whorl: readonly [number, number];
  /** 1 = the crown narrows evenly to the top, less = it stays wide for longer. */
  readonly taper: number;
  /** Angle at which twigs leave, in degrees, and mm between them. */
  readonly fork: number; readonly step: number;
  /** Leaves in one rosette, their length, and how steeply they stand. */
  readonly rosette: readonly [number, number]; readonly leaf: number; readonly stand: number;
}
export const SPECIES: Record<string, Species> = {
  // Terminalia mantaly: straight thin trunk, level storeys of branches with air between them, small leaves in rosettes that stand on the twigs.
  'ketapang-kencana': { name: 'Ketapang kencana', size: [7000, 5800], clear: 0.27, tier: 0.115, girth: 0.0095, whorl: [5, 3], taper: 0.62, fork: 48, step: 430, rosette: [5, 6], leaf: 165, stand: 0.75 },
};

/** Even numbers from 0 to 1 that follow from the seed. */
function dice(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const RAD = Math.PI / 180, RAYS = 40;

export function grow(s: Species, height: number, crown: number, seed: number): Plant {
  const rnd = dice(seed), about = (v: number, by: number) => v * (1 + (rnd() * 2 - 1) * by), some = () => rnd() * 2 - 1;
  const limbs: Limb[] = [], rosettes: Rosette[] = [], reach = Array.from({ length: RAYS }, () => 0);
  const low = height * s.clear, n = Math.max(3, Math.round((height - low) / (height * s.tier))), r0 = height * s.girth;
  const levels = Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return low + (height * 0.965 - low) * t * (1.14 - 0.14 * t) + (i && i < n - 1 ? (rnd() - 0.5) * height * s.tier * 0.55 : 0); });

  // The trunk leans a little, swings back, and turns slightly at every storey of branches.
  const lean = rnd() * 6.28, sway = about(0.013, 0.5) * height, swing = rnd() * 6.28, wave = 1.3 + rnd() * 0.8;
  const stem = (z: number): P3 => { const t = z / height, a = sway * Math.sin(t * Math.PI * wave) , b = sway * 0.45 * Math.sin(t * 9 + swing) * Math.min(1, t * 4); return [Math.cos(lean) * a - Math.sin(lean) * b, Math.sin(lean) * a + Math.cos(lean) * b, z]; };
  const girth = (z: number) => { const near = Math.min(...levels.map((l) => Math.abs(l - z))); return Math.max(8, r0 * (1 - 0.8 * (z / height) ** 0.9) * (1 + 0.16 * Math.exp(-((near / 55) ** 2))) + r0 * 1.15 * Math.exp(-z / (r0 * 2.1))); };
  const top = height * 0.985, zs = [...new Set([0, r0 * 0.7, r0 * 1.7, r0 * 3.4, r0 * 6, ...Array.from({ length: 5 }, (_, i) => r0 * 6 + (levels[0]! - r0 * 6) * (i + 1) / 5), ...levels.slice(1).flatMap((l, i) => [(levels[i]! + l) / 2, l]), top])].sort((a, b) => a - b);
  const trunk: Limb = { path: zs.map(stem), r: zs.map(girth), order: 0, tier: 0 };
  const bark = Array.from({ length: 46 }, () => ({ z: levels[0]! * 1.5 * rnd() ** 1.2 + r0, turn: rnd() * 6.28, long: 50 + rnd() * 150 }));

  const rosette = (at: P3, dir: number, size: number, tip: boolean) => {
    const k = Math.round(s.rosette[0] + rnd() * (s.rosette[1] - s.rosette[0])), age = rnd() < 0.035 ? 'old' as const : tip && rnd() < 0.6 ? 'young' as const : 'full' as const;
    rosettes.push({ at, age, leaves: Array.from({ length: k }, (_, i) => ({ at, dir: dir + (i * 2 * Math.PI) / k + some() * 0.25, rise: about(s.stand, 0.6), long: about(s.leaf * size, 0.22) })) });
    const far = Math.hypot(at[0], at[1]) + s.leaf * size, ray = Math.round(Math.atan2(at[1], at[0]) / (2 * Math.PI) * RAYS + RAYS) % RAYS;
    reach[ray] = Math.max(reach[ray]!, far);
  };

  let turn = rnd() * Math.PI * 2;
  levels.forEach((z, i) => {
    const t = i / (n - 1), R = crown / 2 * (0.13 + 0.87 * (1 - t) ** s.taper) * (i ? 1 : 0.9) * about(1, 0.13), count = Math.round(s.whorl[0] + (s.whorl[1] - s.whorl[0]) * t), size = 0.8 + 0.2 * (1 - t), foot = stem(z);
    let base = z;
    /** up: how far the branch rises on its way out. First steeply, then level; the lowest sink a little at the tip. */
    const limb = (p: P3, dir: number, long: number, r: number, order: number, up: number) => {
      const lift = (x: number, y: number) => { const d = Math.min(1.15, Math.hypot(x - foot[0], y - foot[1]) / R); return base + R * (up * d * (2 - d) - 0.05 * (1 - t) * d * d); };
      const k = Math.max(1, Math.round(long / s.step)), step = long / k, path: P3[] = [p], width = [r * (order ? 1 : 1.5)], bend = some() * 0.12;
      let at = p, way = dir, side = rnd() < 0.5 ? 1 : -1;
      for (let j = 1; j <= k; j++) {
        // Every new shoot starts a little beside the last one, so the branch goes in soft knees.
        way += bend + side * 0.13 + some() * 0.08;
        const x = at[0] + Math.cos(way) * step, y = at[1] + Math.sin(way) * step, to: P3 = [x, y, lift(x, y) + (order ? rnd() * 95 * size : some() * 25)], left = long - j * step;
        const rb = Math.max(3.5, r * (1 - 0.78 * j / k));
        path.push(to); width.push(rb);
        if (order < 2 && j < k) for (const sign of order ? [side] : [side, -side]) {
          const own = Math.min(R * 0.55, (left * 0.62 + step * 0.35) * about(1, 0.25));
          if (own > s.leaf) limb(to, way + sign * about(s.fork, 0.2) * RAD, own, rb * 0.62, order + 1, up);
        }
        side = -side;
        if (order || j === k || j * step > R * 0.3) rosette(to, way, size, j === k);
        at = to;
      }
      limbs.push({ path, r: width, order, tier: i });
    };
    for (let b = 0; b < count; b++) {
      const dir = turn + (b * 2 * Math.PI) / count + some() * 0.15;
      base = z + (rnd() - 0.5) * height * s.tier * 0.22;
      limb([...stem(base).slice(0, 2), base] as unknown as P3, dir, R * about(0.9, 0.16), Math.max(6, girth(z) * 0.5), 0, (0.1 + 0.3 * t * t) * about(1, 0.45));
    }
    turn += Math.PI / count + some() * 0.2;
  });
  rosette(stem(top), turn, 0.8, true);
  // A stub where a branch was cut off, below the crown.
  for (let i = 0; i < 2; i++) { const z = levels[0]! * (0.45 + 0.4 * rnd()), a = rnd() * 6.28, p = stem(z), r = girth(z), at = (d: number): P3 => [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d, z + d * 0.35]; limbs.push({ path: [at(r * 0.4), at(r * 1.75)], r: [r * 0.42, r * 0.3], order: 0, tier: -1 }); }

  // Old leaves lie mostly under the crown, blown a little to one side; a few are on their way down.
  const wind = rnd() * 6.28, fallen = Array.from({ length: 64 }, (_, i): Leaf => {
    const a = rnd() * 6.28, d = crown * 0.6 * Math.sqrt(rnd()) * about(1, 0.2), air = i % 8 === 0, z = air ? low * (0.25 + 0.9 * rnd()) : 4 + rnd() * 10;
    return { at: [Math.cos(a) * d + Math.cos(wind) * crown * 0.1, Math.sin(a) * d + Math.sin(wind) * crown * 0.1, z], dir: rnd() * 6.28, rise: air ? 0.5 + rnd() * 0.9 : rnd() * 0.06, long: about(s.leaf, 0.2) };
  });

  // The edge of the crown: soft between the rays, then leafy bumps of uneven width.
  let rays = reach;
  for (let k = 0; k < 2; k++) rays = rays.map((v, i) => { const m = (rays[(i + 1) % RAYS]! + rays[(i + RAYS - 1) % RAYS]!) / 2; return Math.max(v * 0.55 + m * 0.45, m * 0.88); });
  const edge: Pt[] = [];
  for (let a = 0; a < Math.PI * 2 - 0.05;) {
    const f = a / (2 * Math.PI) * RAYS, i = Math.floor(f) % RAYS, r = (rays[i]! + (rays[(i + 1) % RAYS]! - rays[i]!) * (f % 1)) * about(0.985, 0.035);
    edge.push([Math.cos(a) * r, Math.sin(a) * r]);
    a += (rnd() < 0.3 ? 90 + rnd() * 90 : 190 + rnd() * 230) * (crown / 5800) ** 0.5 / r;
  }
  return { trunk, roots: [4 + Math.floor(rnd() * 2), rnd() * 6.28], limbs, rosettes, bark, fallen, crown: edge };
}

/** The outline of a leaf, wider towards its tip, folded a little along its middle. */
const LEAF = [[0, 0], [0.55, -0.19], [0.86, -0.2], [1, 0], [0.86, 0.2], [0.55, 0.19]] as const;
export const leafAt = ({ at, dir, rise, long }: Leaf): P3[] => {
  const c = Math.cos(dir), n = Math.sin(dir), flat = 1 / Math.hypot(1, rise);
  return LEAF.map(([u, v]) => [at[0] + (u * c * flat - v * n) * long, at[1] + (u * n * flat + v * c) * long, at[2] + u * rise * flat * long]);
};
