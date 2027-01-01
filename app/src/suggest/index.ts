/** What a drawing still misses. A rule reads the model, finds a gap and offers existing commands. It adds nothing by itself. */
import { datumOnStory } from '../abilities/datum';
import type { CommandCall, ElementRecord, Id, ModelView, Piece, PlanItem, Pt, StoryRecord, Vec } from '../contracts';
import { band } from '../core/geo/band';
import { dot, sub, unit } from '../core/geo/vec';
import { units } from '../core/units';

export interface Suggestion { readonly key: string; readonly group: string; readonly name: string; readonly calls: readonly CommandCall[] }
/** The open drawing. `left`: where the storey marks of a section begin. */
export interface Drawing { readonly name: 'plan' | 'section'; readonly story: Id; readonly scale: number; readonly left?: number }
type Look = Pick<ModelView, 'store' | 'derive'>;
interface Rule { readonly group: string; readonly on: Drawing['name']; find(look: Look, d: Drawing): Omit<Suggestion, 'group'>[] }

/** Paper mm from the building to the first chain, and between chains. */
const FIRST = 10, NEXT = 8;
const elementsOn = (look: Look, story: Id) => [...look.store.project.records.values()].filter((r): r is ElementRecord => 'shape' in r && r.story === story);

interface Chain { readonly id: Id; readonly u: Vec; readonly at: Pt; readonly marks: readonly number[] }
/** The dimensions that are there, each with its strokes along its own line. */
const chainsOn = (look: Look, story: Id): Chain[] => elementsOn(look, story).filter((r) => r.k === 'dimension').flatMap((r) => {
  const items = look.derive.of(r.id)?.plans.flatMap((p) => p.items) ?? [], line = look.derive.of(r.id)?.built.parts[0]?.at as Piece | undefined;
  if (!line) return [];
  const u = unit(sub(line.b, line.a)), strokes = items.filter((i): i is PlanItem & { paper: Pt } => i.t === 'line' && i.pen === 'edge' && 'paper' in i && !!i.paper);
  return [{ id: r.id, u, at: line.a, marks: strokes.map((i) => dot(i.paper, u)) }];
});
const near = (list: readonly number[], x: number) => list.some((y) => Math.abs(x - y) < 1);
/** Along u, each place once: the point nearest to the chain. */
const sorted = (pts: readonly Pt[], u: Vec, n: Vec) => [...pts].sort((a, b) => dot(b, n) - dot(a, n)).filter((p, i, l) => !l.slice(0, i).some((q) => Math.abs(dot(p, u) - dot(q, u)) < 1)).sort((a, b) => dot(a, u) - dot(b, u));

/** One chain: nothing when it's there, its missing points when half of it is there, otherwise a new one. */
function chain(there: readonly Chain[], pts: readonly Pt[], u: Vec, line: Pt, story: Id, along: string, set = {}): CommandCall[] {
  const same = there.filter((c) => Math.abs(dot(c.u, u)) > 0.99999), spots = (c: Chain) => pts.map((p) => dot(p, c.u));
  if (same.some((c) => spots(c).every((x) => near(c.marks, x)))) return [];
  const part = same.find((c) => new Set(c.marks).size > 2 && c.marks.every((m) => near(spots(c), m)));
  if (part) return pts.filter((p) => !near(part.marks, dot(p, part.u))).map((add) => ({ cmd: 'dimension.editPoints', args: { el: part.id, add } }));
  return [{ cmd: 'dimension.draw', args: { points: pts, line, along, story, set } }];
}

