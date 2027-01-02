/** Roof: an outline above the walls with a slope or a gable on every side. planes.ts finds the faces; this file turns them into drawing, solids and numbers. */
import '../../abilities/eaves';
import { heightAt, isUnderUnderside } from '../../abilities/underside';
import { storyBelow } from '../../core/stories';
import type { AreaShape, CompositeRecord, ElementRecord, Handle, Id, Json, LayerRecord, ModuleSpec, Part, PartRef, Piece, Placed, PlanItem, Prism, Pt, Refusal, Region, ResolvedElement, Ring, SettingDef, Settings, SlopePlane, StoryRecord, ToolInput, ToolSpec, Tx } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { areaSpots } from '../../core/edit/stretch';
import { elementsOf, gap, nameOf, no, piecesOf, plus, valueOf } from '../../core/edit/transform';
import { combine } from '../../core/geo/combine';
import { boxOf, centroid, inLoop, loopArea, region } from '../../core/geo/region';
import { cross, dot, left, sub, unit } from '../../core/geo/vec';
import { ensureDefaults } from '../../library/start';
import { type EdgeCut, facesAt, type HornSet, hornTop, LEVEL_FROM, meeting, over, ridgeEnds, type Shape, shapeOf } from './bend';
import { type Roof, type RoofSide, solve } from './planes';

const KIND = 'roof', TILES = 'c-atap-genteng';
type Form = 'hip' | 'gable' | 'shed' | 'flat';
interface Own extends HornSet { /** The side a shed slopes from, or one of the two a gable roof slopes from. */ readonly first?: true; readonly gable?: boolean; readonly pitch?: number; readonly overhang?: number }
interface Values { readonly form: Form; readonly pitch: number; readonly overhang: number; readonly eaves: number; readonly plane: 'bottom' | 'core bottom' | 'core top' | 'top'; readonly edge: EdgeCut; readonly thickness: number; readonly sides: { readonly [part: string]: Own }; readonly showAs: 'above' | 'roof plan'; readonly arrows: boolean }
type Solved = Placed & { readonly form: Shape | null };
const values = (el: ResolvedElement) => el.set as unknown as Values;
const outlineOf = (el: { readonly shape: unknown }) => (el.shape as AreaShape).outline;

type Bare = Pick<RoofSide, 'part' | 'a' | 'b'>;
function sidesIn(ring: Ring): Bare[] {
  const all = piecesOf(ring, true).map((p, i) => ({ part: `edge.${i}`, a: p.a, b: p.b }));
  return loopArea(piecesOf({ pts: ring.pts }, true)) < 0 ? all.reverse().map(s => ({ part: s.part, a: s.b, b: s.a })) : all;
}
/** Sides in one line count as one, so an extra corner doesn't change the form. */
function runsOf(all: readonly Bare[]) {
  const out: { way: Pt; long: number; of: number[] }[] = [];
  all.forEach((s, i) => {
    const way = unit(sub(s.b, s.a)), r = out.at(-1);
    if (r && dot(r.way, way) > 0.9999) { r.long += gap(s.a, s.b); r.of.push(i); } else out.push({ way, long: gap(s.a, s.b), of: [i] });
  });
  const last = out.at(-1)!, r = out[0]!;
  if (out.length > 1 && dot(last.way, r.way) > 0.9999) { r.long += last.long; r.of.push(...last.of); out.pop(); }
  return out;
}
/** The run a shed or a gable roof slopes from: the chosen one, or else the longest. */
const firstOf = (all: readonly Bare[], runs: ReturnType<typeof runsOf>, sides: Values['sides']) => {
  const k = runs.findIndex(r => r.of.some(i => sides[all[i]!.part]?.first));
  return k < 0 ? runs.reduce((k, r, i) => r.long > runs[k]!.long + 1 ? i : k, 0) : k;
};
/** The sides counterclockwise, each with its own values or those of the whole roof. */
function sidesOf(ring: Ring, v: Values): RoofSide[] {
  const all = sidesIn(ring), runs = runsOf(all), n = runs.length, at = (i: number) => (i + n) % n;
  const first = firstOf(all, runs, v.sides);
  const bend = (i: number) => cross(runs[at(i - 1)]!.way, runs[at(i)]!.way);
  // The end of a wing: outer corners on both sides, and an inner one just past it. Of two beside each other it is the shorter.
  const wing = (i: number) => bend(i) > 0 && bend(i + 1) > 0 && (bend(i - 1) < 0 || bend(i + 2) < 0);
  const ends = (i: number) => wing(i) && [at(i - 1), at(i + 1)].every(j => !wing(j) || runs[i]!.long <= runs[j]!.long);
  const slopes = (i: number) => v.form === 'shed' ? i === first || runs[i]!.of.some(k => v.sides[all[k]!.part]?.first) : v.form !== 'gable' || (n === 4 ? i % 2 === first % 2 : !ends(i));
  return all.map((s, i) => {
    const own = v.sides[s.part] ?? {}, flat = v.form === 'flat' || !v.pitch;
    return { ...s, slope: flat || !(own.gable ?? !slopes(runs.findIndex(r => r.of.includes(i)))), pitch: flat ? 0 : own.pitch ?? v.pitch, overhang: own.overhang ?? v.overhang };
  });
}
const loopsOf = (r: Ring) => { const l = piecesOf(r, true); return loopArea(l) < 0 ? piecesOf({ pts: [...r.pts].reverse() }, true) : l; };
const total = (v: Values, c: CompositeRecord | null) => v.thickness || (c?.skins.reduce((n, s) => n + s.t, 0) ?? 200);
/** The layers from the top down. A typed thickness is that of the whole: the core takes what the other layers leave. */
function skinsOf(v: Values, c: CompositeRecord | null): readonly { readonly mat: Id; readonly t: number; readonly role?: string }[] {
  const t = total(v, c), core = c?.skins.findIndex(s => s.role === 'core') ?? -1, room = t - (c?.skins.reduce((n, s, i) => n + (i === core ? 0 : s.t), 0) ?? 0);
  return c && !v.thickness ? c.skins : c && core >= 0 && room > 0 ? c.skins.map((s, i) => i === core ? { ...s, t: room } : s) : [{ mat: c?.skins[core]?.mat ?? 'm-kayu', t }];
}
/** How far the reference plane lies above the underside, square to the roof. */
function planeOver(v: Values, c: CompositeRecord | null): number {
  const skins = skinsOf(v, c), up = (n: number) => skins.slice(n).reduce((n, s) => n + s.t, 0), first = skins.findIndex(s => s.role === 'core'), last = skins.findLastIndex(s => s.role === 'core');
  return v.plane === 'top' ? up(0) : v.plane === 'core top' ? up(Math.max(0, first)) : v.plane === 'core bottom' && last >= 0 ? up(last + 1) : 0;
}

