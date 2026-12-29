/** Dimension: a chain of points on parts of other elements, measured along one direction. It follows what it is linked to. */
import type { Ask, ElementRecord, Id, LayerRecord, ModelView, ModuleSpec, Part, PartRef, Piece, PlanItem, Pt, ResolvedElement, Vec } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { gap, no, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, growBox } from '../../core/geo/region';
import { units } from '../../core/units';
import { ensureDefaults } from '../../library/start';

const KIND = 'dimension';
const NEAR = 0.5;
/** A click on a wall may miss its body by this much. */
const REACH = 300;
/** Where on the part: its own point, an end of its line, or the distance along it. */
type On = 'a' | 'b' | number | null;

const dot = (p: Pt, v: Vec) => p[0] * v[0] + p[1] * v[1];
const mean = (pts: readonly Pt[], v: Vec) => pts.reduce((n, p) => n + dot(p, v), 0) / pts.length;
function direction(along: unknown, pts: readonly Pt[]): Vec {
  if (along === 'vertical') return [0, 1];
  if (along !== 'aligned') return [1, 0];
  const d = band.directionAt({ a: pts[0]!, b: pts[1]!, turn: 0 }, 0);
  return d[0] < -1e-9 || (Math.abs(d[0]) < 1e-9 && d[1] < 0) ? [-d[0], -d[1]] : d;
}

/** What a clicked point sits on. A face that runs across the measuring direction wins, because it decides the figure. */
function partAt(p: Pt, u: Vec, story: Id, look: ModelView): { ref: PartRef; on: On } | null {
  let best: { ref: PartRef; on: On; score: number } | null = null;
  const offer = (el: Id, part: string, on: On, score: number) => { if (!best || score < best.score) best = { ref: { el, part }, on, score }; };
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || (r as ElementRecord).story !== story) continue;
    for (const { name, at } of look.derive.of(r.id)?.built.parts ?? []) {
      if (!('turn' in at)) { if (gap(at, p) < NEAR) offer(r.id, name, null, 0.5); continue; }
      const [s, t] = band.st(at, p), L = band.length(at);
      if (Math.abs(t) >= NEAR || s < -NEAR || s > L + NEAR) continue;
      const end: On = gap(at.a, p) < NEAR ? 'a' : gap(at.b, p) < NEAR ? 'b' : s;
      const d = band.directionAt(at, Math.max(0, Math.min(L, s)));
      // The reference line of an element counts only when there is no face, and the edge of a floor only when no wall stands there.
      offer(r.id, name, end, Math.abs(d[0] * u[0] + d[1] * u[1]) + (name === 'ref' ? 0.3 : 0) + (r.shape.base === 'area' ? 0.05 : 0) + (typeof end === 'number' ? 0.1 : 0));
    }
  }
  return best;
}

/** The two ends of a clicked wall when it runs along the measuring direction, otherwise its two faces there. Both ends and both faces without a direction. */
function wallPoints(p: Pt, u: Vec | null, story: Id, look: ModelView): Pt[] {
  let best = [p], near = REACH;
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || (r as ElementRecord).story !== story) continue;
    const d = look.derive.of(r.id), strip = d?.placed.strip;
    if (!strip) continue;
    const { axis, layers } = strip, [s, t] = band.st(axis, p), t0 = layers[0]!.t0, t1 = layers.at(-1)!.t1, L = band.length(axis);
    // The wall under the click, or the closest one beside it.
    const off = Math.hypot(Math.max(0, t0 - t, t - t1), Math.max(0, -s, s - L));
    if (off >= near) continue;
    near = off;
    const at = Math.max(0, Math.min(L, s)), v = band.directionAt(axis, at), faces = d.built.parts.flatMap(x => 'turn' in x.at && x.name.startsWith('face.') ? [x.at] : []);
    const face = faces.sort((a, b) => Math.abs(band.st(a, p)[1]) - Math.abs(band.st(b, p)[1]))[0] ?? axis;
    const ends = [face.a, face.b], sides = [band.at(axis, at, t0), band.at(axis, at, t1)];
    best = !u ? [...ends, ...sides] : Math.abs(v[0] * u[0] + v[1] * u[1]) > 0.7 ? ends : sides;
  }
  return best;
}

/** The measured points where their elements are now. */
const pointsNow = (stored: readonly Pt[], on: readonly On[], links: ElementRecord['links'], partOf: (ref: PartRef) => Part | null | undefined) => stored.map((p, i): Pt => {
  const link = links?.[`to.${i}`], part = link && partOf(link), where = on[i];
  if (!part) return p;
  if (!('turn' in part.at)) return part.at;
  const line = part.at as Piece;
  return where === 'a' || where == null ? line.a : where === 'b' ? line.b : band.at(line, where, 0);
});

