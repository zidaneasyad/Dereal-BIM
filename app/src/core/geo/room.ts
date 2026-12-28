/** Rooms: closed outlines found from the lines around a point. The room label and a floor that follows its walls both use it. */
import type { Loop, Piece, Pt, Region, Ring } from '../../contracts';
import { band } from './band';
import { boxesTouch, boxOf, growBox, inLoop, loopArea } from './region';
import { dist as gap } from './vec';

const NEAR = 1;

/** The smallest closed outline around p made by these lines, with what stands free inside it as holes. */
export function roomAt(lines: readonly Piece[], p: Pt): Region | null {
  const all = lines.filter(l => gap(l.a, l.b) >= NEAR || Math.abs(l.turn) > 1);
  // Cut every line where another crosses or ends on it. Only lines near each other are compared, so many walls stay quick.
  const boxes = all.map(l => growBox(boxOf([l]), NEAR));
  const parts = all.flatMap((l, i) => {
    const L = band.length(l), marks: number[] = [];
    for (const [j, m] of all.entries()) if (j !== i && boxesTouch(boxes[i]!, boxes[j]!)) for (const q of [...band.meet(l, m, false), m.a, m.b]) {
      const [s, t] = band.st(l, q);
      if (s > NEAR && s < L - NEAR && Math.abs(t) < NEAR) marks.push(s);
    }
    const u = [0, ...marks.sort((a, b) => a - b).filter((s, i, x) => !i || s - x[i - 1]! > NEAR), L];
    return u.slice(1).map((s, i): Piece => ({ a: i ? band.at(l, u[i]!, 0) : l.a, b: s === L ? l.b : band.at(l, s, 0), turn: l.turn * (s - u[i]!) / L }));
  });
  const nodes: Pt[] = [];
  const node = (q: Pt) => { const i = nodes.findIndex(n => gap(n, q) <= NEAR); return i >= 0 ? i : nodes.push(q) - 1; };
  let edges: { a: number; b: number; turn: number }[] = [];
  for (const x of parts) {
    const a = node(x.a), b = node(x.b);
    if (a === b || edges.some(e => (e.a === a && e.b === b && Math.abs(e.turn - x.turn) < 1) || (e.a === b && e.b === a && Math.abs(e.turn + x.turn) < 1))) continue;
    edges.push({ a, b, turn: x.turn });
  }
  // Lines that lead nowhere don't bound anything.
  for (let n = -1; n !== edges.length;) {
    n = edges.length;
    const use = new Map<number, number>();
    for (const e of edges) for (const i of [e.a, e.b]) use.set(i, (use.get(i) ?? 0) + 1);
    edges = edges.filter(e => use.get(e.a)! > 1 && use.get(e.b)! > 1);
  }
  const half = edges.flatMap(e => [e, { a: e.b, b: e.a, turn: -e.turn }]).map(e => {
    const piece: Piece = { a: nodes[e.a]!, b: nodes[e.b]!, turn: e.turn }, d = band.directionAt(piece, Math.min(NEAR, band.length(piece) / 2));
    return { ...e, piece, angle: Math.atan2(d[1], d[0]) };
  });
  const out = new Map<number, typeof half>();
  for (const h of half) { const l = out.get(h.a); if (l) l.push(h); else out.set(h.a, [h]); }
  for (const l of out.values()) l.sort((x, y) => x.angle - y.angle);
  const done = new Set<object>(), loops: Loop[] = [];
  for (const first of half) {
    const loop: Piece[] = [];
    for (let h = first; !done.has(h);) {
      done.add(h);
      loop.push(h.piece);
      // At the far node take the next line clockwise from the way back, which keeps the room on the left.
      const there = out.get(h.b)!, back = there.findIndex(x => x.b === h.a && Math.abs(x.turn + h.turn) < 1e-6);
      h = there[(back - 1 + there.length) % there.length]!;
    }
    if (loop.length) loops.push(loop);
  }
  const inside = (l: Loop, q: Pt) => inLoop(l, q[0], q[1]);
  const room = loops.filter(l => loopArea(l) > 1e4 && inside(l, p)).sort((a, b) => loopArea(a) - loopArea(b))[0];
  if (!room) return null;
  const size = loopArea(room);
  const free = loops.filter(l => { const A = loopArea(l); return A < -1e4 && -A < size - 1 && !inside(l.slice().reverse().map(band.reverse), p) && inside(room, band.at(l[0]!, band.length(l[0]!) / 2, 0)); });
  return [room, ...free];
}

/** A wall beside a room: its drawn line, and how far its right and left face and core lie from that line. */
export interface Beside { readonly axis: Piece; readonly face: readonly [number, number]; readonly core: readonly [number, number] }
export type Edge = 'inner face' | 'core' | 'outer face';

/** The outline of a room along the near face, the core or the far face of the walls around it. */
export function outlineOf(loop: Loop, walls: readonly Beside[], to: Edge): Ring | null {
  // One line per side of the room, and the corner of the room where it ends.
  const sides: { key: string; line: Piece; end: Pt }[] = [];
  const straight = (p: Piece, q: Piece) => !p.turn && !q.turn && [q.a, q.b].every(x => Math.abs(band.st(p, x)[1]) < 0.1);
  for (const e of loop) {
    const half = band.length(e) / 2, mid = band.at(e, half, 0), u = band.directionAt(e, half);
    let line: Piece | null = e, key = '';
    for (const [i, { axis, face, core }] of walls.entries()) {
      const [s, t] = band.st(axis, mid), d = band.directionAt(axis, s), wide = face[1] - face[0];
      const on = Math.abs(t - face[0]) < NEAR ? 0 : Math.abs(t - face[1]) < NEAR ? 1 : null;
      if (on === null || s < -wide || s > band.length(axis) + wide || Math.abs(d[0] * u[1] - d[1] * u[0]) > 0.01) continue;
      line = band.parallel(axis, to === 'core' ? core[on] : face[to === 'inner face' ? on : on ? 0 : 1]);
      if (line && d[0] * u[0] + d[1] * u[1] < 0) line = band.reverse(line);
      key = `${i}.${on}`;
      break;
    }
    if (!line) return null;
    const last = sides.at(-1);
    if (last && ((key && last.key === key) || straight(last.line, line))) last.end = e.b; else sides.push({ key, line, end: e.b });
  }
  const first = sides[0], last = sides.at(-1);
  if (!first || !last) return null;
  if (sides.length > 2 && ((first.key && first.key === last.key) || straight(first.line, last.line))) sides.pop();
  const pts: Pt[] = [], turns: number[] = [];
  const add = (p: Pt, turn: number) => { pts.push(p); turns.push(turn); };
  const from = (i: number): readonly Pt[] => {
    const p = sides[(i + sides.length - 1) % sides.length]!, q = sides[i % sides.length]!;
    const best = [...band.meet(p.line, q.line, true)].sort((a, b) => gap(a, p.end) - gap(b, p.end))[0];
    // Two walls in one direction that don't lie in one line: a small step where they meet.
    return best ? [best] : [p, q].map(x => band.at(x.line, band.st(x.line, p.end)[0], 0));
  };
  sides.forEach(({ line }, i) => {
    const start = from(i), end = from(i + 1)[0]!, a = start.at(-1)!;
    if (start.length > 1) add(start[0]!, 0);
    add(a, line.turn ? line.turn * (band.st(line, end)[0] - band.st(line, a)[0]) / band.length(line) : 0);
  });
  const ring: Ring = turns.some(t => t) ? { pts, turns } : { pts };
  const area = loopArea(pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]!, turn: turns[i]! })));
  return pts.length > 2 && area > 1e4 ? ring : null;
}
