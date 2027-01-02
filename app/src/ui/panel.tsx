import { computed, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { compareAxisLabels } from '../abilities/datum';
import type { CompositeRecord, CommandCall, ElementRecord, Id, Json, Kind, ModuleSpec, Pt, ResolvedElement, Ring, SettingDef, Settings, Shape, ToolInput } from '../contracts';
import { heldAt } from '../core/edit/holes';
import { attachedFor, roundOf } from '../core/edit/stretch';
import { piecesOf } from '../core/edit/transform';
import { region } from '../core/geo/region';
import { paintsOf } from '../core/paint';
import { GREYS, hatch } from '../draw/hatch';
import type { HatchId, HatchRecord } from '../contracts';
import { compositeUi, library, pictureUi } from './later';
import { Field, Num, Option, Pick, Row, Seg, Switch, type Choice } from './fields';
import { Icon, methodIcon } from './icons';
import { useFold } from './motion';
import { app, call, fold, group, has, human, inSection, labelOf, layers, live, menu, onSheet, openLibrary, palette, parseDeg, rev, run, selected, session, setting, show, showDeg, stories, storyId, toggleMenu, toolId } from './state';
import { iconOfKind, itemOf, nameOfKind, pickSettings, use } from './tools';

type Group = SettingDef['group'];
const GROUPS: readonly (readonly [Group, string])[] = [['position', 'Position'], ['shape', 'Shape'], ['build-up', 'Build-up'], ['label', 'Label'], ['look', 'Look'], ['info', 'Info']];

/** Words for keys and choices that would read badly as they are. Everything else is made readable by human(). */
const WORDS: Record<string, string> = {
  reinforced: 'Reinforced concrete', lightblock: 'Light block', fill: 'Rubble fill', endgrain: 'End grain', 'f-brick': 'Brickwork', 'f-block': 'Blockwork', 'f-subway': 'Half bond', 'f-tile': 'Tile 600', 'f-tile-small': 'Tile 200', 'f-hexagon': 'Hexagon', 'f-plank': 'Boards', 'f-herringbone': 'Herringbone', 'f-parquet': 'Parquet', 'f-paving': 'Paving', 'f-roof': 'Roof tiles', 'f-corrugated': 'Corrugated', 'f-slats': 'Slats', 'f-mesh': 'Mesh',
  shade: 'Shadow', 'no shade': 'No shadow', 'grey shade': 'Grey', 'hatched shade': 'Hatched', bow: 'Bow upwards', cut: 'Ends', ends: 'Ends', plumb: 'Upright', refLine: 'Reference', ref: 'Reference', plane: 'Reference', soft: 'Soft insulation', rigid: 'Rigid insulation', dots: 'Sand, mortar', 'grey-25': 'Grey 25 %', 'grey-50': 'Grey 50 %', 'grey-75': 'Grey 75 %', refOffset: 'Line offset', endFinish: 'Free end', showLines: 'Lines above',
  outside: 'Outside face', inside: 'Inside face', core: 'Core face',
  colRule: 'Columns', rowRule: 'Rows', colSize: 'Column width', rowSize: 'Row height', colCount: 'Columns, number', rowCount: 'Rows, number', colSmall: 'Smallest', rowSmall: 'Smallest', colSizes: 'Widths in turn', rowSizes: 'Heights in turn', colFrom: 'Counted from', rowFrom: 'Counted from',
  equal: 'Equal, at most this wide', number: 'A number of panels', fixed: 'Fixed size', sizes: 'Sizes in turn', wave: 'Wide and narrow in waves', through: 'Runs through', stagger: 'Shifted rows', diagonal: 'Diagonals', edgeWidth: 'Width at the edge', panelFill: 'Panels', panelMaterial: 'Solid panels',
  rise: 'Rise', sweep: 'Goes round', pointed: 'Pointed', parabola: 'Parabola',
  underside: 'Underside', topWidth: 'Width on top', cast: 'Concrete', bedding: 'Base layer', plate: 'Plate thickness', sloofHeight: 'Sloof height', sloofWidth: 'Sloof width', aside: 'Aside', pedestalWidth: 'Pedestal width', pedestalDepth: 'Pedestal depth', rim: 'Edge thickness', pileForm: 'Pile form', pileSize: 'Pile size', pileLength: 'Pile length', pileEdge: 'Pile to the edge', blinding: 'Lean concrete', sand: 'Sand bed', sticksOut: 'Beds stick out',
  steps: 'Steps', slope: 'Slope (%)', surface: 'Going up by', riserMin: 'Riser, smallest', riserMax: 'Riser, largest', tread: 'Going', treadMin: 'Going, smallest', treadMax: 'Going, largest', share: 'Flights', shared: 'Equal, as far as they fit', lockRisers: 'Number of risers', firstFlight: 'Steps in the first', winders: 'Steps in a turn', 'as drawn': 'As drawn, landings stay', run: 'Length', follows: 'What follows', slopeMax: 'Largest slope (%)', fit: 'Steps fit', 'keep tread': 'Keep going', 'fit to length': 'To the line', 'between limits': 'To the line, in limits',
  concrete: 'Monolithic', spine: 'Centre spine', cantilever: 'Cantilever', structure: 'Carried by', waist: 'Slab thickness', beamMaterial: 'Carrier', beamWidth: 'Width of carrier', beamDepth: 'Depth of carrier', holds: 'Held on', into: 'Into the wall', treadThickness: 'Step thickness', treadMaterial: 'Step material',
  railJoin: 'Rail', handrail: 'Handrail', handHeight: 'Handrail height', handSide: 'Handrail side', handSize: 'Diameter', handGap: 'Gap to posts', postShape: 'Post shape', postSize: 'Post size', postSpacing: 'Post spacing',
  wrap: 'Plaster wraps', flush: 'Stops flush', bare: 'Bare core', auto: 'Automatic', apart: 'Not joined',
  toTop: 'To the top of the wall', roomEdge: 'Up to', followWalls: 'Follows walls', followStory: 'Follows storey', side: 'Opens to', toward: 'Grows to', frameWidth: 'Frame width (0 = usual)', frameDepth: 'Frame depth (0 = usual)', angle: 'Leaf angle', mark: 'Type mark', across: 'Spacing across', up: 'Spacing up', ledge: 'Sill outside', nearer: 'Nearer wall',
  width2: 'Width, other wall', post: 'Corner post', glazing: 'Leaf fill', bars: 'Glazing bars', bar: 'Pull bar', showName: 'Plan: Name', showNumber: 'Plan: Number', showFloor: 'Plan: Floor level', showCeiling: 'Plan: Ceiling level', showClear: 'Plan: Clear height', showArea: 'Plan: Area', showPerimeter: 'Plan: Perimeter', showFinish: 'Plan: Finish',
  ceilingFmt: 'Ceiling style', plafon: 'Ceiling +2.80', ch: 'CH 2800', floorLevel: 'Floor override', ceilingLevel: 'Ceiling override',
  secName: 'Section: Name', secFloor: 'Section: Floor level', secCeiling: 'Section: Ceiling level', secClear: 'Section: Clear height', roomLabels: 'Room labels',
};
export const word = (t: string) => WORDS[t] ?? human(t);

/** What the panel edits: elements of one kind, or the settings of the running tool. */
interface Target {
  readonly kind: Kind;
  readonly spec: ModuleSpec;
  /** Empty for a tool. */
  readonly els: readonly ElementRecord[];
  readonly all: readonly ResolvedElement[];
  readonly layer: Id | null;
  /** half: 0 or 1 for a value per end or per side. */
  set(key: string, value: Json, half?: number): boolean;
  /** Several at once, as one step. null: back to the usual. */
  setMany(set: Settings): boolean;
  setType(id: Id): void;
  setLayer(id: Id): void;
}
const same = (a: Json | undefined, b: Json | undefined) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** The value they all share, or null for "Various". */
function common<T>(list: readonly T[], eq: (a: T, b: T) => boolean = (a, b) => a === b): T | null {
  return list.length && list.every((v) => eq(v, list[0]!)) ? list[0]! : null;
}
/** A per-end or per-side value is a pair; a single value counts for both. */
const pair = (v: Json | undefined): readonly [Json, Json] => (Array.isArray(v) ? [v[0], v[1]] : [v ?? null, v ?? null]) as [Json, Json];
const withHalf = (v: Json | undefined, half: number, to: Json): Json => { const p = [...pair(v)]; p[half] = to; return p; };

const kindTab = signal<Kind | null>(null);
export const hoveredField = signal<string | null>(null);
const kinds = computed(() => [...new Set(selected.value.map((e) => e.k))]);

const DUMMY: Record<Shape['base'], Shape> = {
  path: { base: 'path', pts: [[0, 0], [1000, 0]] }, area: { base: 'area', outline: { pts: [[0, 0], [1000, 0], [1000, 1000]] } },
  point: { base: 'point', at: [0, 0] }, hole: { base: 'hole', host: '' },
};
export const target = computed((): Target | null => {
  rev.value;
  const tool = itemOf(toolId.value);
  if (tool?.draws) {
    const spec = app.host.modules.get(tool.kind)!, now: ToolInput['settings'] = live(session.picked).value ?? { set: {} };
    const r = app.resolve({ k: spec.kind, id: '', story: storyId.value, shape: DUMMY[spec.base], set: { ...now.set, ...tool.specs.find((s) => s.id === toolId.value)?.gives }, ...(now.type && { type: now.type }) });
    const put = (more: Partial<ToolInput['settings']>) => pickSettings(spec.kind, { ...now, ...more });
    return {
      kind: spec.kind, spec, els: [], all: [r], layer: now.layer ?? spec.defaultLayer,
      set(key, v, half) { put({ set: { ...now.set, [key]: half === undefined ? v : withHalf(r.set[key], half, v) } }); return true; },
      setMany(set) { put({ set: { ...now.set, ...Object.fromEntries(Object.entries(set).map(([k, v]) => [k, v ?? spec.settings.find((d) => d.key === k)!.initial])) as Settings } }); return true; },
      setType(type) { put({ type }); },
      setLayer(layer) { put({ layer }); },
    };
  }
  const kind = kindTab.value && kinds.value.includes(kindTab.value) ? kindTab.value : kinds.value[0];
  const spec = kind && app.host.modules.get(kind);
  if (!spec) return null;
  const els = selected.value.filter((e) => e.k === kind), ids = els.map((e) => e.id), all = els.map((e) => app.resolve(e));
  return {
    kind, spec, els, all, layer: common(els.map((e) => e.layer ?? spec.defaultLayer)),
    // One end of several walls: each keeps its own other end, still one undo step.
    set: (key, v, half) => !!run(...(half === undefined && key === 'name' && has(`${kind}.rename`) ? ids.map((el) => call(`${kind}.rename`, { el, name: v })) : half === undefined
      ? [call('edit.settings', { els: ids, set: { [key]: v } })]
      : all.map((r) => call('edit.settings', { els: [r.id], set: { [key]: withHalf(r.set[key], half, v) } }))))?.ok,
    setMany: (set) => !!run(call('edit.settings', { els: ids, set: set as never }))?.ok,
    setType(type) { run(call('edit.settings', { els: ids, type })); },
    setLayer(layer) { run(call('edit.settings', { els: ids, layer })); },
  };
});

// ───────────── one setting

const REF: Record<string, number> = { outside: 3, centre: 9, inside: 15, core: 5.5, top: 3, 'core top': 5.5, 'core bottom': 12.5, bottom: 15 };
/** Where the drawn line lies in the wall, or the plane in the floor, drawn instead of named. */
const refPicture = (c: string) => <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
  <path d="M3 5.5h22v7H3z" fill="currentColor" opacity=".22" /><path d="M3 3h22M3 15h22" stroke="currentColor" stroke-width=".9" opacity=".7" />
  <path d={`M1 ${REF[c]}h26`} stroke="var(--accent)" stroke-width="2" /></svg>;

/** How a roof ends at the eaves: square to the slope, level or plumb. */
const EDGE: Record<string, string> = { perpendicular: 'M26 2.5L7 9l2.3 6L26 9.3', horizontal: 'M26 2.5L2 14.5h12.5L26 9.3', vertical: 'M26 2.5L6 11v4.5L26 8' };
const EDGES: Record<string, string> = { perpendicular: 'Square to the roof', horizontal: 'Level', vertical: 'Upright' };
const CUT: Record<string, string> = { perpendicular: 'M7 9l2.3 6', horizontal: 'M2 14.5h12.5', vertical: 'M6 11v4.5' };
const edgePicture = (c: string) => <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
  <path d={`${EDGE[c]}z`} fill="currentColor" opacity=".22" /><path d={EDGE[c]} fill="none" stroke="currentColor" stroke-width=".9" opacity=".7" /><path d={CUT[c]} stroke="var(--accent)" stroke-width="2" stroke-linecap="round" /></svg>;

/** How the end of a beam or a column is cut: with its direction across, and the blue line where it ends. */
const END: Record<string, readonly [body: string, cut: string]> = { plumb: ['M25 2L7 9v6.5L25 8.5', 'M7 9v6.5'], 'square/beam': ['M25 2L5 9.6l2.4 6L25 8.5', 'M5 9.6l2.4 6'], 'level/beam': ['M25 2L2.5 11h15.3L25 8.3', 'M2.5 11h15.3'], level: ['M7 16L12 3h7l-5 13', 'M10 3h11'], square: ['M7 16L12.2 2l6.3 2.4L14 16', 'M11 1.6l8.8 3.3'], along: ['M7 16l4-10.6 7-2.7L13.5 16', 'M7 7l15-6'] };
const endPicture = (c: string) => <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
  <path d={`${END[c]![0]}z`} fill="currentColor" opacity=".22" /><path d={END[c]![0]} fill="none" stroke="currentColor" stroke-width=".9" opacity=".7" /><path d={END[c]![1]} stroke="var(--accent)" stroke-width="2" stroke-linecap="round" /></svg>;
const ENDS: Record<string, string> = { plumb: 'Upright', square: 'Square to it', level: 'Level', along: 'Along what it meets' };

/** A round crown with its shadow at the lower right. */
const SHADE: Record<string, string> = { 'no shade': '', 'grey shade': 'fill', 'hatched shade': 'M12.4 15.4l1.9-1.9M15.2 16l5.9-5.9M18.9 15.2l2.3-2.3M19.4 8.8l1-1' };
const shadePicture = (c: string) => <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
  {SHADE[c] === 'fill' && <path d="M18.4 5.1A5.5 5.5 0 1 1 11.1 12.4 5.5 5.5 0 0 0 18.4 5.1z" fill="currentColor" opacity=".6" />}
  {SHADE[c] && SHADE[c] !== 'fill' && <path d={SHADE[c]} stroke="currentColor" stroke-width="1.1" stroke-linecap="round" />}
  <circle cx="13.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3" /></svg>;
/** Small drawings of the ways to divide, fill and carry. Filled parts are the second path. */
export const PICTURES: Record<string, readonly [line: string, fill?: string]> = {
  equal: ['M3 3h22v12H3zM8.5 3v12M14 3v12M19.5 3v12'], number: ['M3 3h22v12H3zM10.3 3v12M17.7 3v12M12.8 7h2.4M12.8 11h2.4'], fixed: ['M3 3h22v12H3zM10 3v12M17 3v12M24 3v12'], sizes: ['M3 3h22v12H3zM11 3v12M14 3v12M22 3v12'], wave: ['M3 3h22v12H3zM10 3v12M14 3v12M16 3v12M19 3v12'],
  columns: ['M8 2v14M20 2v14M9.5 9h9M3 9h3.500M21.500 9H25'], rows: ['M3 5h22M3 13h22M14 6.500v5M8 2v1.500M20 2v1.500M8 14.500V16M20 14.500V16'],
  glass: ['M5 3h18v12H5zM10 11l6-5M13 12l5-4'], solid: ['M5 3h18v12H5z', 'M5 3h18v12H5z'], louvre: ['M5 3h18v12H5zM5 6h18M5 9h18M5 12h18'], open: ['M5 3h18v12H5zM5 3l18 12M23 3L5 15'],
  balusters: ['M3 3h22M3 15h22M6 3v12M10 3v12M14 3v12M18 3v12M22 3v12'], bars: ['M5 3h18v12M5 3v12M5 6h18M5 9h18M5 12h18'], slats: ['M3 3h22M3 15h22', 'M5 3h3v12H5zM10 3h3v12h-3zM15 3h3v12h-3zM20 3h3v12h-3z'], none: ['M3 3h22M5 3v12M23 3v12'],
  steps: ['M3 15h5V11h5V7h5V3h7'], slope: ['M3 15L25 4M3 15h22'],
  concrete: ['M3 13h5V9.500h5V6h5V2.500h6v3.500L10 15.500H3z', 'M3 13h5V9.500h5V6h5V2.500h6v3.500L10 15.500H3z'], 'side stringers': ['M4 3v12M24 3v12M4 9h20', 'M3 3h2v12H3zM23 3h2v12h-2z'], spine: ['M3 6h22', 'M12 7h4v8h-4z'], cantilever: ['M7 2v14M7 8h17', 'M3 2h4v14H3z'],
  'over posts': ['M3 3h22v3H3zM7 6v10M21 6v10'], 'between posts': ['M5 2h3v14H5zM20 2h3v14h-3zM8 4h12M8 7h12'],
};
export const smallPicture = (c: string) => <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
  {PICTURES[c]![1] && <path d={PICTURES[c]![1]} fill="currentColor" opacity=".35" />}<path d={PICTURES[c]![0]} fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" /></svg>;
const EDITABLE = new Set(['mm', 'deg', 'number', 'count', 'choice', 'yes-no', 'text', 'material', 'composite', 'layer', 'story', 'side', 'end']);

function Control({ def, value, set, tag, kind }: { def: SettingDef; value: Json | null; set(v: Json): boolean; tag?: string; kind?: Kind }) {
  // Chosen by picture, in its window.
  if (kind && def.pictured && def.type === 'choice') return <button class={`fld g2 ${value === null ? 'various' : ''}`} aria-label={word(def.key)} onPointerEnter={() => { void library.fetch(); }} onClick={() => openLibrary(`pick:${kind}`)}>
    <span class="nm">{value === null ? 'Various' : def.allowOwnData && !def.choices!.includes(String(value)) ? (app.store.get(String(value)) as { name?: string } | undefined)?.name ?? 'Missing' : word(String(value))}</span><Icon name="chev" small /></button>;
  const label = word(def.key) + (tag ? `, ${tag}` : '');
  const n = typeof value === 'number' ? value : null, t = value === null ? null : String(value);
  switch (def.type) {
    case 'mm':
      if (def.initial === null) return <span class="g2">{n !== null && <span class="cap" title="Manual override">own</span>}<Num label={label} value={n} set={set} min={def.min} max={def.max} />{n !== null && <button class="act g2" onClick={() => set(null)}>Auto</button>}</span>;
      return <Num label={label} value={n} set={set} min={def.min} max={def.max} {...(def.zero && { show: (v: number) => (v ? show(v) : def.zero!) })} />;
    case 'deg': return <Num label={label} value={n} set={set} min={def.min} max={def.max} show={showDeg} parse={parseDeg} step={1} unit="°" />;
    case 'number': return <Num label={label} value={n} set={set} min={def.min} max={def.max} show={showDeg} parse={parseDeg} step={1} />;
    case 'count': return <Num label={label} value={n} set={(v) => set(Math.round(v))} min={def.min} max={def.max} show={(v) => String(Math.round(v))} parse={parseDeg} step={1} />;
    case 'yes-no': return <Switch label={label} on={value as boolean | null} set={set} />;
    case 'text': return <Field label={label} text={t} take={(v) => (set(v) ? v : null)} />;
    case 'material': case 'composite': case 'layer': case 'story': {
      const list = [...app.store.project.records.values()].flatMap((r): Choice<string>[] => (r.k === def.type ? [{ v: r.id, name: (r as { name: string }).name }] : []));
      if (def.type === 'story' && def.initial === null) {
        return <Pick label={label} value={t ?? ''} list={[{ v: '', name: 'Off' }, ...list]} set={(v) => set(v || null)} />;
      }
      return <Pick label={label} value={t} list={list} set={set} />;
    }
  }
  const choices = def.choices ?? (def.type === 'side' ? ['left', 'right'] : ['start', 'end']);
  if (choices.every((c) => c in EDGE)) return <Seg label={label} value={t} list={choices.map((c) => ({ v: c, name: EDGES[c]!, draw: edgePicture(c) }))} set={set} />;
  if (choices.every((c) => c in ENDS)) return <Seg label={label} value={t} list={choices.map((c) => ({ v: c, name: ENDS[c]!, draw: endPicture(choices.includes('plumb') && c !== 'plumb' ? `${c}/beam` : c) }))} set={set} />;
  if (choices.length < 6 && choices.every((c) => c in PICTURES)) return <Seg label={label} value={t} list={choices.map((c) => ({ v: c, name: word(c), draw: smallPicture(c) }))} set={set} />;
  if (choices.every((c) => c in SHADE)) return <Seg label={label} value={t} list={choices.map((c) => ({ v: c, name: word(c), draw: shadePicture(c) }))} set={set} />;
  if (choices.every((c) => c in REF)) return <Seg label={label} value={t} list={choices.map((c) => ({ v: c, name: word(c), draw: refPicture(c) }))} set={set} />;
  const ownHatches = def.allowOwnHatch
    ? [...app.store.project.records.values()].flatMap((r): Choice<string>[] => (r.k === 'hatch' ? [{ v: r.id, name: (r as { name: string }).name }] : []))
    : [];
  if (def.key === 'pattern' && def.allowOwnHatch) {
    const cutList = choices.filter((c) => !c.startsWith('f-')), seenList = choices.filter((c) => c.startsWith('f-'));
    const curName = ownHatches.find((h) => h.v === t)?.name ?? (t ? word(t) : 'Various');
    const swatch = (id: string, name: string, rec?: HatchRecord) => {
      const hid = id as HatchId, grey = GREYS[hid];
      const d = id === 'solid' || grey ? '' : hatch([[{ a: [0, 0], b: [240, 0], turn: 0 }, { a: [240, 0], b: [240, 180], turn: 0 }, { a: [240, 180], b: [0, 180], turn: 0 }, { a: [0, 180], b: [0, 0], turn: 0 }]], hid, 10, rec).lines.map((l) => `M${(l[0] / 10).toFixed(1)} ${(18 - l[1] / 10).toFixed(1)}L${(l[2] / 10).toFixed(1)} ${(18 - l[3] / 10).toFixed(1)}`).join('');
      return <button key={id} type="button" class={`pswatch g2 ${id === t ? 'on' : ''}`} aria-label={name} aria-pressed={id === t} data-tip={name}
        onClick={() => { menu.value = null; if (id !== t) set(id); }}>
        <svg viewBox="0 0 24 18" aria-hidden="true">
          {id === 'solid' ? <rect width="24" height="18" fill="currentColor" /> : grey ? <rect width="24" height="18" fill={grey} /> : <path d={d} stroke="currentColor" stroke-width="0.9" fill="none" />}
        </svg>
      </button>;
    };
    const pid = `pat:${label}:${tag ?? ''}`;
    return <button class={`fld g2 ${t === null ? 'various' : ''}`} aria-label={label} aria-haspopup="menu" aria-expanded={menu.value?.id === pid}
      onClick={(e) => toggleMenu({
        id: pid, by: e.currentTarget, place: 'field', width: 252, keys: false,
        body: () => <div class="pgrid-wrap">
          <div class="cap">Cut</div>
          <div class="pgrid">{cutList.map((c) => swatch(c, word(c)))}</div>
          <div class="cap">Seen</div>
          <div class="pgrid">{seenList.map((c) => swatch(c, word(c)))}</div>
          {ownHatches.length > 0 && <><div class="cap">Own</div><div class="pgrid">{ownHatches.map((h) => swatch(h.v, h.name, app.store.get(h.v) as HatchRecord | undefined))}</div></>}
        </div>,
      })}>
      <span class="nm">{curName}</span><Icon name="down" small />
    </button>;
  }
  const list = [...choices.map((c) => ({ v: c, name: word(c) })), ...ownHatches];
  if (!tag && list.length < 4 && list.reduce((w, c) => w + c.name.length + 2, 0) <= 20) return <Seg label={label} value={t} list={list} set={set} />;
  const other = t !== null && !choices.includes(t) ? app.store.element(t) : undefined;
  return <Pick label={word(def.key)} tag={tag} value={t} list={other ? [...list, { v: t!, name: labelOf(other) }] : list} set={set} />;
}

const COLS = ['left', 'centre', 'right'], ROWS = ['top', 'middle', 'bottom'];
/** The nine points of a profile. A column is seen from above, a beam along its line. */
function NinePoints({ t }: { t: Target }) {
  const beam = t.spec.settings.some((d) => d.key === 'ref'), now = (k: string) => common(t.all.map((r) => r.set[k]), same);
  const round = now('profile') === 'round', a = String(now('anchor')), on = beam ? [now('at'), now('ref')] : [a.startsWith('top') ? 'top' : a.startsWith('bottom') ? 'bottom' : 'middle', a.endsWith('left') ? 'left' : a.endsWith('right') ? 'right' : 'centre'];
  const pick = (y: string, x: string) => {
    if (!beam) return void t.set('anchor', y === 'middle' ? x : x === 'centre' ? y : `${y}-${x}`);
    if (t.els.length) return void run(call('edit.settings', { els: t.els.map((e) => e.id), set: { ref: x, at: y } }));
    t.set('ref', x); t.set('at', y);
  };
  return <Row label="Anchor point"><div class="nine" role="group" aria-label="Anchor point"><i class={round ? 'round' : ''} />
    {ROWS.flatMap((y) => COLS.map((x) => <button key={y + x} class="g2" aria-label={`${y} ${x}`} aria-pressed={on[0] === y && on[1] === x} onClick={() => pick(y, x)} />))}</div></Row>;
}

/** Seen from above: how many piles stand under a plate, and how. */
const PILES: Record<number, string> = { 0: '', 1: '14,9', 2: '8,9 20,9', 3: '8,13 20,13 14,5', 4: '8,5 20,5 8,13 20,13', 5: '8,5 20,5 8,13 20,13 14,9', 6: '7,5 14,5 21,5 7,13 14,13 21,13', 9: '7,4 14,4 21,4 7,9 14,9 21,9 7,14 14,14 21,14' };
function Piles({ t }: { t: Target }) {
  const n = common(t.all.map((r) => r.set.piles), same) as number | null, def = t.spec.settings.find((d) => d.key === 'piles')!;
  return <>
    <Row label="Piles"><div class="piles" role="group" aria-label="Piles">{Object.entries(PILES).map(([k, at]) => <button key={k} class={`pswatch g2 ${n === Number(k) ? 'on' : ''}`} aria-label={Number(k) ? `${k} piles` : 'No piles'} aria-pressed={n === Number(k)} data-tip={Number(k) ? `${k} piles` : 'No piles'} onClick={() => t.set('piles', Number(k))}>
      <svg viewBox="0 0 28 18" aria-hidden="true"><path d="M3 1h22v16H3z" fill="none" stroke="currentColor" opacity=".6" />{at && at.split(' ').map((p) => <circle key={p} cx={p.split(',')[0]} cy={p.split(',')[1]} r="1.9" fill="currentColor" />)}</svg></button>)}</div></Row>
    {n !== 0 && <Row label="Number"><Control def={def} value={n} set={(v) => t.set('piles', v)} /></Row>}
  </>;
}

export function Setting({ t, def: given }: { t: Target; def: SettingDef }) {
  if (given.key === 'piles') return <Piles t={t} />;
  if (given.key === 'anchor' || given.key === 'ref' && t.kind === 'beam') return <NinePoints t={t} />;
  if (given.key === 'at' && t.kind === 'beam') return null;
  // Only a build-up of several layers has a core to measure from.
  const layered = t.all.some((r) => { const c = r.type ? app.store.get(r.type) as CompositeRecord | undefined : null; return !!c && c.skins.length > 1; });
  const def = !layered && (given.key === 'refLine' || given.key === 'plane') ? { ...given, choices: given.choices!.filter((c) => !c.startsWith('core') || t.all.some((r) => r.set[given.key] === c)) } : given;
  const values = t.all.map((r) => r.set[def.key]);
  if (def.key === 'showOn' && t.els.length && app.host.modules.get(t.kind)?.offers.includes('datum')) {
    const cur = common(values, same) as string | null;
    const picked = (t.all[0]?.set.showStories as Id[] | undefined) ?? [];
    const setShow = (on: string, list: readonly Id[] = picked) => !!run(call('grid.showOn', { els: t.els.map(e => e.id), on, stories: [...list] }))?.ok;
    return <>
      <Row label="Shown on"><Seg label="Shown on" value={cur} list={[{ v: 'all', name: 'All' }, { v: 'own', name: 'Own' }, { v: 'chosen', name: 'Tick' }]} set={(v) => setShow(v)} /></Row>
      {cur === 'chosen' && stories.value.map((st) => {
        const hasSt = picked.includes(st.id);
        return <Row key={st.id} label={st.name}><Switch label={`Show on ${st.name}`} on={hasSt} set={(on) => setShow('chosen', on ? [...picked, st.id] : picked.filter((x) => x !== st.id))} /></Row>;
      })}
    </>;
  }
  if (!def.per) return <div class={hoveredField.value === def.key ? 'row-hot' : undefined} onPointerEnter={() => { hoveredField.value = def.key; }} onPointerLeave={() => { if (hoveredField.value === def.key) hoveredField.value = null; }}><Row label={word(def.key)}><Control def={def} kind={t.kind} value={common(values, same) ?? null} set={(v) => t.set(def.key, v)} /></Row></div>;
  const tags = def.per === 'end' ? ['Start', 'End'] : ['Left', 'Right'];
  return <>{tags.map((tag, half) => <Row key={tag} label={half ? '' : word(def.key)}>
    <Control def={def} tag={tag} value={common(values.map((v) => pair(v)[half]!), same)} set={(v) => t.set(def.key, v, half)} />
  </Row>)}</>;
}

/** Another surface for the look alone: one for everything, or one for each side when the chain is open. */
const apart = signal(false), PAINT: Record<string, string> = { paintOut: 'Outside', paintIn: 'Inside', paintTop: 'Top', paintEdge: 'Edges', paintBottom: 'Bottom' };
function Surfaces({ t }: { t: Target }) {
  const keys = paintsOf(t.spec).map((d) => d.key);
  if (!keys.length) return null;
  const now = keys.map((k) => common(t.all.map((r) => String(r.set[k] ?? ''))));
  const all = common(now), open = apart.value || (all === null && now.some((v) => v !== null)), list = [{ v: '', name: 'Own' }, ...[...app.store.project.records.values()].flatMap((r) => (r.k === 'material' ? [{ v: r.id, name: (r as { name: string }).name }] : []))];
  const put = (ks: readonly string[], v: string) => t.setMany(Object.fromEntries(ks.map((k) => [k, v || null])));
  return <>
    <Row label="Surface"><span class="g2 chained">{open ? <span class="say">By side</span> : <Pick label="Surface" value={all} list={list} set={(v) => put(keys, v)} />}
      <button class={`act g2 ${open ? '' : 'on'}`} aria-pressed={!open} aria-label="Same surface on all sides" data-tip="Same surface on all sides" onClick={() => { if (open && all === null) put(keys, now.find((v) => v) ?? ''); apart.value = !open; }}><Icon name={open ? 'unlinked' : 'linked'} small /></button></span></Row>
    {open && keys.map((k, i) => <Row key={k} label={PAINT[k]!}><Pick label={PAINT[k]!} value={now[i]!} list={list} set={(v) => put([k], v)} /></Row>)}
  </>;
}

/** A setting in a few letters, for a closed group. */
function brief(t: Target, def: SettingDef): string {
  const v = common(t.all.flatMap((r) => (def.per ? pair(r.set[def.key]) : [r.set[def.key] ?? null])), same);
  if (v === null) return 'Various';
  if (typeof v === 'number') return def.type === 'mm' ? show(v) : showDeg(v) + (def.type === 'deg' ? '°' : '');
  if (typeof v === 'boolean') return v ? word(def.key) : '';
  return word((app.store.get(String(v)) as { name?: string } | undefined)?.name ?? String(v));
}

// ───────────── position, from the shape

const heading = (a: Pt, b: Pt) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 360) % 360;
const chord = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Length of an arc for one unit of its chord. */
const bow = (turn: number) => { const h = Math.abs(turn) * Math.PI / 360; return h ? h / Math.sin(h) : 1; };
const pieces = (r: Ring) => r.pts.map((a, i) => ({ a, b: r.pts[(i + 1) % r.pts.length]!, turn: r.turns?.[i] ?? 0 }));
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

