/** Slab: a floor with a thickness. Its top is at `level` above the story. */
import '../../abilities/section';
import type { CompositeRecord, ElementRecord, LayerRecord, Loop, ModuleSpec, PartRef, PlanItem, Pt, Ring, ToolInput, ToolSpec } from '../../contracts';
import { checkSet, checkType, model } from '../../core/command/list';
import { gap, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, inLoop, loopArea } from '../../core/geo/region';
import { hatch } from '../../draw/hatch';
import { ensureDefaults } from '../../library/start';

const KIND = 'slab';
const same = (a: Pt, b: Pt) => gap(a, b) < 1;
/** Counterclockwise for the outside, clockwise for a hole. */
function loopOf(r: Ring, hole: boolean): Loop {
  const l = piecesOf(r, true);
  return loopArea(l) < 0 === hole ? l : [...l].reverse().map(band.reverse);
}
const regionOf = (shape: unknown): readonly Loop[] => {
  const s = shape as { outline: Ring; holes?: readonly Ring[] };
  return [loopOf(s.outline, false), ...(s.holes ?? []).map(h => loopOf(h, true))];
};
const thickness = (set: Record<string, unknown>, c: CompositeRecord | null) => (set.thickness as number) || (c?.skins.reduce((n, s) => n + s.t, 0) ?? 120);

const draw = (k: ToolInput, path: readonly Pt[]) => {
  const { type, layer, set } = k.settings;
  return [{ cmd: 'slab.draw', args: { path, story: k.story, set, ...(type && { type }), ...(layer && { layer }) } }];
};
const box = (a: Pt, b: Pt): Pt[] => [a, [b[0], a[1]], b, [a[0], b[1]]];
const corners = [{ key: 'start', ask: 'point' as const, prompt: 'First corner' }, { key: 'end', ask: 'point' as const, from: 'start', fields: ['width', 'height'] as const, prompt: 'Opposite corner' }];

