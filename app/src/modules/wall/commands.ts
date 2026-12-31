import { isUnderUnderside } from '../../abilities/underside';
import type { CommandSpec, CompositeRecord, ElementRecord, Id, Json, Kind, LayerRecord, ModelView, PartRef, Pt, Refusal, Settings, Tx } from '../../contracts';
import { checkSet, checkType, idsOf, model } from '../../core/command/list';
import { shiftLines } from '../../core/edit/stretch';
import { elementsOf, gap, nameOf, no, piecesOf, pointsAway, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';
import { storyAbove } from '../../core/stories';

const KIND: Kind = 'wall';
type Set = Record<string, any>;

function wallOf(tx: Tx, id: Id): ElementRecord | Refusal {
  const el = tx.element(id)!;
  return el.k === KIND ? el : no('not-for-this-element', `${nameOf(el)} isn't a wall.`);
}
function valuesOf(tx: Tx, el: ElementRecord, look: ModelView): Set {
  return Object.fromEntries(look.modules.get(KIND)!.settings.map(d => [d.key, valueOf(tx, el, d)]));
}
/** Total thickness, and how deep the outer face of the core lies under the outside. */
function build(tx: Tx, el: ElementRecord): { readonly thick: number; readonly core: number } {
  const c = tx.get(el.type ?? (tx.get(`d-${KIND}`) as { type?: Id } | undefined)?.type ?? '') as CompositeRecord | undefined;
  if (!c?.skins) return { thick: 0, core: 0 };
  const first = c.skins.findIndex(s => s.role === 'core');
  return { thick: c.skins.reduce((n, s) => n + s.t, 0), core: c.skins.slice(0, Math.max(0, first)).reduce((n, s) => n + s.t, 0) };
}
const depth = (line: string, b: { thick: number; core: number }) => line === 'centre' ? b.thick / 2 : line === 'inside' ? b.thick : line === 'core' ? b.core : 0;

/** Changes one end of a setting that has two values. */
function putEnd(tx: Tx, el: ElementRecord, look: ModelView, key: string, end: 'start' | 'end', v: Json): void {
  const pair = [...valuesOf(tx, el, look)[key] as Json[]];
  pair[end === 'start' ? 0 : 1] = v;
  tx.patchSettings(el.id, { [key]: pair });
}

export const commands: readonly CommandSpec[] = [
  model('wall.draw', 'path:points turns?:object close?:yes-no outside?:object type?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
    const spec = look.modules.get(KIND)!, path = a.path as Pt[], pts = a.close && gap(path[0] ?? [0, 0], path.at(-1) ?? [0, 0]) >= 1 ? [...path, path[0]!] : path;
    if (pts.length < 2) return no('bad-argument', 'A wall needs at least two points.');
    const turns: number[] = a.turns ?? [];
    if (!Array.isArray(turns) || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per wall, from -340 to 340. 0 is straight.');
    const pieces = piecesOf({ pts, turns }, false);
    if (pieces.some(p => gap(p.a, p.b) < 1)) return no('zero-size', 'The two ends of a wall are the same point. Click the end further away.');
    const type = a.type && checkType(look, spec, a.type);
    if (type && typeof type !== 'string') return type;
    const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
    if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is ${layer.hidden ? 'hidden' : 'locked'}. ${layer.hidden ? 'Show' : 'Unlock'} it, or draw on another layer.`);
    // Which wall runs through at a corner belongs to that corner, so it isn't taken along.
    const set: Set = Object.fromEntries(Object.entries((a.set ?? {}) as Settings).filter(([k]) => !spec.settings.some(d => d.key === k && pointsAway(d))));
    const bad = checkSet(spec, set);
    if (bad) return bad;
    const o = a.outside;
    if (o != null && o !== 'left' && o !== 'right' && !isPt(o.toward ?? o.away)) return no('bad-argument', 'outside is "left", "right", {"toward": [x, y]} or {"away": [x, y]}.');
    ensureDefaults(tx, spec);
    const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
    const autoLink = set.linkTop === undefined && set.height === undefined && !!story && !!storyAbove(look.store, story);
    const wallSet = autoLink ? { ...set, linkTop: true } : set;
    for (const p of pieces) {
      const flip = o == null ? wallSet.flip : o === 'right' || (typeof o === 'object' && (band.st(p, o.toward ?? o.away)[1] < 0) === !!o.toward);
      tx.add({
        k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), ...(type && { type }),
        shape: { base: 'path', pts: [p.a, p.b], ...(p.turn && { turns: [p.turn] }) }, set: { ...wallSet, ...(flip !== undefined && { flip }) },
      });
    }
  }),
  model('wall.setReference', 'els:elements refLine:choice=outside|centre|inside|core', (tx, a, look) => {
    const by = new Map<Id, number>();
    for (const id of idsOf(a.els)) {
      const el = wallOf(tx, id);
      if ('refused' in el) return el;
      const v = valuesOf(tx, el, look), b = build(tx, el), t = (v.flip ? -1 : 1) * (depth(v.refLine, b) - depth(a.refLine, b));
      if (t) by.set(id, t);
    }
    const r = shiftLines(tx, by, true, look, false);
    if (r) return r;
    for (const id of idsOf(a.els)) tx.patchSettings(id, { refLine: a.refLine });
  }),
  model('wall.reverse', 'els:elements', (tx, a, look) => {
    for (const id of idsOf(a.els)) {
      const el = wallOf(tx, id);
      if ('refused' in el) return el;
      // The body stays: what was the depth from the outside is now counted from the other face.
      const v = valuesOf(tx, el, look), b = build(tx, el), line = v.refLine === 'outside' ? 'inside' : v.refLine === 'inside' ? 'outside' : v.refLine;
      tx.patchSettings(id, { flip: !v.flip, refLine: line, refOffset: b.thick - depth(v.refLine, b) - v.refOffset - depth(line, b) });
    }
  }),
  model('wall.endFinish', 'el:element end:end finish:choice=wrap|flush|bare', (tx, a, look) => {
    const el = wallOf(tx, (a.el as PartRef).el);
    return 'refused' in el ? el : putEnd(tx, el, look, 'endFinish', a.end, a.finish);
  }),
  model('wall.jointOverride', 'el:element end:end do:text', (tx, a, look) => {
    const el = wallOf(tx, (a.el as PartRef).el);
    if ('refused' in el) return el;
    if (a.do !== 'auto' && a.do !== 'apart') { const o = tx.element(a.do); if (o?.k !== KIND) return no('not-found', `do is "auto", "apart" or the id of a wall. There is no wall ${JSON.stringify(a.do)}.`); }
    putEnd(tx, el, look, 'joint', a.end, a.do);
  }),
  model('wall.underRoof', 'els:elements', (tx, a, look) => {
    const els: ElementRecord[] = [];
    for (const id of idsOf(a.els)) {
      const el = wallOf(tx, id);
      if ('refused' in el) return el;
      els.push(el);
    }
    const undersides = elementsOf(look.store).flatMap(r => {
      const u = look.derive.of(r.id)?.placed.offers.underside;
      return u?.length ? [u] : [];
    });
    const under = els.filter(el => isUnderUnderside(undersides, el, look.derive.of(el.id)));
    const allSelOn = els.every(el => Boolean(valuesOf(tx, el, look).underRoof));
    const allUnderOn = under.length > 0 && under.every(el => Boolean(valuesOf(tx, el, look).underRoof));
    if (allSelOn || allUnderOn) {
      for (const el of els) if (valuesOf(tx, el, look).underRoof) tx.patchSettings(el.id, { underRoof: false });
      return;
    }
    if (!under.length) return no('not-found', els.length === 1 ? 'There is no roof over this wall.' : 'There is no roof over these walls.');
    for (const el of under) if (!valuesOf(tx, el, look).underRoof) tx.patchSettings(el.id, { underRoof: true });
  }),
];
