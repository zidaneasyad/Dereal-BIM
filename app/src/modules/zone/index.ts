/** Zone: a room. Saved as one point; the outline is found again from the faces and dividing lines around it. */
import '../../abilities/divides';
import { floorTopAt } from '../../abilities/floorTop';
import '../../abilities/room';
import { undersideAt } from '../../abilities/underside';
import type { Ask, ElementRecord, LayerRecord, ModuleSpec, PartRef, PlanItem, Pt, Region, SettingDef } from '../../contracts';
import { checkSet, idsOf, model } from '../../core/command/list';
import { no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf, centroid, loopArea } from '../../core/geo/region';
import { roomAt } from '../../core/geo/room';
import { cutOfStory } from '../../core/stories';
import { formatCeiling, formatElev, planLevelSign } from '../../draw/level-sign';
import { ensureDefaults } from '../../library/start';

const KIND = 'zone';
const REACH = 60000;
const STEPS = [2200, 5000, 12000, REACH] as const;
const sw = (key: string, initial: boolean): SettingDef => ({ key, type: 'yes-no', initial, group: 'label' });

function around(p: Pt, ask: Ask): Region | null {
  const cutZ = cutOfStory(ask.story).z;
  for (const by of STEPS) {
    const box = [p[0] - by, p[1] - by, p[0] + by, p[1] + by] as const;
    const lines = ask.around(box, 'faces').flatMap(x => x.value.filter(f => f.z[0] <= cutZ && f.z[1] >= cutZ).map(f => f.line));
    const r = roomAt([...lines, ...ask.around(box, 'divides').flatMap(x => x.value)], p);
    if (!r) continue;
    const b = boxOf(r[0]!);
    if (by === REACH || (b[0] > box[0] && b[1] > box[1] && b[2] < box[2] && b[3] < box[3])) return r;
  }
  return null;
}
const areaOf = (r: Region) => r.reduce((n, l) => n + loopArea(l), 0) / 1e6;
const perimOf = (r: Region) => r.flat().reduce((n, x) => n + band.length(x), 0);
const at = (shape: unknown) => (shape as { at: Pt }).at;

function levelsOf(set: Record<string, unknown>, p: Pt, r: Region | null, ask: Ask): { readonly floor: number; readonly ceiling: readonly [number, number] } {
  const box = r ? boxOf(r[0]!) : [p[0] - 500, p[1] - 500, p[0] + 500, p[1] + 500] as const;
  const c = r ? centroid(r) : p;
  const samples: Pt[] = [p, ...(r ? [c, ...r[0]!.slice(0, 4).map((e): Pt => [e.a[0] * 0.9 + c[0] * 0.1, e.a[1] * 0.9 + c[1] * 0.1])] : [])];
  let floor = ask.story.level;
  if (typeof set.floorLevel === 'number') floor = set.floorLevel;
  else {
    let best = -Infinity;
    const floors = ask.around(box, 'floorTop');
    for (const q of [p, c]) for (const x of floors) {
      const z = floorTopAt(x.value, q);
      if (z !== null && z >= ask.story.level - 1000 && z <= ask.story.level + 1000 && z > best) best = z;
    }
    if (Number.isFinite(best)) floor = best;
  }
  let ceiling: readonly [number, number];
  if (typeof set.ceilingLevel === 'number') ceiling = [set.ceilingLevel, set.ceilingLevel];
  else {
    const over = ask.around(box, 'underside');
    let lo = Infinity, hi = -Infinity;
    for (const q of samples) {
      let minZ = Infinity;
      for (const x of over) { const u = undersideAt(x.value, q); if (u && u.z > floor + 500 && u.z < minZ) minZ = u.z; }
      if (Number.isFinite(minZ)) { lo = Math.min(lo, minZ); hi = Math.max(hi, minZ); }
    }
    const h = floor + (set.height as number);
    ceiling = Number.isFinite(lo) ? [lo, hi] : [h, h];
  }
  return { floor, ceiling };
}