const draw = (k: ToolInput, path: readonly Pt[]) => {
  const { type, layer, set } = k.settings;
  return [{ cmd: 'roof.draw', args: { path, story: k.story, set, ...(type && { type }), ...(layer && { layer }) } }];
};
const tools: readonly ToolSpec[] = [
  {
    id: 'roof.rectangle', command: 'roof.draw', mode: 'rectangle', then: 'again',
    steps: [{ key: 'start', ask: 'point', prompt: 'First corner, on the outside of the walls' }, { key: 'end', ask: 'point', from: 'start', fields: ['width', 'height'], prompt: 'Opposite corner' }],
    calls(k, cursor) {
      const a = k.points.start, b = k.points.end ?? cursor;
      return a && b ? draw(k, [a, [b[0], a[1]], b, [a[0], b[1]]]) : null;
    },
  },
  {
    id: 'roof.polygon', command: 'roof.draw', mode: 'polygon', then: 'chain',
    steps: [
      { key: 'start', ask: 'point', prompt: 'First corner, on the outside of the walls' }, { key: 'second', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'Second corner' },
      { key: 'end', ask: 'point', from: 'second', fields: ['length', 'angle'], prompt: 'Next corner. Enter or the first point finishes' },
    ],
    calls(k, cursor) {
      const a = k.points.start, b = k.points.second, c = k.points.end ?? cursor;
      return b && c ? draw(k, a ? [a, b, c] : [b, c]) : null;
    },
  },
];

const SIDES: SettingDef = { key: 'sides', type: 'object', initial: {}, group: 'shape', quiet: true, byPart: true };
const FORM: SettingDef = { key: 'form', type: 'choice', choices: ['hip', 'gable', 'shed', 'flat'], initial: 'hip', group: 'shape' };
const hasFirst = (form: Json, runs: number) => form === 'shed' || (form === 'gable' && runs === 4);
const withFirst = (sides: Values['sides'], part?: string): Json => ({ ...Object.fromEntries(Object.entries(sides).flatMap(([k, { first: _, ...own }]) => Object.keys(own).length ? [[k, own]] : [])), ...(part && { [part]: { ...sides[part], first: true } }) }) as Json;
const roofOf = (tx: Tx, id: Id): ElementRecord | null => { const el = tx.element(id)!; return el.k === KIND ? el : null; };
const notRoof = (tx: Tx, id: Id) => no('not-for-this-element', `${nameOf(tx.element(id)!)} isn't a roof.`);

// ───────────── ridges, hips, valleys and the nodes between them

