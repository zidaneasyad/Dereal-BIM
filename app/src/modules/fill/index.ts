/** Fill: a coloured or hatched area added to a drawing. */
import type { AreaShape, ElementRecord, LayerRecord, Loop, ModuleSpec, PlanItem, Pt, Ring, ToolInput } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, model } from '../../core/command/list';
import { areaSpots } from '../../core/edit/stretch';
import { autoAnchor, gap, masterPaperOf, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, loopArea } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'fill';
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
  return [{ cmd: 'fill.draw', args: { path, story: k.story, set, ...(layer && { layer }) } }];
};

const spec: ModuleSpec = {
  kind: KIND, name: 'Fill', version: 1, api: 1, base: 'area', shapeRule: { curved: true }, idPrefix: 'f', labelPrefix: 'F', defaultLayer: 'l-arsiran', offers: [],
  settings: [
    { key: 'pattern', type: 'choice', choices: ['solid', 'grey-25', 'grey-50', 'grey-75', 'diagonal', 'cross', 'brick', 'concrete', 'stone', 'gravel', 'dots', 'earth', 'wood', 'plywood', 'soft', 'rigid', 'steel', 'glass', 'reinforced', 'lightblock', 'pebbles', 'fill', 'screed', 'clay', 'endgrain', 'water', 'waterproof', 'grass', 'f-brick', 'f-block', 'f-subway', 'f-tile', 'f-tile-small', 'f-hexagon', 'f-plank', 'f-herringbone', 'f-parquet', 'f-paving', 'f-roof', 'f-corrugated', 'f-slats', 'f-mesh', 'f-panel'], allowOwnHatch: true, initial: 'diagonal', group: 'look' },
    { key: 'material', type: 'material', initial: 'm-beton', group: 'look' },
    { key: 'outline', type: 'yes-no', initial: true, group: 'look' },
    { key: 'colour', type: 'text', initial: null, group: 'look', quiet: true },
    { key: 'anchor', type: 'object', initial: null, group: 'shape', quiet: true },
  ],
  place(el) { return { box: boxOf(regionOf(el.shape)[0]!), z: [0, 0], offers: {} }; },
  build(el) {
    const region = regionOf(el.shape);
    return {
      offers: {}, issues: [],
      ...areaSpots(el.shape as AreaShape),
      quantities: [{ key: 'area', unit: 'm2', value: region.reduce((n, l) => n + loopArea(l), 0) / 1e6 }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) {
    const region = regionOf(el.shape), mat = el.set.material as string, pattern = el.set.pattern as string;
    const out: PlanItem[] = [{
      t: 'fill', fill: 'surface', mat, region,
      ...(pattern === 'solid' ? { colour: ask.material(mat).colour } : { hatch: pattern as 'diagonal' }),
    }];
    if (el.set.outline) for (const l of region) out.push({ t: 'line', pieces: l, pen: 'below' });
    return out;
  },
  commands: [
    model('fill.draw', 'path:points turns?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      const path = a.path as Pt[], turns = a.turns as number[] | undefined, ring = (l: readonly Pt[]) => ({ pts: l, ...(turns && { turns }) }), pts = path.filter((p, i) => !path.slice(0, i).some(q => same(p, q)));
      const set = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      // Two points add one corner to the fill that ends at the first of them: the polygon tool, click by click.
      if (path.length === 2) {
        const el = [...look.store.project.records.values()].reverse().find((r): r is ElementRecord => r.k === KIND && same((r as any).shape.outline.pts.at(-1), path[0]!));
        if (!el) return no('not-found', 'No fill ends at that point. Give three points or more to start one.');
        const old = (el.shape as { outline: Ring }).outline;
        if (!old.pts.some(q => same(q, path[1]!))) tx.patchShape(el.id, { outline: { pts: [...old.pts, path[1]!], ...(old.turns && { turns: [...old.turns, 0] }) } });
        return;
      }
      const onMaster = look.store.get(a.story)?.k === 'master';
      if (turns && (!Array.isArray(turns) || turns.length !== pts.length || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340)))) return no('bad-argument', 'turns is one number per side, from -340 to 340.');
      if (pts.length < 3 || Math.abs(loopArea(piecesOf(ring(pts), true))) < (onMaster ? 1 : 1e4)) return no('zero-size', 'A fill needs three corners that are not in one line.');
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const masterRec = look.store.get(story);
      const finalSet = masterRec?.k === 'master' && !set.anchor
        ? { ...set, anchor: autoAnchor(masterPaperOf(masterRec as any), boxOf(piecesOf(ring(pts), true)), true) }
        : set;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'area', outline: ring(pts) }, set: finalSet });
    }),
  ],
  tools: [
    {
      id: 'fill.polygon', command: 'fill.draw', mode: 'polygon', then: 'chain',
      steps: [
        { key: 'start', ask: 'point', prompt: 'First corner' }, { key: 'second', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'Second corner' },
        { key: 'end', ask: 'point', from: 'second', fields: ['length', 'angle'], prompt: 'Next corner. Enter or the first point finishes' },
      ],
      calls(k, cursor) {
        const a = k.points.start, b = k.points.second, c = k.points.end ?? cursor;
        return b && c ? draw(k, a ? [a, b, c] : [b, c]) : null;
      },
    },
    {
      id: 'fill.rectangle', command: 'fill.draw', mode: 'rectangle', then: 'again',
      steps: [{ key: 'start', ask: 'point', prompt: 'First corner' }, { key: 'end', ask: 'point', from: 'start', fields: ['width', 'height'], prompt: 'Opposite corner' }],
      calls(k, cursor) {
        const a = k.points.start, b = k.points.end ?? cursor;
        return a && b ? draw(k, [a, [b[0], a[1]], b, [a[0], b[1]]]) : null;
      },
    },
    circleTool('fill.draw', 'area', (k, { path, turns }) => draw(k, path).map(c => ({ ...c, args: { ...c.args, turns } }))),
  ],
};
export default spec;
