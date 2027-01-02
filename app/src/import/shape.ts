/** From what a file holds to our own object: unit, which way is up, where its back is, fewer faces, and its symbol in plan. No screen, no three. */
import type { Pt } from '../contracts';
import { computeHidden } from '../core/hidden';
import { pack } from '../core/body';
import type { Mesh, Solid } from '../contracts';

export interface RawPart { readonly name: string; readonly colour: string; readonly glass?: boolean; /** x, y, z in the unit and axes of the file. */ readonly at: number[]; readonly faces: number[] }
/** What a reader gives. lines: a flat drawing, such as a CAD block. */
export interface Raw {
  readonly parts: readonly RawPart[];
  readonly lines?: readonly (readonly Pt[])[];
  /** mm per unit, when the file says it. */
  readonly unit?: number;
  readonly up?: 'y' | 'z';
  readonly notes: readonly string[];
}
export const UNITS = [['mm', 1], ['cm', 10], ['m', 1000], ['inch', 25.4], ['foot', 304.8]] as const;
export const DETAIL = { light: 2000, medium: 6000, full: 60000 } as const;
export interface How {
  readonly unit: number;
  readonly up: 'y' | 'z';
  /** Quarter turns, to bring its back to the back. */
  readonly turn: number;
  readonly detail: keyof typeof DETAIL;
  /** Only for a flat drawing: a simple box of this height. */
  readonly high: number;
}
/** As a project keeps it, but with the number of its part where the material goes. */
export interface Made {
  readonly size: readonly [number, number, number];
  readonly bodies: readonly { readonly part: number; readonly at: string; readonly faces: string; readonly sheet?: true }[];
  readonly white: readonly (readonly number[])[];
  readonly outline: readonly (readonly number[])[];
  readonly lines: readonly (readonly number[])[];
  /** Triangles in the file, and kept. */
  readonly had: number;
  readonly kept: number;
}

type Box3 = [number, number, number, number, number, number];
function boxOf(raw: Raw): Box3 {
  const b: Box3 = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of raw.parts) for (let i = 0; i < p.at.length; i++) { const k = i % 3, v = p.at[i]!; if (v < b[k]!) b[k] = v; if (v > b[k + 3]!) b[k + 3] = v; }
  if (!raw.parts.length) for (const l of raw.lines ?? []) for (const [x, y] of l) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[2] = b[5] = 0; }
  return b;
}
const trianglesOf = (raw: Raw) => raw.parts.reduce((n, p) => n + p.faces.length / 3, 0);

/** The best guess. Everything in it can be changed in the window. */
export function guess(raw: Raw): How {
  const b = boxOf(raw), long = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
  // Most things in a building are between 30 cm and 4 m: the unit that comes nearest to 1.2 m.
  const unit = raw.unit ?? UNITS.slice(0, 3).map(([, k]) => k).reduce((a, k) => Math.abs(Math.log(long * k / 1200)) < Math.abs(Math.log(long * a / 1200)) ? k : a);
  // Without a word about it: what stands on 0 in z and reaches below 0 in y was drawn with z up.
  const near = long * 0.01, up = raw.up ?? (Math.abs(b[2]) < near && b[1] < -near ? 'z' : 'y'), n = trianglesOf(raw);
  const how: How = { unit, up, turn: 0, detail: n <= DETAIL.medium ? 'full' : 'medium', high: raw.parts.length ? 0 : 750 };
  return raw.parts.length ? { ...how, turn: backOf(raw, how) } : how;
}

