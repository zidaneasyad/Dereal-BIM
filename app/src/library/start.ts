import type { AnyRecord, CompositeRecord, DrawStyle, HatchId, Kind, Mm, ModuleSpec, PenRole, Project, Skin, StoryType, Tx } from '../contracts';

export const STORY_TYPES: readonly StoryType[] = ['foundation', 'floor', 'mezzanine', 'roof'];
export interface StoryPreset { readonly name: string; readonly label: string; readonly height: Mm; readonly cut?: Mm; readonly mode: 'cut' | 'down' | 'top'; readonly trace: 'below' | 'above' | 'off'; readonly combo: string }
export const STORY_DEFAULTS: Record<StoryType, StoryPreset> = {
  foundation: { name: 'Foundation', label: 'Foundation', height: 1200, cut: 0, mode: 'down', trace: 'above', combo: 'b-struktur' },
  floor: { name: 'Floor', label: 'Floor', height: 3500, cut: 1100, mode: 'cut', trace: 'below', combo: 'b-arsitektur' },
  mezzanine: { name: 'Mezzanine', label: 'Mezzanine', height: 2600, cut: 1100, mode: 'cut', trace: 'below', combo: 'b-arsitektur' },
  roof: { name: 'Roof', label: 'Roof', height: 2500, mode: 'top', trace: 'below', combo: 'b-arsitektur' },
};

const layers: readonly (readonly [string, string])[] = [
  ['grid', 'Grid'], ['dinding', 'Walls'], ['kolom', 'Columns'], ['balok', 'Beams'], ['pelat', 'Slabs'],
  ['pintu', 'Doors and windows'], ['lubang', 'Openings'], ['ruang', 'Rooms'], ['tangga', 'Stairs'], ['railing', 'Railing'],
  ['atap', 'Roof'], ['curtain', 'Curtain wall'], ['furnitur', 'Furniture'], ['lanskap', 'Landscape'],
  ['dimensi', 'Dimensions'], ['teks', 'Text'], ['arsiran', 'Fills and lines'], ['underlay', 'Underlay'],
];

const materials: readonly (readonly [id: string, name: string, priority: number, hatch: HatchId, colour: string, surface?: HatchId, surfaceSize?: readonly [Mm] | readonly [Mm, Mm]])[] = [
  ['m-beton', 'Reinforced concrete', 900, 'concrete', '#b9bbbc', 'f-panel'],
  ['m-baja', 'Steel', 950, 'solid', '#7d8894'],
  ['m-hollow', 'Steel hollow section', 940, 'solid', '#3d4147'],
  ['m-kayu', 'Structural timber', 700, 'wood', '#b98d5f', 'f-plank'],
  ['m-batukali', 'River stone', 600, 'stone', '#8d8a84'],
  ['m-merah', 'Brick', 500, 'brick', '#c98a6b', 'f-brick'],
  ['m-ringan', 'Light block', 480, 'lightblock', '#d9dde2', 'f-block'],
  ['m-gypsum', 'Gypsum', 300, 'studs', '#f1f0ec'],
  ['m-spesi', 'Mortar', 200, 'dots', '#c9c5bd'],
  ['m-plester', 'Plaster', 150, 'none', '#eeeae2'],
  ['m-keramik', 'Ceramic tile', 100, 'none', '#dfe3e2', 'f-tile'],
  ['m-batualam', 'Natural stone cladding', 100, 'stone', '#9c948a', 'f-subway'],
  ['m-cat', 'Paint', 100, 'none', '#f7f6f2'],
  ['m-aluminium', 'Aluminium frame', 90, 'none', '#c3c7ca'],
  ['m-kusen-kayu', 'Timber, frames and leaves', 90, 'none', '#a87f58'],
  ['m-kaca', 'Glass', 80, 'none', '#a9c3d8'],
  ['m-plywood', 'Plywood', 250, 'plywood', '#cfae82', 'f-plank', [120]],
  ['m-glasswool', 'Glass wool', 60, 'soft', '#ecdca6'],
  ['m-eps', 'Rigid insulation', 60, 'rigid', '#e6e9ec'],
  ['m-kerikil', 'Gravel', 40, 'gravel', '#a9a59c', 'gravel'],
  ['m-pasir', 'Sand fill', 30, 'dots', '#dbc9a0'],
  ['m-tanah', 'Earth', 10, 'earth', '#8a6f52'],
];

