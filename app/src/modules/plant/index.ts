/** Plant: grown from a species and a number. Its shape point is the foot of the trunk. */
import type { LayerRecord, ModelView, Loop, Mesh, ModuleSpec, Piece, PlanItem, Pt, Region, ResolvedElement, Solid, StoryRecord } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { combine } from '../../core/geo/combine';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';
import { leafAt, type Limb, type Plant, type Rosette } from './grow';
import { grow, SPECIES } from './species';

const KIND = 'plant', BARK = 'm-kulit-pohon', LEAF = 'm-daun';

/** Colours of its own: bark, marks in the bark, leaves, young ones, old ones that fall. */
const OWN = [[BARK, 'Bark', 20, 'solid', '#93806f'], ['m-kulit-gelap', 'Bark lines', 20, 'none', '#6a594b'], [LEAF, 'Leaves', 5, 'none', '#6f9a4e'], ['m-daun-muda', 'Young leaves', 5, 'none', '#a3c063'], ['m-daun-gugur', 'Fallen leaves', 5, 'none', '#c8743a'], ['m-bunga', 'Flowers', 5, 'none', '#d5578f']] as const;
const AGE = { full: LEAF, young: 'm-daun-muda', old: 'm-daun-gugur', flower: 'm-bunga' } as const;

/** Its bodies around the foot of the trunk, ready to be put in place. */
interface Grown extends Plant { readonly bodies: readonly { readonly what: 'wood' | 'leaf' | 'fallen'; readonly mesh: Mesh }[]; readonly drawn: readonly Limb[]; readonly marks: readonly Rosette[]; readonly shade: Map<number, Region[]> }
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
/** Leaves as one body: a tree is a handful of bodies, not thousands. */
function leafy(leaves: readonly (readonly P3[])[], mat: string): Mesh {
  const at: number[] = [], faces: number[][] = [];
  for (const pts of leaves) { const k = at.length / 3; for (const p of pts) at.push(...p); faces.push(pts.map((_, i) => k + i)); }
  return { mat, at, faces, sheet: true, fine: true };
}
/** Rings of points along a limb. The trunk's lie level, so it stands on the ground. */
function tubes(limbs: readonly Limb[], sides: (l: Limb) => number, round?: (z: number, turn: number) => number): Omit<Mesh, 'mat'> {
  const at: number[] = [], faces: number[][] = [];
  for (const l of limbs) {
    const n = sides(l), first = at.length / 3, last = l.path.length - 1;
    l.path.forEach((p, i) => {
      const a = l.path[Math.max(0, i - 1)]!, b = l.path[Math.min(last, i + 1)]!, w = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, L = Math.hypot(w[0], w[1]) || 1, D = Math.hypot(...w) || 1;
      const u: P3 = round ? [1, 0, 0] : [-w[1] / L, w[0] / L, 0], v: P3 = round ? [0, 1, 0] : [-w[0] * w[2] / L / D, -w[1] * w[2] / L / D, L / D];
      for (let k = 0; k < n; k++) { const t = k * 2 * Math.PI / n, r = l.r[i]! * (round?.(p[2], t) ?? 1), c = Math.cos(t) * r, s = Math.sin(t) * r; at.push(p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s); }
    });
    // Seen along the limb the points of a branch run right round, those of the trunk left round.
    for (let i = 0; i < last; i++) for (let k = 0; k < n; k++) { const a = first + i * n + k, b = first + i * n + (k + 1) % n; if (round) faces.push([a, b, b + n], [a, b + n, a + n]); else faces.push([a, a + n, b + n, b]); }
    if (last > 0) { const end = Array.from({ length: n }, (_, k) => first + last * n + k); faces.push(round ? end : end.reverse()); }
  }
  return { at, faces, smooth: true };
}
function bodiesOf(g: Plant): Grown['bodies'] {
  const [roots, turn] = g.roots, { path: up, r: thick } = g.trunk ?? { path: [], r: [] }, r0 = thick.at(5) ?? 50;
  // At the ground the trunk spreads into roots; higher up it is nearly round.
  const round = (z: number, t: number) => 1 + 0.34 * Math.exp(-z / (r0 * 2)) * Math.cos(roots * (t - turn)) + 0.05 * Math.cos(3 * t + z / 400);
  const marks: number[] = [], sides: number[][] = [];
  for (const { z, turn: t, long } of g.bark) {
    const on = (h: number, a: number): P3 => { const i = Math.max(1, up.findIndex((p) => p[2] > h)), p = up[i - 1]!, q = up[i]!, k = (h - p[2]) / (q[2] - p[2]), r = (thick[i - 1]! + (thick[i]! - thick[i - 1]!) * k) * round(h, a) + 2; return [p[0] + (q[0] - p[0]) * k + Math.cos(a) * r, p[1] + (q[1] - p[1]) * k + Math.sin(a) * r, h]; };
    const k = marks.length / 3;
    marks.push(...on(z, t), ...on(z + long * 0.4, t + 0.09), ...on(z + long, t + 0.03), ...on(z + long * 0.5, t - 0.05));
    sides.push([k, k + 1, k + 2, k + 3]);
  }
  const leaves = (['full', 'young', 'old', 'flower'] as const).map((age) => ({ what: 'leaf' as const, mesh: leafy([...g.rosettes.filter((r) => r.age === age).flatMap((r) => r.leaves.map(leafAt)), ...(g.flaps ?? []).filter((f) => f.age === age).map((f) => f.at)], AGE[age]) }));
  return [
    { what: 'wood', mesh: { ...tubes(g.trunk ? [g.trunk] : [], () => 14, round), mat: BARK } },
    { what: 'wood', mesh: { ...tubes(g.limbs, (l) => (l.order ? 3 : 5)), mat: g.green ? LEAF : BARK, fine: true } },
    { what: 'wood', mesh: { mat: 'm-kulit-gelap', at: marks, faces: sides, fine: true } },
    ...leaves, { what: 'fallen', mesh: leafy(g.fallen.map(leafAt), g.rosettes.some((r) => r.age === 'flower') ? 'm-bunga' : 'm-daun-gugur') },
  ];
}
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
  // Against a wall only leaves show, one beside the other.
  if (g.flat) return { drawn: [], marks: g.rosettes.filter((r, i, all) => all.findIndex((o) => Math.hypot(o.at[0] - r.at[0], (o.at[1] - r.at[1]) * 2) < 130) === i) };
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