function linkWords(el: ElementRecord, name: string): string {
  const refs = Object.entries(el.links ?? {}).filter(([k, r]) => (k === name || k.startsWith(`${name}.`)) && r.el).map(([, r]) => r.el);
  if (!refs.length) return 'Free';
  const names = refs.map((id) => { const target = app.store.element(id); return target ? labelOf(target) : id; }).sort(compareAxisLabels);
  return `On ${names.join(' and ')}`;
}

function Place({ t }: { t: Target }) {
  const shapes = t.els.map((e) => e.shape);
  const paths = shapes.filter((s) => s.base === 'path'), points = shapes.filter((s) => s.base === 'point'), areas = shapes.filter((s) => s.base === 'area');
  const change = (make: (id: Id, i: number) => CommandCall) => !!run(...t.els.map((e, i) => make(e.id, i)))?.ok;
  const linkDefs = (t.spec.links ?? []).filter((d) => d.label);
  const linkRows = linkDefs.map((def) => {
    const shown = common(t.els.map((e) => linkWords(e, def.name))) ?? 'Various';
    const anyLinked = t.els.some((e) => Object.entries(e.links ?? {}).some(([k, r]) => (k === def.name || k.startsWith(`${def.name}.`)) && r.el));
    // What an end happens to hold on to is only worth a line when it does.
    return (def.needs || anyLinked) && <Row key={def.name} label={def.label!}>
      <span class="say">{shown}</span>
      {anyLinked && has('edit.unlink') && <button class="act g2" onClick={() => run(call('edit.unlink', { els: t.els.map((e) => e.id), link: def.name }))}>Let go</button>}
    </Row>;
  });
  let shapeRows: ComponentChildren = null;
  /** What is round has a radius; what has two ends also an arc, and 360 closes it. */
  const roundRows = (rounds: readonly ReturnType<typeof roundOf>[], open: boolean) => {
    const round = (key: string, v: number) => change((id) => call('edit.round', { els: [id], [key]: v, attached: attachedFor(app.store, id, session.suspended.value) }));
    return rounds.every((r) => r && (open || Math.abs(r.sweep) > 359.9)) && has('edit.round') && <>
      <Row label="Radius"><Num label="Radius" value={common(rounds.map((r) => r!.radius), near)} min={1} set={(v) => round('radius', v)} /></Row>
      {open && <Row label="Arc"><Num label="Arc" value={common(rounds.map((r) => Math.abs(r!.sweep)), near)} show={showDeg} parse={parseDeg} step={1} unit="°" set={(v) => round('arc', v)} /></Row>}
    </>;
  };
  if (paths.length) {
    const len = paths.map((p) => p.pts.slice(1).reduce((n, b, i) => n + chord(p.pts[i]!, b) * bow(p.turns?.[i] ?? 0), 0));
    const rounds = paths.map((p) => roundOf(piecesOf(p, false))), single = paths.every((p) => p.pts.length === 2), angles = paths.map((p) => heading(p.pts[0]!, p.pts[1]!)), all = common(len, near);
    shapeRows = <>
      <Row label="Length">{single && has('edit.stretch')
        ? <Num label="Length" value={all} min={1} set={(v) => change((id, i) => {
            const [a, b] = paths[i]!.pts as readonly [Pt, Pt], k = v / len[i]!;
            return call('edit.stretch', { part: `${id}:end.end`, to: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], attached: attachedFor(app.store, id, session.suspended.value) });
          })} />
        : <span class="say">{all === null ? 'Various' : show(all)}</span>}</Row>
      {roundRows(rounds, true)}
      {single && has('edit.rotate') && <Row label="Angle"><Num label="Angle" value={common(angles, near)} show={showDeg} parse={parseDeg} step={1} unit="°"
        set={(v) => change((id, i) => call('edit.rotate', { els: [id], centre: paths[i]!.pts[0]!, angle: v - angles[i]! }))} /></Row>}
    </>;
  } else if (points.length && has('edit.move')) {
    shapeRows = <>{(['X', 'Y'] as const).map((axis, k) => <Row key={axis} label={axis}>
      <Num label={axis} value={common(points.map((p) => p.at[k]!), near)}
        set={(v) => change((id, i) => { const d = v - points[i]!.at[k]!; return call('edit.move', { els: [id], by: k ? [0, d] : [d, 0] }); })} />
    </Row>)}
      {has(`${t.kind}.lean`) && (['Lean', 'Towards'] as const).map((name, k) => {
        const all = points.map((p, i) => { const z = app.derive.of(t.els[i]!.id)?.placed.z ?? [0, 1], d = p.head ? [p.head[0] - p.at[0], p.head[1] - p.at[1]] : [0, 0]; return k ? heading([0, 0], d as unknown as Pt) : Math.atan2(Math.hypot(d[0]!, d[1]!), z[1] - z[0]) * 180 / Math.PI; });
        return (!k || points.some((p) => p.head)) && <Row key={name} label={name}><Num label={name} value={common(all, near)} show={showDeg} parse={parseDeg} step={1} unit="°" set={(v) => !!run(call(`${t.kind}.lean`, { els: t.els.map((e) => e.id), [k ? 'toward' : 'angle']: v }))?.ok} /></Row>;
      })}</>;
  } else if (shapes[0]?.base === 'hole' && has(`${t.kind}.hold`)) {
    const held = t.els.map((e) => heldAt(app, e.id)), hold = common(held.map((h) => h?.hold ?? null)), put = (more: { hold: string } | { dist: number }) => !!run(call(`${t.kind}.hold`, { els: t.els.map((e) => e.id), ...more }))?.ok;
    shapeRows = <>
      <Row label="Held from"><Pick label="Held from" value={hold} list={(['nearer', 'start', 'end', 'middle'] as const).map((v) => ({ v, name: word(v) }))} set={(v) => put({ hold: v })} /></Row>
      <Row label="Distance"><Num label="Distance" value={common(held.map((h) => h?.dist ?? null), (a, b) => a !== null && b !== null && near(a, b))} set={(v) => put({ dist: v })} /></Row>
    </>;
  } else if (areas.length) {
    shapeRows = <>{roundRows(areas.map((a) => roundOf(piecesOf(a.outline, true))), false)}<Row label="Area"><span class="say">
      {(areas.reduce((n, a) => n + [a.outline, ...(a.holes ?? [])].reduce((m, r, i) => m + Math.abs(region.area([pieces(r)])) * (i ? -1 : 1), 0), 0) / 1e6).toFixed(2)} m²
    </span></Row></>;
  }
  if (!shapeRows && !linkRows.length) return null;
  return <>{shapeRows}{linkRows}</>;
}

