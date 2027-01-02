/** Column: rectangular or round. In plan it is solid black and covers the wall lines under it. */
import { axisLinks, findAxesAt, syncAxisLinks } from '../../abilities/datum';
import '../../abilities/frame';
import '../../abilities/section';
import { heightAt } from '../../abilities/underside';
import type { Ask, ElementRecord, LayerRecord, Loop, ModuleSpec, PartRef, Piece, Placed, PlanItem, PointShape, Pt, ResolvedElement, SlopePlane, Solid, Tx, ZRange } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { gap, no, piecesOf, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { isPt } from '../../core/where';
import { type Cut, type Leaning, bodyOf, carried, holdAt, leaning, meets } from './lean';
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
  const s = el.shape as PointShape, angle = s.angle ?? 0, off = anchorOf(el.set, angle), c: Pt = [s.at[0] - off[0], s.at[1] - off[1]];
  const plaster = el.set.plaster as number, core = outline(el.set, c, angle, 0);
  const head: Pt | null = s.head && gap(s.head, s.at) >= 1 ? [s.head[0] - off[0], s.head[1] - off[1]] : null;
  return { c, angle, plaster, core, outer: plaster ? outline(el.set, c, angle, plaster) : core, head };
}
type Solved = Placed & { readonly g: ReturnType<typeof shapeOf> & { readonly lean: Leaning | null; readonly top: SlopePlane | null } };
function zOf(el: ResolvedElement, ask: Ask): ZRange {
  const base = ask.story.level + (el.set.baseOffset as number);
  const top = el.set.linkTop ? (ask.storyAbove ? ask.storyAbove.level : ask.story.level + ask.story.height) + (el.set.topOffset as number) : base + (el.set.height as number);
  return [base, Math.max(base + 1, top)];
}

