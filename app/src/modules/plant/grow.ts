/**
 * Grows a plant from the rules of its species and a number. The same number always gives the same plant,
 * so the project only keeps the number. All in mm around the foot of the trunk.
 */
import type { Pt } from '../../contracts';

type P3 = readonly [number, number, number];
/** A piece of wood from a to b, thinner towards b. */
export interface Wood { readonly a: P3; readonly b: P3; readonly ra: number; readonly rb: number }
/** A leaf from its stalk, pointing to dir and rising by `rise` per mm. */
export interface Leaf { readonly at: P3; readonly dir: number; readonly rise: number; readonly long: number }
export interface Plant {
  /** Upright, from the ground: heights and radius. */
  readonly trunk: readonly { readonly z0: number; readonly z1: number; readonly r: number }[];
  readonly wood: readonly Wood[];
  readonly leaves: readonly Leaf[];
  /** How far the crown reaches, all around at equal angles. */
  readonly reach: readonly number[];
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
  'ketapang-kencana': { name: 'Ketapang kencana', size: [7000, 5800], clear: 0.27, tier: 0.115, girth: 0.0095, whorl: [5, 3], taper: 0.62, fork: 48, step: 430, rosette: [5, 7], leaf: 150, stand: 0.75 },
};

/** Even numbers from 0 to 1 that follow from the seed. */
function dice(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const RAYS = 26, RAD = Math.PI / 180;

export function grow(s: Species, height: number, crown: number, seed: number): Plant {
  const rnd = dice(seed), about = (v: number, by: number) => v * (1 + (rnd() * 2 - 1) * by);
  const trunk: { z0: number; z1: number; r: number }[] = [], wood: Wood[] = [], leaves: Leaf[] = [], reach = Array.from({ length: RAYS }, () => 0);
  const low = height * s.clear, n = Math.max(3, Math.round((height - low) / (height * s.tier))), r0 = height * s.girth;
  const levels = Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return low + (height * 0.965 - low) * t * (1.14 - 0.14 * t) + (i && i < n - 1 ? (rnd() - 0.5) * height * s.tier * 0.55 : 0); });

  let from = 0;
  levels.forEach((z, i) => { trunk.push({ z0: from, z1: i === n - 1 ? height * 0.985 : z, r: Math.max(9, r0 * (1 - 0.82 * i / n)) }); from = z; });

  const rosette = (at: P3, dir: number, size: number) => {
    const k = Math.round(s.rosette[0] + rnd() * (s.rosette[1] - s.rosette[0]));
    for (let i = 0; i < k; i++) leaves.push({ at, dir: dir + (i * 2 * Math.PI) / k + (rnd() - 0.5) * 0.5, rise: about(s.stand, 0.6), long: about(s.leaf * size, 0.22) });
    const far = Math.hypot(at[0], at[1]) + s.leaf * size, ray = Math.round(Math.atan2(at[1], at[0]) / (2 * Math.PI) * RAYS + RAYS) % RAYS;
    reach[ray] = Math.max(reach[ray]!, far);
  };

  let turn = rnd() * Math.PI * 2;
  levels.forEach((z, i) => {
    const t = i / (n - 1), R = crown / 2 * (0.13 + 0.87 * (1 - t) ** s.taper) * (i ? 1 : 0.9) * about(1, 0.13), count = Math.round(s.whorl[0] + (s.whorl[1] - s.whorl[0]) * t);
    const size = 0.8 + 0.2 * (1 - t);
    let base = z;
    /** up: how far the branch rises on its way out. First steeply, then level; the lowest sink a little at the tip. */
    const limb = (p: P3, dir: number, long: number, r: number, order: number, up: number) => {
      const lift = (x: number, y: number) => { const d = Math.min(1.15, Math.hypot(x, y) / R); return base + R * (up * d * (2 - d) - 0.05 * (1 - t) * d * d); };
      const k = Math.max(1, Math.round(long / s.step)), step = long / k;
      let at = p, way = dir, side = rnd() < 0.5 ? 1 : -1;
      for (let j = 1; j <= k; j++) {
        way += (rnd() - 0.5) * 0.22;
        const x = at[0] + Math.cos(way) * step, y = at[1] + Math.sin(way) * step, to: P3 = [x, y, lift(x, y) + (order ? rnd() * 95 * size : (rnd() - 0.5) * 50)];
        const ra = Math.max(4, r * (1 - 0.75 * (j - 1) / k)), rb = Math.max(4, r * (1 - 0.75 * j / k));
        wood.push({ a: at, b: to, ra, rb });
        const left = long - j * step;
        if (order < 2 && j < k) {
          // Below the lowest twigs it is bare; from there they stand left and right in turn.
          for (const sign of order ? [side] : [side, -side]) {
            const own = Math.min(R * 0.55, (left * 0.62 + step * 0.35) * about(1, 0.25));
            if (own > s.leaf) limb(to, way + sign * about(s.fork, 0.2) * RAD, own, rb * 0.62, order + 1, up);
          }
          side = -side;
        }
        if (order || j === k || j * step > R * 0.3) rosette(to, way, size);
        at = to;
      }
    };
    for (let b = 0; b < count; b++) { const dir = turn + (b * 2 * Math.PI) / count + (rnd() - 0.5) * 0.3; base = z + (rnd() - 0.5) * height * s.tier * 0.22; limb([0, 0, base], dir, R * about(0.9, 0.16), Math.max(6, trunk[i]!.r * 0.5), 0, (0.1 + 0.3 * t * t) * about(1, 0.45)); }
    turn += Math.PI / count + (rnd() - 0.5) * 0.4;
  });
  rosette([0, 0, height * 0.985], turn, 0.8);
  // No ray falls far behind its neighbours, or the outline would have a gap down to the trunk.
  const smooth = reach.map((v, i) => Math.max(v, (reach[(i + 1) % RAYS]! + reach[(i + RAYS - 1) % RAYS]!) / 2 * 0.9));
  return { trunk, wood, leaves, reach: smooth };
}

/** The outline of a leaf from above, wider towards its tip. */
export const leafAt = ({ at, dir, long }: Leaf): Pt[] => {
  const c = Math.cos(dir), n = Math.sin(dir);
  return ([[0, 0], [0.55, -0.19], [0.86, -0.2], [1, 0], [0.86, 0.2], [0.55, 0.19]] as const).map(([u, v]) => [at[0] + (u * c - v * n) * long, at[1] + (u * n + v * c) * long]);
};
/** Seen from above: leaves that lie on top, none half under another. */
export function topLeaves(leaves: readonly Leaf[]): Leaf[] {
  const out: Leaf[] = [], cells = new Map<string, Pt[]>();
  for (const l of [...leaves].sort((a, b) => b.at[2] - a.at[2])) {
    const x = l.at[0] + Math.cos(l.dir) * l.long / 2, y = l.at[1] + Math.sin(l.dir) * l.long / 2, g = l.long, i = Math.floor(x / 150), j = Math.floor(y / 150);
    let free = true;
    for (let a = i - 1; a <= i + 1 && free; a++) for (let b = j - 1; b <= j + 1 && free; b++) for (const [u, v] of cells.get(`${a},${b}`) ?? []) if (Math.hypot(u - x, v - y) < g * 0.55) { free = false; break; }
    if (!free) continue;
    const key = `${i},${j}`, c = cells.get(key);
    if (c) c.push([x, y]); else cells.set(key, [[x, y]]);
    out.push(l);
  }
  return out;
}