// ───────────── groups

const GROUPS_KEY = 'bim-studio.groups';
const opened = signal<{ readonly [group: string]: boolean }>((() => { try { return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '{}'); } catch { return {}; } })());
export function Section({ id, title, short, open, children }: { id: string; title: string; short?: string; open: boolean; children: ComponentChildren }) {
  const on = opened.value[id] ?? open, [box, change] = useFold<HTMLElement>(on);
  return <section ref={box} class={on ? 'sec open' : 'sec'}>
    <button aria-expanded={on} onClick={() => {
      change();
      opened.value = { ...opened.value, [id]: !on };
      try { localStorage.setItem(GROUPS_KEY, JSON.stringify(opened.value)); } catch { /* kept for this window */ }
    }}><span class="nm">{title}</span><em>{on ? '' : short}</em><Icon name="chev" small /></button>
    {on && <div class="body">{children}</div>}
  </section>;
}

function Info({ t }: { t: Target }) {
  const els = t.els.map((e) => e.id), one = t.els.length === 1 ? t.els[0]! : null;
  const words = (key: 'label' | 'note') => (v: string) => (run(key === 'label' && has(`${t.kind}.rename`) ? call(`${t.kind}.rename`, { el: els[0]!, name: v }) : call('edit.settings', { els, [key]: v }))?.ok ? v : null);
  const allIds = selected.value.map((e) => e.id), curStory = common(selected.value.map((e) => e.story));
  const otherStories = stories.value.filter((s) => s.id !== curStory);
  return <>
    {one && <Row label="ID"><Field label="Element ID" text={labelOf(one)} take={words('label')} /></Row>}
    <Row label="Layer"><Pick label="Layer" value={t.layer} list={layers.value.map((l) => ({ v: l.id, name: l.name }))} set={(l) => t.setLayer(l)} /></Row>
    {els.length > 0 && stories.value.length > 1 && has('edit.moveToStory') && <Row label="Storey">
      <Pick label="Storey" value={curStory} list={stories.value.map((s) => ({ v: s.id, name: s.name }))} set={(s) => !!run(call('edit.moveToStory', { els: allIds, story: s }))?.ok} />
    </Row>}
    {els.length > 0 && otherStories.length > 0 && has('edit.copyToStories') && <Row label="Copy to">
      <button class="fld g2" onClick={(e) => toggleMenu({ id: 'copyStory', by: e.currentTarget, place: 'field', body: () => <>
        {otherStories.map((s) => <Option key={s.id} name={s.name} run={() => { menu.value = null; run(call('edit.copyToStories', { els: allIds, stories: [s.id] })); }} />)}
        {otherStories.length > 1 && <Option name="All other storeys" run={() => { menu.value = null; run(call('edit.copyToStories', { els: allIds, stories: otherStories.map((s) => s.id) })); }} />}
      </> })}>
        <span class="nm">Another storey…</span><Icon name="down" small />
      </button>
    </Row>}
    {els.length > 0 && <Row label="Note"><Field label="Note" placeholder="None" text={common(t.els.map((e) => e.note ?? ''))} take={words('note')} /></Row>}
  </>;
}

