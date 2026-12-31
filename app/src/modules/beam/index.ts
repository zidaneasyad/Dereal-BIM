/** Beam: rectangle or steel I along a line, level or sloped, straight or curved. */
import { axisLinks, findAxesAt, syncAxisLinks } from '../../abilities/datum';
import '../../abilities/section';
import type { ArgValue, CommandCall, ElementRecord, Id, LayerRecord, Loop, ModuleSpec, PartRef, PathShape, Piece, Placed, PlanItem, Pt, ResolvedElement, SettingDef, Solid, ToolInput, ToolStep } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { pushEdges } from '../../core/edit/stretch';
import { gap, no, piecesOf, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const KIND = 'beam';
const LEVEL: SettingDef = { key: 'level', type: 'mm', initial: 3500, min: -30000, max: 30000, group: 'position', rises: true };
type Z = readonly [top: number, bottom: number];
/** A stretch of one segment over which top and bottom run evenly. f0, f1: fractions of the segment. */
interface Run { readonly k: number; readonly f0: number; readonly f1: number; readonly z0: Z; readonly z1: Z }

/** Lowest and highest t: the drawn line is the middle or the named side of the beam. */
function across(set: ResolvedElement['set']): readonly [number, number] {
  const w = set.width as number;
  return set.ref === 'left' ? [-w, 0] : set.ref === 'right' ? [0, w] : [-w / 2, w / 2];
}
/** Web and flange of an I, kept inside the outer size. */
function steel(set: ResolvedElement['set']) {
  const w = set.width as number, h = set.height as number;
  return { web: Math.min(set.web as number, w), flange: Math.min(set.flange as number, h / 2 - 0.5) };
}

/** The line at distance t, with a clean mitre at the corners. */
const sideOf = (s: PathShape, pieces: readonly Piece[], t: number): readonly Piece[] => {
  const ring = t && pieces.length > 1 ? pushEdges({ pts: s.pts, ...(s.turns && { turns: s.turns }) }, false, pieces.map(() => t)) : null;
  return ring ? piecesOf(ring, false) : pieces.map(p => band.parallel(p, t) ?? p);
};

function shapeOf(el: ResolvedElement, level: number) {
  const s = el.shape as PathShape, set = el.set, pieces = piecesOf(s, false), [t0, t1] = across(set), depth = set.height as number;
  const mid = sideOf(s, pieces, (t0 + t1) / 2), long = pieces.map(band.length), total = long.reduce((n, x) => n + x, 0);
  const before = long.map((_, k) => long.slice(0, k).reduce((n, x) => n + x, 0));
  const zs = pieces.map((_, k) => [0, 1].map(i => level + (s.heights?.[k + i] ?? (set.level as number))) as [number, number]);
  const up = set.at === 'bottom' ? depth : 0;
  /** Height of an edge changed with "Slope or step an edge", at fraction f. within tells which step applies. */
  const edge = (name: string, k: number, f: number, within: number, normal: number) => {
    const c = el.edges[name];
    if (c && 'slope' in c) return level + c.slope[0] + (c.slope[1] - c.slope[0]) * (before[k]! + long[k]! * f) / total;
    if (c && 'steps' in c) return level + (c.steps.filter(x => x.s <= before[k]! + long[k]! * within).at(-1) ?? c.steps[0]!).z;
    return normal;
  };
  const steps = Object.values(el.edges).flatMap(c => c && 'steps' in c ? c.steps.map(x => x.s) : []);
  const runs: Run[] = pieces.flatMap((p, k) => {
    const sloped = zs[k]![0] !== zs[k]![1] || Object.values(el.edges).some(c => c && 'slope' in c);
    const n = p.turn && sloped ? Math.ceil(Math.abs(p.turn) / 7.5) : 1;
    const cuts = [...new Set([...Array.from({ length: n + 1 }, (_, i) => i / n), ...steps.map(x => (x - before[k]!) / long[k]!).filter(f => f > 0 && f < 1)])].sort((a, b) => a - b);
    return cuts.slice(1).map((f1, i): Run => {
      const f0 = cuts[i]!, z = (f: number): Z => {
        const top = edge('top', k, f, (f0 + f1) / 2, zs[k]![0] + (zs[k]![1] - zs[k]![0]) * f + up);
        return [top, Math.min(edge('bottom', k, f, (f0 + f1) / 2, top - depth), top - 1)];
      };
      return { k, f0, f1, z0: z(f0), z1: z(f1) };
    });
  });
  const heights = runs.flatMap(r => [...r.z0, ...r.z1]);
  return { s, pieces, mid, runs, t0, t1, R: sideOf(s, pieces, t0), L: sideOf(s, pieces, t1), z: [Math.min(...heights), Math.max(...heights)] as const };
}
type Solved = Placed & { readonly g: ReturnType<typeof shapeOf> };

const partOf = (p: Piece, f0: number, f1: number): Piece => {
  const L = band.length(p), at = (f: number): Pt => f === 0 ? p.a : f === 1 ? p.b : band.at(p, L * f, 0);
  return { a: at(f0), b: at(f1), turn: p.turn * (f1 - f0) };
};
const straight = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });
/** One strip of the profile (right and left side lines) between two depths, as prisms. */
function strip(g: ReturnType<typeof shapeOf>, right: number, left: number, z: (at: Z) => Z, mat: string) {
  const R = right === g.t0 ? g.R : sideOf(g.s, g.pieces, right), L = left === g.t1 ? g.L : sideOf(g.s, g.pieces, left), solids: Solid[] = [];
  let volume = 0;
  for (const r of g.runs) {
    let a = partOf(R[r.k]!, r.f0, r.f1), b = partOf(L[r.k]!, r.f0, r.f1);
    const c = partOf(g.mid[r.k]!, r.f0, r.f1), [top0, low0] = z(r.z0), [top1, low1] = z(r.z1), level = top0 === top1 && low0 === low1;
    // A sloped face is one plane, so a sloped part of a curve is straight.
    if (!level) { a = straight(a.a, a.b); b = straight(b.a, b.b); }
    const loop: Loop = [a, straight(a.b, b.b), band.reverse(b), straight(b.a, a.a)];
    const run = gap(c.a, c.b), u = [(c.b[0] - c.a[0]) / run, (c.b[1] - c.a[1]) / run] as const;
    const plane = (from: number, to: number) => ({ at: c.a, z: from, rise: [u[0] * (to - from) / run, u[1] * (to - from) / run] as const });
    solids.push({ solid: 'prism', region: [loop], z: [Math.min(low0, low1), Math.max(top0, top1)], mat, ...(!level && { top: plane(top0, top1), bottom: plane(low0, low1) }) });
    volume += (left - right) * band.length(partOf(g.mid[r.k]!, r.f0, r.f1)) * (top0 - low0 + top1 - low1) / 2;
  }
  return { solids, volume };
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Beam', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true, heights: true }, idPrefix: 'bm', labelPrefix: 'B', defaultLayer: 'l-balok',
  links: [{ name: 'start', many: true, needs: 'datum', whenGone: 'let-go', label: 'Start' }, { name: 'end', many: true, needs: 'datum', whenGone: 'let-go', label: 'End' }],
  offers: ['axis', 'section', 'volume'],
  settings: [
    { key: 'ref', type: 'choice', choices: ['left', 'centre', 'right'], initial: 'centre', group: 'position' },
    { key: 'at', type: 'choice', choices: ['top', 'bottom'], initial: 'top', group: 'position' },
    LEVEL,
    { key: 'profile', type: 'choice', choices: ['rectangle', 'I'], initial: 'rectangle', group: 'shape' },
    { key: 'width', type: 'mm', initial: 200, min: 20, max: 5000, group: 'shape' },
    { key: 'height', type: 'mm', initial: 400, min: 20, max: 5000, group: 'shape', rises: true },
    { key: 'web', type: 'mm', initial: 8, min: 1, max: 500, group: 'shape' },
    { key: 'flange', type: 'mm', initial: 13, min: 1, max: 500, group: 'shape' },
    { key: 'material', type: 'material', initial: 'm-beton', group: 'build-up' },
    { key: 'centreline', type: 'yes-no', initial: false, group: 'look' },
    { key: 'showSize', type: 'yes-no', initial: false, group: 'look' },
    { key: 'mark', type: 'text', initial: 'B1', group: 'info' },
  ],
  place(el, ask) {
    const level = ask.story.level, g = shapeOf(el, level);
    return {
      box: boxOf([...g.R, ...g.L]), z: g.z, drawnBy: g.pieces,
      offers: { axis: { pieces: g.pieces, z: g.s.pts.map((_, i) => level + (g.s.heights?.[i] ?? (el.set.level as number))) } }, g,
    } as Solved;
  },
  build(el, placed) {
    const g = (placed as Solved).g, set = el.set, mat = set.material as string, w = set.width as number, h = set.height as number, i = set.profile === 'I';
    const { web, flange } = steel(set), m = (g.t0 + g.t1) / 2;
    const strips = i ? [
      strip(g, g.t0, g.t1, ([top]) => [top, top - flange], mat),
      strip(g, m - web / 2, m + web / 2, ([top, low]) => [top - flange, low + flange], mat),
      strip(g, g.t0, g.t1, ([, low]) => [low + flange, low], mat),
    ] : [strip(g, g.t0, g.t1, at => at, mat)];
    const x = w / 2, y = h / 2, c = web / 2, d = y - flange;
    const profile: readonly Pt[] = i
      ? [[-x, -y], [x, -y], [x, -d], [c, -d], [c, d], [x, d], [x, y], [-x, y], [-x, d], [-c, d], [-c, -d], [-x, -d]]
      : [[-x, -y], [x, -y], [x, y], [-x, y]];
    const n = g.pieces.length, ends = g.s.pts;
    const length = g.mid.reduce((sum, p, k) => {
      const own = g.runs.filter(r => r.k === k);
      return sum + Math.hypot(band.length(p), own.at(-1)!.z1[0] - own[0]!.z0[0]);
    }, 0);
    const named = g.pieces.map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at }));
    return {
      offers: { ...placed.offers, volume: strips.flatMap(s => s.solids), section: { outline: [piecesOf({ pts: profile }, true)], cover: 40 } },
      parts: [...named, { name: 'top', at: g.pieces[0]! }, { name: 'bottom', at: g.pieces[0]! }],
      handles: [
        ...ends.map((at, k) => ({ name: !k ? 'end.start' : k === n ? 'end.end' : `corner.${k}`, at, kind: !k || k === n ? 'end' as const : 'corner' as const })),
        ...g.pieces.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const })),
      ],
      quantities: [
        { key: 'length', unit: 'mm', value: length },
        { key: 'volume', unit: 'm3', value: strips.reduce((sum, s) => sum + s.volume, 0) / 1e9, mat },
        { key: 'count', unit: 'count', value: 1 },
      ],
      issues: i && (flange !== set.flange || web !== set.web)
        ? [{ code: 'beam:profile', level: 'warning', els: [el.id], say: `The web ${set.web} and flange ${set.flange} don't fit in ${w} x ${h}, so they are drawn smaller.` }] : [],
    };
  },
  plan(el, placed, _joined, cut) {
    const g = (placed as Solved).g, set = el.set, { R, L } = g;
    const pen = g.z[1] <= cut.z ? 'below' : 'above';
    const out: PlanItem[] = [{ t: 'line', pen, pieces: [...R, straight(R.at(-1)!.b, L.at(-1)!.b), ...[...L].reverse().map(band.reverse), straight(L[0]!.a, R[0]!.a)] }];
    if (set.centreline) out.push({ t: 'line', pen: 'reference', pieces: g.mid });
    if (set.showSize) {
      const p = g.pieces.reduce((a, b) => band.length(b) > band.length(a) ? b : a), s = band.length(p) / 2, u = band.directionAt(p, s);
      let angle = Math.atan2(u[1], u[0]) * 180 / Math.PI;
      // Read from below or from the right, and keep the letters clear of the beam.
      const turned = angle > 90.01 || angle <= -89.99;
      if (turned) angle += angle > 0 ? -180 : 180;
      out.push({ t: 'text', at: band.at(p, s, turned ? g.t0 - 80 : g.t1 + 80), text: `${set.mark} ${set.width}x${set.height}`.trim(), size: 2, angle, align: 'centre' });
    }
    return out;
  },
  /** On a sloped beam "level" shows the height of its start, and typing another one moves the whole beam. Ends on axes follow them. */
  follow(tx, look, changed) {
    for (const [id, { before, after }] of changed) {
      const b = after as ElementRecord | undefined, now = b?.k === KIND ? tx.element(id) : undefined, h = now && (now.shape as PathShape).heights;
      if (!b || !now || !h) continue;
      const a = before as ElementRecord | undefined, level = valueOf(tx, now, LEVEL) as number;
      if (a && level !== valueOf(tx, a, LEVEL) && JSON.stringify(h) === JSON.stringify((a.shape as PathShape).heights)) tx.patchShape(id, { heights: h.map(z => z + level - h[0]!) });
      else if (level !== h[0]) tx.patchSettings(id, { level: h[0]! });
    }
    syncAxisLinks(tx, look, changed, KIND, el => {
      const p = (el.shape as PathShape).pts;
      return [{ prefix: 'start', pt: p[0]! }, { prefix: 'end', pt: p.at(-1)! }];
    }, (el, [r0, r1]) => {
      const pts = (el.shape as PathShape).pts, next = [...pts];
      let moved = false;
      if (r0 && gap(r0.at, pts[0]!) > 1e-4) { next[0] = r0.at; moved = true; }
      if (r1 && gap(r1.at, pts.at(-1)!) > 1e-4) { next[pts.length - 1] = r1.at; moved = true; }
      if (moved && next.every((p, i) => !i || gap(p, next[i - 1]!) >= 1)) tx.following(() => tx.patchShape(el.id, { pts: next }));
    });
  },
  commands: [
    model('beam.draw', 'path?:points between?:elements turns?:object heights?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      let set = (a.set ?? {}) as Record<string, string | number>;
      const bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      let pts = (a.path ?? []) as Pt[];
      if (a.between) {
        const found = idsOf(a.between as PartRef[]).flatMap((id: Id) => {
          const p = look.derive.of(id)?.placed.offers.axis?.pieces[0];
          return p && gap(p.a, p.b) < 0.1 ? [p.a] : [];
        });
        if (found.length !== 2) return no('not-for-this-element', 'Click two different columns.');
        pts = found;
      }
      const turns = (a.turns ?? []) as number[];
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return no('zero-size', 'A beam needs two different points.');
      if (!Array.isArray(turns) || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per piece, from -340 to 340.');
      let heights = a.heights as number[] | undefined;
      if (heights && (!Array.isArray(heights) || heights.length !== pts.length || !heights.every(z => Number.isFinite(z) && Math.abs(z) <= 30000))) return no('bad-argument', `heights is one number per point, ${pts.length} here.`);
      // A level beam keeps its height in the "level" setting, where it can be typed.
      if (heights?.every(z => z === heights![0])) { set = { ...set, level: heights[0]! }; heights = undefined; }
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      const links = { ...axisLinks('start', findAxesAt(look, story, pts[0]!)), ...axisLinks('end', findAxesAt(look, story, pts.at(-1)!)) };
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts, ...(turns.some(t => t) && { turns }), ...(heights && { heights }) }, set, ...(Object.keys(links).length && { links }) });
    }),
    model('beam.endLevel', 'el:element end:end z:mm', (tx, a, look) => {
      const el = tx.element((a.el as PartRef).el)!;
      if (el.k !== KIND) return no('not-for-this-element', `${el.label ?? el.id} isn't a beam.`);
      const z = a.z as number, bad = checkSet(spec, { level: z });
      if (bad) return bad;
      const s = el.shape as PathShape, level = valueOf(look.store, el, LEVEL) as number, i = a.end === 'end' ? s.pts.length - 1 : 0;
      const heights = s.pts.map((_, k) => k === i ? z : s.heights?.[k] ?? level);
      if (heights.every(h => h === z)) { tx.patchShape(el.id, { heights: null } as object); tx.patchSettings(el.id, { level: z }); }
      else tx.patchShape(el.id, { heights });
    }),
  ],
  tools: tools(),
};