const skin = (role: Skin['role']) => (mat: string, t: number): Skin => ({ mat: `m-${mat}`, t, role });
const core = skin('core'), finish = skin('finish'), other = skin('other');
const composite = (id: string, name: string, use: readonly Kind[], ...skins: Skin[]): CompositeRecord =>
  ({ k: 'composite', id: `c-${id}`, name, for: use, skins });
const plastered = (id: string, name: string, mat: string, t: number, plaster: number) =>
  composite(id, name, ['wall'], finish('plester', plaster), core(mat, t), finish('plester', plaster));

const composites: readonly CompositeRecord[] = [
  plastered('ringan-75', 'Light block 75', 'ringan', 75, 15),
  plastered('ringan-100', 'Light block 100', 'ringan', 100, 15),
  plastered('ringan-150', 'Light block 150', 'ringan', 150, 15),
  plastered('ringan-200', 'Light block 200', 'ringan', 200, 15),
  plastered('merah', 'Brick, half', 'merah', 110, 20),
  plastered('merah-1', 'Brick, full', 'merah', 230, 20),
  composite('beton-120', 'Concrete 120', ['wall', 'slab'], core('beton', 120)),
  composite('beton-150', 'Concrete 150', ['wall', 'slab'], core('beton', 150)),
  composite('beton-200', 'Concrete 200', ['wall', 'slab'], core('beton', 200)),
  composite('gypsum-100', 'Gypsum partition 100', ['wall'], core('gypsum', 100)),
  composite('luar-batualam', 'Outer wall, light block 100 + natural stone', ['wall'],
    finish('batualam', 20), other('spesi', 15), core('ringan', 100), finish('plester', 15)),
  composite('lantai-120', 'Ceramic tile floor + concrete slab 120', ['slab'], finish('keramik', 10), other('spesi', 30), core('beton', 120)),
  composite('lantai-150', 'Ceramic tile floor + concrete slab 150', ['slab'], finish('keramik', 10), other('spesi', 30), core('beton', 150)),
];

/** A combination names what it hides; everything else is visible. */
const combo = (id: string, name: string, hidden: string): AnyRecord =>
  ({ k: 'combo', id: `b-${id}`, name, hidden: hidden ? hidden.split(' ').map(l => `l-${l}`) : [], locked: [] });

export function emptyProject(name: string): Project {
  const records: AnyRecord[] = [
    { k: 'story', id: 's1', name: 'Floor 1', level: 0, height: 3500 },
    ...layers.map(([id, name]): AnyRecord => ({ k: 'layer', id: `l-${id}`, name })),
    ...materials.map(([id, name, priority, hatch, colour, surface, surfaceSize]): AnyRecord => ({
      k: 'material', id, name, priority, hatch, colour,
      ...(surface && { surface }),
      ...(surfaceSize && { surfaceSize }),
    })),
    ...composites,
    combo('arsitektur', 'Architectural plan', ''),
    combo('struktur', 'Structural plan', 'pintu ruang tangga railing atap curtain furnitur lanskap arsiran underlay'),
    combo('dimensi', 'Dimension plan', 'balok pelat ruang atap furnitur lanskap arsiran underlay'),
    combo('presentasi', 'Presentation', 'grid balok dimensi underlay'),
  ];
  return { header: { denah: 1, name, next: 2, modules: {} }, records: new Map(records.map(r => [r.id, r])), keptLines: [] };
}