/** The ways to draw, or the ways to do one change. */
function Methods() {
  const item = itemOf(toolId.value);
  if (!item || item.specs.length < 2) return null;
  const icons = item.specs.map((s) => methodIcon(s));
  const drawn = icons.every(Boolean);
  return <div class="methods"><Seg label="Draw by" value={toolId.value} set={(id) => use(item, item.specs.find((s) => s.id === id))}
    list={item.specs.map((s, i) => ({ v: s.id, name: human(s.mode ?? s.id.replace(/^.*\./, '')), draw: drawn ? <Icon name={icons[i]!} /> : undefined }))} /></div>;
}
const KEEPS = ['edit.move', 'edit.rotate', 'edit.mirror'];

function Body({ t }: { t: Target }) {
  const drawn = t.spec.typeFrom?.library === 'composite', types = [...new Set(t.all.flatMap((r) => r.type ?? []))];
  const issues = t.els.length ? app.derive.issues().filter((i) => i.level !== 'note' && i.els.some((id) => t.els.some((e) => e.id === id))) : [];
  const hiddenKeys = [...(t.spec.picture?.hides ?? []), ...(t.spec.hides && t.all.length ? t.all.map((r) => t.spec.hides!(r.set)).reduce((a, b) => a.filter((k) => b.includes(k))) : []), ...(t.all[0] && t.all.every((r) => r.set.surface === t.all[0]!.set.surface && r.set.structure === t.all[0]!.set.structure) ? t.spec.scheme?.hides?.(t.all[0].set) ?? [] : [])];
  return <>
    {t.spec.scheme && <button class="fld g2 parts" onPointerEnter={() => { void library.fetch(); }} onClick={() => openLibrary(`scheme:${t.kind}`)}><span class="nm">Parts</span><Icon name="chev" small /></button>}
    {t.spec.picture && pictureUi.value && <pictureUi.value.ElementPicture t={t} hoveredKey={hoveredField} />}
    {issues.slice(0, 3).map((i) => <div class="notice g2" key={i.code + i.els}>{i.say}</div>)}
    {t.spec.note && <p style={{ margin: 0, padding: '10px 16px 0', color: 'var(--ink-2)' }}>{t.spec.note}</p>}
    {GROUPS.map(([g, title]) => {
      const defs = t.spec.settings.filter((d) => d.group === g && !d.quiet && !hiddenKeys?.includes(d.key) && (!d.tool || d.tool === toolId.value) && (!d.placed || t.els.length > 0) && EDITABLE.has(d.type) && (d.key !== 'followStory' || !!inSection.value || t.els.some((e) => !!app.store.element(e.story))));
      const place = g === 'position' && t.els.length > 0, comp = g === 'build-up' && drawn;
      const paint = g === 'look' && paintsOf(t.spec).length > 0;
      if (!defs.length && !place && !comp && !paint && g !== 'info') return null;
      const short = g === 'info' ? layers.value.find((l) => l.id === t.layer)?.name ?? 'Various' : defs.map((d) => brief(t, d)).filter(Boolean).slice(0, 2).join(', ');
      return <Section key={g} id={`${t.kind}.${g}`} title={title} short={short} open={g !== 'look' && g !== 'info'}>
        {comp && compositeUi.value && <compositeUi.value.CompositeField kind={t.kind} value={types.length === 1 ? types[0]! : null} several={types} set={t.setType} />}
        {place && <Place t={t} />}
        {paint && <Surfaces t={t} />}
        {defs.map((d) => <Setting key={d.key} t={t} def={d} />)}
        {g === 'info' && <Info t={t} />}
      </Section>;
    })}
  </>;
}

