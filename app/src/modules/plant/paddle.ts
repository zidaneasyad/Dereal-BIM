import type { Pt } from '../../contracts';
import type { Paddle } from './species';
import { dice, type Flap, type Limb, type P3, type Plant } from './grow';

/** Big leaves on long stalks in one flat fan along x, torn by the wind into strips. */
export function paddle(s: Paddle, height: number, crown: number, seed: number): Plant {
  const rnd = dice(seed), some = () => rnd() * 2 - 1, about = (v: number, by: number) => v * (1 + some() * by);
  const count = Math.round(s.leaves[0] + rnd() * (s.leaves[1] - s.leaves[0])), foot = height * s.clear, long = height - foot, r0 = height * s.girth;
  const flaps: Flap[] = [], limbs: Limb[] = [];
  for (let i = 0; i < count; i++) {
    // Left and right in turn: the outer leaves are the oldest, hang lowest and are torn most.
    const f = count > 1 ? i / (count - 1) * 2 - 1 : 0, old = Math.abs(f), lean = f * s.open * Math.PI / 180 + some() * 0.04, L = long * about(0.98, 0.05), stalk = 0.46, tilt = some() * 0.45, off = (i % 2 ? 1 : -1) * r0 * 0.25;
    /** Along the stalk and then the middle of the leaf, which bows outwards under its own weight. */
    const n = 16, path: P3[] = [[f * r0 * 0.8, off, foot - r0]], way: number[] = [lean * 0.55];
    for (let j = 1; j <= n; j++) {
      const t = j / n, a = lean * (0.55 + 0.45 * Math.min(1, t * 2.5)) + (f < 0 ? -1 : 1) * Math.max(0, t - stalk) ** 2 * (0.5 + 1.5 * old), p = path[j - 1]!;
      path.push([p[0] + Math.sin(a) * L / n, off + (p[1] - off) + Math.sin(tilt) * Math.max(0, t - stalk) * 60, p[2] + Math.cos(a) * L / n]); way.push(a);
    }
    limbs.push({ path, r: path.map((_, j) => r0 * (0.3 - 0.27 * j / n)), order: 0, tier: 0 });
    const at = (t: number): readonly [P3, number] => { const k = Math.min(n - 1, Math.floor(t * n)), u = t * n - k, a = path[k]!, b = path[k + 1]!; return [[a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], way[k]! + (way[k + 1]! - way[k]!) * u]; };
    // Wide soon after the stalk, blunt at the tip.
    const half = (u: number) => long * s.wide / 2 * Math.min(1, (u * 5.5) ** 0.6) * Math.min(1, ((1 - u) * 3.2) ** 0.55);
    for (const side of [1, -1]) for (let u = 0; u < 0.985;) {
      const v = Math.min(1, u + (rnd() < s.torn * (0.35 + 0.65 * old) ? 0.03 + rnd() * 0.05 : 0.12 + rnd() * 0.16)), hang = 0.12 + rnd() * (0.2 + 0.5 * old * s.torn), gap = Math.min(0.012, (v - u) * 0.16);
      /** The outer end of a strip: veins run a little towards the tip, and the strip sinks. */
      const edge = (q: number): P3 => { const [p, a] = at(stalk + (1 - stalk) * q), w = half(Math.min(0.985, q)), x = Math.cos(a) * side + Math.sin(a) * 0.22, z = -Math.sin(a) * side + Math.cos(a) * 0.22; return [p[0] + x * w * Math.cos(tilt), p[1] + w * Math.sin(tilt) * side + w * hang * 0.5, p[2] + z * w * Math.cos(tilt) - w * hang]; };
      const mid = (q: number) => at(stalk + (1 - stalk) * q)[0];
      flaps.push({ age: old > 0.93 && s.torn > 0 ? 'old' : i === (count >> 1) ? 'young' : 'full', at: [mid(u), mid(v), edge(v - gap), edge((u + v) / 2), edge(u + gap)] });
      u = v;
    }
  }
  // Grown freely, then brought to the size it was asked for.
  const all = flaps.flatMap((f) => f.at), wide = crown / 2 / Math.max(...all.map((p) => Math.abs(p[0]))), tall = (height - foot) / (Math.max(...all.map((p) => p[2])) - foot), fit = (p: P3): P3 => [p[0] * wide, p[1], p[2] < foot ? p[2] : foot + (p[2] - foot) * tall];
  const sized = flaps.map((f) => ({ ...f, at: f.at.map(fit) })), trunk: Limb = { path: Array.from({ length: 9 }, (_, i) => [0, 0, foot * i / 8]), r: Array.from({ length: 9 }, (_, i) => r0 * (1.15 - 0.15 * i / 8)), order: 0, tier: 0 };
  // From above it is nearly a line: as thick as the leaves tilt.
  const deep = (x: number, side: number) => Math.max(r0 * 1.2, ...sized.flatMap((f) => f.at).filter((p) => Math.abs(p[0] - x) < step).map((p) => p[1] * side)), edge: Pt[] = [], step = crown / Math.max(8, Math.round(crown / 165));
  for (let x = -crown / 2; x < crown / 2 - step / 2; x += step) edge.push([x, -deep(x, -1)]);
  for (let x = crown / 2; x > -crown / 2 + step / 2; x -= step) edge.push([x, deep(x, 1)]);
  // Rings in the trunk where leaves used to be.
  const bark = Array.from({ length: Math.floor(foot / 95) * 9 }, (_, i) => ({ z: 60 + Math.floor(i / 9) * 90, turn: i % 9 * 0.7 + rnd() * 0.2, long: 12 }));
  return { trunk, roots: [0, 0], limbs: limbs.map((l) => ({ ...l, path: l.path.map(fit) })), rosettes: [], flaps: sized, green: true, bark, fallen: [], crown: edge };
}
