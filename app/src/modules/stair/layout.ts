/** A slope is laid out like a stair of steps one millimetre high, so it turns, lands and opens the floor the same way. */
/** Where every step of a stair goes: flights along the legs of the walking line, landings or winders at the corners. */
import type { Loop, Mm, PathShape, Pt, Settings, Vec } from '../../contracts';
import { gap, piecesOf } from '../../core/edit/transform';

/** Treads along one leg. s runs from the corner where the leg begins, up the stair. from: how many risers come before. */
export interface Flight { readonly leg: number; readonly s0: Mm; readonly s1: Mm; readonly from: number; readonly n: number }
/** The turn after a flight: one landing, or winders with a loop for each. sides: its right and left edge, going up. */
export interface Turn { readonly from: number; readonly in: Mm; readonly out: Mm; readonly a: number; readonly b: number; readonly sides: readonly [right: readonly Pt[], left: readonly Pt[]]; readonly winders: readonly Winder[] }
/** ray: its front edge, from the inner corner outward. outer: its edge along the outside. */
export interface Winder { readonly loop: Loop; readonly level: number; readonly ray: readonly [Pt, Pt]; readonly outer: readonly Pt[] }
export interface Layout {
  /** A slope without steps: its rise per mm, or 0. */
  readonly slope: number;
  /** How high it is at the end of the drawn line, and whether it can end there. */
  readonly reached: Mm; readonly ends: boolean;
  readonly risers: number; readonly riser: Mm; readonly tread: Mm; readonly height: Mm; readonly half: Mm;
  readonly flights: readonly Flight[]; readonly turns: readonly Turn[];
  /** The middle of the walk: first riser, corners, last riser. z above the base. */
  readonly walk: readonly Pt[]; readonly z: readonly Mm[];
  /** The drawn line with its two ends where the stair really begins and ends. */
  readonly pts: readonly Pt[];
  /** Two flights lie over each other, or a corner is too sharp to turn on. */
  readonly tight: boolean;
  /** Space between two flights that lie beside each other. */
  readonly well: Mm;
  at(leg: number, s: Mm, t: Mm): Pt;
  way(leg: number): Vec;
  long(leg: number): Mm;
}

export const loopFrom = (pts: readonly Pt[]): Loop => piecesOf({ pts: pts.filter((p, i) => gap(p, pts[(i + 1) % pts.length]!) > 0.05) }, true);
const sum = (l: readonly number[]) => l.reduce((n, x) => n + x, 0);
export const goesDown = (set: Settings): boolean => (set.ends as readonly string[])[0] === 'top';