/** Controls of the running tool or selected element, without header (reused by MasterPanel). */
export function ElementControls() {
  const t = target.value, item = itemOf(toolId.value);
  if (!t) return null;
  return <>
    <Methods />
    {item && !palette.value && KEEPS.includes(item.id) && <div class="methods"><Row label="Keep original">
      <Switch label="Keep original" on={!!live(session.picked).value?.set.keep} set={(v) => session.setPicked({ set: { keep: v } })} /></Row></div>}
    <Body key={t.els.length ? t.els.map((e) => e.id).join() : t.kind} t={t} />
  </>;
}

/** Settings of the running tool or of the selection. Never listens to the mouse or the view. */
export function ElementPanel() {
  const t = target.value, item = itemOf(toolId.value), many = selected.value.length;
  const title = group.value ? `Group, ${many} ${kinds.value.length > 1 ? 'elements' : `${nameOfKind(kinds.value[0]!).toLowerCase()}s`}` : `${many} selected`;
  const foldBtn = <button class={`btn g2 ${setting('workspace.panelSide') === 'left' ? 'flip' : ''}`} aria-label="Collapse properties" data-tip="Collapse properties" onClick={() => fold('props')}><Icon name="chev" small /></button>;
  if (!t) return many ? <header><h1>{title}</h1>{foldBtn}</header> : null;
  const one = t.els.length === 1 && many === 1 ? t.els[0]! : null;
  return <>
    <header><Icon name={iconOfKind(t.kind)} /><h1>{many > 1 ? title : nameOfKind(t.kind)}</h1>{one && <span class="id">{labelOf(one)}</span>}{foldBtn}</header>
    {kinds.value.length > 1 && !item?.draws && <div class="tabs"><Seg label="Kind" value={t.kind} set={(k) => { kindTab.value = k; }}
      list={kinds.value.map((k) => { const n = selected.value.filter((e) => e.k === k).length; return { v: k, name: `${n} ${nameOfKind(k).toLowerCase()}${n > 1 ? 's' : ''}` }; })} /></div>}
    <ElementControls />
  </>;
}
export const panelShown = computed(() => !!onSheet.value || !!itemOf(toolId.value)?.draws || selected.value.length > 0);