/** x across, y from the back to the front, z up. */
function stand({ unit, up, turn }: How) {
  const q = ((turn % 4) + 4) % 4;
  return (x: number, y: number, z: number): [number, number, number] => {
    const a = x * unit, b = (up === 'y' ? z : -y) * unit, c = (up === 'y' ? y : z) * unit;
    return q === 0 ? [a, b, c] : q === 1 ? [-b, a, c] : q === 2 ? [-a, -b, c] : [b, -a, c];
  };
}
/** Chairs, sofas and beds are high at the back: when what is high lies along one side, that side is the back. */
function backOf(raw: Raw, how: How): number {
  const to = stand(how), pts = raw.parts.flatMap((p) => { const out: [number, number, number][] = []; for (let i = 0; i < p.at.length; i += 3) out.push(to(p.at[i]!, p.at[i + 1]!, p.at[i + 2]!)); return out; });
  const range = (list: typeof pts, k: 0 | 1 | 2) => list.reduce(([a, b], p) => [Math.min(a, p[k]), Math.max(b, p[k])], [Infinity, -Infinity]) as [number, number];
  const z = range(pts, 2), top = pts.filter((p) => p[2] > z[0] + (z[1] - z[0]) * 0.75);
  let best = { share: 0.45, turn: 0 };
  for (const k of [1, 0] as const) {
    const all = range(pts, k), high = range(top, k), long = all[1] - all[0] || 1, share = (high[1] - high[0]) / long;
    if (share >= best.share) continue;
    // turn 1 puts the left side at the back, 2 the front, 3 the right.
    if (high[0] - all[0] < long * 0.1) best = { share, turn: k ? 0 : 1 };
    else if (all[1] - high[1] < long * 0.1) best = { share, turn: k ? 2 : 3 };
  }
  return best.turn;
}

interface Part { at: number[]; faces: number[] }
/** Points nearer than a cell become one, their middle. Triangles that fold up or come twice go. */
function melt(parts: readonly Part[], cell: number): Part[] {
  return parts.map(({ at, faces }) => {
    const cells = new Map<string, number>(), to: number[] = [], sum: number[] = [], n: number[] = [];
    for (let i = 0; i < at.length; i += 3) {
      const key = `${Math.round(at[i]! / cell)},${Math.round(at[i + 1]! / cell)},${Math.round(at[i + 2]! / cell)}`;
      let k = cells.get(key);
      if (k === undefined) { cells.set(key, k = n.length); n.push(0); sum.push(0, 0, 0); }
      to.push(k); n[k]!++;
      for (let d = 0; d < 3; d++) sum[k * 3 + d]! += at[i + d]!;
    }
    const seen = new Set<string>(), out: number[] = [];
    for (let i = 0; i < faces.length; i += 3) {
      const a = to[faces[i]!]!, b = to[faces[i + 1]!]!, c = to[faces[i + 2]!]!;
      if (a === b || b === c || c === a) continue;
      const low = Math.min(a, b, c), key = a === low ? `${a},${b},${c}` : b === low ? `${b},${c},${a}` : `${c},${a},${b}`;
      if (!seen.has(key)) { seen.add(key); out.push(a, b, c); }
    }
    return { at: sum.map((v, i) => v / n[Math.floor(i / 3)]!), faces: out };
  });
}
const count = (parts: readonly Part[]) => parts.reduce((n, p) => n + p.faces.length / 3, 0);
function areaOf(parts: readonly Part[]): number {
  let sum = 0;
  for (const { at, faces } of parts) for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [faces[i]! * 3, faces[i + 1]! * 3, faces[i + 2]! * 3] as [number, number, number];
    const ux = at[b]! - at[a]!, uy = at[b + 1]! - at[a + 1]!, uz = at[b + 2]! - at[a + 2]!, vx = at[c]! - at[a]!, vy = at[c + 1]! - at[a + 1]!, vz = at[c + 2]! - at[a + 2]!;
    sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return sum;
}
/** Closed and the right way out, closed and inside out, or open. */
function skin({ at, faces }: Part): 'closed' | 'inside-out' | 'open' {
  const half = new Set<string>();
  let volume = 0;
  for (let i = 0; i < faces.length; i += 3) {
    const t = [faces[i]!, faces[i + 1]!, faces[i + 2]!] as const;
    for (let k = 0; k < 3; k++) { const key = `${t[k]},${t[(k + 1) % 3]}`; if (half.has(key)) return 'open'; half.add(key); }
    const [a, b, c] = t.map((p) => p * 3) as [number, number, number];
    volume += at[a]! * (at[b + 1]! * at[c + 2]! - at[b + 2]! * at[c + 1]!) + at[a + 1]! * (at[b + 2]! * at[c]! - at[b]! * at[c + 2]!) + at[a + 2]! * (at[b]! * at[c + 1]! - at[b + 1]! * at[c]!);
  }
  for (const key of half) { const [a, b] = key.split(','); if (!half.has(`${b},${a}`)) return 'open'; }
  return volume < 0 ? 'inside-out' : 'closed';
}

