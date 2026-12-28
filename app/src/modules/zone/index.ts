/** Zone: a room. Saved as one point; the outline is found again from the faces and dividing lines around it. */
import '../../abilities/divides';
import '../../abilities/room';
import type { Ask, ElementRecord, LayerRecord, Loop, ModuleSpec, Piece, PlanItem, Pt, Region } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { gap, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxesTouch, boxOf, growBox, inLoop, loopArea } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'zone';
const REACH = 60000, CUT = 1100, NEAR = 1;

/** The smallest closed outline around p made by these lines, with what stands free inside it as holes. */
export function roomAt(lines: readonly Piece[], p: Pt): Region | null {
  const all = lines.filter(l => gap(l.a, l.b) >= NEAR || Math.abs(l.turn) > 1);
  // Cut every line where another crosses or ends on it. Only lines near each other are compared, so many walls stay quick.
  const boxes = all.map(l => growBox(boxOf([l]), NEAR));
  const parts = all.flatMap((l, i) => {
    const L = band.length(l), marks: number[] = [];
    for (const [j, m] of all.entries()) if (j !== i && boxesTouch(boxes[i]!, boxes[j]!)) for (const q of [...band.meet(l, m, false), m.a, m.b]) {
      const [s, t] = band.st(l, q);
      if (s > NEAR && s < L - NEAR && Math.abs(t) < NEAR) marks.push(s);
    }
    const u = [0, ...marks.sort((a, b) => a - b).filter((s, i, x) => !i || s - x[i - 1]! > NEAR), L];
    return u.slice(1).map((s, i): Piece => ({ a: i ? band.at(l, u[i]!, 0) : l.a, b: s === L ? l.b : band.at(l, s, 0), turn: l.turn * (s - u[i]!) / L }));
  });
  const nodes: Pt[] = [];
  const node = (q: Pt) => { const i = nodes.findIndex(n => gap(n, q) <= NEAR); return i >= 0 ? i : nodes.push(q) - 1; };
  let edges: { a: number; b: number; turn: number }[] = [];
  for (const x of parts) {
    const a = node(x.a), b = node(x.b);
    if (a === b || edges.some(e => (e.a === a && e.b === b && Math.abs(e.turn - x.turn) < 1) || (e.a === b && e.b === a && Math.abs(e.turn + x.turn) < 1))) continue;
    edges.push({ a, b, turn: x.turn });
  }
  // Lines that lead nowhere don't bound anything.
  for (let n = -1; n !== edges.length;) {
    n = edges.length;
    const use = new Map<number, number>();
    for (const e of edges) for (const i of [e.a, e.b]) use.set(i, (use.get(i) ?? 0) + 1);
    edges = edges.filter(e => use.get(e.a)! > 1 && use.get(e.b)! > 1);
  }
  const half = edges.flatMap(e => [e, { a: e.b, b: e.a, turn: -e.turn }]).map(e => {
    const piece: Piece = { a: nodes[e.a]!, b: nodes[e.b]!, turn: e.turn }, d = band.directionAt(piece, Math.min(NEAR, band.length(piece) / 2));
    return { ...e, piece, angle: Math.atan2(d[1], d[0]) };
  });
  const out = new Map<number, typeof half>();
  for (const h of half) { const l = out.get(h.a); if (l) l.push(h); else out.set(h.a, [h]); }
  for (const l of out.values()) l.sort((x, y) => x.angle - y.angle);
  const done = new Set<object>(), loops: Loop[] = [];
  for (const first of half) {
    const loop: Piece[] = [];
    for (let h = first; !done.has(h);) {
      done.add(h);
      loop.push(h.piece);
      // At the far node take the next line clockwise from the way back, which keeps the room on the left.
      const there = out.get(h.b)!, back = there.findIndex(x => x.b === h.a && Math.abs(x.turn + h.turn) < 1e-6);
      h = there[(back - 1 + there.length) % there.length]!;
    }
    if (loop.length) loops.push(loop);
  }
  const inside = (l: Loop, q: Pt) => inLoop(l, q[0], q[1]);
  const room = loops.filter(l => loopArea(l) > 1e4 && inside(l, p)).sort((a, b) => loopArea(a) - loopArea(b))[0];
  if (!room) return null;
  const size = loopArea(room);
  const free = loops.filter(l => { const A = loopArea(l); return A < -1e4 && -A < size - 1 && !inside(l.slice().reverse().map(band.reverse), p) && inside(room, band.at(l[0]!, band.length(l[0]!) / 2, 0)); });
  return [room, ...free];
}

function around(p: Pt, ask: Ask): Region | null {
  const box = [p[0] - REACH, p[1] - REACH, p[0] + REACH, p[1] + REACH] as const;
  // Only faces that are cut at plan height close a room; the edges of a floor don't.
  const lines = ask.around(box, 'faces').flatMap(x => x.value.filter(f => f.z[0] <= CUT && f.z[1] >= CUT).map(f => f.line));
  return roomAt([...lines, ...ask.around(box, 'divides').flatMap(x => x.value)], p);
}
const areaOf = (r: Region) => r.reduce((n, l) => n + loopArea(l), 0) / 1e6;
const at = (shape: unknown) => (shape as { at: Pt }).at;
const rows = (set: Record<string, unknown>, r: Region | null) =>
  [String(set.name), String(set.number), r ? `${areaOf(r).toFixed(2)} m²` : '– m²', String(set.finish)].filter(Boolean);

const spec: ModuleSpec = {
  kind: KIND, version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'z', labelPrefix: 'Z', defaultLayer: 'l-ruang',
  offers: ['room'],
  settings: [
    { key: 'name', type: 'text', initial: 'Ruang', group: 'info' },
    { key: 'number', type: 'text', initial: '', group: 'info' },
    { key: 'finish', type: 'text', initial: '', group: 'build-up' },
    { key: 'height', type: 'mm', initial: 3000, min: 1, max: 30000, group: 'shape' },
    { key: 'fill', type: 'yes-no', initial: false, group: 'look' },
    { key: 'textSize', type: 'mm', initial: 2.5, min: 1, max: 10, group: 'look' },
  ],
  place(el) {
    const [x, y] = at(el.shape);
    return { box: [x - 600, y - 400, x + 600, y + 400], z: [0, el.set.height as number], offers: {} };
  },
  build(el, placed, _joined, ask) {
    const p = at(el.shape), r = around(p, ask), [x0, y0, x1, y1] = placed.box;
    const label = piecesOf({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }, true);
    return {
      offers: r ? { room: { region: r, name: String(el.set.name), floor: 0, height: el.set.height as number } } : {},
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
