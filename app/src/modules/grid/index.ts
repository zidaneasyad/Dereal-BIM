/** Grid: structural axes. One element is one straight axis; its name stands in the bubbles. */
import type { DatumLine } from '../../abilities/datum';
import type { ElementRecord, Id, LayerRecord, ModelView, ModuleSpec, PartRef, Piece, PlanItem, Pt, Tx } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { gap, no } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, growBox } from '../../core/geo/region';
import { sum } from '../../core/num';
import { ensureDefaults } from '../../library/start';

const KIND = 'grid';
/** How far an axis of a set runs past the outer axes. */
const PAST = 1500;

const axisOf = (el: ElementRecord): Piece => { const s = el.shape as { pts: readonly Pt[] }; return { a: s.pts[0]!, b: s.pts[1]!, turn: 0 }; };
const nameIn = (el: ElementRecord) => String(el.set?.name ?? el.label ?? '');
const axes = (look: ModelView) => [...look.store.project.records.values()].filter((r): r is ElementRecord => r.k === KIND);
const upright = (p: Piece) => Math.abs(p.b[1] - p.a[1]) > Math.abs(p.b[0] - p.a[0]);
/** The direction in which names count up: to the right for upright axes, downward for level ones. */
function across(p: Piece): Pt {
  const d = band.directionAt(p, 0), n: Pt = [-d[1], d[0]], wrong = upright(p) ? n[0] < 0 : n[1] > 0;
  return wrong ? [-n[0], -n[1]] : n;
}
const coord = (p: Piece, n: Pt) => p.a[0] * n[0] + p.a[1] * n[1];
/** The axes parallel to this one, in the order of their names. */
function family(el: ElementRecord, look: ModelView): ElementRecord[] {
  const n = across(axisOf(el));
  return axes(look).filter(e => { const d = band.directionAt(axisOf(e), 0); return Math.abs(d[0] * n[0] + d[1] * n[1]) < 0.02; })
    .sort((a, b) => coord(axisOf(a), n) - coord(axisOf(b), n));
}
/** "3" gives "4", "Z" gives "AA". */
function after(name: string): string {
  if (/^\d+$/.test(name)) return String(Number(name) + 1);
  if (!/^[A-Z]+$/.test(name)) return `${name}'`;
  const c = [...name];
  let i = c.length - 1;
  while (i >= 0 && c[i] === 'Z') c[i--] = 'A';
  if (i < 0) return `A${c.join('')}`;
  c[i] = String.fromCharCode(c[i]!.charCodeAt(0) + 1);
  return c.join('');
}
const free = (from: string, used: Set<string>) => { let n = from; while (used.has(n)) n = after(n); used.add(n); return n; };
function spacings(text: string): number[] | null {
  const out = [0];
  for (const t of text.split(/[,;\s]+/).filter(Boolean)) {
    const v = sum(t);
    if (v === null || !(v >= 1)) return null;
    out.push(out.at(-1)! + v);
  }
  return out;
}
const rename = (tx: Tx, id: Id, name: string) => { tx.patchSettings(id, { name }); tx.patch(id, { label: name }); };

