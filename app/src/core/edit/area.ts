/** Plus and minus area: a shape is joined to an area element, or cut out of it. */
import type { AreaShape, Box, Deg, ElementRecord, Id, Loop, ModelView, PartMove, Piece, Pt, Refusal, Ring, Tx } from '../../contracts';
import { band } from '../geo/band';
import { combine, middle } from '../geo/combine';
import { boxesTouch, boxOf, growBox, loopArea } from '../geo/region';
import { dot } from '../geo/vec';
import { flat } from './stretch';
import { elementsOf, gap, nameOf, newIdFor, no, piecesOf, renameParts } from './transform';

const NEAR = 0.2;
const turned = (l: Loop): Loop => [...l].reverse().map(band.reverse);
/** Counterclockwise for the outside, clockwise for a hole. */
const loopOf = (l: Loop, hole: boolean): Loop => loopArea(l) < 0 === hole ? l : turned(l);
const ringFrom = (l: Loop): Ring => ({ pts: l.map(p => p.a), turns: l.map(p => p.turn) });

const way = (p: Piece) => band.directionAt(p, band.length(p) / 2);
interface Edge { readonly p: Piece; readonly box: Box }
const edge = (p: Piece): Edge => ({ p, box: growBox(boxOf([p]), NEAR) });
/** 1 when one piece runs along the other, -1 in the opposite direction, 0 when they are different sides. */
function along({ p, box }: Edge, { p: q, box: other }: Edge): number {
  if (!boxesTouch(box, other)) return 0;
  for (const [x, y] of [[p, q], [q, p]] as const) {
    const [s, t] = band.st(x, middle(y));
    if (Math.abs(t) > NEAR || s < 0 || s > band.length(x)) continue;
    const d = dot(band.directionAt(x, s), way(y));
    if (Math.abs(d) > 0.99) return Math.sign(d);
  }
  return 0;
}
/** A side that crosses another one, or touches it anywhere but in the corner they share. */
const crossesItself = (l: Loop) => l.some((p, i) => l.slice(i + 1).some((q, k) => band.meet(p, q, false).some(x => !(k === 0 && gap(x, p.b) < 1) && !(i + k + 2 === l.length && gap(x, q.b) < 1))));

