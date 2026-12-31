import type { Pt } from '../../contracts';
import type { Hanging } from './species';
import { dice, type Leaf, type Limb, type P3, type Plant, type Rosette } from './grow';

/** A slow wave between 0 and 1 along the line, so neighbours are about as long and the edge isn't a saw. */
function wave(rnd: () => number) {
  const [a, b, c] = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  return (x: number) => 0.5 + 0.24 * Math.sin(x / 390 + a) + 0.16 * Math.sin(x / 170 + b) + 0.1 * Math.sin(x / 71 + c);
}
/**
 * Grows along x from 0 to `length`, against y = 0 and facing +y.
 * Every strand and stem has a number of its own, so a longer line adds some at its end and the others stay as they were.
 */
export function hanging(s: Hanging, height: number, length: number, seed: number): Plant {
  const first = dice(seed), long = wave(first), deep = wave(first), limbs: Limb[] = [], rosettes: Rosette[] = [];
  /** A big wall gets bigger leaves further apart, not more and more of them. In steps, so stretching doesn't change them all the time. */
  const big = Math.max(1, Math.min(2, Math.ceil(Math.sqrt(height * length / 8e6) * 4) / 4)), gap = s.gap * big, step = s.step * big, leaf = s.leaf * big;
  /** 0 at both ends of the line, 1 inside. */
  const inside = (x: number, over: number) => Math.max(0, Math.min(1, x / over, (length - x) / over));
  const count = Math.max(1, Math.floor(length / gap));
  for (let i = 0; i < count; i++) {
    const own = seed * 7919 + i * 104729 + 1;
    let rnd = dice(own);
    const some = () => rnd() * 2 - 1;
    /** Leaves hang over each other like shingles and look away from the wall. */
    const leaves = (at: P3, n: number, tip: boolean, spread: number) => rosettes.push({ at, age: tip ? 'young' : 'full', leaves: Array.from({ length: n }, (): Leaf => ({ at, dir: Math.PI / 2 + some() * spread, rise: -0.9 - rnd() * 2.6, long: leaf * (1 + some() * 0.3), wide: s.wide })) });
    const x0 = Math.min(length - 5, (i + 0.5 + some() * 0.3) * gap);
    if (s.grows === 'down') {
      // Out over the edge first, then down. Strands near the ends are shorter.
      const L = height * (0.46 + 0.54 * long(x0)) * (0.7 + 0.3 * inside(x0, 260)) * (0.93 + rnd() * 0.07), out = 35 + deep(x0) * 150 + rnd() * 60, sway = some() * 40, k = Math.max(3, Math.round(L / step)), path: P3[] = [[x0, 8, height - 25]];
      for (let j = 1; j <= k; j++) {
        const t = j / k, p: P3 = [x0 + sway * Math.sin(t * 3.1), out * Math.min(1, t * 7) ** 0.6 * (1 - 0.25 * t), Math.max(leaf, height - Math.max(0, t - 0.03) * L)];
        path.push(p); leaves(p, t < 0.12 ? 3 : rnd() < 0.25 ? 2 : 1, j > k - 2, 0.9);
      }
      limbs.push({ path, r: path.map((_, j) => 4 - 2 * j / k), order: 2, tier: 0 });
      continue;
    }
    /** Clings to the wall: up, and forking to both sides. Its top is uneven, but it fills the plane. */
    const top = (x: number) => (height - 20) * (0.8 + 0.2 * long(x)) * (0.7 + 0.3 * inside(x, 450) ** 0.6);
    const limb = (from: P3, lean: number, r: number, order: number, own: number) => {
      // Its own dice: a branch that is cut off at the end of the line changes no other one.
      const mine = rnd = dice(own);
      const path: P3[] = [from], thick = [r];
      let [x, , z] = from, way = lean, side = rnd() < 0.5 ? 1 : -1;
      const far = order ? 12 - order * 4 + rnd() * 5 : 90;
      for (let j = 1; j < far; j++) {
        // Shoots turn back towards the light.
        way = way * 0.94 + some() * 0.17; x += Math.sin(way) * step; z += Math.cos(way) * step;
        if (x < leaf * 0.5 || x > length - leaf * 0.5 || z > top(x) || (way * way > 2 && z < leaf * 1.3)) break;
        const p: P3 = [x, 36 + rnd() * 14, z];
        path.push(p); thick.push(Math.max(1.8, r * (1 - j * step / height)));
        if (z > leaf * 1.35) leaves(p, 2, false, 0.6);
        if (order < 2 && j % 3 === (order ? 1 : 2)) { limb(p, way + side * (0.6 + rnd() * 0.5), r * 0.6, order + 1, own * 31 + j); rnd = mine; side = -side; }
      }
      if (path.length > 1) { if (z > leaf * 1.35) leaves(path.at(-1)!, 3, true, 0.6); limbs.push({ path, r: thick, order, tier: 0 }); }
    };
    limb([x0, 12, 0], some() * 0.15, 9, 0, own + 7);
  }
  // From above: how far it stands out, the front edge from the end back to the start.
  const front: Pt[] = [], own = dice(seed + 5);
  for (let x = 15; x < length - 10; x += 90 + own() * 120) front.push([x, s.grows === 'down' ? 90 + deep(x) * 170 + own() * 40 : 65 + own() * 45]);
  return { roots: [0, 0], limbs, rosettes, bark: [], fallen: [], crown: front.reverse() };
}