// ───────────── the symbol in plan

/** A raster as large as the thing, with a cell of nothing around it. */
const GRID = 240;
function raster(w: number, d: number) {
  const cell = Math.max(w, d) / GRID, nx = Math.ceil(w / cell) + 3, ny = Math.ceil(d / cell) + 3;
  return { cell, nx, ny, on: new Uint8Array(nx * ny), x: (v: number) => v / cell + 1, back: (i: number) => (i - 1) * cell };
}
type Raster = ReturnType<typeof raster>;
function fillTriangle(r: Raster, p: readonly Pt[]) {
  const [a, b, c] = p.map(([x, y]): Pt => [r.x(x), r.x(y)]) as readonly Pt[] as [Pt, Pt, Pt], turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (!turn) return;
  const side = (p: Pt, q: Pt, x: number, y: number) => ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) * Math.sign(turn) >= -0.25;
  for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
    if (side(a, b, x + 0.5, y + 0.5) && side(b, c, x + 0.5, y + 0.5) && side(c, a, x + 0.5, y + 0.5)) r.on[y * r.nx + x] = 1;
  }
}
/** Draws the lines, lets the outside run in from the edge, and keeps what it can't reach. */
function fillLines(r: Raster, lines: readonly (readonly Pt[])[]) {
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1]!, [bx, by] = l[i]!, n = Math.ceil(Math.hypot(bx - ax, by - ay) / r.cell * 2) || 1;
    for (let k = 0; k <= n; k++) r.on[Math.floor(r.x(ay + (by - ay) * k / n)) * r.nx + Math.floor(r.x(ax + (bx - ax) * k / n))] = 1;
  }
  const out = new Uint8Array(r.on.length), todo = [0];
  out[0] = 1;
  while (todo.length) {
    const at = todo.pop()!, x = at % r.nx;
    for (const next of [x ? at - 1 : -1, x < r.nx - 1 ? at + 1 : -1, at - r.nx, at + r.nx]) if (next >= 0 && next < out.length && !out[next] && !r.on[next]) { out[next] = 1; todo.push(next); }
  }
  for (let i = 0; i < out.length; i++) r.on[i] = out[i] ? 0 : 1;
}
/** Around every filled part, with few points. */
function around(r: Raster): number[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < r.nx && y < r.ny && r.on[y * r.nx + x] === 1, next = new Map<number, number[]>(), key = (x: number, y: number) => y * (r.nx + 1) + x;
  const side = (x0: number, y0: number, x1: number, y1: number) => { const k = key(x0, y0), l = next.get(k); if (l) l.push(key(x1, y1)); else next.set(k, [key(x1, y1)]); };
  for (let y = 0; y < r.ny; y++) for (let x = 0; x < r.nx; x++) {
    if (!at(x, y)) continue;
    if (!at(x, y - 1)) side(x, y, x + 1, y);
    if (!at(x + 1, y)) side(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) side(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) side(x, y + 1, x, y);
  }
  const loops: number[][] = [];
  for (const start of [...next.keys()]) while (next.get(start)?.length) {
    const loop: Pt[] = [];
    for (let k = start; ;) {
      loop.push([r.back(k % (r.nx + 1)), r.back(Math.floor(k / (r.nx + 1)))]);
      const to = next.get(k)!.pop()!;
      if (!next.get(k)!.length) next.delete(k);
      k = to;
      if (k === start) break;
    }
    // Holes run the other way round and stay see-through only when they are worth it.
    const area = loop.reduce((n, p, i) => { const q = loop[(i + 1) % loop.length]!; return n + p[0] * q[1] - p[1] * q[0]; }, 0) / 2;
    if (area > r.cell ** 2 * 12) loops.push(fewer([...loop, loop[0]!], r.cell * 1.1).slice(0, -1).flat());
  }
  return loops;
}
/** Leaves out points that lie within tol of the line between their neighbours. */
function fewer(l: readonly Pt[], tol: number): Pt[] {
  if (l.length < 3) return [...l];
  const closed = Math.hypot(l[0]![0] - l.at(-1)![0], l[0]![1] - l.at(-1)![1]) < 1e-6;
  let far = -1, most = closed ? 0 : tol;
  const [a, b] = [l[0]!, l.at(-1)!], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 1; i < l.length - 1; i++) {
    const p = l[i]!, off = long < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / long;
    if (off > most) { most = off; far = i; }
  }
  return far < 0 ? [a, b] : [...fewer(l.slice(0, far + 1), tol).slice(0, -1), ...fewer(l.slice(far), tol)];
}
/** Single strokes that touch become long lines, so the symbol stays light. */
function chain(strokes: readonly (readonly [Pt, Pt])[]): number[][] {
  const key = (p: Pt) => `${Math.round(p[0])},${Math.round(p[1])}`, at = new Map<string, number[]>(), used = new Uint8Array(strokes.length);
  strokes.forEach((s, i) => s.forEach((p) => { const l = at.get(key(p)); if (l) l.push(i); else at.set(key(p), [i]); }));
  const on = (p: Pt): Pt | null => { const i = at.get(key(p))!.find((n) => !used[n]); if (i === undefined) return null; used[i] = 1; const [a, b] = strokes[i]!; return key(a) === key(p) ? b : a; };
  return strokes.flatMap(([a, b], i) => {
    if (used[i]) return [];
    used[i] = 1;
    const line: Pt[] = [a, b];
    for (let p = on(b); p; p = on(p)) line.push(p);
    for (let p = on(a); p; p = on(p)) line.unshift(p);
    return [fewer(line, 2).flat().map(Math.round)];
  });
}
const lengthOf = (l: readonly number[]) => { let n = 0; for (let i = 2; i < l.length; i += 2) n += Math.hypot(l[i]! - l[i - 2]!, l[i + 1]! - l[i - 1]!); return n; };
/** So many lines are still a symbol. Longer ones first. */
const MOST = 250;

