/** Section and elevation: a line that looks at the building. Outside the building nothing is cut, and that is an elevation. */
import '../../abilities/looks';
import type { ElementRecord, LayerRecord, ModelView, ModuleSpec, PartRef, Piece, PlanItem, Pt, ToolInput, ToolSpec, ToolStep, Vec } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { gap, no } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, growBox } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'section', LAYER = 'l-potongan', R = 4;
const lineOf = (el: { readonly shape: unknown }): Piece => { const { pts } = el.shape as { pts: readonly Pt[] }; return { a: pts[0]!, b: pts[1]!, turn: 0 }; };

/** The first name that isn't used yet: A, B, up to Z, then AA; or 1, 2 and on. */
function free(look: ModelView, marker: string, wish?: string): string {
  const used = new Set([...look.store.project.records.values()].flatMap(r => r.k === KIND && ((r as ElementRecord).set?.marker ?? 'section') === marker ? [String((r as ElementRecord).set?.name)] : []));
  if (wish && !used.has(wish)) return wish;
  for (let i = 0; ; i++) { const n = marker === 'elevation' ? String(i + 1) : (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26); if (!used.has(n)) return n; }
}
const circle = (c: Pt): Piece[] => { const a: Pt = [c[0] - R, c[1]], b: Pt = [c[0] + R, c[1]]; return [{ a, b, turn: 180 }, { a: b, b: a, turn: 180 }]; };

const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the line' };
const end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the line' };
const toward: ToolStep = { key: 'toward', ask: 'point', prompt: 'Click the side it looks to' };
const tool = (id: string): ToolSpec => ({
  id, command: id, then: 'again', steps: [start, end, toward],
  calls(k: ToolInput, cursor) {
    const a = k.points.start, b = k.points.end ?? cursor, to = k.points.end && (k.points.toward ?? cursor), { set, layer } = k.settings;
    return a && b ? [{ cmd: id, args: { path: [a, b], story: k.story, set, ...(to && { toward: to }), ...(layer && { layer }) } }] : null;
  },
});
const command = (name: string, marker: string) => model(name, 'path:points toward?:point layer?:layer story?:story set?:settings', (tx, a, look) => {
  const given = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, given), [from, to] = a.path as Pt[];
  if (bad) return bad;
  if (!from || !to || a.path.length > 2) return no('bad-argument', 'This line has two points.');
  if (gap(from, to) < 1) return no('zero-size', 'The two ends of the line are the same point.');
  if (!tx.get(LAYER)) tx.put({ k: 'layer', id: LAYER, name: 'Sections and elevations' });
  const layer = look.store.get(a.layer ?? LAYER) as LayerRecord | undefined;
  if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
  const look1 = a.toward ? (band.st({ a: from, b: to, turn: 0 }, a.toward as Pt)[1] >= 0 ? 'left' : 'right') : given.looks ?? 'left';
  ensureDefaults(tx, spec);
  const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
  tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts: [from, to] }, set: { ...given, marker, looks: look1, name: free(look, marker, given.name) } });
});

