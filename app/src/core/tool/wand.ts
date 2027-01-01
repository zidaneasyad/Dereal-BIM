/** The magic wand: what the running tool would make along or around what is pointed at. */
import type { CommandCall, Id, Kind, ModelView, Piece, Pt, StoryRecord, ToolInput } from '../../contracts';
import type { Ledge } from '../../abilities/ledges';
import { band } from '../geo/band';
import { inLoop, loopArea } from '../geo/region';
import { roomAt } from '../geo/room';
import { piecesOf } from '../edit/transform';
import { distTo, hit, shown } from './hit';

interface Tool { readonly command: string; readonly kind: Kind; /** It makes an area, so it needs a closed outline. */ readonly area: boolean; readonly closes: boolean; readonly turns: boolean; readonly typed: boolean; /** It can stand on an edge and stay there. */ readonly stands: boolean; readonly settings: ToolInput['settings'] }
interface Found { readonly pieces: readonly Piece[]; readonly closed: boolean }

/** Room faces come cut wherever something meets them; one side is one line again. */
function joined(loop: readonly Piece[]): Piece[] {
  const straight = (p: Piece, q: Piece) => !p.turn && !q.turn && Math.abs(band.st(p, q.b)[1]) < 1;
  const out: Piece[] = [];
  for (const p of loop) { const last = out.at(-1); if (last && straight(last, p)) out[out.length - 1] = { a: last.a, b: p.b, turn: 0 }; else out.push(p); }
  if (out.length > 2 && straight(out.at(-1)!, out[0]!)) out[0] = { a: out.pop()!.a, b: out[0]!.b, turn: 0 };
  return out;
}

function target(look: ModelView, p: Pt, radius: number, story: Id, t: Tool): Found | null {
  const here = shown(look, 'all').filter(e => e.story === story);
  // What is like the thing to be made is there already.
  const others = here.filter(e => e.k !== t.kind);
  if (!t.area) for (const h of hit.at(p, radius, look, 'all')) {
    const el = others.find(e => e.id === h.id);
    if (el?.shape.base === 'path') return { pieces: piecesOf(el.shape, false), closed: false };
  }
  const areas = others.flatMap(e => (e.shape.base === 'area' ? [piecesOf(e.shape.outline, true)] : [])).sort((a, b) => Math.abs(loopArea(a)) - Math.abs(loopArea(b)));
  const edge = areas.find(l => l.some(x => distTo(x, p) <= radius));
  if (edge) return { pieces: edge, closed: true };
  let inBody = false;
  const lines = here.flatMap(e => {
    const d = look.derive.of(e.id), strip = d?.placed.strip;
    if (strip) { const [s, o] = band.st(strip.axis, p); inBody ||= s >= 0 && s <= band.length(strip.axis) && o >= strip.layers[0]!.t0 && o <= strip.layers.at(-1)!.t1; }
    const faces = d?.built.offers.faces;
    if (e.shape.base === 'path') return faces?.map(f => f.line) ?? d?.placed.offers.divides ?? piecesOf(e.shape, false);
    return d?.placed.offers.divides ?? d?.built.offers.divides ?? [];
  });
  const room = inBody ? null : roomAt(lines, p);
  if (room) return { pieces: joined(room[0]!), closed: true };
  const over = areas.find(l => inLoop(l, p[0], p[1]));
  return over ? { pieces: over, closed: true } : null;
}

/** The nearest edge to stand on; inside an area, all edges round it. */
function edgeUnder(look: ModelView, p: Pt, radius: number, story: Id, kind: Kind): { readonly el: Id; readonly ledge: Ledge } | null {
  const all = shown(look, 'all').flatMap(e => e.story === story && e.k !== kind ? (look.derive.of(e.id)?.placed.offers.ledges ?? []).filter(l => !l.level).map(ledge => ({ el: e.id, ledge, d: Math.min(...ledge.pieces.map(x => distTo(x, p))) - (ledge.half ?? 0) })) : []);
  const near = all.filter(x => !x.ledge.round && x.d <= radius).sort((a, b) => a.d - b.d)[0];
  return near ?? all.filter(x => x.ledge.round && inLoop(x.ledge.pieces, p[0], p[1])).sort((a, b) => Math.abs(loopArea(a.ledge.pieces)) - Math.abs(loopArea(b.ledge.pieces)))[0] ?? null;
}

export function wandCall(look: ModelView, p: Pt, radius: number, story: Id, t: Tool): CommandCall | null {
  const edge = t.stands ? edgeUnder(look, p, radius, story, t.kind) : null;
  if (edge) {
    const { pieces, z, part, half } = edge.ledge, level = (look.store.get(story) as StoryRecord).level, { layer, set } = t.settings, turns = pieces.map(x => x.turn);
    return { cmd: t.command, args: { path: [pieces[0]!.a, ...pieces.map(x => x.b)], story, heights: z.map(h => h - level), on: `${edge.el}:${part}`, ...(turns.some(x => x) && { turns }), ...(layer && { layer }), // On a floor it stands a little in from the edge.
      set: half === undefined && !set.sideOffset ? { ...set, sideOffset: 50 } : set } };
  }
  const found = target(look, p, radius, story, t);
  if (!found) return null;
  let { pieces } = found;
  // A line goes round clockwise, as a drawn room does: the outside is out.
  if (found.closed && !t.area && loopArea(pieces) > 0) pieces = [...pieces].reverse().map(band.reverse);
  // A tool without curves follows an arc in short straight stretches.
  if (!t.turns) pieces = pieces.flatMap(x => {
    if (!x.turn) return [x];
    const n = Math.ceil(Math.abs(x.turn) / 10), L = band.length(x), at = (i: number) => (i === n ? x.b : band.at(x, L * i / n, 0));
    return Array.from({ length: n }, (_, i) => ({ a: at(i), b: at(i + 1), turn: 0 }));
  });
  const ring = pieces.map(x => x.a), open = !found.closed || (!t.area && !t.closes);
  const path = open ? [...ring, pieces.at(-1)!.b] : ring, turns = pieces.map(x => x.turn);
  const { type, layer, set } = t.settings;
  return {
    cmd: t.command,
    args: { path, story, ...(turns.some(x => x) && { turns }), ...(found.closed && !t.area && t.closes && { close: true }), ...(t.typed && type && { type }), ...(layer && { layer }), ...(Object.keys(set).length && { set }) },
  };
}