export function changeArea(tx: Tx, ids: readonly Id[], path: readonly Pt[], turns: readonly Deg[] | undefined, how: 'add' | 'cut', look: ModelView): Refusal | void {
  if (turns && !(Array.isArray(turns) && turns.length === path.length && turns.every(t => Math.abs(t) <= 340))) return no('bad-argument', 'turns needs one number per side, from -340 to 340. 0 is straight.');
  const real = path.map((_, i) => i).filter(i => gap(path[i]!, path[(i + 1) % path.length]!) >= 1);
  const drawn = piecesOf({ pts: real.map(i => path[i]!), turns: real.map(i => turns?.[i] ?? 0) }, true);
  if (Math.abs(loopArea(drawn)) < 100) return no('zero-size', 'A shape needs three corners that are not in one line.');
  if (crossesItself(drawn)) return no('bad-argument', 'The sides of this shape cross each other. Place the corners in order around it.');
  const shape = [loopOf(drawn, false)], add = how === 'add', size = look.geo.area, moves: PartMove[] = [];
  let say = '', changed = false;
  for (const id of ids) {
    const el = tx.element(id), bad = flat(el, id);
    if (bad || !el) return bad;
    const s = el.shape as AreaShape, old = [s.outline, ...(s.holes ?? [])].map(r => piecesOf(r, true)), was = old.map((l, i) => loopOf(l, i > 0));
    const now = combine(was, shape, how), more = now.reduce((n, r) => n + size(r), 0) - size(was);
    if (!now.length) return no('zero-size', `Nothing would be left of ${nameOf(el)}. Delete it instead, or cut out less.`);
    // Adding beside it, or changing nothing. Of several elements only those the shape reaches change.
    if (add ? now.length > 1 || more < 1 : more > -1) {
      say = add && now.length < 2 ? `The shape lies inside ${nameOf(el)}, so nothing is added. Let it reach over the edge.` : `The shape doesn't touch ${nameOf(el)}. Let it overlap${add ? ' or share a side' : ''}.`;
      continue;
    }
    changed = true;

    // Sides that stay keep their direction, because a dimension can hold on to the start or the end of one.
    const sides = old.map(l => l.map(edge)), all = sides.flat(), parts = now.map(r => r.map(l => l.map(edge).some(p => all.some(q => along(q, p) < 0)) ? turned(l) : l));
    const names = parts.map((_, k) => k ? newIdFor(tx, el, look.modules) : id), hole = (i: number) => i ? `hole.${i - 1}.` : '';
    const places = parts.flatMap((r, k) => r.flatMap((l, h) => l.map((p, i) => ({ ...edge(p), el: names[k]!, h, i, L: band.length(p) })))).sort((a, b) => b.L - a.L);
    // A side that was cut off or built out goes on as the new one that looks the same way.
    const fresh = places.filter(x => !all.some(q => along(q, x)));
    const instead = ({ p }: Edge, h: number, among = places) => fresh.filter(x => among.includes(x) && !h === !x.h && dot(way(p), way(x.p)) > 0.99).sort((a, b) => gap(middle(a.p), middle(p)) - gap(middle(b.p), middle(p)))[0];
    const own: PartMove[] = sides.flatMap((l, h) => l.flatMap((q, i) => (['corner', 'edge'] as const).map(what => {
      const to = places.find(x => what === 'edge' ? along(q, x) : gap(q.p.a, x.p.a) < NEAR) ?? (what === 'edge' ? instead(q, h) : undefined);
      // What is gone gets no other name, so a dimension stays where it was drawn.
      return { from: { el: id, part: `${hole(h)}${what}.${i}` }, to: to ? { el: to.el, part: `${hole(to.h)}${what}.${to.i}` } : { el: id, part: 'gone' } };
    })));
    moves.push(...own.filter(m => m.from.el !== m.to.el || m.from.part !== m.to.part));

    const { label: _, ...rest } = el;
    /** What belongs to one side goes to every part of it that is left in this piece, or to the new side that took its place there. */
    const carry = (k: number) => <T,>(byPart: { readonly [part: string]: T }) => {
      const here = places.filter(x => x.el === names[k]), out: Record<string, T> = {};
      for (const [part, v] of Object.entries(byPart)) {
        const [, h, i] = /^(?:hole\.(\d+)\.)?edge\.(\d+)$/.exec(part) ?? [], ring = h ? Number(h) + 1 : 0, q = i && sides[ring]?.[Number(i)];
        if (!q) continue;
        const stay = here.filter(x => along(q, x)), next = stay.length ? undefined : instead(q, ring, here);
        for (const x of next ? [next] : stay) out[`${hole(x.h)}edge.${x.i}`] ??= v;
      }
      return out;
    };
    parts.forEach((r, k) => {
      const [outline, ...holes] = r.map(ringFrom), next = { outline: outline!, holes: holes.length ? holes : null };
      const kept = renameParts(el, look.modules, carry(k));
      if (k) return tx.add({ ...rest, id: names[k]!, shape: { ...s, ...next } as ElementRecord['shape'], ...kept });
      tx.patchShape(id, next as object);
      if (kept.set) tx.patchSettings(id, kept.set);
      if (kept.edges) tx.patch(id, { edges: kept.edges });
    });
    // What sits in the element goes with the part it lies in.
    if (parts.length > 1) tx.following(() => {
      for (const { id: x, shape: o } of elementsOf(look.store)) if (o.base === 'hole' && o.host === id && o.outline) {
        const k = now.findIndex(r => look.geo.contains(r, o.outline!.pts[0]!));
        if (k > 0) tx.patchShape(x, { host: names[k]! });
      }
    });
  }
  if (!changed) return no('not-for-this-element', say);
  if (moves.length) tx.following(() => tx.remap(moves));
}
