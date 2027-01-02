/** Line: for drawing notes. With "divides" on it also closes a room where there is no wall. */
import '../../abilities/divides';
import type { LayerRecord, ModuleSpec, Pt, ToolInput, ToolStep, CommandCall, ArgValue } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, model } from '../../core/command/list';
import { autoAnchor, gap, masterPaperOf, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { storyShift, syncFollowStory } from '../../core/stories';
import { ensureDefaults } from '../../library/start';

const KIND = 'line';
const PENS = { thin: 'below', medium: 'edge', dashed: 'above', 'dash-dot': 'reference' } as const;
const ptsIn = (shape: unknown, dy = 0): Pt[] => {
  const pts = (shape as { pts: readonly Pt[] }).pts;
  return dy ? pts.map(([x, y]): Pt => [x, y + dy]) : [...pts];
};
const piecesIn = (shape: unknown, dy = 0) => piecesOf({ pts: ptsIn(shape, dy), turns: (shape as { turns?: readonly number[] }).turns }, false);

const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the line' };
const end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the line' };
const draw = (k: ToolInput, path: readonly Pt[], more: Record<string, ArgValue> = {}): CommandCall[] => {
  const { set, layer } = k.settings;
  return [{ cmd: 'line.draw', args: { path, story: k.story, set, ...(layer && { layer }), ...more } }];
};
const segment = (k: ToolInput, cursor: Pt | null) => { const a = k.points.start, b = k.points.end ?? cursor; return a && b ? draw(k, [a, b]) : null; };

const spec: ModuleSpec = {
  kind: KIND, name: 'Line', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true }, idPrefix: 'ln', labelPrefix: 'LN', defaultLayer: 'l-arsiran',
  offers: ['divides'],
  settings: [
    { key: 'pen', type: 'choice', choices: Object.keys(PENS), initial: 'thin', group: 'look' },
    { key: 'divides', type: 'yes-no', initial: false, group: 'shape' },
    { key: 'followStory', type: 'story', initial: null, group: 'position' },
    { key: 'followBase', type: 'mm', initial: null, group: 'position', quiet: true },
    { key: 'width', type: 'mm', initial: null, min: 0.05, max: 10, group: 'look', quiet: true },
    { key: 'colour', type: 'text', initial: null, group: 'look', quiet: true },
    { key: 'anchor', type: 'object', initial: null, group: 'shape', quiet: true },
    { key: 'anchors', type: 'object', initial: null, group: 'shape', quiet: true },
  ],
  place(el, ask) {
    const p = piecesIn(el.shape, storyShift(el.set, ask));
    return { box: boxOf(p), z: [0, 0], offers: el.set.divides ? { divides: p } : {} };
  },
  build(el, placed, _joined, ask) {
    const dy = storyShift(el.set, ask), p = piecesIn(el.shape, dy), pts = ptsIn(el.shape, dy);
    return {
      offers: placed.offers, issues: [],
      parts: p.map((at, i) => ({ name: p.length > 1 ? `edge.${i}` : 'ref', at })),
      handles: pts.map((at, i) => ({ name: !i ? 'end.start' : i === pts.length - 1 ? 'end.end' : `corner.${i}`, at, kind: !i || i === pts.length - 1 ? 'end' as const : 'corner' as const })),
      quantities: [{ key: 'length', unit: 'mm', value: p.reduce((n, x) => n + band.length(x), 0) }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) { return [{ t: 'line', pieces: piecesIn(el.shape, storyShift(el.set, ask)), pen: PENS[el.set.pen as keyof typeof PENS] }]; },
  follow(tx, look, changed) {
    syncFollowStory(KIND, tx, look, changed, (el, dy) => ({ pts: ptsIn(el.shape, dy) }));
  },
  commands: [
    model('line.draw', 'path:points turns?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const pts = a.path as Pt[], turns = (a.turns ?? []) as number[], onMaster = look.store.get(a.story)?.k === 'master';
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < (onMaster ? 0.2 : 1))) return no('zero-size', 'A line needs two different points.');
      if (!Array.isArray(turns) || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per piece, from -340 to 340.');
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const masterRec = look.store.get(story);
      const finalSet = masterRec?.k === 'master' && !set.anchor && !set.anchors
        ? { ...set, anchor: autoAnchor(masterPaperOf(masterRec as any), boxOf(piecesOf({ pts, turns }, false)), true) }
        : set;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts, ...(turns.some(t => t) && { turns }) }, set: finalSet });
    }),
  ],
  tools: [
    { id: 'line.chain', command: 'line.draw', mode: 'chain', then: 'chain', steps: [start, { ...end, prompt: 'Next point. Enter or the first point finishes' }], calls: segment },
    { id: 'line.single', command: 'line.draw', mode: 'single', then: 'again', steps: [start, end], calls: segment },
    {
      id: 'line.curved', command: 'line.draw', mode: 'curved', then: 'again',
      steps: [start, end, { key: 'through', ask: 'point', from: 'end', fields: ['radius'], prompt: 'A point on the curve, or type the radius' }],
      calls(k, cursor) {
        const a = k.points.start, b = k.points.end ?? cursor, on = k.points.end && (k.points.through ?? cursor);
        if (!a || !b) return null;
        if (!on) return draw(k, [a, b]);
        const side = band.st({ a, b, turn: 0 }, on)[1] >= 0 ? 'left' : 'right';
        const turn = k.numbers.radius ? band.turnForRadius(a, b, k.numbers.radius, side) ?? (side === 'left' ? -180 : 180) : band.turnThrough(a, b, on);
        return draw(k, [a, b], { turns: [turn] });
      },
    },
    circleTool('line.draw', 'path', (k, { path, turns }) => draw(k, path, { turns })),
  ],
};
export default spec;