export function layout(shape: PathShape, set: Settings, story: Mm): Layout {
  const down = goesDown(set), h = (set.width as number) / 2, drawn = down ? [...shape.pts].reverse() : shape.pts;
  // The side is named along the drawn line, which can run down the stair.
  const off = set.ref === 'centre' ? 0 : (set.ref === 'left') === down ? h : -h;
  const legs = drawn.length - 1, ways = Array.from({ length: legs }, (_, k): Vec => { const a = drawn[k]!, b = drawn[k + 1]!, L = gap(a, b) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; });
  /** How far point k moves for one mm to the left, with a mitre at a corner. */
  const mitre = (k: number): Vec => {
    const u = ways[Math.max(0, k - 1)]!, v = ways[Math.min(legs - 1, k)]!, d = Math.max(0.1, 1 + u[0] * v[0] + u[1] * v[1]);
    return [-(u[1] + v[1]) / d, (u[0] + v[0]) / d];
  };
  const side = (k: number, t: Mm): Pt => { const m = mitre(k); return [drawn[k]![0] + m[0] * (off + t), drawn[k]![1] + m[1] * (off + t)]; };
  const mid = drawn.map((_, k) => side(k, 0)), long = ways.map((_, k) => gap(mid[k]!, mid[k + 1]!));
  const at = (k: number, s: Mm, t: Mm): Pt => { const [x, y] = ways[k]!, o = mid[k]!; return [o[0] + x * s - y * t, o[1] + y * s + x * t]; };
  /** Turn at corner k, positive to the left. */
  const bend = (k: number) => { const u = ways[k - 1]!, v = ways[k]!; return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); };
  const slope = set.surface === 'slope', own = set.turns as { readonly [corner: string]: string } | null;
  /** Winders at corner k: they need a real turn, so a place clicked on a straight line is always a landing. */
  const wind = (k: number) => { const c = down ? legs - k : k; return !slope && k > 0 && k < legs && (own?.[c] ?? set.turn) === 'winders' && Math.abs(Math.abs(bend(k)) - Math.PI / 2) < 0.53; };
  /** What a corner takes of the leg on each side of it. */
  const zone = (k: number) => k < 1 || k >= legs ? 0 : h * Math.min(3, wind(k) ? Math.tan(Math.abs(bend(k)) / 2) : Math.max(1, Math.tan(Math.abs(bend(k)) / 2)));
  const tread = set.tread as number, free = long.map((L, k) => L - zone(k) - zone(k + 1));
  // A short leg between two corners has no steps: both corners become one turn.
  const runs = ways.map((_, k) => k).filter(k => k === 0 || k === legs - 1 || free[k]! >= (slope ? 2 * h : 2 * tread));
  const each = set.winders as number, turning = runs.slice(1).map((leg, i) => { for (let c = runs[i]! + 1; c <= leg; c++) if (!wind(c)) return false; return true; }), levels = runs.slice(1).map((leg, i) => turning[i] ? (leg - runs[i]!) * each : slope ? 0 : 1);

  /** A U: two flights side by side. Both end on the same line of the landing, so the drawn end says nothing about the steps. */
  const isU = (i: number) => runs[i + 1]! - runs[i]! === 2 && Math.abs(Math.abs(bend(runs[i]! + 1) + bend(runs[i]! + 2)) - Math.PI) < 0.02;

  const room = runs.map(k => Math.max(1, free[k]!)), lastRoom = room.at(-1)!;
  const given = (set.height as number) || story, least = runs.length + sum(levels) + 1, lock = set.lockRisers as number, rMin = set.riserMin as number, rMax = set.riserMax as number;
  const usual = Math.max(least, lock || Math.max(Math.round(given / (set.riser as number)), Math.ceil(given / rMax - 1e-6)));
  const found = slope || set.fit !== 'between limits' ? null : fitted(given, sum(levels), room, lock ? [usual, usual] : [Math.max(least, Math.ceil(given / rMax - 1e-6)), Math.max(usual, Math.floor(given / rMin + 1e-6))], set, turning[0] ? 0 : 1);
  const line = slope ? sloped(given, room, set) : null, height = line?.height ?? given;
  const risers = line ? height : found?.risers ?? usual, R = height / risers;
  const all = risers - 1 - sum(levels), n = line?.n ?? found?.n ?? share(all, runs.map((k, i) => !turning[i - 1] && set.fit !== 'fit to length' && set.share !== 'as drawn' && i && i === runs.length - 1 && isU(i - 1) ? Infinity : free[k]!), tread, set, turning[0] ? 0 : 1);
  const T = line?.T ?? found?.T ?? (set.fit === 'fit to length' ? Math.max(100, Math.min(600, ...runs.map((k, i) => free[k]! / n[i]!))) : tread);

  const flights: Flight[] = [], turns: Turn[] = [];
  let from = 0, start = 0;
  runs.forEach((leg, i) => {
    const last = i === runs.length - 1, room = long[leg]! - zone(leg + 1), wants = !!turning[i];
    // Without a landing the flight stands against its turn, so the first step moves instead of one tread getting longer.
    const s0 = i ? start : last ? 0 : wants ? room - n[i]! * T : Math.min(0, room - n[i]! * T), s1 = !last && wants ? room : s0 + n[i]! * T;
    flights.push({ leg, s0, s1, from, n: n[i]! });
    from += n[i]!;
    if (last) return;
    const a = leg + 1, b = runs[i + 1]!, around = isU(i), left = bend(a) > 0;
    // In a U both flights end on the same line.
    start = around && !wants ? long[leg]! - s1 : zone(b);
    const edge = (t: Mm): Pt[] => [at(leg, s1, t), ...(around && !wants && t > 0 === left ? [] : Array.from({ length: b - a + 1 }, (_, c) => side(a + c, t))), at(b, start, t)];
    const winders: Winder[] = [];
    if (wants) for (let c = a; c <= b; c++) {
      const inner = side(c, bend(c) > 0 ? h : -h), out = bend(c) > 0 ? -h : h, corner = side(c, out), p = at(c - 1, long[c - 1]! - zone(c), out), q = at(c, zone(c), out);
      const ray = (f: number): Pt => {
        const r = Math.atan2(p[1] - inner[1], p[0] - inner[0]) + bend(c) * f, [x, y] = [Math.cos(r), Math.sin(r)], [e, g] = f <= 0.5 ? [p, corner] : [corner, q];
        const dx = g[0] - e[0], dy = g[1] - e[1], m = ((e[0] - inner[0]) * dy - (e[1] - inner[1]) * dx) / (x * dy - y * dx);
        return [inner[0] + x * m, inner[1] + y * m];
      };
      for (let j = 0; j < each; j++) {
        const f0 = j / each, f1 = (j + 1) / each, p0 = j ? ray(f0) : p, p1 = j + 1 < each ? ray(f1) : q;
        const outer = [p0, ...(f0 < 0.5 - 1e-6 && f1 > 0.5 + 1e-6 ? [corner] : []), p1], over = j + 1 === each && c < b;
        // The last one before the next corner also covers the space between them.
        if (over) outer.push(at(c, long[c]! - zone(c + 1), out));
        const pts = [inner, ...outer, ...(over ? [at(c, long[c]! - zone(c + 1), -out)] : [])];
        winders.push({ loop: loopFrom(bend(c) > 0 ? pts : [...pts].reverse()), level: from + winders.length + 1, ray: [inner, p0], outer });
      }
    }
    // The landing of a slope lies level with its ends, not one step higher.
    turns.push({ from: slope ? from - 1 : from, in: s1, out: start, a, b, sides: [edge(-h), edge(h)], winders });
    from += levels[i]!;
  });
  const first = flights[0]!, end = flights.at(-1)!, walk = [at(0, first.s0, 0), ...mid.slice(1, -1), at(end.leg, end.s1, 0)];
  const pts = [at(0, first.s0, -off), ...drawn.slice(1, -1), at(end.leg, end.s1, -off)];
  /** Where the end of one flight lies in another one. */
  const inside = (f: Flight, p: Pt) => { const o = at(f.leg, 0, 0), [x, y] = ways[f.leg]!, s = (p[0] - o[0]) * x + (p[1] - o[1]) * y, t = (p[1] - o[1]) * x - (p[0] - o[0]) * y; return s > f.s0 - 0.5 && s < f.s1 + 0.5 && Math.abs(t) < h - 0.5; };
  const meets = flights.some((f, i) => flights.some((e, j) => i !== j && [e.s0 + (i < j ? 1 : 0), (e.s0 + e.s1) / 2, e.s1 - (i > j ? 1 : 0)].some(s => [-h + 1, 0, h - 1].some(t => inside(f, at(e.leg, s, t))))));
  const between = turns.filter(t => t.b === t.a + 1).map(t => long[t.a]! - 2 * h);
  const top = flights.at(-1)!;
  return {
    slope: slope ? 1 / T : 0, reached: R * (top.from + (slope ? 0 : 1) + Math.min(top.n, slope ? lastRoom / T : Math.floor(lastRoom / T + 0.01))), ends: !!found || lastRoom >= top.n * T - 0.5,
    risers, riser: R, tread: T, height, half: h, flights, turns, walk, pts: down ? pts.reverse() : pts, at, way: k => ways[k]!, long: k => long[k]!, well: between[0] ?? 0,
    z: walk.map((_, k) => { const i = turns.findIndex(x => k >= x.a && k <= x.b), t = turns[i], wants = turning[i]; return !k ? 0 : !t ? height : R * (t.from + (wants ? Math.round(each * (k - t.a + 0.5)) : 1)); }),
    tight: meets || ways.some((_, k) => k > 0 && Math.abs(bend(k)) > 2.4),
  };
}