const spec: ModuleSpec = {
  kind: KIND, name: 'Section', version: 1, api: 1, base: 'path', shapeRule: { segments: 'one', curved: false }, idPrefix: 'sc', labelPrefix: '', defaultLayer: LAYER,
  offers: ['looks'],
  settings: [
    { key: 'name', type: 'text', initial: '', group: 'info', placed: true },
    { key: 'looks', type: 'side', initial: 'left', group: 'position', placed: true },
    { key: 'depth', type: 'mm', initial: 0, min: 0, max: 1000000, group: 'shape', zero: 'Everything' },
    { key: 'width', type: 'choice', choices: ['everything', 'line'], initial: 'everything', group: 'shape' },
    { key: 'marker', type: 'choice', choices: ['section', 'elevation'], initial: 'section', group: 'look', placed: true },
    { key: 'roomLabels', type: 'yes-no', initial: true, group: 'look' },
    { key: 'labelAt', type: 'object', initial: {}, group: 'info', quiet: true },
  ],
  place(el) {
    const p = lineOf(el), name = String(el.set.name);
    return {
      box: growBox(boxOf([p]), R * 250), z: [0, 0],
      offers: { looks: { line: el.set.looks === 'right' ? band.reverse(p) : p, depth: el.set.depth as number, cropped: el.set.width === 'line', title: el.set.marker === 'elevation' ? (name.length > 2 ? `${name} elevation` : `Elevation ${name}`) : `Section ${name}-${name}` } },
    };
  },
  build(el, placed) {
    const p = lineOf(el);
    return {
      offers: placed.offers, quantities: [], issues: [], parts: [{ name: 'ref', at: p }],
      handles: [{ name: 'end.start', at: p.a, kind: 'end' }, { name: 'end.end', at: p.b, kind: 'end' }, { name: 'middle', at: band.at(p, band.length(p) / 2, 0), kind: 'middle' }],
    };
  },
  plan(el) {
    const p = lineOf(el), d = band.directionAt(p, 0), k = el.set.looks === 'right' ? -1 : 1, v: Vec = [-d[1] * k, d[0] * k], alone = el.set.marker === 'elevation';
    const out: PlanItem[] = [{ t: 'line', pieces: [p], pen: 'reference' }];
    // Paper millimetres: a bubble with its name and a solid point toward the side it looks to.
    for (const [at, way] of alone ? [[band.at(p, band.length(p) / 2, 0), 0]] as const : [[p.a, -1], [p.b, 1]] as const) {
      const c: Pt = [at[0] + d[0] * way * R, at[1] + d[1] * way * R], h = R * Math.SQRT1_2, tip: Pt = [c[0] + v[0] * R * Math.SQRT2, c[1] + v[1] * R * Math.SQRT2];
      const l: Pt = [c[0] + (v[0] - d[0]) * h, c[1] + (v[1] - d[1]) * h], r: Pt = [c[0] + (v[0] + d[0]) * h, c[1] + (v[1] + d[1]) * h], ring = circle(c);
      out.push(
        { t: 'fill', fill: 'white', mat: '', region: [ring], paper: at, over: true }, { t: 'line', pieces: ring, pen: 'edge', paper: at, over: true },
        { t: 'fill', fill: 'cut', mat: '', region: [[{ a: tip, b: l, turn: 0 }, { a: l, b: r, turn: -90 * k }, { a: r, b: tip, turn: 0 }]], paper: at, over: true },
        { t: 'text', at: [c[0], c[1] - 1.25], text: String(el.set.name), size: 3.5, angle: 0, align: 'centre', paper: at });
    }
    return out;
  },
  // What was drawn in the picture belongs to it, so it goes with it.
  follow(tx, look, changed) {
    const gone = new Set([...changed].flatMap(([id, c]) => c.before?.k === KIND && !c.after ? [id] : []));
    if (gone.size) for (const r of look.store.project.records.values()) if ('shape' in r && gone.has((r as ElementRecord).story)) tx.remove(r.id);
  },
  commands: [
    command('section.draw', 'section'), command('elevation.draw', 'elevation'),
    model('elevation.four', 'layer?:layer story?:story set?:settings', (tx, a, look) => {
      const given = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, given);
      if (bad) return bad;
      if (!tx.get(LAYER)) tx.put({ k: 'layer', id: LAYER, name: 'Sections and elevations' });
      const layer = look.store.get(a.layer ?? LAYER) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of look.store.project.records.values()) {
        if (!('shape' in r) || look.store.element(r.story) || !look.modules.get(r.k)?.offers.includes('volume')) continue;
        const l = look.store.get(r.layer ?? look.modules.get(r.k)?.defaultLayer ?? '') as LayerRecord | undefined;
        if (l?.hidden) continue;
        const b = look.derive.of(r.id)?.placed.box;
        if (b?.every(Number.isFinite)) { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
      }
      if (!Number.isFinite(x0)) return no('not-found', 'Draw the building first; there is nothing to place elevations around.');
      const used = new Set([...look.store.project.records.values()].flatMap(r => r.k === KIND && (r as ElementRecord).set?.marker === 'elevation' ? [String((r as ElementRecord).set?.name)] : []));
      const pick = (base: string) => { let n = base; for (let i = 2; used.has(n); i++) n = `${base} ${i}`; used.add(n); return n; };
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id, OFF = 3000;
      const sides: readonly (readonly [string, readonly [Pt, Pt]])[] = [
        ['Front', [[x0, y0 - OFF], [x1, y0 - OFF]]],
        ['Right side', [[x1 + OFF, y0], [x1 + OFF, y1]]],
        ['Back', [[x1, y1 + OFF], [x0, y1 + OFF]]],
        ['Left side', [[x0 - OFF, y1], [x0 - OFF, y0]]],
      ];
      for (const [label, pts] of sides) {
        tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts }, set: { ...given, marker: 'elevation', looks: 'left', name: pick(label) } });
      }
    }),
    model('section.flip', 'els:elements', (tx, a, look) => {
      for (const { el: id } of a.els as PartRef[]) {
        const el = look.store.element(id)!;
        if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? id} isn't a section or an elevation.`);
        tx.patchSettings(id, { looks: el.set?.looks === 'right' ? 'left' : 'right' });
      }
    }),
    model('section.roomLabel', 'section:element room:element at?:point reset?:yes-no', (tx, a, look) => {
      const sec = look.store.element((a.section as PartRef).el);
      if (sec?.k !== KIND) return no('not-for-this-element', 'Name the section or elevation.');
      const roomId = (a.room as PartRef).el, cur = { ...((sec.set?.labelAt as Record<string, Pt> | undefined) ?? {}) };
      if (a.reset) delete cur[roomId];
      else if (a.at) cur[roomId] = a.at as Pt;
      tx.patchSettings(sec.id, { labelAt: cur });
    }),
  ],
  tools: [
    tool('section.draw'),
    tool('elevation.draw'),
    { id: 'elevation4.place', command: 'elevation.four', then: 'finish', steps: [], calls: (k: ToolInput) => [{ cmd: 'elevation.four', args: { story: k.story, ...(k.settings.layer && { layer: k.settings.layer }) } }] },
  ],
  contextMenu: [{ label: 'Flip', cmd: 'section.flip' }],
};
export default spec;