/** Writes the module's defaults into the project the first time it is used. Call it in the same transaction as the first element. */
export function ensureDefaults(tx: Tx, spec: Pick<ModuleSpec, 'kind' | 'settings' | 'typeFrom'>): void {
  const id = `d-${spec.kind}`;
  if (tx.get(id)) return;
  const set = Object.fromEntries(spec.settings.map(d => [d.key, d.per && !Array.isArray(d.initial) ? [d.initial, d.initial] : d.initial]));
  tx.put({ k: 'defaults', id, for: spec.kind, ...(spec.typeFrom && { type: spec.typeFrom.first }), set });
}

type Pen = DrawStyle['pens'][PenRole];
const pen = (width: number, colour: string, dash?: readonly number[]): Pen => dash ? { width, colour, dash } : { width, colour };
const pens = (cut: number, edge: number, fine: number, c: { cut: string; edge: string; fine: string; hatch: string }): DrawStyle['pens'] => ({
  cut: pen(cut, c.cut),
  edge: pen(edge, c.edge),
  skin: pen(fine, c.edge),
  hatch: pen(fine, c.hatch),
  below: pen(fine, c.fine),
  above: pen(fine, c.fine, [2, 1]),
  reference: pen(fine, c.fine, [6, 1, 1, 1]),
  problem: pen(0.35, '#c4461d'),
  placeholder: pen(edge, c.fine, [2, 1]),
});

export const styles: readonly DrawStyle[] = [
  { id: 'st-ded', poche: 'hatch', mergeFinishFrom: 100, pens: pens(0.35, 0.18, 0.09, { cut: '#161617', edge: '#45454a', fine: '#8b8b91', hatch: '#55555b' }) },
  { id: 'st-presentasi', poche: 'solid', mergeFinishFrom: 100, pens: pens(0.3, 0.13, 0.09, { cut: '#161617', edge: '#55555b', fine: '#a0a0a6', hatch: '#8b8b91' }) },
  { id: 'st-sketsa', poche: 'white', mergeFinishFrom: 100, pens: pens(0.5, 0.25, 0.1, { cut: '#3a3a3e', edge: '#55555b', fine: '#8b8b91', hatch: '#8b8b91' }) },
  {
    id: 'st-garis', name: 'Lines', poche: 'hatch', fade: 'strong', surface3d: true, mergeFinishFrom: 100,
    pens: pens(0.32, 0.16, 0.08, { cut: '#1b1b1d', edge: '#3f3f44', fine: '#7c7c82', hatch: '#5e5e64' }),
  },
  {
    id: 'st-nada', name: 'Lines and tone', poche: 'hatch', fade: 'soft', mergeFinishFrom: 100,
    tone: { top: '#f5f5f4', light: '#e2e2e0', dark: '#c6c6c8', roomBand: true },
    shadow: { on: true, from: 135, up: 45, colour: '#222428', strength: 0.24 },
    pens: pens(0.34, 0.16, 0.08, { cut: '#161617', edge: '#3a3a3f', fine: '#808086', hatch: '#5a5a60' }),
  },
  {
    id: 'st-merah', name: 'Red cut', poche: 'colour', cutColour: '#c63b32', cutHatch: false, fade: 'soft', mergeFinishFrom: 100,
    pens: pens(0.28, 0.14, 0.08, { cut: '#222020', edge: '#444140', fine: '#8b8785', hatch: '#7a7573' }),
  },
  {
    id: 'st-dua', name: 'Two colours', poche: 'hatch', fade: 'soft', mergeFinishFrom: 100,
    colour: { lines: '#264b8a', paper: '#f5efe4', only: ['object', 'stair'] },
    pens: pens(0.3, 0.15, 0.08, { cut: '#264b8a', edge: '#264b8a', fine: '#5c78a8', hatch: '#4b6b9e' }),
  },
  {
    id: 'st-hitam', name: 'Black', poche: 'solid', mergeFinishFrom: 100,
    tone: { top: '#d4d4d6', light: '#9a9aa0', dark: '#48484e' },
    shadow: { on: true, from: 135, up: 45, colour: '#111113', strength: 0.85 },
    colour: { lightOnDark: '#ececef' },
    pens: pens(0.32, 0.16, 0.09, { cut: '#111113', edge: '#2c2c30', fine: '#686870', hatch: '#505056' }),
  },
];
