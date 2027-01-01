/** Text: a note of one or more lines at a point. Its size is a size on paper. */
import type { ElementRecord, LayerRecord, ModuleSpec, PartRef, PlanItem, Pt, ResolvedElement } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { autoAnchor, masterPaperOf, no, piecesOf } from '../../core/edit/transform';
import { storyShift, syncFollowStory } from '../../core/stories';
import { ensureDefaults } from '../../library/start';

const KIND = 'text';
/** A new line: a real one, or "|" typed in a one-line field. */
const lines = (el: ResolvedElement) => String(el.set.text).split(/\n|\|/);
/** The box as it looks at 1:50 (or 1:1 on paper for master layouts), only for clicking on it. */
function corners(el: ResolvedElement, dy = 0): Pt[] {
  const s = el.shape as { at: Pt; angle?: number }, a = (s.angle ?? 0) * Math.PI / 180, k = el.set.onPaper || el.set.anchor ? 1 : 50, size = (el.set.size as number) * k, l = lines(el);
  const w = Math.max(1, ...l.map(t => t.length)) * size * 0.55, x = el.set.align === 'left' ? 0 : el.set.align === 'right' ? -w : -w / 2;
  const y0 = -(l.length - 1) * size * 1.45 - size * 0.3, y1 = size;
  return ([[x, y0], [x + w, y0], [x + w, y1], [x, y1]] as const).map(([px, py]) => [s.at[0] + px * Math.cos(a) - py * Math.sin(a), s.at[1] + dy + px * Math.sin(a) + py * Math.cos(a)]);
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Text', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 't', labelPrefix: 'T', defaultLayer: 'l-teks', offers: [],
  settings: [
    { key: 'text', type: 'text', initial: 'Text', group: 'shape' },
    { key: 'size', type: 'mm', initial: 2.5, min: 1, max: 50, group: 'look' },
    { key: 'align', type: 'choice', choices: ['left', 'centre', 'right'], initial: 'left', group: 'look' },
    { key: 'bold', type: 'yes-no', initial: false, group: 'look' },
    { key: 'followStory', type: 'story', initial: null, group: 'position' },
    { key: 'followBase', type: 'mm', initial: null, group: 'position', quiet: true },
    { key: 'colour', type: 'text', initial: null, group: 'look', quiet: true },
    { key: 'anchor', type: 'object', initial: null, group: 'shape', quiet: true },
    { key: 'fitTo', type: 'object', initial: null, group: 'shape', quiet: true },
    { key: 'onPaper', type: 'yes-no', initial: false, group: 'shape', quiet: true },
  ],
  place(el, ask) {
    const c = corners(el, storyShift(el.set, ask)), xs = c.map(p => p[0]), ys = c.map(p => p[1]);
    return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], z: [0, 0], offers: {} };
  },
  build(el, _placed, _joined, ask) {
    const dy = storyShift(el.set, ask), at = (el.shape as { at: Pt }).at;
    return {
      offers: {}, quantities: [], issues: [], parts: piecesOf({ pts: corners(el, dy) }, true).map((p, i) => ({ name: `box.${i}`, at: p })),
      handles: [{ name: 'centre', at: [at[0], at[1] + dy], kind: 'middle' }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) {
    const s = el.shape as { at: Pt; angle?: number }, dy = storyShift(el.set, ask), o: Pt = [s.at[0], s.at[1] + dy];
    const angle = s.angle ?? 0, a = angle * Math.PI / 180, size = el.set.size as number;
    return lines(el).map((text, i): PlanItem => ({
      t: 'text', at: [o[0] + Math.sin(a) * i * size * 1.45, o[1] - Math.cos(a) * i * size * 1.45], text, size, angle,
      align: el.set.align as 'left', paper: o, ...(el.set.bold && { bold: true as const }),
    }));
  },
  follow(tx, look, changed) {
    syncFollowStory(KIND, tx, look, changed, (el, dy) => {
      const at = (el.shape as { at: Pt }).at;
      return { at: [at[0], at[1] + dy] };
    });
  },
  commands: [
    model('text.place', 'at?:point el?:element text?:text angle?:deg turn?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = { ...(a.set ?? {}), ...(a.text !== undefined && { text: a.text }) } as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      if (a.el) {
        const el = tx.element((a.el as PartRef).el) as ElementRecord;
        if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a text.`);
        tx.patchSettings(el.id, set);
        if (a.angle !== undefined) tx.patchShape(el.id, { angle: a.angle });
        return;
      }
      if (!a.at) return no('bad-argument', 'Give at, or el to change a text.');
      if (set.text !== undefined && !set.text.trim()) return no('bad-argument', 'The text is empty.');
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const masterRec = look.store.get(story);
      const at = a.at as Pt;
      const finalSet = masterRec?.k === 'master'
        ? { ...set, onPaper: true, ...(!set.anchor && { anchor: autoAnchor(masterPaperOf(masterRec as any), [at[0], at[1], at[0], at[1]], false) }) }
        : set;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'point', at, ...((a.angle || a.turn) && { angle: ((a.angle ?? 0) + (a.turn ?? 0)) % 360 }) }, set: finalSet });
    }),
  ],
  tools: [{
    id: 'text.place', command: 'text.place', mode: 'single', then: 'again',
    steps: [{ key: 'at', ask: 'point', prompt: 'Where the text goes. Type the words in the panel; "|" starts a new line' }],
    calls(k, cursor) {
      const at = k.points.at ?? cursor, { set, layer } = k.settings;
      return at ? [{ cmd: 'text.place', args: { at, story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }],
};
export default spec;
