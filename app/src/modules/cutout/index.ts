/** Plan cut-out: an area with its own horizontal cut height (e.g. for a mezzanine). */
import type { AreaShape, LayerRecord, Loop, ModuleSpec, PlanItem, Pt, Ring, ToolInput } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, model } from '../../core/command/list';
import { areaSpots } from '../../core/edit/stretch';
import { gap, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, loopArea } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'cutout', LAYER = 'l-cutout';
const same = (a: Pt, b: Pt) => gap(a, b) < 1;
function loopOf(r: Ring, hole: boolean): Loop {
  const l = piecesOf(r, true);
  return loopArea(l) < 0 === hole ? l : [...l].reverse().map(band.reverse);
}
const regionOf = (shape: unknown): readonly Loop[] => {
  const s = shape as { outline: Ring; holes?: readonly Ring[] };
  return [loopOf(s.outline, false), ...(s.holes ?? []).map(h => loopOf(h, true))];
};
const draw = (k: ToolInput, path: readonly Pt[]) => {
  const { set, layer } = k.settings;
  return [{ cmd: 'cutout.draw', args: { path, story: k.story, set, ...(layer && { layer }) } }];
};

const spec: ModuleSpec = {
  kind: KIND, name: 'Cut-out', version: 1, api: 1, base: 'area', shapeRule: {}, idPrefix: 'co', labelPrefix: 'CO', defaultLayer: LAYER,
  offers: ['planCut'],
  settings: [
    { key: 'cutHeight', type: 'mm', initial: 3500, min: -10000, max: 50000, group: 'position', placed: true },
    { key: 'printable', type: 'yes-no', initial: false, group: 'look' },
  ],
  place(el, ask) {
    const r = regionOf(el.shape);
    const zCut = ask.story.level + (el.set.cutHeight as number);
    return {
      box: boxOf(r[0]!),
      z: [ask.story.level, zCut],
      offers: { planCut: { z: zCut, area: r } },
    };
  },
  build(el) {
    const r = regionOf(el.shape);
    return {
      offers: {}, issues: [],
      ...areaSpots(el.shape as AreaShape),
      quantities: [{ key: 'area', unit: 'm2', value: r.reduce((n, l) => n + loopArea(l), 0) / 1e6 }],
    };
  },
  plan(el) {
    const r = regionOf(el.shape);
    const screenOnly = el.set.printable !== true;
    const out: PlanItem[] = [];
    for (const l of r) out.push({ t: 'line', pieces: l, pen: 'above', ...(screenOnly && { screenOnly: true as const }) });
    return out;
  },
  commands: [
    model('cutout.draw', 'path:points turns?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      const path = a.path as Pt[], turns = a.turns as number[] | undefined, ring = (l: readonly Pt[]) => ({ pts: l, ...(turns && { turns }) }), pts = path.filter((p, i) => !path.slice(0, i).some(q => same(p, q)));
      const set = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      if (!tx.get(LAYER)) tx.put({ k: 'layer', id: LAYER, name: 'Plan cut-outs' });
      const layer = look.store.get(a.layer ?? LAYER) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      if (turns && (!Array.isArray(turns) || turns.length !== pts.length || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340)))) return no('bad-argument', 'turns is one number per side, from -340 to 340.');
      if (pts.length < 3 || Math.abs(loopArea(piecesOf(ring(pts), true))) < 1e4) return no('zero-size', 'A cut-out needs three corners that are not in one line.');
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'area', outline: ring(pts) }, set });
    }),
  ],
  tools: [
    {
      id: 'cutout.draw.rectangle', command: 'cutout.draw', mode: 'rectangle', then: 'again',
      steps: [
        { key: 'start', ask: 'point', prompt: 'First corner of cut-out' },
        { key: 'end', ask: 'point', from: 'start', fields: ['width', 'height'], prompt: 'Opposite corner' },
      ],
      calls(k, c) {
        const a = k.points.start, b = k.points.end ?? c;
        return a && b && gap(a, b) > 1 ? draw(k, [a, [b[0], a[1]], b, [a[0], b[1]]]) : null;
      },
    },
    circleTool('cutout.draw', 'area', (k, { path, turns }) => draw(k, path).map(c => ({ ...c, args: { ...c.args, turns } }))),
    {
      id: 'cutout.draw.polygon', command: 'cutout.draw', mode: 'polygon', then: 'finish',
      steps: [{ key: 'corners', ask: 'point', corners: true, fields: ['length', 'angle'], prompt: 'Click corners of cut-out' }],
      calls(k, c) {
        const pts = c ? [...k.chain, c] : k.chain;
        return pts.length > 2 ? draw(k, pts) : null;
      },
    },
  ],
};

export default spec;