const tools: readonly ToolSpec[] = [
  {
    id: 'slab.polygon', command: 'slab.draw', mode: 'polygon', then: 'chain',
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
    id: 'slab.rectangle', command: 'slab.draw', mode: 'rectangle', then: 'again', steps: corners,
    calls(k, cursor) {
      const a = k.points.start, b = k.points.end ?? cursor;
      return a && b ? draw(k, box(a, b)) : null;
    },
  },
  {
    id: 'slab.hole', command: 'slab.hole', mode: 'hole', then: 'finish',
    steps: [{ key: 'slab', ask: 'element', only: { base: ['area'] }, prompt: 'The slab to cut' }, ...corners],
    calls(k, cursor) {
      const el = k.parts.slab?.el, a = k.points.start, b = k.points.end ?? cursor;
      return el && a && b ? [{ cmd: 'slab.hole', args: { el, path: box(a, b) } }] : null;
    },
  },
];
const spec: ModuleSpec = {
  kind: KIND, version: 1, api: 1, base: 'area', shapeRule: { curved: true }, idPrefix: 'sl', labelPrefix: 'SL', defaultLayer: 'l-pelat',
  typeFrom: { library: 'composite', first: 'c-lantai-120' }, offers: ['volume', 'faces', 'section'],
  settings: [
    { key: 'level', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position' },
    // 0 = as thick as the composite.
    { key: 'thickness', type: 'mm', initial: 0, min: 0, max: 2000, group: 'build-up' },
    { key: 'pattern', type: 'choice', choices: ['none', '600', '400', '300'], initial: 'none', group: 'look' },
  ],
  place(el, ask) {
    const top = el.set.level as number, z = [top - thickness(el.set, el.type ? ask.composite(el.type) : null), top] as const;
    return { box: boxOf(regionOf(el.shape)[0]!), z, offers: {} };
  },
  build(el, placed, _joined, ask) {
    const region = regionOf(el.shape), c = el.type ? ask.composite(el.type) : null, [bottom, top] = placed.z, t = top - bottom;
    // Skins run from the top down.
    let z = top;
    const skins = !(el.set.thickness as number) && c ? c.skins : [{ mat: c?.skins.find(s => s.role === 'core')?.mat ?? 'm-beton', t }];
    const volume = skins.map(s => ({ solid: 'prism' as const, region, z: [z - s.t, z] as const, mat: (z -= s.t, s.mat) }));
    const faces = region.flatMap((l, r) => l.map((line, i) => ({ part: r ? `face.${r - 1}.${i}` : `face.${i}`, line, z: placed.z, open: 'right' as const })));
    const area = region.reduce((n, l) => n + loopArea(l), 0), around = region.flat().reduce((n, p) => n + band.length(p), 0);
    const half = 500, cross: Pt[] = [[-half, -t / 2], [half, -t / 2], [half, t / 2], [-half, t / 2]];
    return {
      offers: { volume, faces, section: { outline: [piecesOf({ pts: cross }, true)], cover: 20 } },
      parts: faces.map(f => ({ name: f.part, at: f.line })),
      handles: (el.shape as { outline: Ring }).outline.pts.map((at, i) => ({ name: `corner.${i}`, at, kind: 'corner' as const })),
      quantities: [{ key: 'area', unit: 'm2', value: area / 1e6 }, { key: 'volume', unit: 'm3', value: area * t / 1e9 }, { key: 'perimeter', unit: 'mm', value: around }],
      issues: [],
    };
  },
  plan(el, placed, _joined, cut, ask) {
    const region = regionOf(el.shape), [bottom, top] = placed.z, mat = (el.type && ask.composite(el.type)?.skins[0]?.mat) || 'm-beton';
    const lines = (pen: 'edge' | 'above'): PlanItem[] => region.map(l => ({ t: 'line', pieces: l, pen }));
    if (bottom >= cut.z) return lines('above');
    const out: PlanItem[] = [{ t: 'fill', fill: top > cut.z ? 'cut' : 'surface', mat, region }, ...lines('edge')];
    const step = Number(el.set.pattern);
    if (step) {
      const family = (angle: number) => ({ angle, from: [0, 0] as Pt, spacing: step });
      const h = hatch(region, 'h-tiles', 1, { k: 'hatch', id: 'h-tiles', name: 'Tiles', size: 'real', lines: [family(0), family(90)] });
      for (const s of h.lines) out.push({ t: 'line', pieces: [{ a: [s[0], s[1]], b: [s[2], s[3]], turn: 0 }], pen: 'hatch' });
    }
    for (const l of region.slice(1)) out.push({ t: 'line', pieces: [{ a: l[0]!.a, b: l[Math.floor(l.length / 2)]!.a, turn: 0 }], pen: 'below' });
    return out;
  },
  commands: [
    model('slab.draw', 'path:points type?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const path = a.path as Pt[], pts = path.filter((p, i) => !path.slice(0, i).some(q => same(p, q)));
      const set = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      // Two points add one corner to the slab that ends at the first of them: the polygon tool, click by click.
      if (path.length === 2) {
        const el = [...look.store.project.records.values()].reverse().find((r): r is ElementRecord => r.k === KIND && same((r as any).shape.outline.pts.at(-1), path[0]!));
        if (!el) return no('not-found', 'No slab ends at that point. Give three points or more to start one.');
        const old = (el.shape as { outline: Ring }).outline;
        if (!old.pts.some(q => same(q, path[1]!))) tx.patchShape(el.id, { outline: { pts: [...old.pts, path[1]!], ...(old.turns && { turns: [...old.turns, 0] }) } });
        return;
      }
      if (pts.length < 3 || Math.abs(loopArea(piecesOf({ pts }, true))) < 1e4) return no('zero-size', 'A slab needs three corners that are not in one line.');
      const type = a.type && checkType(look, spec, a.type);
      if (type && typeof type !== 'string') return type;
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), ...(type && { type }), shape: { base: 'area', outline: { pts } }, set });
    }),
    model('slab.hole', 'el:element path?:points remove?:count', (tx, a, look) => {
      const el = tx.element((a.el as PartRef).el)!;
      if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a slab.`);
      const s = el.shape as { outline: Ring; holes?: readonly Ring[] }, holes = s.holes ?? [];
      if (a.remove !== undefined) {
        if (!holes[a.remove]) return no('not-found', `There is no hole ${a.remove}. Holes are counted from 0.`);
        return tx.patchShape(el.id, { holes: holes.filter((_, i) => i !== a.remove) });
      }
      const pts = (a.path ?? []) as Pt[];
      if (pts.length < 3 || Math.abs(loopArea(piecesOf({ pts }, true))) < 1e4) return no('zero-size', 'A hole needs three corners that are not in one line.');
      const outer = piecesOf(s.outline, true);
      if (!pts.every(p => inLoop(outer, p[0], p[1]))) return no('bad-argument', 'A hole must lie inside the slab.');
      tx.patchShape(el.id, { holes: [...holes, { pts }] });
    }),
  ],
  tools,
};

export default spec;
