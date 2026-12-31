/** Plus and minus for any number of areas with straight sides, in one pass. For two areas with curves: combine.ts. */
import type { Piece, Pt, Region } from '../../contracts';

/** Corners lie on a grid this fine, in mm. */
const GRID = 0.1;
interface Side { readonly a: number; readonly b: number; readonly by: Int16Array }

/**
 * Rings run left around their area and right around a hole. keep says from how often each group covers a place whether it belongs to the result.
 * Outer rings come back running left, each with its holes after it.
 */
export function areas(groups: readonly (readonly (readonly Pt[])[])[], keep: (n: readonly number[]) => boolean): Region[] {
  const X: number[] = [], Y: number[] = [], known = new Map<number, number>(), many = groups.length;
  const node = (x: number, y: number) => {
    const i = Math.round(x / GRID), j = Math.round(y / GRID), key = i * 67108864 + j;
    let n = known.get(key);
    if (n === undefined) { known.set(key, n = X.length); X.push(i); Y.push(j); }
    return n;
  };
  let sides: { a: number; b: number; of: number }[] = [];
  groups.forEach((rings, of) => { for (const r of rings) { let a = node(...r[r.length - 1]!); for (const p of r) { const b = node(...p); if (a !== b) sides.push({ a, b, of }); a = b; } } });
  if (!sides.length) return [];

  // Rounding the crossings can make a new one, so the sides are cut twice.
  for (let round = 0; round < 2; round++) {
    const cuts: [number, number][][] = sides.map(() => []);
    // Swept from left to right: only sides above each other are compared.
    const lo = sides.map(s => Math.min(X[s.a]!, X[s.b]!)), hi = sides.map(s => Math.max(X[s.a]!, X[s.b]!)), under = sides.map(s => Math.min(Y[s.a]!, Y[s.b]!)), over = sides.map(s => Math.max(Y[s.a]!, Y[s.b]!));
    const order = sides.map((_, i) => i).sort((i, j) => lo[i]! - lo[j]!);
    let live: number[] = [], any = false;
    const put = (i: number, n: number, t: number) => { const s = sides[i]!; if (n !== s.a && n !== s.b) { cuts[i]!.push([t, n]); any = true; } };
    for (const i of order) {
      const s = sides[i]!, ax = X[s.a]!, ay = Y[s.a]!, dx = X[s.b]! - ax, dy = Y[s.b]! - ay, l2 = dx * dx + dy * dy;
      let k = 0;
      for (const j of live) {
        if (hi[j]! < lo[i]! - 1) continue;
        live[k++] = j;
        if (under[j]! > over[i]! + 1 || over[j]! < under[i]! - 1) continue;
        const o = sides[j]!, bx = X[o.a]!, by = Y[o.a]!, ex = X[o.b]! - bx, ey = Y[o.b]! - by, e2 = ex * ex + ey * ey;
        if ((s.a === o.a && s.b === o.b) || (s.a === o.b && s.b === o.a)) continue;
        for (const n of [o.a, o.b]) { const px = X[n]! - ax, py = Y[n]! - ay, t = (px * dx + py * dy) / l2, c = px * dy - py * dx; if (t > 0 && t < 1 && c * c <= l2 * 0.5) put(i, n, t); }
        for (const n of [s.a, s.b]) { const px = X[n]! - bx, py = Y[n]! - by, t = (px * ex + py * ey) / e2, c = px * ey - py * ex; if (t > 0 && t < 1 && c * c <= e2 * 0.5) put(j, n, t); }
        const d = dx * ey - dy * ex;
        if (!d) continue;
        const t = ((bx - ax) * ey - (by - ay) * ex) / d, u = ((bx - ax) * dy - (by - ay) * dx) / d;
        if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
        const n = node((ax + dx * t) * GRID, (ay + dy * t) * GRID);
        put(i, n, t); put(j, n, u);
      }
      live.length = k;
      live.push(i);
    }
    if (!any) break;
    sides = sides.flatMap((s, i) => {
      const c = cuts[i]!;
      if (!c.length) return [s];
      const out: typeof sides = [];
      let a = s.a;
      for (const [, n] of [...c.sort((p, q) => p[0] - q[0]), [1, s.b] as const]) if (n !== a) { out.push({ a, b: n, of: s.of }); a = n; }
      return out;
    });
  }

  // Sides on top of each other become one, with what each group has there.
  const one = new Map<number, Side>();
  for (const { a, b, of } of sides) {
    const p = Math.min(a, b), q = Math.max(a, b), key = p * 4194304 + q;
    let s = one.get(key);
    if (!s) one.set(key, s = { a: p, b: q, by: new Int16Array(many) });
    s.by[of]! += a === p ? 1 : -1;
  }
  const all = [...one.values()].filter(s => s.by.some(n => n !== 0));

  // How often each group covers the two sides of a side: counted along a line from its middle to the edge.
  const next = new Map<number, number[]>();
  for (const flat of [false, true]) {
    const [U, V] = flat ? [Y, X] : [X, Y], turn = flat ? -1 : 1;
    const span = all.filter(s => V[s.a] !== V[s.b]);
    if (!span.length) continue;
    let v0 = Infinity, v1 = -Infinity;
    for (const s of span) { v0 = Math.min(v0, V[s.a]!, V[s.b]!); v1 = Math.max(v1, V[s.a]!, V[s.b]!); }
    const step = Math.max(1, (v1 - v0) / Math.min(4096, span.length)), rows: Side[][] = [];
    for (const s of span) for (let r = Math.floor((Math.min(V[s.a]!, V[s.b]!) - v0) / step), e = Math.floor((Math.max(V[s.a]!, V[s.b]!) - v0) / step); r <= e; r++) (rows[r] ??= []).push(s);
    for (const s of all) {
      const du = Math.abs(U[s.b]! - U[s.a]!), dv = Math.abs(V[s.b]! - V[s.a]!);
      if (flat ? dv <= du : dv < du) continue;
      const u = (U[s.a]! + U[s.b]!) / 2, v = (V[s.a]! + V[s.b]!) / 2, n: number[] = new Array(many).fill(0);
      for (const o of rows[Math.floor((v - v0) / step)]!) {
        const va = V[o.a]!, vb = V[o.b]!;
        if (o === s || (va <= v) === (vb <= v) || U[o.a]! + (U[o.b]! - U[o.a]!) * (v - va) / (vb - va) <= u) continue;
        const w = va < vb ? turn : -turn;
        for (let g = 0; g < many; g++) n[g]! += w * o.by[g]!;
      }
      const w = V[s.a]! < V[s.b]! ? turn : -turn, far = keep(n);
      for (let g = 0; g < many; g++) n[g]! += w * s.by[g]!;
      const near = keep(n);
      if (far === near) continue;
      // The result lies on the left.
      const [from, to] = (w > 0) === near ? [s.a, s.b] : [s.b, s.a], l = next.get(from);
      if (l) l.push(to); else next.set(from, [to]);
    }
  }

  const outer: { r: Pt[]; size: number }[] = [], holes: { r: Pt[]; size: number }[] = [];
  const pt = (n: number): Pt => [X[n]! * GRID, Y[n]! * GRID];
  for (const start of [...next.keys()]) while (next.get(start)?.length) {
    const run = [start];
    let at = next.get(start)!.pop()!, back = start;
    while (at !== start) {
      run.push(at);
      const l = next.get(at);
      if (!l?.length) break;
      // The sharpest turn to the left, so areas that only touch in a corner stay apart.
      let best = 0, most = -Infinity;
      if (l.length > 1) l.forEach((n, i) => {
        const bx = X[back]! - X[at]!, by = Y[back]! - Y[at]!, x = X[n]! - X[at]!, y = Y[n]! - Y[at]!, f = Math.atan2(-(bx * y - by * x), -(bx * x + by * y));
        if (f > most) { most = f; best = i; }
      });
      back = at;
      at = l.splice(best, 1)[0]!;
    }
    if (at !== start) continue;
    const kept = run.filter((n, i) => {
      const p = run[(i || run.length) - 1]!, q = run[(i + 1) % run.length]!, ax = X[n]! - X[p]!, ay = Y[n]! - Y[p]!, bx = X[q]! - X[n]!, by = Y[q]! - Y[n]!, c = ax * by - ay * bx;
      return c * c > 0.25 * (ax * ax + ay * ay + bx * bx + by * by) || ax * bx + ay * by < 0;
    });
    let size = 0;
    kept.forEach((n, i) => { const q = kept[(i + 1) % kept.length]!; size += X[n]! * Y[q]! - X[q]! * Y[n]!; });
    size *= GRID * GRID / 2;
    if (kept.length > 2 && Math.abs(size) > 1) (size > 0 ? outer : holes).push({ r: kept.map(pt), size });
  }
  outer.sort((a, b) => a.size - b.size);
  const loop = (r: readonly Pt[]): Piece[] => r.map((a, i) => ({ a, b: r[(i + 1) % r.length]!, turn: 0 }));
  const out = outer.map(o => [loop(o.r)]);
  for (const h of holes) {
    const x = (h.r[0]![0] + h.r[1]![0]) / 2, y = (h.r[0]![1] + h.r[1]![1]) / 2;
    const i = outer.findIndex(o => o.size > -h.size && o.r.reduce((is, a, k) => { const b = o.r[(k + 1) % o.r.length]!; return (a[1] <= y) !== (b[1] <= y) && a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) > x ? !is : is; }, false));
    if (i >= 0) out[i]!.push(loop(h.r));
  }
  return out.reverse();
}

/** Overlapping rings with their inner sides gone. Neighbours join first, in small bunches, so hundreds on one place stay quick. */
export function bunched(rings: readonly (readonly Pt[])[]): readonly (readonly Pt[])[] {
  const BUNCH = 12;
  let now = rings;
  while (now.length > BUNCH * 2) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
    for (const r of now) for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); }
    const wide = Math.max(1, (x1 - x0) / Math.sqrt(now.length / BUNCH));
    // Holes stay with what surrounds them only when all go in one bunch, so a ring with holes ends the bunching.
    const order = now.map(r => ({ r, col: Math.floor((r[0]![0] - x0) / wide), y: r[0]![1] - y0 })).sort((a, b) => a.col - b.col || a.y - b.y).map(o => o.r);
    const next: Pt[][] = [];
    let holes = false;
    for (let i = 0; i < order.length; i += BUNCH) for (const r of areas([order.slice(i, i + BUNCH)], ([n]) => n! > 0)) { holes ||= r.length > 1; for (const l of r) next.push(l.map(p => p.a)); }
    const less = next.length < now.length * 0.7;
    now = next;
    if (holes || !less) break;
  }
  return now;
}
