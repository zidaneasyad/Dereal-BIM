/** Plant: grown from a species and a number. Its shape point is the foot of the trunk. */
import type { LayerRecord, Loop, ModuleSpec, Piece, PlanItem, Pt, Region, ResolvedElement, Solid } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { combine } from '../../core/geo/combine';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';
import { leafAt, type Limb, type Plant, type Rosette } from '../../library/plants/grow';
import { BARK, bodiesOf, LEAF, OWN, type Body } from '../../library/plants/bodies';
import { grow, SPECIES } from '../../library/plants/species';

const KIND = 'plant';
/** Those that hang or climb are drawn along a line and have a tool of their own. */
const STANDING = Object.keys(SPECIES).filter((k) => SPECIES[k]!.way !== 'hanging');

/** Its bodies around the foot of the trunk, ready to be put in place. */
interface Grown extends Plant { readonly bodies: readonly Body[]; readonly drawn: readonly Limb[]; readonly marks: readonly Rosette[]; readonly shade: Map<number, Region[]> }
/** Plants grown last, so moving one or drawing it again doesn't grow it again. */
const kept = new Map<string, Grown>();
function plantOf(el: ResolvedElement): { plant: Grown; height: number; crown: number } {
  const s = SPECIES[String(el.set.species)]!, height = (el.set.height as number) || s.size[0], crown = (el.set.crown as number) || s.size[1] * height / s.size[0];
  const key = [el.set.species, height, crown, el.set.seed].join();
  let plant = kept.get(key);
  if (!plant) {
    const g = grow(s, height, crown, el.set.seed as number);
    if (kept.size > 100) kept.delete(kept.keys().next().value!);
    kept.set(key, plant = { ...g, bodies: bodiesOf(g), ...symbolOf(g, crown / 2), shade: new Map() });
  }
  return { plant, height, crown };
}
type P3 = readonly [number, number, number];
/** Light falls from the upper left, as everywhere in drawings: 1 in full light, 0 in full shade. */
const lit = (x: number, y: number, R: number) => Math.max(0, Math.min(1, 0.5 + (y - x) / R * 0.5));
/** Whether two paths cross in plan. Where one grows out of the other doesn't count. */
function cross(a: Limb, b: Limb): boolean {
  const side = (p: P3, q: P3, r: P3) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 1; i < a.path.length; i++) for (let k = 1; k < b.path.length; k++) {
    const p = a.path[i - 1]!, q = a.path[i]!, u = b.path[k - 1]!, v = b.path[k]!;
    if (side(p, q, u) * side(p, q, v) < -1 && side(u, v, p) * side(u, v, q) < -1) return true;
  }
  return false;
}
/** What a plan shows: the lowest branches, only twigs that cross nothing, and leaves at their ends, close together in the shade. */
function symbolOf(g: Plant, R: number): Pick<Grown, 'drawn' | 'marks'> {
  const drawn: Limb[] = [], marks: Rosette[] = [], ends = new Set<P3>(), far = (p: P3) => Math.hypot(p[0], p[1]), way = (l: Limb) => Math.atan2(l.path.at(-1)![1], l.path.at(-1)![0]);
  const from = g.limbs.filter((l) => l.tier >= 0 && l.tier < 3 && l.path.length > 1).sort((a, b) => a.order - b.order || a.tier - b.tier || far(b.path.at(-1)!) - far(a.path.at(-1)!));
  for (const l of from) {
    // Branches keep apart around the trunk; a twig needs the branch it grows from.
    if (l.order ? !ends.has(l.path[0]!) || drawn.some((d) => cross(d, l)) : drawn.some((d) => Math.cos(way(d) - way(l)) > 0.88)) continue;
    drawn.push(l);
    for (const p of l.path.slice(1)) ends.add(p);
  }
  for (const r of g.rosettes.filter((r) => ends.has(r.at)).sort((a, b) => far(b.at) - far(a.at))) {
    const gap = 190 + 640 * lit(r.at[0], r.at[1], R) ** 1.5;
    if (far(r.at) > R * 0.35 && marks.every((o) => Math.hypot(o.at[0] - r.at[0], o.at[1] - r.at[1]) > gap)) marks.push(r);
  }
  return { drawn, marks };
}
function around(el: ResolvedElement) {
  const { at, angle = 0 } = el.shape as { at: Pt; angle?: number }, r = angle * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
  return { at, r, put: (x: number, y: number): Pt => [at[0] + x * c - y * n, at[1] + x * n + y * c] };
}
const circle = ([x, y]: Pt, r: number): Loop => [{ a: [x + r, y], b: [x - r, y], turn: 180 }, { a: [x - r, y], b: [x + r, y], turn: 180 }];

