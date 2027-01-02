/** Strip foundation under walls: river stone with sloping sides or a concrete strip, its beds, and the tie beam (sloof) on top. One strip carries a whole run of walls, one wall per segment. */
import type { ArgValue, Ask, CommandCall, ElementRecord, Id, LayerRecord, Loop, Mesh, Mm, ModelView, ModuleSpec, PartRef, PathShape, Piece, Placed, PlanItem, Pt, ResolvedElement, Solid, StoryRecord, ToolInput, Tx, ZRange } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { checkSet, idsOf, model } from '../../core/command/list';
import { gap, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';

const KIND = 'stripfooting';
const num = (el: ResolvedElement, key: string) => el.set[key] as number;

/** One wall of a run, by its middle line. Without an id it is a stretch whose wall is gone. */
interface Line { readonly id?: Id; readonly p: Piece; readonly half: Mm }
const flip = (l: Line): Line => ({ ...l, p: { a: l.p.b, b: l.p.a, turn: -l.p.turn } });
function lineOf(id: Id, look: ModelView): Line | null {
  const h = look.derive.of(id)?.placed.offers.hosting;
  if (!h || h.axis.length !== 1) return null;
  const mid = (h.across[0] + h.across[1]) / 2;
  return { id, p: band.parallel(h.axis[0]!, mid) ?? h.axis[0]!, half: (h.across[1] - h.across[0]) / 2 };
}
const meets = (a: Line, b: Line, p: Pt, q: Pt) => gap(p, q) <= a.half + b.half + 1;
/** Walls that run on into each other, each list in order. */
function runs(lines: readonly Line[]): { readonly run: Line[]; readonly closed: boolean }[] {
  const left = [...lines], out: { run: Line[]; closed: boolean }[] = [];
  while (left.length) {
    const run = [left.shift()!];
    for (let more = true; more;) {
      more = false;
      for (const [i, l] of left.entries()) {
        const last = run.at(-1)!, first = run[0]!;
        if (meets(last, l, last.p.b, l.p.a)) run.push(l);
        else if (meets(last, l, last.p.b, l.p.b)) run.push(flip(l));
        else if (meets(first, l, first.p.a, l.p.b)) run.unshift(l);
        else if (meets(first, l, first.p.a, l.p.a)) run.unshift(flip(l));
        else continue;
        left.splice(i, 1);
        more = true;
        break;
      }
    }
    out.push({ run, closed: run.length > 2 && meets(run[0]!, run.at(-1)!, run[0]!.p.a, run.at(-1)!.p.b) });
  }
  return out;
}
/** Where two middle lines meet: the corner of the strip. */
function corner(a: Line, b: Line): Pt {
  const p = a.p.b, q = b.p.a, mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  if (a.p.turn || b.p.turn) return mid;
  const u = [a.p.b[0] - a.p.a[0], a.p.b[1] - a.p.a[1]] as const, v = [b.p.b[0] - b.p.a[0], b.p.b[1] - b.p.a[1]] as const, d = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(d) < 1e-3 * Math.hypot(...u) * Math.hypot(...v)) return mid;
  const t = ((b.p.a[0] - a.p.a[0]) * v[1] - (b.p.a[1] - a.p.a[1]) * v[0]) / d, x: Pt = [a.p.a[0] + u[0] * t, a.p.a[1] + u[1] * t];
  return gap(x, mid) < 4 * (a.half + b.half + 1) ? x : mid;
}
function pathOf({ run, closed }: { run: Line[]; closed: boolean }): Pick<PathShape, 'pts' | 'turns'> {
  const n = run.length, first = closed ? corner(run[n - 1]!, run[0]!) : run[0]!.p.a, turns = run.map((l) => l.p.turn);
  return { pts: [first, ...run.slice(1).map((l, i) => corner(run[i]!, l)), closed ? first : run[n - 1]!.p.b], ...(turns.some((t) => t) && { turns }) };
}
const linksOf = (run: readonly Line[]): { readonly [name: string]: PartRef } => Object.fromEntries(run.flatMap((l, i) => (l.id ? [[`on.${i}`, { el: l.id }]] : [])));
/** The line of a run lies on the same side of its walls as it does on the strip: at their outer face, in the middle, or at their inner face. */
const at = (x: { run: Line[]; closed: boolean }, el: Pick<ElementRecord, 'set'>) => { const s = leanOf(el.set?.refLine); return s ? { ...x, run: x.run.map((l) => ({ ...l, p: band.parallel(l.p, s * l.half) ?? l.p })) } : x; };
/** 1: the strip lies to the right of its line, -1: to its left. */
const leanOf = (ref: unknown) => (ref === 'outside' ? 1 : ref === 'inside' ? -1 : 0);
const sameShape = (a: PathShape, b: Pick<PathShape, 'pts' | 'turns'>) => a.pts.length === b.pts.length && a.pts.every((p, i) => gap(p, b.pts[i]!) < 1) && b.pts.slice(1).every((_, i) => Math.abs((a.turns?.[i] ?? 0) - (b.turns?.[i] ?? 0)) < 0.01);