function circle(c: Pt, r: number) {
  const a: Pt = [c[0] - r, c[1]], b: Pt = [c[0] + r, c[1]];
  return [{ a, b, turn: 180 }, { a: b, b: a, turn: 180 }];
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Grid', version: 2, api: 1, base: 'path', shapeRule: { segments: 'one', curved: false }, idPrefix: 'g', labelPrefix: '', defaultLayer: 'l-grid',
  offers: ['axis', 'datum'],
  migrations: [{ from: 1, run: s => (s.showOn === undefined ? { ...s, showOn: 'own' } : s) }],
  settings: [
    { key: 'name', type: 'text', initial: '', group: 'info' },
    { key: 'bubbles', type: 'choice', choices: ['start', 'end', 'both'], initial: 'both', group: 'look' },
    { key: 'secBubbles', type: 'choice', choices: ['top', 'bottom', 'both'], initial: 'top', group: 'look' },
    { key: 'bubble', type: 'mm', initial: 8, min: 4, max: 30, group: 'look' },
    { key: 'showOn', type: 'choice', choices: ['all', 'own', 'chosen'], initial: 'all', group: 'look' },
    { key: 'showStories', type: 'object', initial: [], group: 'look', quiet: true },
    { key: 'across', type: 'text', initial: '3500, 3500', group: 'shape', tool: 'grid.set' },
    { key: 'up', type: 'text', initial: '3500, 3500', group: 'shape', tool: 'grid.set' },
  ],
  place(el) {
    const p = axisOf(el as unknown as ElementRecord);
    const on = el.set.showOn === 'own' ? 'own' : el.set.showOn === 'chosen' ? ((el.set.showStories as Id[] | undefined) ?? []) : 'all';
    const datum: DatumLine = {
      piece: p,
      label: String(el.set.name ?? ''),
      bubble: Number(el.set.bubble ?? 8),
      bubbles: (el.set.bubbles as DatumLine['bubbles']) ?? 'both',
      secBubbles: (el.set.secBubbles as DatumLine['secBubbles']) ?? 'top',
      onStories: on,
    };
    return { box: growBox(boxOf([p]), datum.bubble * 100), z: [0, 0], offers: { axis: { pieces: [p], z: [0, 0] }, datum } };
  },
  build(el, placed) {
    const p = placed.offers.axis!.pieces[0]!;
    return {
      offers: placed.offers, quantities: [], issues: [], parts: [{ name: 'ref', at: p }],
      handles: [{ name: 'end.start', at: p.a, kind: 'end' }, { name: 'end.end', at: p.b, kind: 'end' }, { name: 'middle', at: band.at(p, band.length(p) / 2, 0), kind: 'middle' }],
    };
  },
  plan(el, placed) {
    const p = placed.offers.axis!.pieces[0]!, d = band.directionAt(p, 0), size = el.set.bubble as number, r = size / 2, text = size * 0.45;
    const out: PlanItem[] = [{ t: 'line', pieces: [p], pen: 'reference' }];
    for (const [end, at, k] of [['start', p.a, -1], ['end', p.b, 1]] as const) {
      if (el.set.bubbles !== 'both' && el.set.bubbles !== end) continue;
      // Paper millimetres around the end, so the bubble keeps its size at any scale.
      const c: Pt = [at[0] + d[0] * k * r, at[1] + d[1] * k * r], ring = circle(c, r);
      out.push({ t: 'fill', fill: 'white', mat: '', region: [ring], paper: at }, { t: 'line', pieces: ring, pen: 'edge', paper: at },
        { t: 'text', at: [c[0], c[1] - text * 0.35], text: String(el.set.name), size: text, angle: 0, align: 'centre', paper: at });
    }
    return out;
  },
  commands: [
    model('grid.draw', 'path?:points origin?:point across?:text up?:text name?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const { name: _, ...set } = (a.set ?? {}) as Record<string, string>;
      const bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const used = new Set(axes(look).map(nameIn));
      const add = (from: Pt, to: Pt, name: string) => tx.add({
        k: KIND, id: tx.newId(spec.idPrefix), story, label: name, ...(a.layer && { layer: a.layer }),
        shape: { base: 'path', pts: [from, to] }, set: { ...set, name },
      });
      ensureDefaults(tx, spec);
      if (a.path) {
        const [from, to] = a.path as Pt[];
        if (!from || !to || a.path.length > 2) return no('bad-argument', 'An axis has two points.');
        if (gap(from, to) < 1) return no('zero-size', 'The two ends of the axis are the same point.');
        add(from, to, a.name || free(upright({ a: from, b: to, turn: 0 }) ? '1' : 'A', used));
        return;
      }
      if (!a.origin) return no('bad-argument', 'Give path for one axis, or origin with across and up for a set.');
      const xs = spacings(a.across ?? set.across ?? '3500, 3500'), ys = spacings(a.up ?? set.up ?? '3500, 3500');
      if (!xs || !ys) return no('bad-argument', 'Spacings are numbers in mm, such as "3500, 2000, 3500".');
      const [x, y] = a.origin as Pt, X = x + xs.at(-1)!, Y = y + ys.at(-1)!;
      // Numbers from the left with the bubble on top first; letters from the top with the bubble on the left first.
      for (const dx of xs) add([x + dx, Y + PAST], [x + dx, y - PAST], free('1', used));
      for (const dy of [...ys].reverse()) add([x - PAST, y + dy], [X + PAST, y + dy], free('A', used));
    }),
    model('grid.rename', 'el:element name:text renumber?:yes-no', (tx, a, look) => {
      const el = look.store.element((a.el as PartRef).el)!;
      if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't an axis.`);
      if (!a.name) return no('bad-argument', 'An axis needs a name.');
      if (!a.renumber) {
        if (axes(look).some(e => e.id !== el.id && nameIn(e) === a.name)) return no('bad-argument', `There is already an axis ${a.name}. Use another name, or renumber.`);
        return rename(tx, el.id, a.name);
      }
      const list = family(el, look), rest = list.slice(list.findIndex(e => e.id === el.id));
      const used = new Set(axes(look).filter(e => !rest.some(r => r.id === e.id)).map(nameIn));
      let name: string = a.name;
      for (const e of rest) { name = free(name, used); rename(tx, e.id, name); }
    }),
    model('grid.spacing', 'el:element spacing:mm one?:yes-no', (tx, a, look) => {
      const el = look.store.element((a.el as PartRef).el)!;
      if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't an axis.`);
      const list = family(el, look), i = list.findIndex(e => e.id === el.id), n = across(axisOf(el));
      if (i < 1) return no('bad-argument', 'This is the first axis. Choose a later one to set the spacing before it.');
      if (!(a.spacing >= 1)) return no('out-of-range', 'The spacing must be 1 mm or more.');
      const by = a.spacing - (coord(axisOf(el), n) - coord(axisOf(list[i - 1]!), n));
      for (const e of a.one ? [el] : list.slice(i)) tx.patchShape(e.id, { pts: (e.shape as { pts: readonly Pt[] }).pts.map((p): Pt => [p[0] + n[0] * by, p[1] + n[1] * by]) });
    }),
    model('grid.showOn', 'els:elements on:choice=all|own|chosen stories?:object', (tx, a, look) => {
      const refs = a.els as PartRef[];
      const ids = [...new Set(refs.map(r => r.el))];
      for (const id of ids) {
        const el = look.store.element(id);
        if (!el || el.k !== KIND) return no('not-for-this-element', `${el?.label ?? id} isn't an axis.`);
      }
      const list = a.on === 'chosen' && Array.isArray(a.stories) ? (a.stories as Id[]).filter(s => look.store.get(s)?.k === 'story') : [];
      for (const id of ids) tx.patchSettings(id, { showOn: a.on, ...(a.on === 'chosen' && { showStories: list }) });
    }),
  ],
  tools: [
    {
      id: 'grid.axis', command: 'grid.draw', mode: 'single', then: 'again',
      steps: [{ key: 'start', ask: 'point', prompt: 'Start of the axis' }, { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the axis' }],
      calls(k, cursor) {
        const a = k.points.start, b = k.points.end ?? cursor, { set, layer } = k.settings;
        return a && b ? [{ cmd: 'grid.draw', args: { path: [a, b], story: k.story, set, ...(layer && { layer }) } }] : null;
      },
    },
    {
      id: 'grid.set', command: 'grid.draw', mode: 'set', then: 'finish',
      steps: [{ key: 'origin', ask: 'point', prompt: 'Lower left crossing. Type the spacings across and up in the panel' }],
      calls(k, cursor) {
        const origin = k.points.origin ?? cursor, { set, layer } = k.settings;
        return origin ? [{ cmd: 'grid.draw', args: { origin, story: k.story, set, ...(layer && { layer }) } }] : null;
      },
    },
  ],
  // For an AI: "axis 3".
  words: [{
    example: 'axis 3',
    match(text, own) {
      const q = text.trim().toLowerCase().replace(/^(axis|as|grid)\s+/, '');
      return own.flatMap(({ el }) => {
        const name = String(el.set.name ?? el.label ?? ''), [a, b] = (el.shape as { pts: readonly Pt[] }).pts as [Pt, Pt];
        return name && name.toLowerCase() === q ? [{ ref: el.id, short: `Axis ${name}`, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Pt }] : [];
      });
    },
  }],
};
export default spec;
