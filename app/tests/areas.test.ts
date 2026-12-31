import { expect, test } from 'vitest';
import type { Pt } from '../src/contracts';
import { areas, bunched } from '../src/core/geo/areas';
import { inLoop, loopArea } from '../src/core/geo/region';

test('many areas at once: every place is right, sides never double', () => {
  let s = 7;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const some = (n: number): Pt[][] => Array.from({ length: n }, () => {
    const x = rnd() * 9000, y = rnd() * 9000, r = 200 + rnd() * 1500, k = 3 + Math.floor(rnd() * 4), turn = rnd() < 0.5 ? 0 : rnd();
    return Array.from({ length: k }, (_, i): Pt => [Math.round(x + r * Math.cos(turn + i / k * 2 * Math.PI)), Math.round(y + r * Math.sin(turn + i / k * 2 * Math.PI))]);
  });
  const inside = (l: Pt[][], x: number, y: number) => l.some(r => inLoop(r.map((a, i) => ({ a, b: r[(i + 1) % r.length]!, turn: 0 })), x, y));
  for (const n of [1, 5, 40, 150]) {
    const a = some(n), b = some(n), c = some(Math.ceil(n / 4)), got = areas([a, b, c], ([p, q, r]) => p! > 0 && q! > 0 && !(r! > 0));
    const has = (x: number, y: number) => got.filter(r => inLoop(r[0]!, x, y) && !r.slice(1).some(h => inLoop(h, x, y))).length;
    let wrong = 0;
    for (let i = 0; i < 1500; i++) { const x = rnd() * 9000 + 0.037, y = rnd() * 9000 + 0.041; if (has(x, y) !== +(inside(a, x, y) && inside(b, x, y) && !inside(c, x, y))) wrong++; }
    expect(wrong, `${n} areas`).toBeLessThan(2);
    for (const r of got) { expect(loopArea(r[0]!)).toBeGreaterThan(0); for (const h of r.slice(1)) expect(loopArea(h)).toBeLessThan(0); }
  }
  const lots = some(400), all = areas([bunched(lots)], ([n]) => n! > 0);
  for (let i = 0; i < 1500; i++) { const x = rnd() * 9000 + 0.037, y = rnd() * 9000 + 0.041; expect(all.some(r => inLoop(r[0]!, x, y) && !r.slice(1).some(h => inLoop(h, x, y)))).toBe(inside(lots, x, y)); }
  // Boards side by side become one, with their shared sides gone.
  const boards = Array.from({ length: 60 }, (_, i): Pt[] => [[i * 100, 0], [i * 100 + 100, 0], [i * 100 + 100, 3000], [i * 100, 3000]]);
  expect(areas([boards], ([n]) => n! > 0).map(r => r.map(l => l.length))).toEqual([[4]]);
});
