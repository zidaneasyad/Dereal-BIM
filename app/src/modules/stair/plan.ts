/** The stair as it is drawn in plan: solid up to the break at the cut height, dashed above it. */
import type { Mm, PenRole, Piece, PlanItem, Pt, Settings } from '../../contracts';
import { show } from '../../core/edit/transform';
import type { Flight, Layout } from './layout';
import { landing } from './solids';

/** The break runs at 30 degrees across the flight, as two lines this far from its middle. */
const SLANT = Math.tan(Math.PI / 6), OPEN = 40, BEYOND = 80;
const line = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });
const chain = (pts: readonly Pt[]): Piece[] => pts.slice(1).map((b, i) => line(pts[i]!, b)).filter(p => Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]) > 0.05);

/** cut: height of the plan cut above the first floor of the stair. */
export function planOf(l: Layout, set: Settings, cut: Mm): PlanItem[] {
  const h = l.half, level = cut / l.riser, out: PlanItem[] = [], mat = (set.structure === 'concrete' ? set.finish ? set.finishMaterial : set.material : set.treadMaterial) as string, blank = set.pattern === 'none' ? { hatch: 'none' as const } : {};
  const draw = (pen: PenRole, pieces: readonly Piece[], solid: boolean) => { if (pieces.length) out.push({ t: 'line', pen: solid ? pen : 'above', pieces }); };
  // The flight that is cut. Everything before it is seen, everything after it is above the cut.
  const broken = cut >= l.height ? l.flights.length : l.flights.findLastIndex(f => f.from <= level);
  const f = cut > 0 ? l.flights[broken] : undefined, room = f && Math.min((f.s1 - f.s0) / 2, h * SLANT + OPEN + 1);
  const mid = f ? Math.max(f.s0 + room!, Math.min(f.s1 - room!, f.s0 + (level - f.from) * l.tread)) : 0;

  for (const x of l.flights) out.push({ t: 'fill', fill: 'surface', mat, region: [l.strip(x.leg, x.s0, x.s1, -h, h)], ...blank });
  for (const t of l.turns) for (const loop of t.winders.length ? t.winders.map(w => w.loop) : [landing(t)]) out.push({ t: 'fill', fill: 'surface', mat, region: [loop], ...blank });

  const edges = (x: Flight, i: number) => {
    const steps = l.slope ? [x.s0, x.s1] : Array.from({ length: x.n + 1 }, (_, j) => j < x.n ? x.s0 + j * l.tread : x.s1), nose = set.nosing as Mm;
    /** Lines across at s and along the sides, cut where the break runs. */
    const across = (s: Mm, pen: PenRole) => {
      const from = i !== broken || !f ? (i < broken ? -h : h) : Math.max(-h, Math.min(h, (s - mid + OPEN) / SLANT)), to = i !== broken || !f ? from : Math.max(-h, Math.min(h, (s - mid - OPEN) / SLANT));
      draw(pen, chain([l.at(x.leg, s, from), l.at(x.leg, s, h)]), true);
      draw(pen, chain([l.at(x.leg, s, -h), l.at(x.leg, s, to)]), false);
    };
    for (const t of [-h, h]) {
      if (i !== broken || !f) draw('edge', l.along(x.leg, x.s0, x.s1, t), i < broken);
      else {
        const s = mid + t * SLANT;
        draw('edge', l.along(x.leg, x.s0, Math.max(x.s0, s - OPEN), t), true);
        draw('edge', l.along(x.leg, Math.min(x.s1, s + OPEN), x.s1, t), false);
      }
    }
    steps.forEach((s, j) => {
      across(s, 'skin');
      if (nose && s + nose < x.s1) across(s + nose, 'hatch');
      if (set.numbers && !l.slope && j < x.n) out.push({ t: 'text', at: l.at(x.leg, s + l.tread / 2, h * 0.72), text: String(x.from + j + 1), size: 1.5, angle: 0, align: 'centre' });
    });
  };
  l.flights.forEach(edges);
  l.turns.forEach((t, i) => {
    const solid = i < broken;
    for (const side of t.sides) draw('edge', chain(side), solid);
    t.winders.forEach((w, j) => { if (j) draw('skin', [line(...w.ray)], solid); });
  });
  if (f) for (const by of [-OPEN, OPEN]) {
    const end = (t: Mm) => l.at(f.leg, mid + by + t * SLANT, t);
    draw('skin', [line(end(-h - BEYOND), end(h + BEYOND))], true);
  }

  // A dot at the first step, an arrow at the last one.
  const [a, z] = [l.walk[0]!, l.walk.at(-1)!], u = l.way(l.flights.at(-1)!.leg, l.flights.at(-1)!.s1), r = 0.6;
  const wing = (k: number): Pt => [z[0] - u[0] * 2.4 - u[1] * k, z[1] - u[1] * 2.4 + u[0] * k];
  draw('skin', chain(l.walk), true);
  out.push({ t: 'fill', fill: 'cut', mat, over: true, paper: a, region: [[{ a: [a[0] - r, a[1]], b: [a[0] + r, a[1]], turn: 180 }, { a: [a[0] + r, a[1]], b: [a[0] - r, a[1]], turn: 180 }]] },
    { t: 'line', pen: 'edge', paper: z, pieces: [line(wing(0.8), z), line(z, wing(-0.8))] });

  if (set.text !== 'none') {
    const x = l.flights[0]!, end = f && broken === 0 ? mid - h * SLANT : x.s1, s = (x.s0 + Math.max(end, x.s0 + l.tread)) / 2, at = l.at(x.leg, s, 0), way = l.way(x.leg, s);
    let angle = Math.atan2(way[1], way[0]) * 180 / Math.PI;
    // Read from below or from the right.
    if (angle > 90.01 || angle <= -89.99) angle += angle > 0 ? -180 : 180;
    const up = [-Math.sin(angle * Math.PI / 180), Math.cos(angle * Math.PI / 180)] as const;
    const say = (text: string, size: Mm, off: Mm) => out.push({ t: 'text', at: [at[0] + up[0] * off, at[1] + up[1] * off], text, size, angle, align: 'centre', paper: at });
    const percent = Math.round(l.slope * 1000) / 10;
    say(l.slope ? `UP ${percent} %` : `UP ${l.risers}`, 2, 0.7);
    if (l.slope) { if (set.text !== 'steps') say(`1 : ${Math.round(10 / l.slope) / 10}`, 1.6, -2.3); return out; }
    if (set.text !== 'steps') say(`${show(l.riser)} / ${show(l.tread)}`, 1.6, -2.3);
    if (set.text === 'steps, size, 2R+T') say(`2R+T ${show(2 * l.riser + l.tread)}`, 1.6, -4.5);
  }
  return out;
}