function tools(): ModuleSpec['tools'] {
  const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the beam' };
  const end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the beam' };
  const column = (key: string, prompt: string): ToolStep => ({ key, ask: 'element', only: { base: ['point'] }, prompt });
  const draw = (k: ToolInput, more: Record<string, ArgValue>): CommandCall[] => {
    const { set, layer } = k.settings;
    return [{ cmd: 'beam.draw', args: { story: k.story, set, ...(layer && { layer }), ...more } }];
  };
  const segment = (k: ToolInput, cursor: Pt | null) => { const a = k.points.start, b = k.points.end ?? cursor; return a && b ? draw(k, { path: [a, b] }) : null; };
  return [
    { id: 'beam.chain', command: 'beam.draw', mode: 'chain', then: 'chain', steps: [start, { ...end, prompt: 'Next point. Enter or the first point finishes' }], calls: segment },
    { id: 'beam.single', command: 'beam.draw', mode: 'single', then: 'again', steps: [start, end], calls: segment },
    {
      id: 'beam.curved', command: 'beam.draw', mode: 'curved', then: 'again',
      steps: [start, end, { key: 'through', ask: 'point', from: 'end', fields: ['radius'], prompt: 'A point on the curve, or type the radius' }],
      calls(k, cursor) {
        const a = k.points.start, b = k.points.end ?? cursor, on = k.points.end && (k.points.through ?? cursor);
        if (!a || !b) return null;
        if (!on) return draw(k, { path: [a, b] });
        const side = band.st({ a, b, turn: 0 }, on)[1] >= 0 ? 'left' : 'right';
        const turn = k.numbers.radius ? band.turnForRadius(a, b, k.numbers.radius, side) ?? (side === 'left' ? -180 : 180) : band.turnThrough(a, b, on);
        return draw(k, { path: [a, b], turns: [turn] });
      },
    },
    {
      id: 'beam.between', command: 'beam.draw', mode: 'columns', then: 'finish', steps: [column('a', 'First column'), column('b', 'Second column')],
      calls(k) { const { a, b } = k.parts; return a && b ? draw(k, { between: [a.el, b.el] }) : null; },
    },
  ];
}
export default spec;