/** The nearest face within 600 mm for a plant that grows against something: where, looking which way, and how high the face goes. */
function faceNear(at: Pt, story: string | undefined, look: ModelView): { at: Pt; angle: number; top: number } | null {
  let best = 600, found: { at: Pt; angle: number; top: number } | null = null;
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r) || r.k === KIND || r.story !== story) continue;
    const d = look.derive.of(r.id), box = d?.placed.box;
    if (!box || at[0] < box[0] - best || at[0] > box[2] + best || at[1] < box[1] - best || at[1] > box[3] + best) continue;
    for (const { line: { a, b, turn }, open, z } of d.built.offers.faces ?? []) {
      const x = b[0] - a[0], y = b[1] - a[1], L = Math.hypot(x, y);
      if (turn || L < 200) continue;
      const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * x + (at[1] - a[1]) * y) / L / L)), p: Pt = [a[0] + x * t, a[1] + y * t], away = Math.hypot(p[0] - at[0], p[1] - at[1]);
      if (away >= best) continue;
      best = away; found = { at: p, angle: Math.round((Math.atan2(y, x) * 180 / Math.PI + (open === 'left' ? 0 : 180)) * 100) / 100, top: z[1] };
    }
  }
  return found;
}
const spec: ModuleSpec = {
  kind: KIND, name: 'Plant', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'pl', labelPrefix: 'PL', defaultLayer: 'l-lanskap',
  offers: ['footprint', 'volume'],
  settings: [
    { key: 'species', type: 'choice', choices: Object.keys(SPECIES), initial: 'ketapang-kencana', group: 'shape' },
    { key: 'height', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape', rises: true },
    { key: 'crown', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape' },
    { key: 'seed', type: 'count', initial: 1, min: 1, max: 9999, group: 'shape' },
    { key: 'leaves', type: 'yes-no', initial: true, group: 'look' },
    { key: 'fallen', type: 'yes-no', initial: true, group: 'look' },
    { key: 'shade', type: 'choice', choices: ['no shade', 'grey shade', 'hatched shade'], initial: 'grey shade', group: 'look' },
    { key: 'offset', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position' },
  ],
  place(el, ask) {
    const { plant, height, crown } = plantOf(el), { at } = around(el), s = SPECIES[String(el.set.species)]!, z0 = ask.story.level + (el.set.offset as number) - (s.way === 'hanging' && s.grows === 'down' ? height : 0), R = Math.max(...plant.crown.map((p) => Math.hypot(...p)), el.set.fallen ? crown * 0.75 : 0) * 1.1;
    return { box: [at[0] - R, at[1] - R, at[0] + R, at[1] + R], z: [z0, z0 + height * 1.02], offers: { footprint: { region: [circle(at, plant.trunk?.r[0] ?? 50)], z: z0 } } };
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
      parts: [{ name: 'centre', at }], handles: [{ name: 'centre', at, kind: 'middle' }],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: `count.${el.set.species}`, unit: 'count', value: 1 }], issues: [],
    };
  },
  plan(el, placed, _joined, cut) {
    const { plant, crown } = plantOf(el), { at, put } = around(el), h = cut.z - placed.z[0], out: PlanItem[] = [], R = crown / 2;
    if (h < 0) return out;
    const edge = plant.crown.map(([x, y]) => put(x, y)), n = edge.length, over = true as const;
    const back = (i: number) => plant.flat && !plant.crown[i]![1] && !plant.crown[(i + 1) % n]![1];
    const bump = (i: number): Piece => { const a = edge[i]!, b = edge[(i + 1) % n]!; return back(i) ? { a, b, turn: 0 } : { a, b, turn: Math.hypot(b[0] - a[0], b[1] - a[1]) > 180 ? 95 + (i * 37) % 45 : 40 }; };
    const loop = edge.map((_, i) => bump(i));
    // White paper under the crown: a click anywhere in it is the tree.
    out.push({ t: 'fill', fill: 'white', region: [loop], mat: LEAF });
    // The side away from the light: the crown once more, moved a little, without the crown itself. It is the same wherever the tree stands.
    const turn = (el.shape as { angle?: number }).angle ?? 0, away = (l: Loop, x: number, y: number): Loop => l.map((p) => ({ ...p, a: [p.a[0] + x, p.a[1] + y] as Pt, b: [p.b[0] + x, p.b[1] + y] as Pt }));
    let shade = el.set.shade === 'no shade' ? [] : plant.shade.get(turn);
    if (!shade) { const home = away(loop, -at[0], -at[1]), thick = Math.min(R, 2 * Math.max(...plant.crown.map((p) => Math.abs(p[1])))); plant.shade.clear(); plant.shade.set(turn, shade = plant.flat ? [] : combine([away(home, thick * 0.075, -thick * 0.075)], [home], 'cut')); }
    for (const region of shade) out.push({ t: 'fill', fill: 'surface', region: region.map((l) => away(l, at[0], at[1])), mat: LEAF, ...(el.set.shade === 'hatched shade' ? { hatch: 'diagonal' as const } : { colour: '#b9b9bc' }) });
    // In the light the edge has openings.
    let open = 0;
    const seen = loop.filter(({ a }, i) => { if (plant.flat) return !back(i); const l = lit(a[0] - at[0], a[1] - at[1], R); if (open > 0) { open--; return false; } if (l > 0.55 && (i * 7919 + n * 31) % 100 < 13 + l * 12) { open = 1; return false; } return true; });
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
  commands: [
    model('plant.place', 'at:points angle?:deg layer?:layer story?:story set?:settings', (tx, a, look) => {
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
      const s = SPECIES[String(set.species ?? 'ketapang-kencana')]!;
      for (const point of points) {
        const face = s.way === 'hanging' && a.angle === undefined ? faceNear(point, story, look) : null, p = face?.at ?? point, angle = face?.angle ?? a.angle as number | undefined;
        // A curtain hangs from the top of its edge unless it was told how high.
        const level = (look.store.get(story!) as StoryRecord).level, offset = face && s.way === 'hanging' && s.grows === 'down' && set.offset === undefined ? { offset: face.top - level } : {};
        const id = tx.newId(spec.idPrefix), own = 1 + ([...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0) % 9999;
        tx.add({ k: KIND, id, story, ...(a.layer && { layer: a.layer as string }), shape: { base: 'point', at: p, ...(angle && { angle }) }, set: { ...set, ...offset, seed: set.seed ?? own } });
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