const INNER = ['ridge', 'hip', 'valley'] as const;
const middle = (p: Piece): Pt => [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
/** Named lines inside the roof, and the nodes where they end above the walls. */
function innerOf(roof: Roof): { readonly lines: readonly { readonly name: string; readonly at: Piece }[]; readonly peaks: readonly Pt[] } {
  const seen = { ridge: 0, hip: 0, valley: 0 }, lines = roof.lines.flatMap(l => INNER.some(k => k === l.kind) ? [{ name: `${l.kind}.${seen[l.kind as 'ridge']++}`, at: l.piece }] : []), peaks: Pt[] = [];
  for (const { at } of lines) for (const p of [at.a, at.b]) if (!peaks.some(q => gap(p, q) < 1) && facesAt(roof, p).some(f => over(f, p) > 1)) peaks.push(p);
  return { lines, peaks };
}
/** Where a named node or line is in plan. */
function placeOf(ring: Ring, roof: Roof, part: string): Pt | Piece | null {
  const [what, n] = part.split('.'), i = Number(n), { lines, peaks } = innerOf(roof);
  return (what === 'peak' ? peaks[i] : what === 'corner' ? ring.pts[i] : what === 'edge' ? piecesOf(ring, true)[i] : lines.find(l => l.name === part)?.at) ?? null;
}

/** Writes what one ridge end does by itself. */
function setHorn(tx: Tx, el: ElementRecord, v: Values, part: string, set: HornSet): Refusal | void {
  const form = shapeOf(sidesOf(outlineOf(el), v), {}, 'vertical', 0, 0), end = form && ridgeEnds(form.roof).find(e => e.part === part), own = { ...v.sides[part], ...set };
  if (!end) return no('not-for-this-element', `No ridge of ${nameOf(el)} ends at that side, so it can't get a horn.`);
  if (end.high + (own.up ?? 0) < 1) return no('out-of-range', `That brings the end of the ridge of ${nameOf(el)} below its walls. Move it less.`);
  if (own.up! > 30000 || own.out! > 30000) return no('out-of-range', 'A horn goes up and out 30 m at most.');
  const { up, out, from, straight, ...rest } = own, horn = !!up || !!out;
  const next = { ...rest, ...(up && { up }), ...(out && { out }), ...(horn && from !== undefined && { from }), ...(horn && straight && { straight }) }; const { [part]: _, ...others } = v.sides;
  tx.patchSettings(el.id, { sides: { ...others, ...(Object.keys(next).length && { [part]: next }) } as Json });
}
/** A short line square to a ridge: what sits on it moves along the ridge only. */
const across = (p: Pt, u: Pt): Piece => { const n = left(u); return { a: plus(p, n, -500), b: plus(p, n, 500), turn: 0 }; };

const spec: ModuleSpec = {
  kind: KIND, name: 'Roof', version: 1, api: 1, base: 'area', shapeRule: { curved: false }, idPrefix: 'r', labelPrefix: 'R', defaultLayer: 'l-atap',
  typeFrom: { library: 'composite', first: TILES }, cuts: true, offers: ['volume', 'underside', 'eaves'],
  settings: [
    { key: 'eaves', type: 'mm', initial: 3500, min: -30000, max: 60000, group: 'position', rises: true },
    FORM, SIDES,
    { key: 'plane', type: 'choice', choices: ['top', 'core top', 'core bottom', 'bottom'], initial: 'bottom', group: 'position' },
    { key: 'pitch', type: 'deg', initial: 30, min: 0, max: 80, group: 'shape' },
    { key: 'edge', type: 'choice', choices: ['perpendicular', 'horizontal', 'vertical'], initial: 'vertical', group: 'shape' },
    { key: 'overhang', type: 'mm', initial: 800, min: 0, max: 5000, group: 'shape' },
    { key: 'thickness', type: 'mm', initial: 200, min: 0, max: 2000, zero: 'as composite', group: 'build-up' },
    { key: 'showAs', type: 'choice', choices: ['above', 'roof plan'], initial: 'above', group: 'look' },
    { key: 'arrows', type: 'yes-no', initial: true, group: 'look' },
  ],

  place(el, ask): Solved {
    const v = values(el), ring = outlineOf(el), c = el.type ? ask.composite(el.type) : null, t = total(v, c), base = -planeOver(v, c), refZ = ask.story.level + v.eaves, drawnBy = piecesOf(ring, true);
    const form = ring.turns?.some(x => x) ? null : shapeOf(sidesOf(ring, v), v.sides, v.edge, base, base + t);
    if (!form) return { form, box: boxOf(drawnBy), z: [refZ + base, refZ + base + t], refZ, drawnBy, offers: {} };
    const { roof } = form, on = (p: SlopePlane): SlopePlane => ({ ...p, z: p.z + refZ }), under = form.layer(base).map(u => ({ region: u.region, plane: on(u.plane) }));
    const heights = (all: typeof under) => all.flatMap(u => u.region[0]!.map(p => heightAt(u.plane, p.a))), flat = !roof.faces.some(f => f.rise[0] || f.rise[1]);
    const lines = roof.lines.filter(l => l.kind === 'eaves'), length = (p: Piece) => gap(p.a, p.b);
    return {
      form, box: boxOf(form.outline), z: [Math.min(...heights(under)), Math.max(...heights(form.layer(base + t).map(u => ({ region: u.region, plane: on(u.plane) }))))], refZ, drawnBy,
      offers: {
        underside: under,
        eaves: flat ? [] : lines.map(l => {
          const f = roof.faces[l.face]!, k = Math.hypot(1, ...f.rise), z = refZ + over(f, l.piece.a) + base * k, all = lines.filter(o => o.face === l.face).reduce((n, o) => n + length(o.piece), 0);
          return { part: l.part, line: l.piece, z: [z, z + t * k] as const, drains: loopArea(f.loop) * length(l.piece) / all, pitch: f.side.pitch };
        }),
      },
    };
  },

  build(el, placed, _joined, ask) {
    const v = values(el), { form } = placed as Solved, spots = areaSpots(el.shape as AreaShape), c = el.type ? ask.composite(el.type) : null, name = el.label ?? el.id;
    if (!form) {
      const say = outlineOf(el).turns?.some(x => x) ? `${name} has a curved side, so only its outline is shown. Make that side straight.`
        : !sidesOf(outlineOf(el), v).some(s => s.slope) ? `${name} has only gables, so only its outline is shown. Let at least one side slope.`
        : `The sides of ${name} don't close to one roof, so only its outline is shown. Use the same pitch and overhang on all sides, a smaller overhang, or fewer gables.`;
      return { offers: { volume: [] }, ...spots, quantities: [], issues: [{ code: 'roof:open', level: 'warning', els: [el.id], say }] };
    }
    const { roof } = form, t = total(v, c), base = -planeOver(v, c), refZ = ask.story.level + v.eaves, holes = ((el.shape as AreaShape).holes ?? []).map(loopsOf), volume: ({ solid: 'prism' } & Prism)[] = [];
    const open = (r: Region): readonly Region[] => holes.reduce<readonly Region[]>((all, h) => all.flatMap(x => combine(x, [h], 'cut')), [r]);
    let up = base + t, plan = 0, sloped = 0, solid = 0;
    for (const u of form.layer(base)) for (const r of open(u.region)) { const a = region.area(r); plan += a; sloped += a * Math.hypot(1, ...u.plane.rise); }
    for (const s of skinsOf(v, c)) {
      const down = up - s.t;
      for (const p of form.between(down, up)) for (const r of open(p.region)) {
        const top = { ...p.top, z: p.top.z + refZ }, bottom = { ...p.bottom, z: p.bottom.z + refZ }, m = centroid(r);
        volume.push({ solid: 'prism', region: r, z: [Math.min(...r[0]!.map(q => heightAt(bottom, q.a))), Math.max(...r[0]!.map(q => heightAt(top, q.a)))], top, bottom, mat: s.mat, ...(p.seams && !holes.length && { seams: p.seams, bend: p.bend! }) });
        solid += region.area(r) * (heightAt(top, m) - heightAt(bottom, m));
      }
      up = down;
    }
    const { peaks, ...inner } = innerOf(roof), top = (p: Pt) => refZ + form.at(p, base + t), ends = ridgeEnds(roof), moved = (p: Piece): Piece => ({ ...p, a: form.moved(p.a, base + t), b: form.moved(p.b, base + t) });
    const lines = inner.lines.map(l => ({ name: l.name, at: moved(l.at) }));
    /** A ridge end moves along its ridge, takes the ridge sideways, or goes up by itself: each its own button. */
    const peak = (p: Pt, i: number): Handle => {
      const at = form.moved(p, base + t), end = ends.find(e => gap(e.at, p) < 1), horn = form.horns.find(h => h.part === end?.part), ridge = end && inner.lines.find(l => l.name.startsWith('ridge') && (gap(l.at.a, p) < 1 || gap(l.at.b, p) < 1));
      return { name: `peak.${i}`, at, kind: 'corner', z: top(at), ...(end && {
        line: across(at, end.u),
        acts: [{ name: 'Along the ridge', icon: 'along', part: `peak.${i}` }, { name: 'Up and down', icon: 'updown', rises: true }, ...(ridge ? [{ name: 'Ridge sideways', icon: 'push', part: ridge.name }] : []),
          ...(horn ? [{ name: horn.straight ? 'Curve this horn' : 'Straighten this horn', icon: horn.straight ? 'arcm' : 'line', call: { cmd: 'roof.horn', args: { part: `${el.id}:${end.part}`, straight: !horn.straight } } },
            { name: 'Take the horn away', icon: 'nodeout', call: { cmd: 'roof.horn', args: { part: `${el.id}:${end.part}`, up: 0, out: 0 } } }] : [])],
      }) };
    };
    const raised = (x: Part): Part => 'turn' in x.at && !x.name.startsWith('hole') ? { ...x, ends: [top(x.at.a), top(x.at.b)], ...(form.horns.length && x.name.startsWith('ridge') && { steps: Array.from({ length: 13 }, (_, i) => { const { a, b } = x.at as Piece; return top([a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12]); }) }) } : x;
    const sum = (kind: string) => roof.lines.reduce((n, l) => n + (l.kind === kind ? gap(l.piece.a, l.piece.b) * Math.hypot(1, dot(roof.faces[l.face]!.rise, unit(sub(l.piece.b, l.piece.a)))) : 0), 0);
    return {
      offers: { volume }, parts: [...spots.parts, ...lines].map(raised),
      issues: v.edge === 'horizontal' && roof.faces.some(f => f.side.slope && f.side.pitch < LEVEL_FROM) ? [{ code: 'roof:edge', level: 'warning', els: [el.id], say: `${name} slopes less than ${LEVEL_FROM} degrees, so its edge stays upright. Make it steeper, or choose the edge square to the roof.` }] : [],
      handles: [
        ...spots.handles.map(h => h.name.startsWith('hole') ? h : { ...h, z: top(h.at) }),
        ...lines.map(l => ({ name: l.name, at: middle(l.at), kind: 'edge' as const, z: top(middle(l.at)) })),
        ...peaks.map(peak),
        // Where a horn begins, further back on the ridge.
        ...form.horns.filter(h => h.up).map((h): Handle => { const at = form.moved(plus(h.at, h.u, -h.from), base + t); return { name: `horn.${h.part.slice(5)}`, at, kind: 'corner', z: top(at), line: across(at, h.u), acts: [{ name: 'Where the horn begins', icon: 'along', part: `horn.${h.part.slice(5)}` }] }; }),
      ],
      quantities: [
        { key: 'area', unit: 'm2', value: sloped / 1e6 }, { key: 'area.plan', unit: 'm2', value: plan / 1e6 }, { key: 'volume', unit: 'm3', value: solid / 1e9 },
        ...(['ridge', 'hip', 'valley', 'eaves'] as const).map(key => ({ key, unit: 'mm' as const, value: sum(key) })),
      ],
    };
  },

  plan(el, placed, _joined, cut) {
    const v = values(el), { form } = placed as Solved, above = cut.mode === 'top' ? false : cut.otherStory ? true : v.showAs === 'above', holes = ((el.shape as AreaShape).holes ?? []).map(loopsOf), pen = above ? 'above' : 'edge', over = above ? {} : { over: true as const };
    if (!form) return [{ t: 'line', pieces: piecesOf(outlineOf(el), true), pen: 'problem' }];
    const { roof } = form;
    const line = (pieces: readonly Piece[]): PlanItem => ({ t: 'line', pieces, pen, ...over });
    const out: PlanItem[] = [line(form.outline), ...holes.map(line), ...form.lines.filter(l => l.kind !== 'eaves' && l.kind !== 'gable').map(l => line([l.piece]))];
    if (above) return out;
    // Seen from above, the roof hides what is under it.
    for (const r of holes.reduce((all, h) => all.flatMap(x => combine(x, [h], 'cut')), [[form.outline]] as ReturnType<typeof combine>)) out.unshift({ t: 'fill', fill: 'white', mat: 'm-kayu', region: r, over: true });
    if (v.arrows) for (const f of roof.faces) {
      if (!f.rise[0] && !f.rise[1]) continue;
      // In paper millimetres around the face middle, pointing down the slope.
      const paper = centroid([f.loop]), d = unit([-f.rise[0], -f.rise[1]]), n = left(d), tip = plus(paper, d, 5), text = d[0] < -1e-6 || (Math.abs(d[0]) < 1e-6 && d[1] < 0) ? -1 : 1;
      const to = (b: Pt): Piece => ({ a: tip, b, turn: 0 }), wing = (s: number) => to(plus(plus(tip, d, -1.8), n, s));
      out.push({ t: 'line', pieces: [to(plus(paper, d, -5)), wing(0.7), wing(-0.7)], pen, paper, over: true });
      out.push({ t: 'text', at: plus(paper, n, text * 0.8), text: `${Math.round(f.side.pitch * 10) / 10}°`, size: 2.5, angle: Math.atan2(d[1] * text, d[0] * text) * 180 / Math.PI, align: 'centre', paper, over: true });
    }
    return out;
  },

  /** What was set for one side stays with it when a corner comes or goes, a new form starts without old gables, and the direction is written down so it stays. */
  follow(tx, look, changed) {
    for (const [id, { before, after }] of changed) {
      if (after?.k !== KIND) continue;
      const was = before as ElementRecord | undefined, now = after as ElementRecord, form = valueOf(look.store, now, FORM), sides = valueOf(look.store, now, SIDES) as Values['sides'];
      let next = sides;
      if (was && JSON.stringify(was.set?.sides) === JSON.stringify(now.set?.sides)) {
        const old = piecesOf(outlineOf(was), true), all = piecesOf(outlineOf(now), true);
        // A new side goes on from the old one that started or ended in the same corner.
        if (old.length !== all.length) next = Object.fromEntries(all.flatMap((p, i) => {
          const a = old.findIndex(q => gap(q.a, p.a) < 1), k = a < 0 ? old.findIndex(q => gap(q.b, p.b) < 1) : a, own = sides[`edge.${k < 0 ? i : k}`];
          return own && (k >= 0 || (old[i] && dot(unit(sub(p.b, p.a)), unit(sub(old[i].b, old[i].a))) > 0.99)) ? [[`edge.${i}`, own]] : [];
        }));
        if (valueOf(look.store, was, FORM) !== form) next = Object.fromEntries(Object.entries(next).map(([part, { gable: _, ...own }]) => [part, own]));
      }
      const all = sidesIn(outlineOf(now)), runs = runsOf(all);
      if (hasFirst(form, runs.length) && !all.some(s => next[s.part]?.first)) next = withFirst(next, all[runs[firstOf(all, runs, next)]!.of[0]!]!.part) as Values['sides'];
      if (JSON.stringify(next) !== JSON.stringify(sides)) tx.patchSettings(id, { sides: next as Json });
    }
  },

  /** A ridge end goes up and out by itself, as a horn. Anywhere else the faces that meet get the pitch that takes them through the new place, so ridge, hips and nodes stay together. */
  pull(tx, el, part, { at: to, z }, look) {
    const ring = outlineOf(el), was = look.derive.of(el.id), form = (was?.placed as Solved | undefined)?.form;
    if (part.startsWith('hole') || (to && /^(corner|edge)/.test(part))) return false;
    const v = Object.fromEntries((look.modules.get(KIND)?.settings ?? []).map(d => [d.key, valueOf(tx, el, d)])) as unknown as Values, sidesNow = sidesOf(ring, v);
    if (part.startsWith('horn') && form && to) {
      const h = form.horns.find(h => h.part === `edge.${part.slice(5)}`);
      if (!h) return no('not-found', `${nameOf(el)} has no ${part}.`);
      return setHorn(tx, el, v, h.part, { from: Math.max(100, Math.min(h.reach, dot(sub(h.at, to), h.u))) });
    }
    const roof = form?.roof, place = roof && placeOf(ring, roof, part);
    if (!roof || !place) return no('not-found', `${nameOf(el)} has no ${part}. Its nodes are peak.0, corner.0 and so on, its lines ridge.0, hip.0, valley.0 and edge.0.`);
    const now = 'turn' in place ? middle(place) : place, faces = facesAt(roof, now), h = Math.min(...faces.map(f => over(f, now))), end = part.startsWith('peak') ? ridgeEnds(roof).find(e => gap(e.at, now) < 1) : undefined;
    const c = el.type ? look.store.get(el.type) as CompositeRecord | undefined ?? null : null, high = total(v, c) - planeOver(v, c), lvl = (look.store.get(el.story) as StoryRecord).level;
    if (end && (z !== undefined || end.gable)) {
      const own = v.sides[end.part] ?? {}, from = Math.min(end.reach, own.from ?? end.reach / 2);
      if (to) {
        const out = dot(sub(to, end.at), end.u);
        return out < -from * 0.9 ? no('zero-size', `The ridge of ${nameOf(el)} can't go back that far. Let the horn begin further back, or move it less.`) : setHorn(tx, el, v, end.part, { out });
      }
      // A steeper roof is thicker upright, so what the top is still off after a try goes into the next one.
      let up = (own.up ?? 0) + z! - was!.built.handles.find(x => x.name === part)!.z!;
      for (let i = 0; i < 3; i++) {
        const got = hornTop(roof, { ...v.sides, [end.part]: { ...own, up } }, end, high);
        if (got === null) break;
        const off = z! - (lvl + v.eaves + got);
        up += off;
        if (Math.abs(off) < 0.5) break;
      }
      return setHorn(tx, el, v, end.part, { up });
    }
    let p = now;
    // A line moves square to itself, a ridge end along its ridge.
    if (to) { if ('turn' in place) { const n = left(unit(sub(place.b, place.a))); p = plus(now, n, dot(sub(to, now), n)); } else p = end ? plus(now, end.u, dot(sub(to, now), end.u)) : to; }
    const far = (s: RoofSide) => dot(sub(p, s.a), left(unit(sub(s.b, s.a)))), meet = faces.filter(f => f.side.slope && f.side.pitch && far(f.side) > 1);
    // At the wall line, or on a flat roof, only the whole roof can go up and down.
    if (!meet.length) { if (z === undefined) return no('zero-size', `There is no room to move this node of ${nameOf(el)} so far. Keep it inside the walls.`); tx.patchSettings(el.id, { eaves: v.eaves + z - was!.built.handles.find(x => x.name === part)!.z! }); return; }
    if (to && meet.length < faces.length) return no('zero-size', `There is no room to move this part of ${nameOf(el)} so far. Keep it inside the walls.`);
    const pitched = (up: number): Values['sides'] | Refusal => {
      const sides: { [part: string]: Own } = { ...v.sides };
      for (const f of meet) {
        const pitch = Math.atan((h + up) / far(f.side)) * 180 / Math.PI, u = unit(sub(f.side.b, f.side.a));
        if (!(pitch >= 1 && pitch <= 80)) return no('out-of-range', `That makes a side of ${nameOf(el)} ${pitch > 80 ? 'steeper than 80 degrees' : 'flatter than 1 degree'}. Move it less.`);
        for (const s of sidesNow) if (s.slope && s.pitch === f.side.pitch && dot(u, unit(sub(s.b, s.a))) > 0.9999 && Math.abs(cross(u, sub(s.a, f.side.a))) < 1) sides[s.part] = { ...sides[s.part], pitch };
      }
      return sides;
    };
    // The top is what is taken and what has to end up there, so the reference surface goes a little further or less far.
    const top = (sides: Values['sides'] | null) => meeting(faces.map((f): Pt => { const w = left(unit(sub(f.side.b, f.side.a))), t = Math.tan((sides?.[f.side.part]?.pitch ?? f.side.pitch) * Math.PI / 180); return [w[0] * t, w[1] * t]; }), high);
    const before = top(null), rise = z === undefined ? 0 : z - was!.built.handles.find(x => x.name === part)!.z!, way = 'turn' in place ? left(unit(sub(place.b, place.a))) : end?.u, goal = p;
    let sides = pitched(rise);
    for (let i = 0; i < 4 && !('refused' in sides); i++) {
      const t = top(sides as Values['sides']), d = sub(before.by, t.by), by = way ? plus([0, 0], way, dot(d, way)) : d;
      p = [goal[0] + by[0], goal[1] + by[1]];
      sides = pitched(z === undefined ? 0 : rise + before.up - t.up);
    }
    if ('refused' in sides) return sides as unknown as Refusal;
    if (!solve(sidesOf(ring, { ...v, sides: sides as Values['sides'] }))) return no('zero-size', `The sides of ${nameOf(el)} don't close to one roof there. Move it less.`);
    tx.patchSettings(el.id, { sides: sides as Json });
  },

  commands: [
    model('roof.draw', 'path:points type?:text layer?:layer story?:story set?:settings', (tx, a, look) => {
      const path = a.path as Pt[], pts = path.filter((p, i) => !path.slice(0, i).some(q => gap(p, q) < 1)), { sides: _, ...set } = (a.set ?? {}) as Settings, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      // Two points add one corner to the roof that ends at the first of them: the polygon tool, click by click.
      if (path.length === 2) {
        const el = elementsOf(look.store).reverse().find(r => r.k === KIND && gap(outlineOf(r).pts.at(-1)!, path[0]!) < 1);
        if (!el) return no('not-found', 'No roof ends at that point. Give three points or more to start one.');
        const old = outlineOf(el);
        if (!old.pts.some(q => gap(q, path[1]!) < 1)) {
          tx.patchShape(el.id, { outline: { pts: [...old.pts, path[1]!] } });
          tx.patchSettings(el.id, { sides: withFirst(valueOf(tx, el, SIDES) as Values['sides']) });
        }
        return;
      }
      if (pts.length < 3 || Math.abs(loopArea(piecesOf({ pts }, true))) < 1e4) return no('zero-size', 'A roof needs three corners that are not in one line.');
      if (!tx.get('m-genteng')) tx.put({ k: 'material', id: 'm-genteng', name: 'Roof tiles', priority: 120, hatch: 'diagonal', colour: '#b5694c' });
      if (!tx.get('m-reng')) tx.put({ k: 'material', id: 'm-reng', name: 'Timber battens', priority: 110, hatch: 'none', colour: '#d2b48c' });
      if (!tx.get(TILES)) tx.put({ k: 'composite', id: TILES, name: 'Tiled roof', for: [KIND], skins: [{ mat: 'm-genteng', t: 40, role: 'finish' }, { mat: 'm-reng', t: 30, role: 'other' }, { mat: 'm-kayu', t: 70, role: 'core' }] });
      ensureDefaults(tx, spec);
      const story = (a.story ? look.store.get(a.story) : [...look.store.project.records.values()].find(r => r.k === 'story')) as StoryRecord;
      const eaves = set.eaves ?? (story.type === 'roof' ? 0 : story.height || undefined);
      const showAs = set.showAs ?? (story.type === 'roof' ? 'roof plan' : undefined);
      tx.add({ k: KIND, id: tx.newId(spec.idPrefix), story: story.id, ...(a.layer && { layer: a.layer }), ...(a.type && { type: a.type }), shape: { base: 'area', outline: { pts } }, set: { ...set, ...(eaves !== undefined && { eaves }), ...(showAs && { showAs }) } });
    }),
    model('roof.edge', 'part:part slope?:yes-no gable?:yes-no pitch?:deg overhang?:mm', (tx, a, look) => {
      const { el: id, part } = a.part as PartRef, el = roofOf(tx, id);
      if (!el) return notRoof(tx, id);
      if (!part || !/^edge\.\d+$/.test(part) || Number(part.slice(5)) >= outlineOf(el).pts.length) return no('not-found', `Name a side of the roof, such as "${id}:edge.0".`);
      if (a.slope === undefined && a.gable === undefined && a.pitch === undefined && a.overhang === undefined) return no('bad-argument', 'Give slope or gable, a pitch or an overhang.');
      if (a.slope !== undefined && a.slope === a.gable) return no('bad-argument', 'A side either slopes or is a gable.');
      if (a.pitch !== undefined && !(a.pitch >= 1 && a.pitch <= 80)) return no('out-of-range', 'The pitch of one side is from 1 to 80 degrees. For no slope, make it a gable.');
      if (a.overhang !== undefined && !(a.overhang >= 0 && a.overhang <= 5000)) return no('out-of-range', 'The overhang is from 0 to 5000.');
      if (valueOf(tx, el, FORM) === 'flat' && a.overhang === undefined) return no('not-for-this-element', `${nameOf(el)} is flat. Choose hip, gable or shed first.`);
      const sides = valueOf(tx, el, SIDES) as Values['sides'], gable = a.gable ?? (a.slope !== undefined ? !a.slope : a.pitch !== undefined ? false : undefined);
      tx.patchSettings(id, { sides: { ...sides, [part]: { ...sides[part], ...(gable !== undefined && { gable }), ...(a.pitch !== undefined && { pitch: a.pitch }), ...(a.overhang !== undefined && { overhang: a.overhang }) } } as Json });
    }),
    model('roof.horn', 'part:part up?:mm out?:mm from?:mm straight?:yes-no', (tx, a, look) => {
      const { el: id, part } = a.part as PartRef, el = roofOf(tx, id);
      if (!el) return notRoof(tx, id);
      const { up, out, from, straight } = a;
      if (up === undefined && out === undefined && from === undefined && straight === undefined) return no('bad-argument', 'Give up, out, from or straight.');
      if (from !== undefined && from < 100) return no('out-of-range', 'A horn begins at least 100 back from the end of the ridge.');
      const v = Object.fromEntries((look.modules.get(KIND)?.settings ?? []).map(d => [d.key, valueOf(tx, el, d)])) as unknown as Values;
      return setHorn(tx, el, v, part ?? '', { ...(up !== undefined && { up }), ...(out !== undefined && { out }), ...(from !== undefined && { from }), ...(straight !== undefined && { straight }) });
    }),
    model('roof.turn', 'els:elements', (tx, a) => {
      for (const id of idsOf(a.els)) {
        const el = roofOf(tx, id), form = el && valueOf(tx, el, FORM);
        if (!el) return notRoof(tx, id);
        const all = sidesIn(outlineOf(el)), runs = runsOf(all), sides = valueOf(tx, el, SIDES) as Values['sides'];
        if (!hasFirst(form!, runs.length)) return no('not-for-this-element', `${nameOf(el)} has no direction to turn. Choose per side which one slopes.`);
        tx.patchSettings(id, { sides: withFirst(sides, all[runs[(firstOf(all, runs, sides) + 1) % runs.length]!.of[0]!]!.part) });
      }
    }),
    model('roof.trimWall', 'els:elements on:yes-no', (tx, a, look) => {
      for (const id of idsOf(a.els)) {
        const el = tx.element(id)!;
        if (!look.modules.get(el.k)?.settings.some(d => d.key === 'underRoof')) return no('not-for-this-element', `${nameOf(el)} can't end under a roof. Walls can.`);
        tx.patchSettings(id, { underRoof: a.on });
      }
    }),
    model('roof.trimWalls', 'els:elements', (tx, a, look) => {
      const seen = new Set<Id>(), targets: { readonly w: ElementRecord; readonly def: SettingDef }[] = [];
      for (const id of idsOf(a.els)) {
        const el = roofOf(tx, id);
        if (!el) return notRoof(tx, id);
        const u = look.derive.of(el.id)?.placed.offers.underside;
        if (!u?.length) continue;
        const below = storyBelow(look.store, el.story)?.id;
        const okStories = new Set<Id>([el.story, ...(below ? [below] : [])]);
        for (const w of elementsOf(look.store)) {
          if (seen.has(w.id) || !okStories.has(w.story) || w.shape.base !== 'path') continue;
          const mod = look.modules.get(w.k), def = mod?.settings.find(d => d.key === 'underRoof');
          if (!mod || !def) continue;
          const layer = look.store.get(w.layer ?? mod.defaultLayer) as LayerRecord | undefined;
          if (layer?.hidden || layer?.locked) continue;
          if (!isUnderUnderside([u], w, look.derive.of(w.id))) continue;
          seen.add(w.id);
          targets.push({ w, def });
        }
      }
      if (!targets.length) return no('not-found', 'There are no walls under this roof.');
      const next = !targets.every(({ w, def }) => Boolean(valueOf(tx, w, def)));
      for (const { w, def } of targets) {
        if (Boolean(valueOf(tx, w, def)) !== next) tx.patchSettings(w.id, { underRoof: next });
      }
    }),
  ],
  tools,
  contextMenu: [
    { label: 'Add a hole', area: 'cut' },
    { label: 'Form', picker: { setting: 'form' } },
    { label: 'Walls up to this roof', cmd: 'roof.trimWalls', icon: 'underroof' },
  ],
};
export default spec;