/** The measured points as they are now, and where the line runs. */
function measure(el: ResolvedElement, ask: Ask) {
  const stored = (el.shape as { pts: readonly Pt[] }).pts, on = el.set.on as readonly On[];
  const pts = pointsNow(stored, on, el.links, ask.part);
  const u = direction(el.set.along, stored), n: Vec = [-u[1], u[0]], level = mean(stored, n) + (el.set.offset as number);
  const marks = pts.map(p => { const q: Pt = [p[0] + n[0] * (level - dot(p, n)), p[1] + n[1] * (level - dot(p, n))]; return { p, q }; }).sort((a, b) => dot(a.q, u) - dot(b.q, u));
  return { u, n, marks };
}
const line = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });

function chain(marks: readonly { q: Pt }[], u: Vec, n: Vec, el: ResolvedElement): PlanItem[] {
  const out: PlanItem[] = [], size = el.set.textSize as number, angle = Math.atan2(u[1], u[0]) * 180 / Math.PI;
  out.push({ t: 'line', pieces: [line(marks[0]!.q, marks.at(-1)!.q)], pen: 'below' });
  // A 45 degree stroke, 2.4 paper mm, at every point.
  const d: Vec = [(u[0] + n[0]) * 0.85, (u[1] + n[1]) * 0.85];
  for (const { q } of marks) out.push({ t: 'line', pieces: [line([q[0] - d[0], q[1] - d[1]], [q[0] + d[0], q[1] + d[1]])], pen: 'edge', paper: q });
  marks.slice(1).forEach((m, i) => {
    const a = marks[i]!.q, mid: Pt = [(a[0] + m.q[0]) / 2, (a[1] + m.q[1]) / 2], length = dot(m.q, u) - dot(a, u);
    if (length < 0.5) return;
    out.push({ t: 'text', at: [mid[0] + n[0] * 0.8, mid[1] + n[1] * 0.8], text: units.show(length, el.set.unit as 'mm', el.set.unit === 'm' ? 2 : 0), size, angle, align: 'centre', paper: mid });
  });
  return out;
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Dimension', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: false }, idPrefix: 'dm', labelPrefix: 'DM', defaultLayer: 'l-dimensi',
  links: [{ name: 'to', many: true, whenGone: 'let-go' }], offers: [],
  settings: [
    { key: 'offset', type: 'mm', initial: 1000, group: 'position', placed: true },
    // 'auto' is settled when the dimension is drawn, from where the line is put.
    { key: 'along', type: 'choice', choices: ['auto', 'horizontal', 'vertical', 'aligned'], initial: 'auto', group: 'shape' },
    { key: 'unit', type: 'choice', choices: ['mm', 'cm', 'm'], initial: 'mm', group: 'look' },
    { key: 'textSize', type: 'mm', initial: 2.5, min: 1, max: 10, group: 'look' },
    { key: 'total', type: 'yes-no', initial: false, group: 'look' },
    { key: 'totalGap', type: 'mm', initial: 400, min: 1, max: 5000, group: 'look' },
    { key: 'on', type: 'object', initial: [], group: 'info' },
  ],
  place(el, ask) {
    const { marks } = measure(el, ask);
    return { box: growBox(boxOf(marks.map(m => line(m.p, m.q))), 500), z: [0, 0], offers: {} };
  },
  build(el, _placed, _joined, ask) {
    const { marks } = measure(el, ask), a = marks[0]!.q, b = marks.at(-1)!.q;
    return {
      offers: {}, quantities: [], issues: [], parts: [{ name: 'line', at: line(a, b) }],
      handles: [{ name: 'end.start', at: a, kind: 'end' }, { name: 'end.end', at: b, kind: 'end' }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) {
    const { u, n, marks } = measure(el, ask), out = chain(marks, u, n, el);
    for (const { p, q } of marks) {
      if (gap(p, q) < 1) continue;
      out.push({ t: 'line', pieces: [line(p, q)], pen: 'below' });
      const d = band.directionAt(line(p, q), 0);
      out.push({ t: 'line', pieces: [line(q, [q[0] + d[0] * 1.5, q[1] + d[1] * 1.5])], pen: 'below', paper: q });
    }
    if (el.set.total && marks.length > 2) {
      // Further from the measured points than the chain.
      const k = (el.set.totalGap as number) * (dot(marks[0]!.q, n) >= dot(marks[0]!.p, n) ? 1 : -1);
      const ends = [marks[0]!, marks.at(-1)!].map(({ q }) => ({ q: [q[0] + n[0] * k, q[1] + n[1] * k] as Pt }));
      out.push(...chain(ends, u, n, el));
    }
    return out;
  },
  commands: [
    model('dimension.draw', 'points:points sides?:points line:point along?:choice=auto|horizontal|vertical|aligned layer?:layer story?:story set?:settings', (tx, a, look) => {
      const { on: _, offset: __, ...set } = (a.set ?? {}) as Record<string, string>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id, at = a.line as Pt, walls = (a.sides ?? []) as Pt[];
      const all = (v: Vec | null) => [...(a.points as Pt[]), ...walls.flatMap(p => wallPoints(p, v, story, look))].filter((p, i, l) => !l.slice(0, i).some(q => gap(p, q) < 1));
      let pts = all(null);
      if (pts.length < 2) return no('zero-size', 'A dimension needs two different points.');
      let along = a.along ?? set.along ?? 'auto';
      if (along === 'auto') {
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const beside = at[0] < Math.min(...xs) || at[0] > Math.max(...xs), above = at[1] < Math.min(...ys) || at[1] > Math.max(...ys);
        along = above && !beside ? 'horizontal' : beside && !above ? 'vertical' : 'aligned';
        if (above && beside) along = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 'horizontal' : 'vertical';
      }
      // One slanting wall is measured along itself.
      if (!a.points.length && walls.length === 1 && Math.abs(pts[1]![0] - pts[0]![0]) > 1 && Math.abs(pts[1]![1] - pts[0]![1]) > 1) along = 'aligned';
      let u = direction(along, pts);
      pts = all(u);
      if (along === 'aligned') u = direction(along, pts);
      pts.sort((p, q) => dot(p, u) - dot(q, u));
      const n: Vec = [-u[1], u[0]];
      const found = pts.map(p => partAt(p, u, story, look));
      ensureDefaults(tx, spec);
      tx.add({
        k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }),
        links: Object.fromEntries(found.flatMap((f, i) => f ? [[`to.${i}`, f.ref]] : [])),
        shape: { base: 'path', pts },
        set: { ...set, along, offset: dot(at, n) - mean(pts, n), on: found.map(f => f?.on ?? null) },
      });
    }),
    // toggle: takes away the point or the mark that is there, or adds one.
    model('dimension.editPoints', 'el?:element add?:point remove?:count line?:point toggle?:point', (tx, a, look) => {
      const el = a.el ? tx.element((a.el as PartRef).el)! : [...look.store.project.records.values()].filter((r): r is ElementRecord => r.k === KIND)
        .sort((x, y) => Number(y.id.replace(/\D/g, '')) - Number(x.id.replace(/\D/g, '')))[0];
      if (el?.k !== KIND) return no('not-found', 'Name the dimension to change.');
      const value = (key: string) => valueOf(tx, el, spec.settings.find(d => d.key === key)!);
      const stored = (el.shape as { pts: readonly Pt[] }).pts, on = value('on') as readonly On[], u = direction(value('along'), stored), n: Vec = [-u[1], u[0]];
      let list = stored.map((p, i) => ({ p, ref: el.links?.[`to.${i}`], on: on[i] ?? null }));
      let level = mean(stored, n) + (value('offset') as number);
      if (a.line) level = dot(a.line as Pt, n);
      if (a.toggle) {
        const t = a.toggle as Pt, now = pointsNow(stored, on, el.links, ref => look.derive.of(ref.el)?.built.parts.find(x => x.name === ref.part));
        // On the dimension line itself the nearest mark is meant.
        const far = (p: Pt) => Math.abs(dot(p, u) - dot(t, u)), i = Math.abs(dot(t, n) - level) < 5 ? now.reduce((k, p, j) => far(p) < far(now[k]!) ? j : k, 0) : now.findIndex(p => gap(p, t) < 5);
        a = { ...a, ...(i < 0 ? { add: t } : { remove: i }) };
      }
      if (a.remove !== undefined) {
        if (!list[a.remove] || list.length < 3) return no('bad-argument', 'A dimension keeps two points or more; points are counted from 0.');
        list = list.filter((_, i) => i !== a.remove);
      }
      if (a.add && !stored.some(q => gap(q, a.add) < 1)) {
        const f = partAt(a.add as Pt, u, el.story, look);
        list.push({ p: a.add as Pt, ref: f?.ref, on: f?.on ?? null });
      }
      const pts = list.map(x => x.p);
      tx.patch(el.id, { links: Object.fromEntries(list.flatMap((x, i) => x.ref ? [[`to.${i}`, x.ref]] : [])) });
      tx.patchShape(el.id, { pts });
      tx.patchSettings(el.id, { on: list.map(x => x.on), offset: level - mean(pts, n) });
    }),
  ],
  tools: [{
    id: 'dimension.chain', command: 'dimension.draw', mode: 'chain', then: 'again',
    steps: [
      { key: 'points', ask: 'point', many: true, prompt: 'Click points or walls to measure. Enter, or a click beside them, ends' },
      { key: 'line', ask: 'point', prompt: 'Click where the line goes' },
    ],
    calls(k, cursor) {
      const at = k.points.line ?? cursor, { set, layer } = k.settings, sides = k.sides ?? [], points = k.chain.filter(p => !sides.includes(p));
      return at && k.chain.length ? [{ cmd: 'dimension.draw', args: { points, sides, line: at, story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }, {
    id: 'dimension.points', command: 'dimension.editPoints', mode: 'change points', then: 'again',
    steps: [{ key: 'el', ask: 'element', only: { base: ['path'] }, prompt: 'Which dimension?' }, { key: 'at', ask: 'point', prompt: 'Click a new point, or a mark on the line to remove it. Esc ends' }],
    calls(k, cursor) {
      const el = k.parts.el?.el, at = k.points.at ?? cursor;
      return el && at ? [{ cmd: 'dimension.editPoints', args: { el, toggle: at } }] : null;
    },
  }],
};
export default spec;
