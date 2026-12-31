import type { Tuft } from './species';
import { dice, edgeOf, RAYS, type Flap, type P3, type Plant } from './grow';

/** Half the width of a blade from its foot to its point. */
const HALF = [[0, 0.5], [0.12, 0.62], [0.35, 0.95], [0.6, 1], [0.82, 0.72], [0.94, 0.32], [1, 0]] as const;

/** Blades from the foot, the inner ones tallest and most upright. */
export function tuft(s: Tuft, height: number, crown: number, seed: number): Plant {
  const rnd = dice(seed), some = () => rnd() * 2 - 1, R = crown / 2, flaps: Flap[] = [], reach = Array.from({ length: RAYS }, () => 0);
  const count = Math.round(s.blades[0] + rnd() * (s.blades[1] - s.blades[0])), first = rnd() * 6.28;
  for (let i = 0; i < count; i++) {
    const far = Math.sqrt((i + 0.4) / count), dir = first + i * 2.4 + some() * 0.3, tall = i ? height * (1 - 0.5 * far * far) * (0.86 + rnd() * 0.14) : height, foot = R * 0.42 * far, out = Math.max(0, R * (0.35 + 0.62 * far) - foot) * (0.75 + rnd() * 0.25);
    // Flat and stiff; some show their face, some their edge.
    const turn = dir + Math.PI / 2 + some() * 0.9, wide = s.wide / 2 * (0.85 + rnd() * 0.3) * Math.min(1, height / s.size[0]);
    const on = (t: number, side: number): P3 => { const d = foot + out * t; return [Math.cos(dir) * d + Math.cos(turn) * side, Math.sin(dir) * d + Math.sin(turn) * side, tall * t]; };
    const inner = (w: number) => Math.max(0, w - s.edge), up = HALF.map(([t, w]) => [t, w * wide] as const), down = [...up].reverse();
    flaps.push({ age: 'full', at: [...up.map(([t, w]) => on(t, inner(w))), ...down.slice(1).map(([t, w]) => on(t, -inner(w)))] });
    for (const side of [1, -1]) flaps.push({ age: 'young', at: [...up.map(([t, w]) => on(t, side * w)), ...down.slice(1).map(([t, w]) => on(t, side * inner(w)))] });
    const ray = Math.round((dir / (2 * Math.PI)) * RAYS) % RAYS;
    reach[ray] = Math.max(reach[ray]!, foot + out + wide);
  }
  return { roots: [0, 0], limbs: [], rosettes: [], flaps, bark: [], fallen: [], crown: edgeOf(reach.map((r) => Math.max(r, R * 0.6)), crown, rnd) };
}
