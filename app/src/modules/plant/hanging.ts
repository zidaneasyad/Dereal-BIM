import type { Pt } from '../../contracts';
import type { Hanging } from './species';
import { dice, type Leaf, type Limb, type P3, type Plant, type Rosette } from './grow';

/** A slow wave between 0 and 1 along the width, so neighbours are about as long and the edge isn't a saw. */
function wave(rnd: () => number) {
  const [a, b, c] = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  return (x: number) => 0.5 + 0.24 * Math.sin(x / 390 + a) + 0.16 * Math.sin(x / 170 + b) + 0.1 * Math.sin(x / 71 + c);
}
export function hanging(s: Hanging, height: number, width: number, seed: number): Plant {
  const rnd = dice(seed), some = () => rnd() * 2 - 1, about = (v: number, by: number) => v * (1 + some() * by), W = width / 2, long = wave(rnd), deep = wave(rnd);
  const limbs: Limb[] = [], rosettes: Rosette[] = [];
  /** Leaves hang over each other like shingles and look away from the wall. */
  const leaves = (at: P3, n: number, tip: boolean, spread: number) => rosettes.push({ at, age: tip ? 'young' : 'full', leaves: Array.from({ length: n }, (): Leaf => ({ at, dir: Math.PI / 2 + some() * spread, rise: -0.9 - rnd() * 2.6, long: about(s.leaf, 0.3), wide: s.wide })) });

  if (s.grows === 'down') {
    for (let x = -W + s.gap / 2; x < W; x += about(s.gap, 0.4)) {
      // Out over the edge first, then down. Strands near the ends are shorter.
      const end = Math.min(1, (W - Math.abs(x)) / 260), L = height * (0.42 + 0.56 * long(x)) * (0.62 + 0.38 * end) * about(1, 0.07), out = 35 + deep(x) * 150 + rnd() * 60, sway = some() * 40, k = Math.max(4, Math.round(L / s.step)), path: P3[] = [[x, 8, height - 25]];
      for (let j = 1; j <= k; j++) {
        const t = j / k, z = height + 40 * Math.sin(Math.min(1, t * 6) * Math.PI) - Math.max(0, t - 0.03) * L, p: P3 = [x + sway * Math.sin(t * 3.1), out * Math.min(1, t * 7) ** 0.6 * (1 - 0.25 * t), Math.max(20, z)];
        path.push(p); leaves(p, t < 0.12 ? 3 : rnd() < 0.25 ? 2 : 1, j > k - 2, 1.25);
      }
      limbs.push({ path, r: path.map((_, i) => 4 - 2 * i / k), order: 2, tier: 0 });
    }
  } else {
    /** Clings to the wall: up, and forking to both sides until the edge of its own patch. */
    const top = (x: number) => height * (0.5 + 0.48 * long(x)) * Math.sqrt(Math.max(0.05, 1 - (Math.abs(x) / W) ** 3));
    const limb = (from: P3, lean: number, r: number, order: number) => {
      const path: P3[] = [from], thick = [r];
      let [x, , z] = from, way = lean, side = rnd() < 0.5 ? 1 : -1;
      for (let j = 1; j < 90; j++) {
        // Shoots turn back towards the light.
        way = way * 0.97 + some() * 0.17; x += Math.sin(way) * s.step; z += Math.cos(way) * s.step;
        if (Math.abs(x) > W * 0.97 || z > top(x) || (way * way > 2 && z < s.leaf * 1.3) || (order && j > 12 - order * 4 + rnd() * 5)) break;
        const p: P3 = [x, 36 + rnd() * 14, z];
        path.push(p); thick.push(Math.max(1.8, r * (1 - j * s.step / height)));
        if (z > s.leaf * 1.35) leaves(p, 2, false, 0.6);
        if (order < 2 && j % 3 === (order ? 1 : 2)) { limb(p, way + side * (0.6 + rnd() * 0.5), r * 0.6, order + 1); side = -side; }
      }
      if (path.length > 1) { leaves(path.at(-1)!, 3, true, 0.6); limbs.push({ path, r: thick, order, tier: 0 }); }
    };
    const n = Math.max(2, Math.round(width / s.gap));
    for (let i = 0; i < n; i++) { const x = (i + 0.5 - n / 2) * s.gap * 0.75 + some() * 60; limb([x, 12, 0], x / W * 0.9 + some() * 0.12, 9, 0); }
  }
  const front: Pt[] = [];
  for (let x = W; x > -W; x -= 90 + rnd() * 120) front.push([x - (x === W ? 20 : 0), s.grows === 'down' ? 90 + deep(x) * 170 + rnd() * 40 : 55 + rnd() * 45]);
  return { roots: [0, 0], limbs, rosettes, bark: [], fallen: [], crown: [[-W, 0], [W, 0], ...front], flat: true };
}
