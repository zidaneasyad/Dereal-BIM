/** Column: rectangular or round. In plan it is solid black and covers the wall lines under it. */
import { axisLinks, findAxesAt, syncAxisLinks } from '../../abilities/datum';
import '../../abilities/frame';
import '../../abilities/section';
import type { Ask, ElementRecord, LayerRecord, Loop, ModuleSpec, PartRef, Piece, Placed, PlanItem, Pt, ResolvedElement, Solid, ZRange } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { gap, no, piecesOf, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';

const KIND = 'column';
const ANCHORS = ['centre', 'left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];

const turned = (x: number, y: number, deg: number): Pt => {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
};
/** From the middle of the core to the anchor point, turned with the column. */
function anchorOf(set: ResolvedElement['set'], angle: number): Pt {
  const name = String(set.anchor), w = set.width as number, d = (set.profile === 'round' ? w : set.depth) as number;
  return turned(name.endsWith('left') ? -w / 2 : name.endsWith('right') ? w / 2 : 0, name.startsWith('top') ? d / 2 : name.startsWith('bottom') ? -d / 2 : 0, angle);
}
/** The outline around c, grown by `more`, counterclockwise. */
function outline(set: ResolvedElement['set'], c: Pt, angle: number, more: number): Loop {
  const at = (x: number, y: number): Pt => { const p = turned(x, y, angle); return [c[0] + p[0], c[1] + p[1]]; };
  const w = (set.width as number) / 2 + more;
  if (set.profile === 'round') return [{ a: at(-w, 0), b: at(w, 0), turn: 180 }, { a: at(w, 0), b: at(-w, 0), turn: 180 }];
  const d = (set.depth as number) / 2 + more;
  return piecesOf({ pts: [at(-w, -d), at(w, -d), at(w, d), at(-w, d)] }, true);
}
function shapeOf(el: ResolvedElement) {
  const s = el.shape as { at: Pt; angle?: number }, angle = s.angle ?? 0, off = anchorOf(el.set, angle), c: Pt = [s.at[0] - off[0], s.at[1] - off[1]];
  const plaster = el.set.plaster as number, core = outline(el.set, c, angle, 0);
  return { c, angle, plaster, core, outer: plaster ? outline(el.set, c, angle, plaster) : core };
}
type Solved = Placed & { readonly g: ReturnType<typeof shapeOf> };
function zOf(el: ResolvedElement, ask: Ask): ZRange {
  const base = ask.story.level + (el.set.baseOffset as number);
  const top = el.set.linkTop ? (ask.storyAbove ? ask.storyAbove.level : ask.story.level + ask.story.height) + (el.set.topOffset as number) : base + (el.set.height as number);
  return [base, Math.max(base + 1, top)];
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Column', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'k', labelPrefix: 'C', defaultLayer: 'l-kolom',
  links: [{ name: 'axis', many: true, needs: 'datum', whenGone: 'let-go', label: 'Axes' }],
  offers: ['axis', 'section', 'footprint', 'faces', 'volume', 'frame'],
  settings: [
    { key: 'anchor', type: 'choice', choices: ANCHORS, initial: 'centre', group: 'position' },
    { key: 'baseOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
    { key: 'linkTop', type: 'yes-no', initial: false, group: 'position' },
    { key: 'topOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
    { key: 'profile', type: 'choice', choices: ['rectangular', 'round'], initial: 'rectangular', group: 'shape' },
    { key: 'width', type: 'mm', initial: 300, min: 50, max: 5000, group: 'shape' },
    { key: 'depth', type: 'mm', initial: 300, min: 50, max: 5000, group: 'shape' },
    { key: 'height', type: 'mm', initial: 3500, min: 1, max: 30000, group: 'shape', rises: true },
    { key: 'material', type: 'material', initial: 'm-beton', group: 'build-up' },
    { key: 'plaster', type: 'mm', initial: 0, min: 0, max: 100, group: 'build-up' },
  ],
  place(el, ask) {
    const g = shapeOf(el), z = zOf(el, ask), { at } = el.shape as { at: Pt };
    const w = el.set.width as number, d = el.set.profile === 'round' ? w : el.set.depth as number;
    return { box: boxOf(g.outer), z, drawnBy: [{ a: at, b: at, turn: 0 }], offers: { axis: { pieces: [{ a: g.c, b: g.c, turn: 0 }], z }, footprint: { region: [g.outer], z: z[0] }, frame: { role: 'post', boundary: g.outer, z, depth: z[1] - z[0], width: Math.max(w, d) } }, g } as Solved;
  },
  build(el, placed) {
    const g = (placed as Solved).g, z = placed.z, h = z[1] - z[0], mat = el.set.material as string;
    const volume: Solid[] = [{ solid: 'prism', region: [g.core], z, mat }];
    if (g.plaster) volume.push({ solid: 'prism', region: [g.outer, [...g.core].reverse().map(band.reverse)], z, mat: 'm-plester' });
    const faces = g.outer.map((line, i) => ({ part: `face.${i}`, line, z, open: 'right' as const }));
    const area = el.set.profile === 'round' ? Math.PI * ((el.set.width as number) / 2) ** 2 : (el.set.width as number) * (el.set.depth as number);
    return {
      offers: { ...placed.offers, faces, volume, section: { outline: [outline(el.set, [0, 0], 0, 0)], cover: 40 } },
      parts: [{ name: 'centre', at: g.c }, ...faces.map(f => ({ name: f.part, at: f.line }))],
      handles: [{ name: 'centre', at: (el.shape as { at: Pt }).at, kind: 'middle' }],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: 'volume', unit: 'm3', value: area * h / 1e9, mat }],
      issues: [],
    };
  },
  plan(el, placed, _joined, cut) {
    const g = (placed as Solved).g, mat = el.set.material as string;
    if (cut.mode !== 'down') {
      if (placed.z[0] > cut.z) return [{ t: 'line', pieces: g.outer, pen: 'above' }];
      if (placed.z[1] < cut.z) return [{ t: 'line', pieces: g.outer, pen: 'edge' }];
    }
    if (!g.plaster) return [{ t: 'fill', fill: 'cut', mat, region: [g.core], over: true }];
    const out: PlanItem[] = [
      { t: 'fill', fill: 'cut', mat, region: [g.outer], over: true, when: 'merged' },
      { t: 'fill', fill: 'white', mat: 'm-plester', region: [g.outer], over: true, when: 'fine' },
      { t: 'fill', fill: 'cut', mat, region: [g.core], over: true, when: 'fine' },
      { t: 'line', pieces: g.outer, pen: 'edge', over: true, when: 'fine' },
    ];
    return out;
  },
  follow(tx, look, changed) {
    syncAxisLinks(tx, look, changed, KIND, el => [{ prefix: 'axis', pt: (el.shape as { at: Pt }).at }], (el, [res]) => {
      const s = el.shape as { at: Pt; angle?: number }, ang = s.angle ?? 0;
      if (res && (gap(res.at, s.at) > 1e-4 || Math.abs(res.angle - ang) > 1e-4)) {
        tx.following(() => tx.patchShape(el.id, { at: res.at, angle: Math.abs(res.angle) < 1e-4 ? null : res.angle } as object));
      }
    });
  },
  commands: [
    model('column.place', 'at?:points axes?:elements angle?:deg turn?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      let points = (a.at ?? []) as Pt[];
      if (a.axes) {
        const lines: Piece[][] = idsOf(a.axes).map(id => [...look.derive.of(id)?.placed.offers.axis?.pieces ?? []]).filter(l => l.length);
        const found: Pt[] = [];
        lines.forEach((p, i) => lines.slice(i + 1).forEach(q => {
          for (const x of p) for (const y of q) for (const at of band.meet(x, y, false)) if (!found.some(f => Math.hypot(f[0] - at[0], f[1] - at[1]) < 1)) found.push(at);
        }));
        if (!found.length) return no('not-found', 'These axes do not cross.');
        points = [...points, ...found];
      }
      if (!points.length || !points.every(isPt)) return no('bad-argument', 'Give at (points) or axes (elements with crossings).');
      ensureDefaults(tx, spec);
      const angle = ((a.angle ?? 0) + (a.turn ?? 0)) % 360;
      for (const at of points) {
        const axes = findAxesAt(look, story, at);
        tx.add({
          k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }),
          shape: { base: 'point', at, ...(angle && { angle }) }, set,
          ...(axes.length && { links: axisLinks('axis', axes) }),
        });
      }
    }),
    model('column.anchor', 'els:elements anchor:choice=' + ANCHORS.join('|'), (tx, a, look) => {
      for (const id of idsOf(a.els as PartRef[])) {
        const el = tx.element(id) as ElementRecord;
        if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a column.`);
        const set = Object.fromEntries(spec.settings.map(d => [d.key, valueOf(tx, el, d)])), s = el.shape as { at: Pt; angle?: number };
        const old = anchorOf(set, s.angle ?? 0), now = anchorOf({ ...set, anchor: a.anchor }, s.angle ?? 0);
        tx.patchShape(id, { at: [s.at[0] - old[0] + now[0], s.at[1] - old[1] + now[1]] });
        tx.patchSettings(id, { anchor: a.anchor });
      }
    }),
  ],
  tools: [
    {
      id: 'column.place', command: 'column.place', mode: 'single', then: 'again',
      steps: [{ key: 'at', ask: 'point', prompt: 'Where the column stands' }],
      calls(k, cursor) {
        const at = k.points.at ?? cursor, { set, layer } = k.settings;
        return at ? [{ cmd: 'column.place', args: { at: [at], story: k.story, set, ...(layer && { layer }) } }] : null;
      },
    },
    {
      id: 'column.crossings', command: 'column.place', mode: 'crossings', then: 'finish',
      // With axes already selected both questions are skipped.
      steps: [{ key: 'a', ask: 'element', optional: true, prompt: 'First axis' }, { key: 'b', ask: 'element', optional: true, prompt: 'Crossing axis' }],
      calls(k) {
        const picked = [k.parts.a, k.parts.b].flatMap(p => p ? [p.el] : []), axes = picked.length ? picked : k.selection, { set, layer } = k.settings;
        return axes.length > 1 ? [{ cmd: 'column.place', args: { axes, story: k.story, set, ...(layer && { layer }) } }] : null;
      },
    },
  ],
};
export default spec;
