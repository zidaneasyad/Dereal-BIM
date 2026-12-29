/** Zone: a room. Saved as one point; the outline is found again from the faces and dividing lines around it. */
import '../../abilities/divides';
import '../../abilities/room';
import type { Ask, ElementRecord, LayerRecord, ModuleSpec, PlanItem, Pt, Region } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { loopArea } from '../../core/geo/region';
import { roomAt } from '../../core/geo/room';
import { cutOfStory } from '../../core/stories';
import { ensureDefaults } from '../../library/start';

const KIND = 'zone';
const REACH = 60000;

function around(p: Pt, ask: Ask): Region | null {
  const box = [p[0] - REACH, p[1] - REACH, p[0] + REACH, p[1] + REACH] as const, cutZ = cutOfStory(ask.story).z;
  // Only faces that are cut at plan height close a room; the edges of a floor don't.
  const lines = ask.around(box, 'faces').flatMap(x => x.value.filter(f => f.z[0] <= cutZ && f.z[1] >= cutZ).map(f => f.line));
  return roomAt([...lines, ...ask.around(box, 'divides').flatMap(x => x.value)], p);
}
const areaOf = (r: Region) => r.reduce((n, l) => n + loopArea(l), 0) / 1e6;
const at = (shape: unknown) => (shape as { at: Pt }).at;
const rows = (set: Record<string, unknown>, r: Region | null) =>
  [String(set.name), String(set.number), r ? `${areaOf(r).toFixed(2)} m²` : '– m²', String(set.finish)].filter(Boolean);

const spec: ModuleSpec = {
  kind: KIND, name: 'Zone', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'z', labelPrefix: 'Z', defaultLayer: 'l-ruang',
  offers: ['room'],
  settings: [
    { key: 'name', type: 'text', initial: 'Ruang', group: 'info' },
    { key: 'number', type: 'text', initial: '', group: 'info' },
    { key: 'finish', type: 'text', initial: '', group: 'build-up' },
    { key: 'height', type: 'mm', initial: 3000, min: 1, max: 30000, group: 'shape' },
    { key: 'fill', type: 'yes-no', initial: false, group: 'look' },
    { key: 'textSize', type: 'mm', initial: 2.5, min: 1, max: 10, group: 'look' },
  ],
  place(el, ask) {
    const [x, y] = at(el.shape);
    return { box: [x - 600, y - 400, x + 600, y + 400], z: [ask.story.level, ask.story.level + (el.set.height as number)], offers: {} };
  },
  build(el, placed, _joined, ask) {
    const p = at(el.shape), r = around(p, ask), [x0, y0, x1, y1] = placed.box;
    const label = piecesOf({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }, true);
    return {
      offers: r ? { room: { region: r, name: String(el.set.name), floor: ask.story.level, height: el.set.height as number } } : {},
      parts: label.map((l, i) => ({ name: `label.${i}`, at: l })),
      handles: [{ name: 'centre', at: p, kind: 'middle' }],
      quantities: r ? [{ key: 'area', unit: 'm2', value: areaOf(r) }, { key: 'perimeter', unit: 'mm', value: r.flat().reduce((n, x) => n + band.length(x), 0) }] : [],
      issues: r ? [] : [{ code: 'not-closed', level: 'warning', els: [el.id], at: p, say: `The space around ${el.set.name} isn't closed.` }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) {
    const p = at(el.shape), r = around(p, ask), size = el.set.textSize as number, text = rows(el.set, r);
    const out: PlanItem[] = r && el.set.fill ? [{ t: 'fill', fill: 'surface', mat: '', region: r, colour: '#eaf0fb' }] : [];
    text.forEach((t, i) => out.push({
      t: 'text', at: [p[0], p[1] + ((text.length - 1) / 2 - i) * size * 1.45 - size * 0.35], text: t, size, angle: 0, align: 'centre', paper: p, ...(!i && { bold: true as const }),
    }));
    return out;
  },
  commands: [
    model('zone.place', 'at:point name?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = { ...(a.set ?? {}) } as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const used = [...look.store.project.records.values()].filter((r): r is ElementRecord => r.k === KIND).map(r => Number(r.set?.number) || 0);
      set.number = String(Math.max(0, ...used) + 1);
      if (a.name) set.name = a.name;
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'point', at: a.at as Pt }, set });
    }),
  ],
  tools: [{
    id: 'zone.place', command: 'zone.place', mode: 'single', then: 'again',
    steps: [{ key: 'at', ask: 'point', prompt: 'Click inside the room' }],
    calls(k, cursor) {
      const p = k.points.at ?? cursor, { set, layer } = k.settings;
      return p ? [{ cmd: 'zone.place', args: { at: p, story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }],
  words: [{
    example: 'KM',
    match: (text, own) => own.filter(z => String(z.el.set.name).toLowerCase() === text.trim().toLowerCase())
      .map(z => ({ ref: z.el.id, short: `${z.el.set.name} ${z.el.set.number}`.trim(), at: at(z.el.shape) })),
  }],
};
export default spec;
