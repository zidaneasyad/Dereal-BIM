/** Plant: grown from a species and a number. Its shape point is the foot of the trunk. */
import type { LayerRecord, Loop, ModuleSpec, PlanItem, Prism, Pt, ResolvedElement, Solid } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { isPt } from '../../core/where';
import { ensureDefaults } from '../../library/start';
import { grow, leafAt, SPECIES, topLeaves, type Leaf, type Plant } from './grow';

const KIND = 'plant', BARK = 'm-kulit-pohon', LEAF = 'm-daun';

interface Grown extends Plant { readonly top: readonly Leaf[] }
/** Plants grown last, so moving one or drawing it again doesn't grow it again. */
const kept = new Map<string, Grown>();
function plantOf(el: ResolvedElement): { plant: Grown; height: number; crown: number } {
  const s = SPECIES[String(el.set.species)]!, height = (el.set.height as number) || s.size[0], crown = (el.set.crown as number) || s.size[1] * height / s.size[0];
  const key = [el.set.species, height, crown, el.set.seed].join();
  let plant = kept.get(key);
  if (!plant) {
    const g = grow(s, height, crown, el.set.seed as number);
    if (kept.size > 200) kept.delete(kept.keys().next().value!);
    kept.set(key, plant = { ...g, top: topLeaves(g.leaves) });
  }
  return { plant, height, crown };
}
function around(el: ResolvedElement) {
  const { at, angle = 0 } = el.shape as { at: Pt; angle?: number }, r = angle * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
  return { at, r, put: (x: number, y: number): Pt => [at[0] + x * c - y * n, at[1] + x * n + y * c] };
}
const circle = ([x, y]: Pt, r: number): Loop => [{ a: [x + r, y], b: [x - r, y], turn: 180 }, { a: [x - r, y], b: [x + r, y], turn: 180 }];