/** Steps that end exactly where the line ends, with riser and going inside their limits and as near as possible to what is preferred. Null: the line is too short or too long for that. */
function fitted(height: Mm, turned: number, room: readonly Mm[], [r0, r1]: readonly [number, number], set: Settings, top: 0 | 1): { readonly risers: number; readonly T: Mm; readonly n: readonly number[] } | null {
  const before = room.slice(0, -1), end = room.at(-1)!, tMin = set.treadMin as number, tMax = set.treadMax as number, first = set.firstFlight as number;
  let best: { risers: number; T: Mm; n: number[] } | null = null, least = Infinity;
  for (let risers = r0; risers <= r1; risers++) for (let last = Math.max(1, Math.ceil(end / tMax - 0.01)); last <= end / tMin + 0.01; last++) {
    const T = end / last, n: number[] = [];
    let rest = risers - 1 - turned - last, unused = 0;
    for (const [i, x] of before.entries()) {
      const most = i || !first ? Math.floor(x / T + 0.01) : Math.min(first - top, Math.floor(x / T + 0.01)), m = Math.min(most, rest - (before.length - 1 - i));
      n.push(m); rest -= m; unused += most - m;
    }
    const cost = Math.abs(height / risers - (set.riser as number)) / 10 + Math.abs(T - (set.tread as number)) / 20 + unused;
    // Drawn corner by corner, a landing stays where it was clicked, so its flight is full.
    if (!rest && !(unused && set.share === 'as drawn') && n.every(m => m > 0) && cost < least - 1e-9) { least = cost; best = { risers, T, n: [...n, last] }; }
  }
  return best;
}
/** Two of slope, length and height are given; the third follows. Each flight fills its leg, the last one takes the rest. */
function sloped(given: Mm, room: readonly Mm[], set: Settings): { readonly height: Mm; readonly T: Mm; readonly n: readonly number[] } {
  const typed = set.run as number, before = sum(room.slice(0, -1)), long = typed ? Math.max(before + 1, typed) : before + room.at(-1)!, p = Math.max(0.1, set.slope as number) / 100;
  const height = set.follows === 'height' ? Math.max(1, Math.round(long * p * 10) / 10) : given, T = set.follows === 'slope' ? long / height : 1 / p;
  let rest = height;
  return { height, T, n: room.map((x, i) => { const m = i === room.length - 1 ? rest : Math.max(0.01, Math.min(x / T, rest - 0.01 * (room.length - 1 - i))); rest -= m; return m; }) };
}
/** Treads per flight: as equal as the drawn legs allow. What fits nowhere goes to the last flight, which has no end yet. */
function share(all: number, free: readonly Mm[], tread: Mm, set: Settings, top: 0 | 1): number[] {
  const F = free.length, equal = (m: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(m / k) + (i < m % k ? 1 : 0));
  if (F === 1) return [all];
  const first = set.firstFlight as number;
  if (!first && set.fit === 'fit to length') {
    const total = sum(free.map(x => Math.max(1, x))), n = free.map(x => Math.max(1, Math.round(all * Math.max(1, x) / total)));
    for (let d = all - sum(n); d; d -= Math.sign(d)) { const k = d > 0 ? n.indexOf(Math.min(...n)) : n.indexOf(Math.max(...n)); n[k]! += Math.sign(d); }
    return n;
  }
  const most = free.map(x => Math.max(1, Math.floor(x / tread + 0.01))), own = Math.max(1, Math.min(all - F + 1, first - top));
  if (first) most[0] = own;
  const n = (set.share === 'as drawn' ? most.map((x, k) => (k < F - 1 ? x : 1)) : first ? [own, ...equal(all - own, F - 1)] : equal(all, F)).map((x, k) => Math.min(x, most[k]!));
  // A line longer than the steps need: the last flights get shorter, never empty.
  for (let over = sum(n) - all, k = F - 1; over > 0 && k >= 0; k--) { const d = Math.min(over, n[k]! - 1); n[k]! -= d; over -= d; }
  for (let rest = all - sum(n); rest > 0; rest--) { const k = n.findIndex((x, i) => x < most[i]!); n[k < 0 ? F - 1 : k]!++; }
  return n;
}