/** The box it fills: half its width along its own two directions. A fan is thin. */
function halves(plant: Grown, crown: number): Pt { return [crown / 2, Math.min(crown / 2, Math.max(...plant.crown.map((p) => Math.abs(p[1]))))]; }
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
const spec: ModuleSpec = {
  kind: KIND, name: 'Plant', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'pl', labelPrefix: 'PL', defaultLayer: 'l-lanskap',
  offers: ['footprint', 'volume'],
  settings: [
    { key: 'species', type: 'choice', choices: STANDING, initial: 'ketapang-kencana', group: 'shape', pictured: { groups: ([['Trees', 'branching'], ['Shrubs', 'shrub'], ['Ground plants', 'tuft'], ['Palms and bananas', 'paddle']] as const).map(([name, way]) => [name, STANDING.filter((k) => SPECIES[k]!.way === way)] as const) } },
    { key: 'height', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape', rises: true },
    { key: 'crown', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape' },
    { key: 'seed', type: 'count', initial: 1, min: 1, max: 9999, group: 'shape' },
    { key: 'leaves', type: 'yes-no', initial: true, group: 'look' },
    { key: 'fallen', type: 'yes-no', initial: true, group: 'look' },
    { key: 'shade', type: 'choice', choices: ['no shade', 'grey shade', 'hatched shade'], initial: 'grey shade', group: 'look' },
    { key: 'offset', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position', rises: true },
  ],
  place(el, ask) {
    const { plant, height, crown } = plantOf(el), { at, put } = around(el), z0 = ask.story.level + (el.set.offset as number), R = Math.max(...plant.crown.map((p) => Math.hypot(...p)), el.set.fallen ? crown * 0.75 : 0) * 1.1;
    const [hx, hy] = halves(plant, crown), box = CORNERS.map(([x, y]) => put(x * hx, y * hy));
    return { drawnBy: [{ a: at, b: at, turn: 0 }], bounds: piecesOf({ pts: box }, true), box: [at[0] - R, at[1] - R, at[0] + R, at[1] + R], z: [z0, z0 + height], offers: { footprint: { region: [circle(at, plant.trunk?.r[0] ?? 50)], z: z0 } } };
  },
  build(el, placed) {
    const { plant } = plantOf(el), { at, r } = around(el), z0 = placed.z[0], c = Math.cos(r), n = Math.sin(r);
    const volume = plant.bodies.filter((b) => b.mesh.faces.length && (b.what === 'wood' || el.set[b.what === 'leaf' ? 'leaves' : 'fallen'])).map(({ mesh }): Solid => {
      const pts = new Array<number>(mesh.at.length);
      for (let i = 0; i < pts.length; i += 3) { const x = mesh.at[i]!, y = mesh.at[i + 1]!; pts[i] = at[0] + x * c - y * n; pts[i + 1] = at[1] + x * n + y * c; pts[i + 2] = z0 + mesh.at[i + 2]!; }
      return { solid: 'mesh', ...mesh, at: pts, whole: at };
    });
    return {
      offers: { ...placed.offers, volume },
      parts: [{ name: 'centre', at }], handles: [{ name: 'centre', at, kind: 'middle', acts: [{ name: 'Width', icon: 'along', part: 'corner.0' }] }],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: `count.${el.set.species}`, unit: 'count', value: 1 }], issues: [],
    };
  },
  plan(el, placed, _joined, cut) {
    const { plant, crown } = plantOf(el), { at, put } = around(el), h = cut.z - placed.z[0], out: PlanItem[] = [], R = crown / 2;
    if (h < 0) return out;
    const edge = plant.crown.map(([x, y]) => put(x, y)), n = edge.length, over = true as const;
    const bump = (i: number): Piece => { const a = edge[i]!, b = edge[(i + 1) % n]!; return { a, b, turn: Math.hypot(b[0] - a[0], b[1] - a[1]) > 180 ? 95 + (i * 37) % 45 : 40 }; };
    const loop = edge.map((_, i) => bump(i));
    // White paper under the crown: a click anywhere in it is the tree.
    out.push({ t: 'fill', fill: 'white', region: [loop], mat: LEAF });
    // The side away from the light: the crown once more, moved a little, without the crown itself. It is the same wherever the tree stands.
    const turn = (el.shape as { angle?: number }).angle ?? 0, away = (l: Loop, x: number, y: number): Loop => l.map((p) => ({ ...p, a: [p.a[0] + x, p.a[1] + y] as Pt, b: [p.b[0] + x, p.b[1] + y] as Pt }));
    let shade = el.set.shade === 'no shade' ? [] : plant.shade.get(turn);
    if (!shade) { const home = away(loop, -at[0], -at[1]), thick = Math.min(R, 2 * Math.max(...plant.crown.map((p) => Math.abs(p[1])))); plant.shade.clear(); plant.shade.set(turn, shade = combine([away(home, thick * 0.075, -thick * 0.075)], [home], 'cut')); }
    for (const region of shade) out.push({ t: 'fill', fill: 'surface', region: region.map((l) => away(l, at[0], at[1])), mat: LEAF, ...(el.set.shade === 'hatched shade' ? { hatch: 'diagonal' as const } : { colour: '#b9b9bc' }) });
    // In the light the edge has openings.
    let open = 0;
    const seen = loop.filter(({ a }, i) => { const l = lit(a[0] - at[0], a[1] - at[1], R); if (open > 0) { open--; return false; } if (l > 0.55 && (i * 7919 + n * 31) % 100 < 13 + l * 12) { open = 1; return false; } return true; });
    out.push({ t: 'line', pieces: seen, pen: 'edge' });
    // Branches as an ink stroke would draw them: strong at the trunk, running out to nothing.
    const stroke = (l: Limb, k: number): Loop => {
      const pts = l.path.map((p) => put(p[0], p[1])), m = pts.length - 1, left: Pt[] = [], right: Pt[] = [];
      pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(m, i + 1)]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = Math.max(3, l.r[0]! * k * (1 - i / m) ** 0.8 * (i ? 1 : 1.25)), x = -(b[1] - a[1]) / L * w, y = (b[0] - a[0]) / L * w; left.push([p[0] - x, p[1] - y]); right.unshift([p[0] + x, p[1] + y]); });
      return piecesOf({ pts: [...left, ...right] }, true);
    };
    for (const l of plant.drawn) {
      if (!l.order) out.push({ t: 'fill', fill: 'cut', region: [stroke(l, 1)], mat: BARK, over });
      else out.push({ t: 'line', pieces: piecesOf({ pts: l.path.map((p) => put(p[0], p[1])) }, false), pen: l.order === 1 ? 'edge' : 'skin', ...(l.order === 2 && { when: 'fine' as const }) });
    }
    if (el.set.leaves) for (const r of plant.marks) for (const leaf of r.leaves) {
      const ring = piecesOf({ pts: leafAt({ ...leaf, rise: 0.2 }).map((p) => put(p[0], p[1])) }, true);
      out.push({ t: 'fill', fill: 'white', region: [ring], mat: LEAF, over, when: 'fine' }, { t: 'line', pieces: ring, pen: 'skin', over, when: 'fine' });
    }
    // Big leaves lie over each other, the highest on top.
    if (el.set.leaves) for (const f of [...plant.flaps ?? []].sort((a, b) => Math.max(...a.at.map((p) => p[2])) - Math.max(...b.at.map((p) => p[2])))) {
      const ring = piecesOf({ pts: f.at.map((p) => put(p[0], p[1])) }, true);
      out.push({ t: 'fill', fill: 'white', region: [ring], mat: LEAF, over, when: 'fine' }, { t: 'line', pieces: ring, pen: 'skin', over, when: 'fine' });
    }
    if (el.set.fallen) for (const leaf of plant.fallen) if (leaf.at[2] < 50 && Math.hypot(leaf.at[0], leaf.at[1]) > R * 0.95) out.push({ t: 'line', pieces: piecesOf({ pts: leafAt(leaf).map((p) => put(p[0], p[1])) }, true), pen: 'skin', when: 'fine' });
    const { trunk } = plant;
    if (!trunk) return out;
    const i = Math.max(0, trunk.path.findIndex((p) => p[2] >= Math.min(h, trunk.path.at(-1)![2]))), p = trunk.path[i]!, foot = circle(put(p[0], p[1]), Math.max(trunk.r[i]!, 50));
    out.push({ t: 'fill', region: [foot], fill: 'cut', mat: BARK, over }, { t: 'line', pieces: foot, pen: 'cut', over });
    return out;
  },
  // A corner of the box changes the width around the foot, or the height.
  pull(tx, el, part, { at: to, z }, look) {
    if (!part.startsWith('corner')) return false;
    const seen = look.derive.of(el.id);
    if (z !== undefined) { const h = Math.round(z - (seen?.placed.z[0] ?? 0)); if (h < 100) return no('zero-size', 'A plant needs a height of at least 100.'); tx.patchSettings(el.id, { height: Math.min(40000, h) }); return; }
    const { at, angle = 0 } = el.shape as { at: Pt; angle?: number }, a = angle * Math.PI / 180, x = to![0] - at[0], y = to![1] - at[1], [p, q] = [Math.abs(x * Math.cos(a) + y * Math.sin(a)), Math.abs(y * Math.cos(a) - x * Math.sin(a))];
    const wide = Math.round(2 * (SPECIES[String(el.set?.species ?? 'ketapang-kencana')]!.way === 'paddle' ? p : Math.max(p, q)));
    if (wide < 100) return no('zero-size', 'A plant needs a width of at least 100.');
    tx.patchSettings(el.id, { crown: Math.min(40000, wide) });
  },
  commands: [
    model('plant.place', 'at:points angle?:deg turn?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
      const set = (a.set ?? {}) as Record<string, string | number>, bad = checkSet(spec, set);
      if (bad) return bad;
      const layer = look.store.get(a.layer as string ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      const points = a.at as Pt[];
      if (!points.length || !points.every(isPt)) return no('bad-argument', 'Give at (points).');
      ensureDefaults(tx, spec);
      for (const [id, name, priority, hatch, colour] of OWN) if (!tx.get(id)) tx.put({ k: 'material', id, name, priority, hatch, colour });
      const story = a.story as string ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      // Every plant grows from its own number, so no two are the same, and the preview is the plant that will stand there.
      const angle = ((a.angle as number ?? 0) + (a.turn as number ?? 0)) % 360;
      for (const p of points) {
        const id = tx.newId(spec.idPrefix), own = 1 + ([...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0) % 9999;
        tx.add({ k: KIND, id, story, ...(a.layer && { layer: a.layer as string }), shape: { base: 'point', at: p, ...(angle && { angle }) }, set: { ...set, seed: set.seed ?? own } });
      }
    }),
    model('plant.another', 'els:elements', (tx, a) => {
      for (const id of idsOf(a.els)) { const el = tx.element(id); if (el?.k === KIND) tx.patchSettings(id, { seed: 1 + (Number(el.set?.seed ?? 1) * 31 + 17) % 9999 }); }
    }),
  ],
  contextMenu: [{ label: 'Grow another one', cmd: 'plant.another' }],
  tools: [{
    id: 'plant.place', command: 'plant.place', mode: 'single', then: 'again',
    steps: [{ key: 'at', ask: 'point', prompt: 'Where the plant stands' }],
    calls(k, cursor) {
      const at = k.points.at ?? cursor, { set, layer } = k.settings;
      return at ? [{ cmd: 'plant.place', args: { at: [at], story: k.story, set, ...(layer && { layer }) } }] : null;
    },
  }],
};
export default spec;