const spec: ModuleSpec = {
  kind: KIND, name: 'Plant', version: 1, api: 1, base: 'point', shapeRule: {}, idPrefix: 'pl', labelPrefix: 'PL', defaultLayer: 'l-lanskap',
  offers: ['footprint', 'volume'],
  settings: [
    { key: 'species', type: 'choice', choices: Object.keys(SPECIES), initial: 'ketapang-kencana', group: 'shape' },
    { key: 'height', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape', rises: true },
    { key: 'crown', type: 'mm', zero: 'Usual', initial: 0, min: 0, max: 40000, group: 'shape' },
    { key: 'seed', type: 'count', initial: 1, min: 1, max: 9999, group: 'shape' },
    { key: 'leaves', type: 'yes-no', initial: true, group: 'look' },
    { key: 'offset', type: 'mm', initial: 0, min: -30000, max: 30000, group: 'position' },
  ],
  place(el, ask) {
    const { plant, height } = plantOf(el), { at } = around(el), z0 = ask.story.level + (el.set.offset as number), R = Math.max(...plant.reach) * 1.1;
    return { box: [at[0] - R, at[1] - R, at[0] + R, at[1] + R], z: [z0, z0 + height * 1.02], offers: { footprint: { region: [circle(at, plant.trunk[0]!.r)], z: z0 } } };
  },
  build(el, placed) {
    const { plant } = plantOf(el), { at, r, put } = around(el), z0 = placed.z[0], volume: Solid[] = [];
    for (const t of plant.trunk) volume.push({ solid: 'prism', region: [circle(at, t.r)], z: [z0 + t.z0, z0 + t.z1], mat: BARK });
    for (const { a, b, ra, rb } of plant.wood) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, p = put(a[0], a[1]), q = put(b[0], b[1]), u: Pt = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
      const pts = [put(a[0] - nx * ra, a[1] - ny * ra), put(b[0] - nx * rb, b[1] - ny * rb), put(b[0] + nx * rb, b[1] + ny * rb), put(a[0] + nx * ra, a[1] + ny * ra)];
      const plane = (k: 1 | -1) => { const rise = (b[2] + k * rb - a[2] - k * ra) / L; return { at: p, z: z0 + a[2] + k * ra, rise: [u[0] * rise, u[1] * rise] as const }; };
      volume.push({ solid: 'prism', region: [piecesOf({ pts }, true)], z: [z0 + Math.min(a[2] - ra, b[2] - rb), z0 + Math.max(a[2] + ra, b[2] + rb)], top: plane(1), bottom: plane(-1), fine: true, mat: BARK });
    }
    if (el.set.leaves) for (const l of plant.leaves) {
      const pts = leafAt(l).map(([x, y]) => put(x, y)), z = z0 + l.at[2], plane = { at: put(l.at[0], l.at[1]), z, rise: [Math.cos(l.dir + r) * l.rise, Math.sin(l.dir + r) * l.rise] as const };
      // Without thickness: only its two faces count.
      volume.push({ solid: 'prism', region: [piecesOf({ pts }, true)], z: [z, z + l.rise * l.long], top: plane, bottom: plane, seams: SEAMS, fine: true, mat: LEAF } satisfies { solid: 'prism' } & Prism);
    }
    return {
      offers: { ...placed.offers, volume },
      parts: [{ name: 'centre', at }], handles: [{ name: 'centre', at, kind: 'middle' }],
      quantities: [{ key: 'count', unit: 'count', value: 1 }, { key: `count.${el.set.species}`, unit: 'count', value: 1 }], issues: [],
    };
  },
  plan(el, placed, _joined, cut) {
    const { plant } = plantOf(el), { at, put } = around(el), n = plant.reach.length, h = cut.z - placed.z[0], out: PlanItem[] = [];
    if (h < 0) return out;
    const ray = (i: number, k = 1): Pt => { const a = i * 2 * Math.PI / n; return put(Math.cos(a) * plant.reach[i % n]! * k, Math.sin(a) * plant.reach[i % n]! * k); };
    const crown: Loop = plant.reach.map((_, i) => ({ a: ray(i, 0.97), b: ray(i + 1, 0.97), turn: 80 }));
    const line = (w: Plant['wood'][number]) => [{ a: put(w.a[0], w.a[1]), b: put(w.b[0], w.b[1]), turn: 0 }];
    // Only the branches of the two lowest storeys: all of them would be a ball of wool.
    const low = plant.trunk[1]!.z1 + 1, wood = plant.wood.filter((w) => w.a[2] < low);
    out.push({ t: 'line', pieces: crown, pen: 'edge' });
    for (const w of wood) if (w.ra > 9) out.push({ t: 'line', pieces: line(w), pen: 'skin', ...(el.set.leaves && { when: 'merged' as const }) });
    if (el.set.leaves) for (const l of plant.top) out.push({ t: 'line', pieces: piecesOf({ pts: leafAt(l).map(([x, y]) => put(x, y)) }, true), pen: 'skin', when: 'fine' });
    const stem = plant.trunk.find((t) => h <= t.z1) ?? plant.trunk.at(-1)!, foot = circle(at, Math.max(stem.r, 45));
    out.push({ t: 'fill', region: [foot], fill: 'cut', mat: BARK, over: true }, { t: 'line', pieces: foot, pen: 'cut', over: true });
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
      if (!tx.get(BARK)) tx.put({ k: 'material', id: BARK, name: 'Kulit pohon', priority: 20, hatch: 'solid', colour: '#8a7461' });
      if (!tx.get(LEAF)) tx.put({ k: 'material', id: LEAF, name: 'Daun', priority: 5, hatch: 'none', colour: '#86ab5c' });
      const story = a.story as string ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id;
      // Every plant grows from its own number, so no two are the same, and the preview is the plant that will stand there.
      for (const p of points) {
        const id = tx.newId(spec.idPrefix), own = 1 + ([...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0) % 9999;
        tx.add({ k: KIND, id, story, ...(a.layer && { layer: a.layer as string }), shape: { base: 'point', at: p, ...(a.angle && { angle: a.angle as number }) }, set: { ...set, seed: set.seed ?? own } });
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
const SEAMS = [0, 1, 2, 3, 4, 5];
export default spec;