const outer: Rule = {
  group: 'Outer dimensions', on: 'plan',
  find(look, { story, scale }) {
    const faces: { line: Piece; n: Vec }[] = [], jambs: Piece[] = [], axes: Piece[] = [];
    for (const r of elementsOn(look, story)) {
      const d = look.derive.of(r.id), strip = d?.placed.strip, host = d?.placed.offers.hosting;
      for (const p of d?.built.parts ?? []) {
        if (!('turn' in p.at)) continue;
        if (p.name.startsWith('jamb.')) jambs.push(p.at);
        if (!p.name.startsWith('face.') || p.at.turn || (!strip && !host)) continue;
        const u = unit(sub(p.at.b, p.at.a)), mid = band.at(p.at, band.length(p.at) / 2, 0), n: Vec = [-u[1], u[0]];
        const hearts = (strip ? [strip.axis] : host!.axis).map((a) => band.at(a, Math.max(0, Math.min(band.length(a), band.st(a, mid)[0])), strip ? (strip.layers[0]!.t0 + strip.layers.at(-1)!.t1) / 2 : (host!.across[0] + host!.across[1]) / 2));
        const heart = hearts.sort((a, b) => Math.hypot(...sub(a, mid)) - Math.hypot(...sub(b, mid)))[0]!;
        faces.push({ line: p.at, n: dot(sub(mid, heart), n) > 0 ? n : [-n[0], -n[1]] });
      }
      const datum = d?.placed.offers.datum;
      if (datum && !datum.piece.turn && datumOnStory(datum, r.story, story)) axes.push(datum.piece);
    }
    if (!faces.length) return [];
    /** Something stands outside this spot. */
    const hidden = (p: Pt, n: Vec) => faces.some(({ line: { a, b } }) => {
      const e = sub(b, a), w = sub(a, p), den = n[0] * e[1] - n[1] * e[0];
      if (Math.abs(den) < 1e-6) return false;
      const t = (w[0] * e[1] - w[1] * e[0]) / den, s = (w[0] * n[1] - w[1] * n[0]) / den;
      return t > 1 && s > 0 && s < 1;
    });
    const sides = new Map<string, { n: Vec; faces: Piece[]; square: boolean }>();
    for (const { line, n } of faces) {
      const L = band.length(line);
      if ([0.1, 0.5, 0.9].every((k) => hidden(band.at(line, L * k, 0), n))) continue;
      const square = Math.max(Math.abs(n[0]), Math.abs(n[1])) > 0.9999999, m: Vec = square ? [Math.round(n[0]) + 0, Math.round(n[1]) + 0] : n;
      const key = square ? m.join() : `${m[0].toFixed(4)},${m[1].toFixed(4)},${Math.round(dot(line.a, m))}`;
      const side = sides.get(key) ?? { n: m, faces: [], square };
      side.faces.push(line);
      sides.set(key, side);
    }
    const there = chainsOn(look, story), out: Omit<Suggestion, 'group'>[] = [], all = faces.flatMap((f) => [f.line.a, f.line.b]), done: string[] = [];
    // Below and left first: the other two sides only say what those don't.
    const rank = ['0,-1', '-1,0', '0,1', '1,0'], names = ['below', 'left', 'above', 'right'];
    const order = [...sides].sort(([a], [b]) => (rank.indexOf(a) + 5) % 5 - (rank.indexOf(b) + 5) % 5);
    for (const [key, { n, faces: own, square }] of order) {
      const u: Vec = square ? [Math.abs(n[1]), Math.abs(n[0])] : [-n[1], n[0]], where = names[rank.indexOf(key)], along = square ? (u[0] ? 'horizontal' : 'vertical') : 'aligned';
      const ends = own.flatMap((f) => [f.a, f.b]), edge = Math.max(...(square ? all : ends).map((p) => dot(p, n)));
      const holes = jambs.flatMap((j) => own.flatMap((f) => [j.a, j.b].filter((p) => { const [s, t] = band.st(f, p); return Math.abs(t) < 1 && s > -1 && s < band.length(f) + 1; })));
      let row = 0;
      const offer = (what: string, pts: readonly Pt[], set = {}) => {
        const list = sorted(pts, u, n), id = along + list.map((p) => Math.round(dot(p, u))).join();
        if (list.length < 2 || (square && done.includes(id))) return;
        done.push(id);
        const far = edge + (FIRST + NEXT * row++) * scale, mid = (dot(list[0]!, u) + dot(list.at(-1)!, u)) / 2;
        const calls = chain(there, list, u, [u[0] * mid + n[0] * far, u[1] * mid + n[1] * far], story, along, set);
        if (calls.length) out.push({ key: `outer:${what}:${key}`, name: where ? `${what}, ${where}` : `Slanted wall ${units.show(dot(list.at(-1)!, u) - dot(list[0]!, u), 'mm', 0)}`, calls });
      };
      if (!square) { offer('Walls and openings', [...ends, ...holes], holes.length ? { total: true } : {}); continue; }
      const extremes = sorted(all, u, n), two = [extremes[0]!, extremes.at(-1)!], detail = sorted([...ends, ...holes], u, n);
      if (detail.length > 2) offer('Walls and openings', detail);
      const cross = axes.filter((a) => Math.abs(dot(unit(sub(a.b, a.a)), u)) < 1e-6);
      offer('Axes', cross.map((a): Pt => { const lo = Math.min(dot(a.a, n), dot(a.b, n)), hi = Math.max(dot(a.a, n), dot(a.b, n)), h = Math.max(lo, Math.min(hi, edge)), x = dot(a.a, u); return [u[0] * x + n[0] * h, u[1] * x + n[1] * h]; }));
      offer('Total', two);
    }
    return out;
  },
};

const storeys: Rule = {
  group: 'Heights', on: 'section',
  find(look, { story, scale, left = 0 }) {
    const levels = [...look.store.project.records.values()].filter((r): r is StoryRecord => r.k === 'story').map((s) => s.level).sort((a, b) => a - b);
    const pts = levels.map((y): Pt => [left, y]);
    if (pts.length < 2) return [];
    const calls = chain(chainsOn(look, story), pts, [0, 1], [left - 30 * scale, (levels[0]! + levels.at(-1)!) / 2], story, 'vertical');
    return calls.length ? [{ key: 'storeys', name: 'Storey to storey', calls }] : [];
  },
};

/** Each later rule is one more in this list. */
const RULES: readonly Rule[] = [outer, storeys];
export const suggest = (look: Look, d: Drawing): Suggestion[] => RULES.filter((r) => r.on === d.name).flatMap((r) => r.find(look, d).map((s) => ({ ...s, group: r.group })));