const spec: ModuleSpec = {
  kind: KIND, name: 'Zone', version: 2, api: 1, base: 'point', shapeRule: {}, idPrefix: 'z', labelPrefix: 'Z', defaultLayer: 'l-ruang',
  offers: ['room'],
  migrations: [{
    from: 1,
    run: s => ({
      ...s,
      showName: true, showNumber: true, showFloor: false, showCeiling: false, showClear: false, showArea: true, showPerimeter: false, showFinish: true,
      secName: false, secFloor: false, secCeiling: false, secClear: false,
    }),
  }],
  settings: [
    { key: 'name', type: 'text', initial: 'Ruang', group: 'info' },
    { key: 'number', type: 'text', initial: '', group: 'info' },
    { key: 'finish', type: 'text', initial: '', group: 'build-up' },
    { key: 'height', type: 'mm', initial: 3000, min: 1, max: 30000, group: 'shape' },
    { key: 'fill', type: 'yes-no', initial: false, group: 'look' },
    { key: 'material', type: 'material', initial: null, group: 'look' },
    { key: 'textSize', type: 'mm', initial: 2.5, min: 1, max: 10, group: 'look' },
    sw('showName', true), sw('showNumber', false), sw('showFloor', true), sw('showCeiling', false),
    sw('showClear', false), sw('showArea', true), sw('showPerimeter', false), sw('showFinish', false),
    { key: 'ceilingFmt', type: 'choice', choices: ['plafon', 'ch'], initial: 'plafon', group: 'label' },
    { key: 'floorLevel', type: 'mm', initial: null, min: -30000, max: 60000, group: 'label' },
    { key: 'ceilingLevel', type: 'mm', initial: null, min: -30000, max: 60000, group: 'label' },
    sw('secName', true), sw('secFloor', true), sw('secCeiling', false), sw('secClear', false),
  ],
  place(el, ask) {
    const [x, y] = at(el.shape);
    return { box: [x - 600, y - 400, x + 600, y + 400], z: [ask.story.level, ask.story.level + (el.set.height as number)], offers: {} };
  },
  build(el, placed, _joined, ask) {
    const p = at(el.shape), r = around(p, ask), [x0, y0, x1, y1] = placed.box, s = el.set;
    const label = piecesOf({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }, true);
    const { floor, ceiling } = levelsOf(s, p, r, ask);
    return {
      offers: r ? {
        room: {
          region: r, name: String(s.name), number: String(s.number || ''), floor, ceiling, height: s.height as number,
          secShow: {
            name: s.secName !== false, floor: s.secFloor !== false, ceiling: !!s.secCeiling, clear: !!s.secClear,
            ceilingFmt: (s.ceilingFmt === 'ch' ? 'ch' : 'plafon'), textSize: s.textSize as number,
          },
        },
      } : {},
      parts: label.map((l, i) => ({ name: `label.${i}`, at: l })),
      handles: [{ name: 'centre', at: p, kind: 'middle' }],
      quantities: r ? [{ key: 'area', unit: 'm2', value: areaOf(r) }, { key: 'perimeter', unit: 'mm', value: perimOf(r) }] : [],
      issues: r ? [] : [{ code: 'not-closed', level: 'warning', els: [el.id], at: p, say: `The space around ${s.name} isn't closed.` }],
    };
  },
  plan(el, _placed, _joined, _cut, ask) {
    const p = at(el.shape), rm = ask.of(el.id, 'room'), r = rm?.region ?? null, s = el.set, size = s.textSize as number, fmt = s.ceilingFmt === 'ch' ? 'ch' : 'plafon';
    const { floor, ceiling } = rm?.ceiling ? { floor: rm.floor, ceiling: rm.ceiling } : levelsOf(s, p, r, ask);
    const lines: { text: string; bold?: true; sign?: 'floor' }[] = [];
    if (s.showName !== false && String(s.name)) lines.push({ text: String(s.name), bold: true });
    if (s.showNumber && String(s.number)) lines.push({ text: String(s.number) });
    if (s.showFloor) lines.push({ text: formatElev(floor), sign: 'floor' });
    if (s.showCeiling) lines.push({ text: formatCeiling(ceiling, floor, fmt) });
    if (s.showClear) lines.push({ text: formatCeiling(ceiling, floor, 'ch') });
    if (s.showArea !== false) lines.push({ text: r ? `${areaOf(r).toFixed(2)} m²` : '– m²' });
    if (s.showPerimeter && r) lines.push({ text: `${(perimOf(r) / 1000).toFixed(2)} m` });
    if (s.showFinish && String(s.finish)) lines.push({ text: String(s.finish) });
    const zMat = typeof s.material === 'string' ? s.material : '';
    const out: PlanItem[] = r && (s.fill || zMat) ? [{ t: 'fill', fill: 'surface', mat: zMat, region: r, ...(s.fill && { colour: '#eaf0fb' }) }] : [];
    lines.forEach((ln, i) => {
      const y = p[1] + ((lines.length - 1) / 2 - i) * size * 1.45 - size * 0.35;
      if (ln.sign === 'floor') {
        const w = ln.text.length * size * 0.6, r = size * 0.45;
        out.push(...planLevelSign([p[0] - w / 2 - r * 1.9, y + size * 0.35], r, p));
      }
      out.push({ t: 'text', at: [p[0], y], text: ln.text, size, angle: 0, align: 'centre', paper: p, ...(ln.bold && { bold: true as const }) });
    });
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
    model('zone.resetLabel', 'els:elements', (tx, a, look) => {
      for (const id of idsOf(a.els as PartRef[])) {
        const el = tx.element(id), rm = look.derive.of(id)?.built.offers.room;
        if (el?.k === KIND && rm) tx.patchShape(id, { at: centroid(rm.region) });
      }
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
  contextMenu: [{ label: 'Back to its place', cmd: 'zone.resetLabel' }],
};
export default spec;