/** Looks straight down on it. */
function fromAbove(parts: readonly Part[], open: readonly boolean[], w: number, d: number): Pick<Made, 'white' | 'outline' | 'lines'> {
  const r = raster(w, d);
  for (const { at, faces } of parts) for (let i = 0; i < faces.length; i += 3) fillTriangle(r, [0, 1, 2].map((k): Pt => [at[faces[i + k]! * 3]!, at[faces[i + k]! * 3 + 1]!]));
  // x is across and y to the front, which is a mirror image: seen with the two exchanged it is right again.
  const solids = parts.map((p, i): Solid & Mesh => {
    const faces: number[][] = [], at = [...p.at];
    for (let k = 0; k < at.length; k += 3) [at[k], at[k + 1]] = [at[k + 1]!, at[k]!];
    for (let k = 0; k < p.faces.length; k += 3) {
      const [a, b, c] = [p.faces[k]!, p.faces[k + 1]!, p.faces[k + 2]!] as const, x = (i: number) => at[i * 3]!, y = (i: number) => at[i * 3 + 1]!;
      // Of something open every face is seen from above, whichever way it was drawn.
      faces.push(open[i] && (x(b) - x(a)) * (y(c) - y(a)) < (y(b) - y(a)) * (x(c) - x(a)) ? [c, b, a] : [a, b, c]);
    }
    return { solid: 'mesh', mat: '', at, faces, built: true, smooth: true };
  });
  const drawn = computeHidden([{ id: 'it', solids }], { mode: 'iso', orbit: { around: 270, up: 90 }, centre: [0, 0], centreZ: 0, scale: 1, size: [1e6, 1e6] });
  const strokes = (outer: boolean) => chain(drawn.lines.filter((l) => (l.kind === 'silhouette') === outer).map((l) => [[l.a[1], l.a[0]], [l.b[1], l.b[0]]] as const)).filter((l) => lengthOf(l) > Math.max(w, d) / 100);
  return { white: around(r), outline: strokes(true), lines: strokes(false).sort((a, b) => lengthOf(b) - lengthOf(a)).slice(0, MOST) };
}
function fromLines(lines: readonly (readonly Pt[])[], w: number, d: number): Pick<Made, 'white' | 'outline' | 'lines'> {
  const r = raster(w, d);
  fillLines(r, lines);
  return { white: around(r), outline: lines.map((l) => l.flat().map((v) => Math.round(v * 10) / 10)), lines: [] };
}