function hold(tx: Tx, el: ElementRecord, end: 'foot' | 'head', on: string | null) {
  if ((el.links?.[end]?.el ?? null) === on) return;
  const { [end]: _, ...rest } = el.links ?? {}, links: Record<string, PartRef> = { ...rest, ...(on && { [end]: { el: on } }) };
  tx.patch(el.id, { links: (Object.keys(links).length ? links : null) as Record<string, PartRef> });
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Column', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'k', labelPrefix: 'C', defaultLayer: 'l-kolom',
  links: [{ name: 'axis', many: true, needs: 'datum', whenGone: 'let-go', label: 'Axes' }, { name: 'foot', whenGone: 'let-go', label: 'Foot' }, { name: 'head', whenGone: 'let-go', label: 'Head' }],
  cuts: true, offers: ['axis', 'section', 'footprint', 'faces', 'volume', 'frame'],
  settings: [
    { key: 'anchor', type: 'choice', choices: ANCHORS, initial: 'centre', group: 'position' },
    { key: 'baseOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
    { key: 'linkTop', type: 'yes-no', initial: false, group: 'position' },
    { key: 'topOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
    { key: 'profile', type: 'choice', choices: ['rectangular', 'round'], initial: 'rectangular', group: 'shape' },
    { key: 'width', type: 'mm', initial: 300, min: 50, max: 5000, group: 'shape' },
    { key: 'depth', type: 'mm', initial: 300, min: 50, max: 5000, group: 'shape' },
    { key: 'height', type: 'mm', initial: 3500, min: 1, max: 30000, group: 'shape', rises: true },
    { key: 'ends', type: 'choice', choices: ['level', 'square', 'along'], initial: 'level', per: 'end', group: 'shape' },
    { key: 'material', type: 'material', initial: 'm-beton', group: 'build-up' },
    { key: 'plaster', type: 'mm', initial: 0, min: 0, max: 100, group: 'build-up' },
  ],
  place(el, ask) {
    const own = shapeOf(el), [z0, z1] = zOf(el, ask), { at, head } = el.shape as PointShape, cuts = el.set.ends as readonly [Cut, Cut], end = own.head ?? own.c;
    const planes = [cuts[0] === 'along' ? meets(ask, own.c, z0, false) : null, cuts[1] === 'along' ? meets(ask, end, z1, true) : null] as const;
    const low = planes[0] ? heightAt(planes[0], own.c) : z0, z = [low, Math.max(low + 1, planes[1] ? heightAt(planes[1], end) : z1)] as const;
    const lean = own.head && leaning(own.c, own.head, z, cuts, planes), g = { ...own, lean, top: planes[1] }, wide = outline(el.set, [0, 0], g.angle, g.plaster);
    if (lean) {
      const w = el.set.width as number, [foot, top] = lean.rings(wide).map(r => piecesOf({ pts: r.map(p => [p[0], p[1]] as Pt) }, true)) as unknown as [Loop, Loop], axis = { a: g.c, b: g.head!, turn: 0 };
      // Beams arrive at its head.
      return { box: boxOf([...foot, ...top]), z, drawnBy: [{ a: at, b: head!, turn: 0 }], offers: { axis: { pieces: [axis], z }, footprint: { region: [foot], z: z[0] }, frame: { role: 'post', boundary: top, z, depth: z[1] - z[0], width: w } }, g } as Solved;
    }
    const w = el.set.width as number, d = el.set.profile === 'round' ? w : el.set.depth as number;
    return { box: boxOf(g.outer), z, drawnBy: [{ a: at, b: at, turn: 0 }], offers: { axis: { pieces: [{ a: g.c, b: g.c, turn: 0 }], z }, footprint: { region: [g.outer], z: z[0] }, frame: { role: 'post', boundary: g.outer, z, depth: z[1] - z[0], width: Math.max(w, d) } }, g } as Solved;
  },
  build(el, placed) {
    const g = (placed as Solved).g, z = placed.z, h = z[1] - z[0], mat = el.set.material as string;
    const slope = !g.lean && g.top && (g.top.rise[0] || g.top.rise[1]) ? { top: g.top } : {}, tall: ZRange = 'top' in slope ? [z[0], Math.max(...g.outer.flatMap(p => [p.a, band.at(p, band.length(p) / 2, 0)]).map(p => heightAt(g.top!, p)))] : z;
    const volume: Solid[] = g.lean ? [] : [{ solid: 'prism', region: [g.core], z: tall, mat, ...slope }];
    if (g.plaster && !g.lean) volume.push({ solid: 'prism', region: [g.outer, [...g.core].reverse().map(band.reverse)], z: tall, mat: 'm-plester', ...slope });
    if (g.lean) {
      const round = el.set.profile === 'round', o = (more: number) => outline(el.set, [0, 0], g.angle, more);
      volume.push(bodyOf(g.lean, o(0), mat, round));
      if (g.plaster) volume.push(bodyOf(g.lean, o(g.plaster), 'm-plester', round, o(0)));
    }
    const s = el.shape as PointShape, long = g.lean?.long ?? h, faces = g.lean ? [] : g.outer.map((line, i) => ({ part: `face.${i}`, line, z, open: 'right' as const }));
    const area = el.set.profile === 'round' ? Math.PI * ((el.set.width as number) / 2) ** 2 : (el.set.width as number) * (el.set.depth as number);
    return {
      offers: { ...placed.offers, faces, volume, section: { outline: [outline(el.set, [0, 0], 0, 0)], cover: 40 } },
      parts: [{ name: 'centre', at: g.c }, ...faces.map(f => ({ name: f.part, at: f.line }))],
      handles: [{ name: 'centre', at: s.at, kind: 'middle', acts: [g.lean ? { name: 'Move the foot', icon: 'node', part: 'foot' } : { name: 'Lean', icon: 'lean', part: 'head' }] },
        ...(g.lean ? [{ name: 'head', at: s.head!, kind: 'end' as const, z: z[1], acts: [{ name: 'Move the head', icon: 'lean', part: 'head' }, { name: 'Up and down', icon: 'updown', rises: true as const }, { name: 'Upright', icon: 'upright', call: { cmd: 'column.upright', args: { els: [el.id] } } }] }] : [])],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: 'length', unit: 'mm', value: long }, { key: 'volume', unit: 'm3', value: area * long / 1e9, mat }],
      issues: [],
    };
  },
  /** Its head or its foot to another place, and its head up and down. What it lands on holds it from then on. */
  pull(tx, el, part, { at: to, z }, look) {
    if (part !== 'head' && part !== 'foot') return false;
    const s = el.shape as PointShape, now = look.derive.of(el.id)?.placed.z, top = part === 'head';
    if (z !== undefined && top) { tx.patchSettings(el.id, { linkTop: false, height: Math.max(1, Math.round((z - (now?.[0] ?? z)) * 100) / 100) }); return; }
    if (!to) return false;
    const at = top ? s.at : to, head = top ? to : s.head ?? s.at, upright = gap(at, head) < 1;
    if (now && gap(at, head) > (now[1] - now[0]) * 5) return no('out-of-range', 'The column would lie almost flat. Use a beam, or make it higher first.');
    const held = upright ? null : holdAt(look, el, to, (now ?? [0, 0])[top ? 1 : 0]);
    tx.patchShape(el.id, { at, head: upright ? null : head } as object);
    hold(tx, el, part, held);
  },
  plan(el, placed, _joined, cut) {
    const g = (placed as Solved).g, mat = el.set.material as string;
    if (g.lean) {
      const ring = (more: number, i: 0 | 1) => piecesOf({ pts: g.lean!.rings(outline(el.set, [0, 0], g.angle, more))[i].map(p => [p[0], p[1]] as Pt) }, true), cutAt = (more: number): Loop => g.lean!.slice(outline(el.set, [0, 0], g.angle, more), cut.z);
      const under = placed.z[0] < cut.z, over = placed.z[1] > cut.z, axis = { a: g.c, b: g.head!, turn: 0 }, out: PlanItem[] = [{ t: 'line', pieces: ring(g.plaster, 0), pen: under ? 'edge' : 'above' }, { t: 'line', pieces: ring(g.plaster, 1), pen: over ? 'above' : 'edge' }, { t: 'line', pieces: [axis], pen: 'above' }];
      if (under && over) {
        if (g.plaster) out.push({ t: 'fill', fill: 'white', mat: 'm-plester', region: [cutAt(g.plaster)], over: true, when: 'fine' }, { t: 'line', pieces: cutAt(g.plaster), pen: 'edge', over: true, when: 'fine' });
        out.push({ t: 'fill', fill: 'cut', mat, region: [cutAt(0)], over: true });
      }
      return out;
    }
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
    // An end that holds on to something goes along with it.
    const moved = [...changed].filter(([, c]) => c.before && c.after && 'shape' in c.before && 'shape' in c.after && c.before.shape !== c.after.shape);
    if (moved.length) for (const r of look.store.project.records.values()) {
      const el = r.k === KIND && !changed.has(r.id) ? tx.element(r.id) : undefined, s = el?.shape as PointShape | undefined;
      if (!el || !s?.head) continue;
      const next = { at: s.at, head: s.head };
      for (const [id, c] of moved) for (const [end, key] of [['foot', 'at'], ['head', 'head']] as const) if (el.links?.[end]?.el === id) next[key] = carried((c.before as ElementRecord).shape, (c.after as ElementRecord).shape, next[key]);
      if (gap(next.at, s.at) > 1e-4 || gap(next.head, s.head) > 1e-4) tx.following(() => tx.patchShape(el.id, next));
    }
    syncAxisLinks(tx, look, changed, KIND, el => [{ prefix: 'axis', pt: (el.shape as { at: Pt }).at }], (el, [res]) => {
      const s = el.shape as { at: Pt; angle?: number }, ang = s.angle ?? 0;
      if (res && (gap(res.at, s.at) > 1e-4 || Math.abs(res.angle - ang) > 1e-4)) {
        tx.following(() => tx.patchShape(el.id, { at: res.at, angle: Math.abs(res.angle) < 1e-4 ? null : res.angle } as object));
      }
    });
  },
  commands: [
    model('column.place', 'at?:points head?:point axes?:elements angle?:deg turn?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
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
          shape: { base: 'point', at, ...(a.head && gap(a.head as Pt, at) >= 1 && { head: a.head as Pt }), ...(angle && { angle }) }, set,
          ...(axes.length && { links: axisLinks('axis', axes) }),
        });
      }
    }),
    model('column.upright', 'els:elements', (tx, a) => {
      for (const id of idsOf(a.els as PartRef[])) {
        const el = tx.element(id)!;
        if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a column.`);
        tx.patchShape(id, { head: null } as object);
        hold(tx, el, 'head', null);
      }
    }),
    // angle from upright; toward is the direction in plan it leans to.
    model('column.lean', 'els:elements angle?:deg toward?:deg', (tx, a, look) => {
      for (const id of idsOf(a.els as PartRef[])) {
        const el = tx.element(id)!, z = look.derive.of(id)?.placed.z, s = el.shape as PointShape;
        if (el.k !== KIND || !z) return no('not-for-this-element', `${el.label ?? el.id} isn't a column.`);
        const [dx, dy] = s.head ? [s.head[0] - s.at[0], s.head[1] - s.at[1]] : [0, 0], angle = a.angle ?? Math.atan2(Math.hypot(dx, dy), z[1] - z[0]) * 180 / Math.PI, way = (a.toward ?? Math.atan2(dy, dx) * 180 / Math.PI) * Math.PI / 180;
        if (Math.abs(angle) > 75) return no('out-of-range', 'A column can lean 75 degrees at most. Use a beam for something flatter.');
        const off = (z[1] - z[0]) * Math.tan(angle * Math.PI / 180);
        tx.patchShape(id, { head: Math.abs(off) < 1 ? null : [s.at[0] + Math.cos(way) * off, s.at[1] + Math.sin(way) * off] } as object);
        hold(tx, el, 'head', null);
      }
    }),
    model('column.anchor', 'els:elements anchor:choice=' + ANCHORS.join('|'), (tx, a, look) => {
      for (const id of idsOf(a.els as PartRef[])) {
        const el = tx.element(id) as ElementRecord;
        if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a column.`);
        const set = Object.fromEntries(spec.settings.map(d => [d.key, valueOf(tx, el, d)])), s = el.shape as { at: Pt; angle?: number };
        const old = anchorOf(set, s.angle ?? 0), now = anchorOf({ ...set, anchor: a.anchor }, s.angle ?? 0);
        const shift = (p: Pt): Pt => [p[0] - old[0] + now[0], p[1] - old[1] + now[1]], { head } = s as PointShape;
        tx.patchShape(id, { at: shift(s.at), ...(head && { head: shift(head) }) });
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
      id: 'column.slanted', command: 'column.place', mode: 'slanted', then: 'again',
      steps: [{ key: 'at', ask: 'point', prompt: 'Foot of the column' }, { key: 'head', ask: 'point', from: 'at', fields: ['length', 'angle'], prompt: 'Head of the column' }],
      calls(k, cursor) {
        const at = k.points.at ?? cursor, head = k.points.at && (k.points.head ?? cursor), { set, layer } = k.settings;
        return at ? [{ cmd: 'column.place', args: { at: [at], ...(head && { head }), story: k.story, set, ...(layer && { layer }) } }] : null;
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