/** The line as points, bends in short pieces; of a closed one the last is the first. */
const pointsOf = (s: PathShape): Pt[] => piecesOf(s, false).flatMap((p, k) => {
  const n = p.turn ? Math.max(2, Math.ceil(Math.abs(p.turn) / 7.5)) : 1;
  return [...(k ? [] : [p.a]), ...Array.from({ length: n }, (_, i): Pt => (i === n - 1 ? p.b : band.at(p, band.length(p) * (i + 1) / n, 0)))];
});
/** The line moved sideways to the left, with clean corners. */
function aside(pts: readonly Pt[], t: number): Pt[] {
  const n = pts.length, closed = n > 3 && gap(pts[0]!, pts[n - 1]!) < 1;
  const dir = (i: number): Pt => { const a = pts[i]!, b = pts[i + 1]!, l = gap(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  return pts.map((p, i) => {
    const before = i > 0 ? dir(i - 1) : closed ? dir(n - 2) : dir(0), after = i < n - 1 ? dir(i) : closed ? dir(0) : dir(n - 2);
    // Never further out than three times the distance, in a sharp corner.
    const k = Math.max(1 + before[0] * after[0] + before[1] * after[1], 0.22);
    return [p[0] - t * (before[1] + after[1]) / k, p[1] + t * (before[0] + after[0]) / k];
  });
}
interface Bar { readonly name: string; readonly z: ZRange; readonly foot: Mm; readonly top: Mm; readonly mat: string }
interface Form { readonly lean: number; readonly pts: readonly Pt[]; readonly closed: boolean; readonly length: Mm; readonly bars: readonly Bar[]; readonly z: ZRange }
type Solved = Placed & { readonly f: Form };
function formOf(el: ResolvedElement, ask: Ask): Form {
  const pts = aside(pointsOf(el.shape as PathShape), num(el, 'aside')), closed = pts.length > 3 && gap(pts[0]!, pts.at(-1)!) < 1;
  const lean = leanOf(el.set.refLine), beds = (lean ? 1 : 2) * num(el, 'sticksOut');
  const feet = Object.values(el.links ?? {}).flatMap((l) => ask.of(l.el, 'hosting')?.z[0] ?? []), top = (feet.length ? Math.min(...feet) : 0) + num(el, 'top');
  const sloof = num(el, 'sloofHeight'), body = top - sloof, low = body - num(el, 'height'), concrete = el.set.sort === 'concrete', plate = Math.min(num(el, 'plate'), num(el, 'height')), foot = num(el, 'width'), head = Math.min(foot, num(el, 'topWidth'));
  const bars: Bar[] = [];
  if (sloof) bars.push({ name: 'sloof', z: [body, top], foot: num(el, 'sloofWidth'), top: num(el, 'sloofWidth'), mat: String(el.set.cast) });
  if (concrete) {
    if (low + plate < body) bars.push({ name: 'body', z: [low + plate, body], foot: head, top: head, mat: String(el.set.cast) });
    bars.push({ name: 'body', z: [low, low + plate], foot, top: foot, mat: String(el.set.cast) });
  } else bars.push({ name: 'body', z: [low, body], foot, top: head, mat: String(el.set.material) });
  let z = low;
  for (const [name, mat] of [['bedding', concrete ? 'm-spesi' : 'm-kerikil'], ['sand', 'm-pasir']] as const) {
    const h = num(el, name), wide = foot + beds;
    if (h) { bars.push({ name, z: [z - h, z], foot: wide, top: wide, mat }); z -= h; }
  }
  const line = aside(pts, -lean * foot / 2);
  return { lean, pts, closed, length: line.slice(1).reduce((n, p, i) => n + gap(line[i]!, p), 0), bars, z: [z, top] };
}
const straight = (pts: readonly Pt[]): Piece[] => pts.slice(1).map((b, i) => ({ a: pts[i]!, b, turn: 0 }));
/** How far its left and right side lie from the line: square up on the side where the line is. */
const reach = (f: Form, wide: Mm) => [(1 - f.lean) * wide / 2, -(1 + f.lean) * wide / 2] as const;
/** Outline at one width: one ring, or two when the run goes all the way round. */
function rings(f: Form, wide: Mm): Loop[] {
  const [a, b] = reach(f, wide), l = aside(f.pts, a), r = aside(f.pts, b);
  return f.closed ? [straight(l), straight(r)] : [straight([...r, ...[...l].reverse(), r[0]!])];
}
function solidOf(f: Form, b: Bar): Solid {
  const n = f.closed ? f.pts.length - 1 : f.pts.length, foot = reach(f, b.foot), head = reach(f, b.top), rows = [foot[1], foot[0], head[0], head[1]].map((t) => aside(f.pts, t));
  const at = f.pts.slice(0, n).flatMap((_, i) => rows.flatMap((row, k) => [...row[i]!, b.z[k < 2 ? 0 : 1]]));
  const faces = Array.from({ length: f.closed ? n : n - 1 }, (_, i) => i).flatMap((i) => { const j = (i + 1) % n; return [0, 1, 2, 3].map((k) => { const m = (k + 1) % 4; return [i * 4 + k, j * 4 + k, j * 4 + m, i * 4 + m].reverse(); }); });
  return { solid: 'mesh', mat: b.mat, at, faces: f.closed ? faces : [...faces, [0, 1, 2, 3], [3, 2, 1, 0].map((k) => (n - 1) * 4 + k)], built: true } as Solid & Mesh;
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Strip foundation', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true }, idPrefix: 'fs', labelPrefix: 'PM', defaultLayer: 'l-kolom',
  links: [{ name: 'on', many: true, needs: 'hosting', whenGone: 'let-go', label: 'Carries' }],
  note: 'Check the size with an engineer.',
  cuts: true, offers: ['footprint', 'volume', 'axis'],
  settings: [
    { key: 'top', type: 'mm', initial: 0, min: -60000, max: 60000, group: 'position', rises: true },
    { key: 'refLine', type: 'choice', initial: 'centre', choices: ['outside', 'centre', 'inside'], group: 'position' },
    { key: 'aside', type: 'mm', initial: 0, min: -5000, max: 5000, group: 'position' },
    { key: 'sort', type: 'choice', choices: ['river stone', 'concrete'], initial: 'river stone', group: 'shape' },
    { key: 'width', type: 'mm', initial: 700, min: 100, max: 10000, group: 'shape' },
    { key: 'topWidth', type: 'mm', initial: 300, min: 50, max: 10000, group: 'shape' },
    { key: 'height', type: 'mm', initial: 700, min: 50, max: 10000, group: 'shape' },
    { key: 'plate', type: 'mm', initial: 250, min: 50, max: 5000, group: 'shape' },
    { key: 'sloofHeight', type: 'mm', initial: 200, min: 0, max: 3000, zero: 'None', group: 'shape' },
    { key: 'sloofWidth', type: 'mm', initial: 150, min: 50, max: 3000, group: 'shape' },
    { key: 'material', type: 'material', initial: 'm-batukali', group: 'build-up' },
    { key: 'cast', type: 'material', initial: 'm-beton', group: 'build-up' },
    { key: 'bedding', type: 'mm', initial: 150, min: 0, max: 1000, zero: 'None', group: 'build-up' },
    { key: 'sand', type: 'mm', initial: 50, min: 0, max: 2000, zero: 'None', group: 'build-up' },
    { key: 'sticksOut', type: 'mm', initial: 50, min: 0, max: 1000, group: 'build-up' },
  ],
  hides: (set) => [...(set.sort === 'concrete' ? ['material'] : ['plate', ...(set.sloofHeight ? [] : ['cast'])]), ...(set.sloofHeight ? [] : ['sloofWidth']), ...(set.bedding || set.sand ? [] : ['sticksOut'])],
  place(el, ask) {
    const f = formOf(el, ask), foot = rings(f, num(el, 'width')), axis = straight(f.pts);
    return { box: boxOf(rings(f, Math.max(...f.bars.map((b) => b.foot))).flat()), z: f.z, drawnBy: piecesOf(el.shape as PathShape, false), offers: { footprint: { region: foot, z: f.z[0] }, axis: { pieces: axis, z: f.pts.map(() => f.z[1]) } }, f } as Solved;
  },
  build(el, placed) {
    const { f } = placed as Solved, line = piecesOf(el.shape as PathShape, false), n = line.length;
    return {
      offers: { ...placed.offers, volume: f.bars.map((b) => solidOf(f, b)) },
      parts: [...line.map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at })), ...rings(f, num(el, 'width')).flat().map((at, k) => ({ name: `rim.${k}`, at }))],
      handles: [...[line[0]!.a, ...line.map((p) => p.b)].map((at, k) => (!k || k === n ? { name: k ? 'end.end' : 'end.start', at, kind: 'end' as const } : { name: `corner.${k}`, at, kind: 'corner' as const })), ...(n > 1 ? line.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const })) : [])],
      quantities: [
        { key: 'length', unit: 'mm', value: f.length },
        ...['body', 'sloof', 'bedding', 'sand'].flatMap((name) => { const own = f.bars.filter((b) => b.name === name); return own.length ? [{ key: name === 'body' ? 'volume' : `volume.${name}`, unit: 'm3' as const, value: own.reduce((v, b) => v + (b.foot + b.top) / 2 * (b.z[1] - b.z[0]), 0) * f.length / 1e9, mat: own[0]!.mat }] : []; }),
      ],
      issues: [],
    };
  },
  plan(el, placed, _joined, cut) {
    const { f } = placed as Solved, line = (wide: Mm, pen: 'edge' | 'skin' | 'above', more = {}): PlanItem[] => rings(f, wide).map((pieces) => ({ t: 'line', pieces, pen, ...more }));
    const foot = num(el, 'width'), head = Math.min(foot, num(el, 'topWidth')), sloof = num(el, 'sloofHeight');
    if (cut.mode !== 'down') return line(foot, 'above');
    return [
      ...line(foot, 'edge'), ...(head < foot ? line(head, 'skin') : []),
      ...(num(el, 'sticksOut') && (num(el, 'bedding') || num(el, 'sand')) ? line(foot + (f.lean ? 1 : 2) * num(el, 'sticksOut'), 'above', { when: 'fine' }) : []),
      ...(sloof ? [{ t: 'fill', fill: 'cut', mat: String(el.set.cast), region: rings(f, num(el, 'sloofWidth')), over: true } as PlanItem] : []),
    ];
  },
  /** Its walls moved, grew, were cut in two or taken away: the run is laid out again. Moved by hand, it lets its walls go. */
  follow(tx, look, changed) {
    const mine: ElementRecord[] = [];
    for (const r of look.store.project.records.values()) if (r.k === KIND) mine.push(r as ElementRecord);
    for (const el of mine) {
      const own = changed.get(el.id), links = Object.entries(el.links ?? {}).filter(([k]) => k.startsWith('on.'));
      if (!links.length) continue;
      const shape = el.shape as PathShape, old = piecesOf(shape, false), moved = links.some(([, l]) => changed.has(l.el)) || (!!own?.before && leanOf((own.before as ElementRecord).set?.refLine) !== leanOf(el.set?.refLine));
      if (!moved && (!own?.before || own.followed || sameShape((own.before as ElementRecord).shape as PathShape, shape))) continue;
      const lines: Line[] = old.map((p, k) => { const id = el.links?.[`on.${k}`]?.el; return (id && lineOf(id, look)) || { p, half: 1 }; });
      if (!moved) { if (!runs(lines).some((x) => x.run.length === lines.length && (sameShape(shape, pathOf(at(x, el))) || sameShape(shape, pathOf(at({ run: x.run.map(flip).reverse(), closed: x.closed }, el)))))) tx.patch(el.id, { links: Object.fromEntries(Object.entries(el.links!).filter(([k]) => !k.startsWith('on.'))) }); continue; }
      // A wall cut in two: the new half lies on the old line.
      for (const [id, c] of changed) {
        if (c.before || !c.after || lines.some((l) => l.id === id)) continue;
        const l = lineOf(id, look);
        if (l && old.some((p) => [l.p.a, l.p.b].every((q) => { const [s, t] = band.st(p, q); return Math.abs(t) < 2 && s > -l.half - 2 && s < band.length(p) + l.half + 2; })) && links.some(([, k]) => { const x = changed.get(k.el); return x?.before && x.after; })) lines.push(l);
      }
      for (const [i, x] of runs(lines).entries()) {
        const next = pathOf(at(x, el)), to = linksOf(x.run);
        if (i) { if (!Object.keys(to).length) continue; const { id: _, label: __, shape: ___, links: ____, ...rest } = el; tx.add({ ...rest, id: tx.newId(spec.idPrefix), links: to, shape: { base: 'path', ...next } } as ElementRecord); continue; }
        const back = { run: x.run.map(flip).reverse(), closed: x.closed };
        if (!sameShape(shape, next) && !sameShape(shape, pathOf(at(back, el)))) { tx.patchShape(el.id, { pts: next.pts, turns: next.turns ?? next.pts.slice(1).map(() => 0) } as object); tx.patch(el.id, { links: to }); }
      }
    }
  },
  commands: [
    model('stripfooting.draw', 'els?:elements run?:yes-no path?:points turns?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string | number>, bad = checkSet(spec, set), pts = (a.path ?? []) as Pt[];
      if (bad) return bad;
      const layer = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      if (pts.some((p) => !isPt(p)) || (pts.length && (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 50)))) return no('zero-size', 'A strip foundation needs a line of at least 50.');
      const taken = new Set([...look.store.project.records.values()].flatMap((r) => (r.k === KIND ? Object.values((r as ElementRecord).links ?? {}).map((l) => l.el) : [])));
      const given = a.els ? idsOf(a.els) : [], toLines = (ids: readonly Id[]) => ids.flatMap((id) => { const l = look.store.element(id)?.shape.base === 'path' ? lineOf(id, look) : null; return l ? [l] : []; });
      let walls = toLines(given);
      // The whole run the first one belongs to, among its own kind on its own floor.
      if (a.run && walls[0]) { const one = look.store.element(walls[0].id!)!; walls = runs([walls[0], ...toLines([...look.store.project.records.values()].flatMap((r) => (r.k === one.k && r.id !== one.id && (r as ElementRecord).story === one.story && !taken.has(r.id) ? [r.id] : [])))])[0]!.run; }
      const free = walls.filter((l) => !taken.has(l.id!));
      if (!pts.length && !free.length) return no('not-found', walls.length ? 'These walls already have a foundation.' : 'Click a wall, or select walls first.');
      ensureDefaults(tx, spec);
      const stories = [...look.store.project.records.values()].filter((r): r is StoryRecord => r.k === 'story');
      const put = (story: Id, shape: Pick<PathShape, 'pts' | 'turns'>, links?: { readonly [name: string]: PartRef }) => {
        const level = stories.find((s) => s.id === story)?.level ?? 0, home = stories.filter((s) => s.type === 'foundation' && s.level <= level).sort((x, y) => y.level - x.level)[0]?.id ?? story;
        // Drawn free, its top is at the floor it was drawn on.
        tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story: home, ...(a.layer && { layer: a.layer as string }), ...(links && { links }), shape: { base: 'path', ...shape }, set: links || !level ? set : { top: level, ...set } });
      };
      if (pts.length) put(a.story as string ?? stories[0]!.id, { pts, ...(a.turns && { turns: a.turns as number[] }) });
      const defaults = (look.store.get(`d-${KIND}`) as { set?: ElementRecord['set'] } | undefined)?.set;
      for (const x of runs(free)) put(look.store.element(x.run[0]!.id!)!.story, pathOf(at(x, { set: { ...defaults, ...set } })), linksOf(x.run));
    }),
  ],
  tools: (() => {
    const draw = (k: ToolInput, more: Record<string, ArgValue>): CommandCall[] => [{ cmd: 'stripfooting.draw', args: { story: k.story, set: k.settings.set, ...(k.settings.layer && { layer: k.settings.layer }), ...more } }];
    return [
      { id: 'stripfooting.run', command: 'stripfooting.draw', mode: 'all connected walls', then: 'again' as const, steps: [{ key: 'on', ask: 'element' as const, only: { base: ['path'] as const, offers: 'faces' as const }, prompt: 'Click a wall: every wall that runs on from it comes along' }], calls: (k) => (k.parts.on ? draw(k, { els: [k.parts.on.el], run: true }) : null) },
      { id: 'stripfooting.walls', command: 'stripfooting.draw', mode: 'walls', then: 'again' as const, steps: [{ key: 'on', ask: 'element' as const, only: { base: ['path'] as const, offers: 'faces' as const }, optional: true as const, prompt: 'Click a wall, or select walls first' }], calls: (k) => { const els = k.parts.on ? (k.selection.includes(k.parts.on.el) ? k.selection : [k.parts.on.el]) : k.selection; return els.length ? draw(k, { els }) : null; } },
      { id: 'stripfooting.path', command: 'stripfooting.draw', mode: 'path', then: 'again' as const, steps: [{ key: 'line', ask: 'point' as const, corners: true as const, open: true as const, prompt: 'Points of the line. Enter finishes' }], calls: (k, c) => { const path = c ? [...k.chain, c] : k.chain; return path.length > 1 && gap(path.at(-1)!, path.at(-2)!) >= 50 ? draw(k, { path }) : null; } },
      circleTool('stripfooting.draw', 'path', draw, { least: 200 }),
    ];
  })(),
};
export default spec;
