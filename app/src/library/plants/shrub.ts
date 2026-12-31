import type { Shrub } from './species';
import { dice, edgeOf, RAD, RAYS, type Leaf, type Limb, type Plant, type Rosette } from './grow';

type Point = [number, number, number];

export function shrub(s: Shrub, height: number, crown: number, seed: number): Plant {
  const rnd = dice(seed), some = () => rnd() * 2 - 1, about = (v: number, by: number) => v * (1 + some() * by), R = crown / 2;
  const limbs: Limb[] = [], rosettes: Rosette[] = [], points: Point[] = [], count = Math.round(s.stems[0] + rnd() * (s.stems[1] - s.stems[0])), first = rnd() * 6.28;
  const rosette = (at: Point, dir: number, tip: boolean) => {
    const flower = rnd() < s.bloom * (tip ? 1 : 0.55), k = 3;
    rosettes.push({ at, age: flower ? 'flower' : tip ? 'young' : 'full', leaves: Array.from({ length: k }, (_, i): Leaf => ({ at, dir: dir + i * 6.28 / k + some() * 0.5, rise: (flower ? 0.9 : 0.25) + some() * 0.7, long: about(s.leaf * (flower ? 0.9 : 1), 0.25) })) });
  };
  /** up: how steeply it starts. Every step it sinks a little, the outer ones more. */
  const limb = (from: Point, dir: number, up: number, long: number, r: number, order: number, tier: number) => {
    const k = Math.max(2, Math.round(long / (height * 0.14))), step = long / k, path: Point[] = [from], width = [r];
    let at = from, way = dir, rise = up, side = rnd() < 0.5 ? 1 : -1;
    for (let j = 1; j <= k; j++) {
      way += some() * 0.16; rise -= s.bow * (0.5 + j / k) * 1.7 / k * (order ? 0.8 : 1);
      at = [at[0] + Math.cos(way) * Math.cos(rise) * step, at[1] + Math.sin(way) * Math.cos(rise) * step, Math.max(height * 0.06, at[2] + Math.sin(rise) * step)];
      points.push(at); path.push(at); width.push(Math.max(2.5, r * (1 - 0.75 * j / k)));
      if (order < 2 && j > (order ? 0 : k * 0.12) && j < k && (!order || j % 2)) { limb(at, way + side * about(48, 0.35) * RAD, Math.min(1.3, rise + rnd() * 0.7), long * (order ? 0.45 : 0.55) * (1 - 0.45 * j / k), width[j]! * 0.65, order + 1, tier); side = -side; }
      if (order === 2 || j > k * (order ? 0.3 : 0.6)) rosette(at, way, j === k);
    }
    limbs.push({ path, r: width, order, tier });
  };
  for (let i = 0; i < count; i++) {
    const inner = i % 3 === 0, dir = first + i * 6.28 / count + some() * 0.3, foot: Point = [Math.cos(dir) * height * 0.03, Math.sin(dir) * height * 0.03, 0];
    limb(foot, dir, (inner ? 80 : 46 + rnd() * 14) * RAD + some() * 0.12, height * about(inner ? 1.05 : 1.2, 0.12), height * 0.011, 0, i % 3);
  }
  // Grown freely, then brought to the size it was asked for.
  const top = height * 0.96 / Math.max(...points.map((p) => p[2])), wide = R * 0.93 / Math.max(...points.map((p) => Math.hypot(p[0], p[1]))), reach = Array.from({ length: RAYS }, () => 0);
  for (const p of points) {
    p[0] *= wide; p[1] *= wide; p[2] *= top;
    const ray = Math.round(Math.atan2(p[1], p[0]) / (2 * Math.PI) * RAYS + RAYS) % RAYS;
    reach[ray] = Math.max(reach[ray]!, Math.hypot(p[0], p[1]) + s.leaf * 0.7);
  }
  const fallen = Array.from({ length: Math.round(70 * s.bloom) }, (): Leaf => { const a = rnd() * 6.28, d = R * 1.25 * Math.sqrt(rnd()); return { at: [Math.cos(a) * d, Math.sin(a) * d, 3 + rnd() * 8], dir: rnd() * 6.28, rise: rnd() * 0.1, long: about(s.leaf * 0.8, 0.2) }; });
  return { roots: [0, 0], limbs, rosettes, bark: [], fallen, crown: edgeOf(reach, crown, rnd) };
}