const BOX = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
/** plan: another drawing for its symbol, fitted to its size. */
export function make(raw: Raw, how: How, plan?: { readonly raw: Raw; readonly turn: number }): Made {
  const to = stand(how), low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity];
  const reach = (p: readonly number[]) => p.forEach((v, k) => { low[k] = Math.min(low[k]!, v); top[k] = Math.max(top[k]!, v); });
  const flat = !raw.parts.length, lines = (raw.lines ?? []).map((l) => l.map(([x, y]) => stand({ ...how, up: 'z' })(x, y, 0)));
  let parts: Part[] = raw.parts.map((p) => {
    const at: number[] = [];
    for (let i = 0; i < p.at.length; i += 3) { const q = to(p.at[i]!, p.at[i + 1]!, p.at[i + 2]!); reach(q); at.push(...q); }
    return { at, faces: p.faces };
  });
  if (flat) lines.forEach((l) => l.forEach(reach));
  const [w, d] = [top[0]! - low[0]!, top[1]! - low[1]!], had = count(parts);
  for (const p of parts) for (let i = 0; i < p.at.length; i++) p.at[i]! -= low[i % 3]!;
  const drawn = lines.map((l) => l.map(([x, y]): Pt => [x! - low[0]!, y! - low[1]!]));
  if (flat && how.high > 0) parts = [{ at: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, how.high, w, 0, how.high, w, d, how.high, 0, d, how.high], faces: BOX }];
  // Points on the same place become one; that alone finds out whether a body is closed.
  parts = melt(parts, 0.1);
  const skins = parts.map(skin);
  const most = DETAIL[how.detail];
  for (let cell = Math.sqrt(areaOf(parts) / most); count(parts) > most; cell *= 1.3) { const less = melt(parts, cell); if (count(less) <= most || cell > Math.max(w, d) / 8) { parts = less; break; } }
  // Across, deep and up are a mirror image of the axes in the file, so a body that is right counts as inside out here.
  parts = parts.map((p, i) => (skins[i] === 'closed' ? { at: p.at, faces: p.faces.map((_, k) => p.faces[k - k % 3 + 2 - k % 3]!) } : p));
  const bodies = parts.flatMap((p, part) => (p.faces.length ? [{ part, at: pack(p.at.map((v) => Math.round(v * 10))), faces: pack(p.faces), ...(skins[part] === 'open' && { sheet: true as const }) }] : []));
  const size = [Math.round(w), Math.round(d), Math.round(flat ? how.high : top[2]! - low[2]!)] as const;
  let symbol = flat ? fromLines(drawn, w, d) : fromAbove(parts, skins.map((s) => s === 'open'), w, d);
  if (plan) {
    const own = make(plan.raw, { ...guess(plan.raw), turn: plan.turn, high: 0 }), fit = (l: readonly number[]) => l.map((v, i) => Math.round(v * (i % 2 ? d / own.size[1] : w / own.size[0])));
    symbol = { white: own.white.map(fit), outline: own.outline.map(fit), lines: [] };
  }
  return { size, bodies, ...symbol, had, kept: count(parts) };
}
