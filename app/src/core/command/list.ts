import type { AnyRecord, ArgDef, Attached, Box, CommandApi, CommandSpec, CompositeRecord, DataRecord, Deg, EdgeChange, ElementRecord, FavoriteRecord, HatchRecord, Id, Json, LayerComboRecord, LayerRecord, MasterRecord, MaterialRecord, ModelView, ModuleSpec, MultiplySpec, PartRef, PlacedView, Pt, PublisherRecord, Refusal, ResolvedArgs, SessionApi, SettingDef, SettingKey, Settings, SheetRecord, StoryRecord, StoryType, TransferPart, Tx, ValueType, ViewName, ViewRecord } from '../../contracts';
import { paintsOf } from '../paint';
import { STORY_DEFAULTS, STORY_TYPES } from '../../library/start';
import { band } from '../geo/band';
import { copier, make, release } from '../group';
import { sortedStories } from '../stories';
import { hit } from '../tool/hit';
import { isPt, where } from '../where';
import { changeArea } from '../edit/area';
import { elementsOf, gap, layerOf, minus, nameOf, newIdFor, no, piecesOf, pointsAway, renameInSet, shiftShape, show } from '../edit/transform';
import { besideLine, ringOf, spotOf } from '../edit/stretch';

interface Deps { readonly look: ModelView; readonly run: CommandApi['run']; readonly setStyle: (id: Id) => void }

// ───────────── short ways to write a command

/** "els:elements keep?:yes-no do:choice=add|edit" */
export const args = (text: string): ArgDef[] => text.split(' ').filter(Boolean).map(t => {
  const [, name, optional, type, choices] = /^(\w+)(\?)?:([\w-]+)(?:=(.*))?$/.exec(t)!;
  return { name: name!, type: type as ValueType, ...(optional && { optional: true as const }), ...(choices && { choices: choices.split('|') }) };
});
type Args = Record<string, any>;
type Run = (tx: Tx, a: Args, look: ModelView) => Refusal | void;
export const model = (name: string, text: string, run: Run, on?: CommandSpec['on']): CommandSpec =>
  ({ name, args: args(text), scope: 'model', ai: 'yes', run: run as CommandSpec['run'], ...(on && { on }) });
const inWindow = (scope: 'session' | 'settings' | 'file', name: string, text: string, run: (a: Args, app: SessionApi) => Refusal | void | Promise<Refusal | void>, ai: 'yes' | 'no' = 'yes'): CommandSpec =>
  ({ name, args: args(text), scope, ai, runSession: async (a: ResolvedArgs, app) => run(a, app) });

function parseAttached(v: unknown, look: ModelView): Attached | Refusal {
  if (v === undefined) return true;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v) && v.every(x => typeof x === 'string')) {
    for (const id of v) if (!look.store.element(id)) return no('not-found', `There is no element ${JSON.stringify(id)} in attached.`);
    return v as readonly Id[];
  }
  return no('bad-argument', 'attached must be true, false, or a list of element ids.');
}

export const idsOf = (refs: readonly PartRef[]): Id[] => [...new Set(refs.map(r => r.el))];
const all = <T extends AnyRecord>(look: ModelView, k: string): T[] => [...look.store.project.records.values()].filter(r => r.k === k) as unknown as T[];
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;
const WORDS: Record<string, string> = { combo: 'layer combination', publisher: 'publisher set' };
function find<T extends AnyRecord>(look: ModelView, k: string, text: unknown): T | Refusal {
  const list = all<T>(look, k), named = (x: T) => 'name' in x ? String(x.name) : x.id;
  return list.find(x => x.id === text) ?? list.find(x => 'number' in x && x.number === text) ?? list.find(x => named(x) === text)
    ?? no('not-found', `There is no ${WORDS[k] ?? k} ${JSON.stringify(text)}.${list.length ? ` There is: ${list.slice(0, 8).map(named).join(', ')}.` : ''}`);
}
const failed = (r: object): r is Refusal => 'refused' in r;
const freeName = (name: string, used: readonly string[]) => { let n = 1, t = name; while (used.includes(t)) t = `${name} ${++n}`; return t; };
const put = (tx: Tx, r: AnyRecord): void => tx.put(r as Exclude<AnyRecord, ElementRecord>);

// ───────────── settings of elements

/** Checks values against the module's own list. null brings a setting back to the default. */
export function checkSet(spec: ModuleSpec, set: Settings): Refusal | void {
  for (const [key, v] of Object.entries(set)) {
    const d = spec.settings.find(x => x.key === key) ?? paintsOf(spec).find(x => x.key === key);
    if (!d) return no('bad-argument', `A ${spec.kind} has no setting "${key}". It has: ${spec.settings.map(x => x.key).join(', ')}.`);
    if (v === null) continue;
    if (d.per && !(Array.isArray(v) && v.length === 2)) return no('bad-argument', `${key} needs two values, one for ${d.per === 'end' ? 'the start and one for the end' : 'the left and one for the right'}.`);
    const number = ['mm', 'deg', 'number', 'count'].includes(d.type);
    for (const x of (d.per ? v : [v]) as Json[]) {
      if (number && (typeof x !== 'number' || !Number.isFinite(x))) return no('bad-argument', `${key} must be a number.`);
      if (number && ((x as number) < (d.min ?? -Infinity) || (x as number) > (d.max ?? Infinity))) return no('out-of-range', `${key} must be from ${d.min ?? 'any'} to ${d.max ?? 'any'}. ${x} is outside that.`);
      if (d.type === 'choice' && !d.choices!.includes(x as string) && !(typeof x === 'string' && ((d.allowOwnHatch && x.startsWith('h-')) || (d.allowOwnData && /^x\d+$/.test(x))))) return no('bad-argument', `${key} must be one of: ${d.choices!.join(', ')}.`);
      if (d.type === 'yes-no' && typeof x !== 'boolean') return no('bad-argument', `${key} must be true or false.`);
    }
  }
}
export function checkType(look: ModelView, spec: ModuleSpec, type: unknown): Id | Refusal {
  if (!spec.typeFrom) return no('not-for-this-element', `A ${spec.kind} has no type to choose.`);
  const r = find<CompositeRecord>(look, spec.typeFrom.library, type);
  if (failed(r)) return r;
  return r.for && !r.for.includes(spec.kind) ? no('bad-argument', `${r.name} isn't made for a ${spec.kind}. Choose one that is.`) : r.id;
}
function change(tx: Tx, look: ModelView, id: Id, to: Args): Refusal | void {
  const spec = look.modules.get(tx.element(id)!.k)!, fields: Args = {};
  if (to.set) { const bad = checkSet(spec, to.set); if (bad) return bad; tx.patchSettings(id, to.set); }
  if (to.type) { const t = checkType(look, spec, to.type); if (typeof t !== 'string') return t; fields.type = t; }
  for (const k of ['layer', 'story']) if (to[k]) fields[k] = to[k];
  for (const k of ['label', 'note']) if (to[k] !== undefined) fields[k] = to[k] || null;
  if (Object.keys(fields).length) tx.patch(id, fields);
}

// ───────────── curves

function turnOf(a: Args, look: ModelView): Deg | Refusal {
  const el = look.store.element(a.part.el)!, spot = spotOf(el, a.part.part), ring = spot?.at === 'edge' ? ringOf(el, spot.ring) : null;
  if (!ring || spot?.at !== 'edge') return no('not-found', `Name the edge to curve, such as "${el.id}:edge.0".`);
  const p = piecesOf(ring, el.shape.base === 'area')[spot.i]!, chord = gap(p.a, p.b);
  if (a.turn !== undefined) return a.turn;
  if (a.through) return Math.abs(band.st({ ...p, turn: 0 }, a.through)[1]) < 0.5 ? 0 : band.turnThrough(p.a, p.b, a.through);
  if (a.rise !== undefined) return -4 * Math.atan(2 * a.rise / chord) * 180 / Math.PI; // bulging to the left means turning right
  if (a.radius !== undefined) return band.turnForRadius(p.a, p.b, a.radius, a.side ?? (p.turn > 0 ? 'right' : 'left')) ?? no('out-of-range', `The radius must be at least half the distance between the ends: ${show(Math.ceil(chord / 2))} or more.`);
  return no('bad-argument', 'Give one of: through, radius, rise or turn. turn 0 makes it straight.');
}

// ───────────── layers and views

const isSame = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every(x => b.includes(x));
const layersNow = (look: ModelView) => { const l = all<LayerRecord>(look, 'layer'); return { hidden: l.filter(x => x.hidden).map(x => x.id), locked: l.filter(x => x.locked).map(x => x.id) }; };
function applyCombo(tx: Tx, look: ModelView, c: LayerComboRecord): void {
  for (const l of all<LayerRecord>(look, 'layer')) put(tx, { k: 'layer', id: l.id, name: l.name, ...(c.hidden.includes(l.id) && { hidden: true }), ...(c.locked.includes(l.id) && { locked: true }) });
}
/** A view always names its combination. When the layers on screen don't match one, one is made with the view's name. */
function comboFor(tx: Tx, look: ModelView, name: string, wanted: unknown, old?: ViewRecord): Id {
  const now = layersNow(look), list = all<LayerComboRecord>(look, 'combo'), fits = (c?: LayerComboRecord) => !!c && isSame(c.hidden, now.hidden) && isSame(c.locked, now.locked);
  const asked = list.find(c => c.id === wanted || c.name === wanted), match = fits(asked) ? asked : list.find(fits);
  if (match) return match.id;
  // One that was made for this view alone is brought up to date.
  const own = old && list.find(c => c.id === old.combo && c.name === old.name && !all<ViewRecord>(look, 'view').some(v => v.id !== old.id && v.combo === c.id));
  const id = own?.id ?? tx.newId('b');
  put(tx, { k: 'combo', id, name: own?.name ?? freeName(name, list.map(x => x.name)), ...now });
  return id;
}
const CUT = 'A cut is {kind: "off"}, {kind: "story", story}, {kind: "section", section}, {kind: "z", z} or {kind: "free", at: [x, y], around}, with around the compass direction it is opened from. Each may have off: true and turned: true. Several: {kind: "many", cuts: [...], off?: true}, and what lies behind all of them stays.';
const isCut = (c: Args): boolean => c.kind === 'off' || (c.kind === 'many' && Array.isArray(c.cuts) && c.cuts.every((x: Args) => x?.kind !== 'many' && x?.kind !== 'off' && !!x && isCut(x))) || (c.kind === 'story' && !!c.story) || (c.kind === 'section' && !!c.section) || (c.kind === 'z' && Number.isFinite(c.z)) || (c.kind === 'free' && isPt(c.at) && Number.isFinite(c.around));
function viewFrom(tx: Tx, look: ModelView, s: Args, name: string, old?: ViewRecord): Partial<ViewRecord> | Refusal {
  const view: ViewName = s.view ?? old?.view ?? 'plan', story = s.story || old?.story || all<StoryRecord>(look, 'story')[0]?.id;
  const centre = s.centre ?? old?.centre ?? [0, 0], scale = s.scale ?? old?.scale ?? 50, mmPerPixel = s.mmPerPixel ?? old?.mmPerPixel ?? 13;
  const section = view === 'section' ? s.section ?? old?.section : undefined;
  if (!['plan', '3d', 'iso', 'section'].includes(view)) return no('bad-argument', 'view is "plan", "3d", "iso" or "section".');
  if (view === 'section' && !look.store.element(section)) return no('not-found', 'Say which section or elevation this view shows.');
  if (look.store.get(story)?.k !== 'story') return no('not-found', `There is no story ${JSON.stringify(story)}.`);
  if (!isPt(centre) || !(scale > 0) || !(mmPerPixel > 0)) return no('bad-argument', 'A view needs a centre [x, y], and a scale and zoom above 0.');
  if (s.crop && !(Array.isArray(s.crop) && s.crop.length === 4 && s.crop[0] < s.crop[2] && s.crop[1] < s.crop[3])) return no('bad-argument', 'crop is [left, bottom, right, top] in mm.');
  const orbit = s.orbit ?? old?.orbit, crop = s.crop === null ? undefined : s.crop ?? old?.crop;
  const centreZ = typeof s.centreZ === 'number' && Number.isFinite(s.centreZ) ? s.centreZ : s.centreZ === null ? undefined : old?.centreZ;
  const stories3d = s.stories3d ?? old?.stories3d, showAbove = s.showAbove ?? old?.showAbove;
  const roomLabels = s.roomLabels ?? old?.roomLabels, labelAt = s.labelAt === null ? undefined : s.labelAt ?? old?.labelAt;
  const look3d = s.look3d ?? old?.look3d, pattern3d = s.pattern3d ?? old?.pattern3d, cutFill3d = s.cutFill3d ?? old?.cutFill3d, cut3d = s.cut3d === null ? undefined : s.cut3d ?? old?.cut3d, fade = s.fade ?? old?.fade, showGrid = s.showGrid ?? old?.showGrid;
  if (cut3d && !isCut(cut3d)) return no('bad-argument', CUT);
  if (cutFill3d && !['hatch', 'solid'].includes(cutFill3d)) return no('bad-argument', 'cutFill3d is hatch or solid.');
  if (fade && !['off', 'soft', 'strong'].includes(fade)) return no('bad-argument', 'fade is off, soft or strong.');
  return { view, story, combo: comboFor(tx, look, name, s.combo ?? old?.combo, old), style: s.style || old?.style || 'st-ded', scale, centre, ...(view !== 'plan' && !section && centreZ !== undefined && { centreZ }), mmPerPixel, ...(view !== 'plan' && !section && orbit && { orbit }), ...(crop && { crop }), ...(section && { section }), ...(stories3d && { stories3d }), ...(showAbove !== undefined && { showAbove }), ...(roomLabels !== undefined && { roomLabels }), ...(labelAt && { labelAt }), ...(look3d && { look3d }), ...(pattern3d !== undefined && { pattern3d }), ...(cutFill3d && { cutFill3d }), ...(cut3d && { cut3d }), ...(fade && { fade }), ...(showGrid !== undefined && { showGrid }) };
}
/** Puts one record at a place in its list and numbers all of them again. */
function reorder(tx: Tx, list: readonly (ViewRecord | SheetRecord)[], r: ViewRecord | SheetRecord, to: number): void {
  const rest = [...list].sort(byOrder).filter(x => x.id !== r.id);
  rest.splice(Math.max(0, Math.min(Math.round(to), rest.length)), 0, r);
  rest.forEach((x, i) => { if (x.order !== i || x === r) put(tx, { ...x, order: i }); });
}
const nextOrder = (list: readonly { order: number }[]) => Math.max(-1, ...list.map(x => x.order)) + 1;

// ───────────── sheets

const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const;
export const paperSize = (s: Pick<SheetRecord, 'paper' | 'portrait'>): Pt => s.portrait ? [PAPER[s.paper][1], PAPER[s.paper][0]] : PAPER[s.paper];
/** "A-101", then "A-102" and so on. */
function nextNumber(list: readonly SheetRecord[]): string {
  const used = list.map(s => s.number), m = /^(.*?)(\d+)$/.exec(used.at(-1) ?? 'A-100') ?? ['', 'A-', '100'];
  let n = Number(m[2]), t: string;
  do t = m[1] + String(++n).padStart(m[2]!.length, '0'); while (used.includes(t));
  return t;
}
const BUILTIN_ID = 'm-default';
function nextMasterNumber(list: readonly SheetRecord[], m: MasterRecord | null): string {
  const u = m?.numbering;
  if (!u) return nextNumber(list);
  const used = list.map(s => s.number), pad = u.pad ?? 3, step = Math.max(1, u.step || 1);
  let n = u.start || 1;
  while (used.includes(u.prefix + String(n).padStart(pad, '0'))) n += step;
  return u.prefix + String(n).padStart(pad, '0');
}
/** Around these elements, or around everything visible on a story. */
export function modelBox(look: ModelView, story?: Id, ids?: readonly Id[]): Box | null {
  const els = ids ? ids.flatMap(i => look.store.element(i) ?? []) : elementsOf(look.store).filter(e => (story ? e.story === story : !look.store.element(e.story)) && !layerOf(e, look.store, look.modules)?.hidden);
  const boxes = els.flatMap(e => { const d = look.derive.of(e.id); return d ? [d.placed.box] : []; });
  return boxes.length ? boxes.reduce((b, x) => [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])]) : null;
}
const pair = (v: unknown): Pt | Refusal => isPt(v) && v[0] > 0 && v[1] > 0 ? v : no('bad-argument', 'size is [width, height] in mm on paper.');

/** Collects elements and their hosted openings; refuses an opening without its host. */
function collectWithHoles(look: ModelView, rawIds: readonly Id[]): Id[] | Refusal {
  const named = new Set(rawIds);
  for (const id of named) {
    const el = look.store.element(id);
    const missing = el?.shape.base === 'hole' ? [el.shape.host, el.shape.also].find(h => h && !named.has(h)) : undefined;
    if (missing) return no('not-for-this-element', `${nameOf(el!)} sits in ${missing}. Move or copy ${el!.shape.base === 'hole' && el!.shape.also ? 'both its hosts' : 'the host'} instead.`);
  }
  return [...named, ...elementsOf(look.store).filter(e => e.shape.base === 'hole' && named.has(e.shape.host) && (!e.shape.also || named.has(e.shape.also)) && !named.has(e.id)).map(e => e.id)];
}

function storyNameFor(list: readonly StoryRecord[], type: StoryType): string {
  const base = STORY_DEFAULTS[type].name;
  const used = new Set(list.map(s => s.name));
  if (type === STORY_TYPES[0] || type === STORY_TYPES[3]) return freeName(base, [...used]);
  for (let i = 1; ; i++) { const t = `${base} ${i}`; if (!used.has(t)) return t; }
}

function storyEdit(tx: Tx, a: Args, look: ModelView): Refusal | void {
  const list = sortedStories(look.store), ref = a.story ? list.find(s => s.id === a.story) : undefined;
  const resolveCombo = (v: unknown): Id | undefined | Refusal => {
    if (v === undefined || v === null || v === '') return undefined;
    const c = find<LayerComboRecord>(look, 'combo', v);
    return failed(c) ? c : c.id;
  };
  const resolveTraceArg = (v: unknown): Id | 'below' | 'above' | 'off' | undefined | Refusal => {
    if (v === undefined || v === null || v === '') return undefined;
    if (v === 'below' || v === 'above' || v === 'off') return v;
    const s = find<StoryRecord>(look, 'story', v);
    return failed(s) ? s : s.id;
  };

  if (a.do === 'addAbove' || a.do === 'addBelow') {
    const above = a.do === 'addAbove';
    const anchor = ref ?? (above ? list.at(-1) : list[0]);
    if (!anchor) return no('not-found', 'There is no story to add beside.');
    const type: StoryType = a.type ?? (!above && anchor === list[0] ? STORY_TYPES[0]! : STORY_TYPES[1]!);
    const preset = STORY_DEFAULTS[type];
    const height = a.height ?? preset.height;
    if (!(height >= 100 && height <= 30000)) return no('out-of-range', 'height must be from 100 to 30000.');
    const trace = resolveTraceArg(a.trace);
    if (trace && typeof trace !== 'string') return trace;
    const combo = resolveCombo(a.combo);
    if (combo && typeof combo !== 'string') return combo;
    const i = list.indexOf(anchor);
    const level = above ? anchor.level + anchor.height : anchor === list[0] ? anchor.level - height : anchor.level;
    const shiftFrom = above ? i + 1 : anchor === list[0] ? list.length : i;
    for (let k = shiftFrom; k < list.length; k++) put(tx, { ...list[k]!, level: list[k]!.level + height });
    const next: StoryRecord = {
      k: 'story', id: tx.newId('s'), name: a.name || storyNameFor(list, type), level, height,
      ...(type !== STORY_TYPES[1] && { type }),
      ...(a.cut !== undefined && a.cut !== null && { cut: a.cut }),
      ...(trace && { trace }),
      ...(combo && { combo }),
    };
    return put(tx, next);
  }

  if (!ref) return no('bad-argument', 'Name the story to change.');

  if (a.do === 'delete') {
    if (list.length < 2) return no('in-use', 'A project must keep at least one story.');
    const els = elementsOf(look.store).filter(e => e.story === ref.id);
    if (els.length && !a.force) return no('in-use', `${ref.name} has ${els.length} element${els.length === 1 ? '' : 's'}. Confirm to delete them along with the story.`);
    for (const e of els) tx.remove(e.id);
    const i = list.indexOf(ref), rest = list.filter(s => s.id !== ref.id);
    if (ref.level >= 0) for (let k = i + 1; k < list.length; k++) put(tx, { ...list[k]!, level: list[k]!.level - ref.height });
    const nearest = rest.reduce((best, s) => Math.abs(s.level - ref.level) < Math.abs(best.level - ref.level) ? s : best);
    for (const v of all<ViewRecord>(look, 'view')) if (v.story === ref.id) put(tx, { ...v, story: nearest.id });
    return tx.remove(ref.id);
  }

  const i = list.indexOf(ref);
  let next: StoryRecord = { ...ref };
  if (a.name) next = { ...next, name: a.name };
  if (a.do === 'rename') return put(tx, next);

  if (a.type) next = { ...next, type: a.type as StoryType };
  if (a.cut === null) { const { cut: _, ...clean } = next; next = clean; }
  else if (a.cut !== undefined) {
    if (a.cut < -10000 || a.cut > 30000) return no('out-of-range', 'cut must be from -10000 to 30000.');
    next = { ...next, cut: a.cut };
  }
  if (a.trace !== undefined) {
    const tr = resolveTraceArg(a.trace);
    if (tr && typeof tr !== 'string') return tr;
    const { trace: _, ...clean } = next;
    next = tr ? { ...clean, trace: tr } : clean;
  }
  if (a.combo !== undefined) {
    const cb = resolveCombo(a.combo);
    if (cb && typeof cb !== 'string') return cb;
    const { combo: _, ...clean } = next;
    next = cb ? { ...clean, combo: cb } : clean;
  }
  if (a.height !== undefined) {
    if (!(a.height >= 100 && a.height <= 30000)) return no('out-of-range', 'height must be from 100 to 30000.');
    const delta = a.height - ref.height;
    next = { ...next, height: a.height };
    if (delta) for (let k = i + 1; k < list.length; k++) put(tx, { ...list[k]!, level: list[k]!.level + delta });
  }
  if (a.level !== undefined) {
    const delta = a.level - ref.level;
    next = { ...next, level: a.level };
    if (delta) {
      const prev = list[i - 1];
      if (prev && Math.abs(prev.level + prev.height - ref.level) < 1 && prev.height + delta >= 100) put(tx, { ...prev, height: prev.height + delta });
      for (let k = i + 1; k < list.length; k++) {
        const cur = list[k]!;
        put(tx, { ...cur, level: cur.level + delta });
      }
    }
  }
  put(tx, next);
}

function cloneInto(tx: Tx, look: ModelView, items: readonly ElementRecord[], story: Id, by?: Pt): Refusal | void {
  const map = new Map(items.filter(e => look.modules.has(e.k)).map(e => [e.id, newIdFor(tx, e, look.modules)] as const));
  if (!map.size) return no('module-off', 'Cannot paste these elements here.');
  const to = (id: Id) => map.get(id) ?? id, groupOf = copier(tx), hasRec = (id: Id | undefined, k: string) => !!id && look.store.get(id)?.k === k;
  for (const e of items) {
    const id = map.get(e.id), s = e.shape;
    if (!id || (s.base === 'hole' && (!map.has(s.host) || (s.also && !map.has(s.also))))) continue;
    const sh = by ? shiftShape(s, by) : s, shape = sh.base === 'hole' ? { ...sh, host: to(sh.host), ...(sh.also && { also: to(sh.also) }) } : sh, tf = look.modules.get(e.k)!.typeFrom;
    const type = tf ? (hasRec(e.type, tf.library) ? e.type : tf.first && look.store.get(tf.first) ? tf.first : undefined) : undefined;
    const layer = hasRec(e.layer, 'layer') ? e.layer : undefined, group = groupOf(e.group);
    const links = e.links && Object.fromEntries(Object.entries(e.links).filter(([, r]) => map.has(r.el) || look.store.element(r.el)).map(([n, r]): [string, PartRef] => [n, { ...r, el: to(r.el) }]));
    tx.add({ k: e.k, id, story, shape, ...(type && { type }), ...(layer && { layer }), ...(group && { group }), ...(s.base === 'hole' && e.label !== undefined && { label: e.label }), ...(e.set && { set: { ...e.set, ...renameInSet(e, look.modules, to) } }), ...(links && Object.keys(links).length && { links }) });
  }
}

export const ALL_TRANSFER_PARTS: readonly TransferPart[] = ['size', 'material', 'look', 'layer'];
const partOfGroup = (g: SettingDef['group']): TransferPart | null =>
  g === 'position' || g === 'shape' ? 'size' : g === 'build-up' ? 'material' : g === 'look' || g === 'label' ? 'look' : null;
/** Settings that belong to one element alone and must never be copied by pipette or edit.apply. */
export const isOwnSetting = (d: SettingDef): boolean =>
  pointsAway(d) || d.group === 'info' || (!!d.quiet && d.group !== 'look') || (d.type === 'text' && d.group === 'shape');

/** Settings taken from one element with joint choices and per-element fields stripped. */
export function cleanPicked(store: ModelView['store'], modules: ModelView['modules'], el: ElementRecord): { readonly kind: string; readonly type?: Id; readonly layer?: Id; readonly set: Settings } {
  const spec = modules.get(el.k);
  const set: Record<string, Json> = {};
  if (spec && el.set) {
    for (const d of spec.settings) {
      if (!isOwnSetting(d) && el.set[d.key] !== undefined) set[d.key] = el.set[d.key]!;
    }
  }
  const type = el.type ?? ((store.get(`d-${el.k}`) as { type?: Id } | undefined)?.type);
  return { kind: el.k, set, ...(type && { type }), ...(el.layer && { layer: el.layer }) };
}

export interface TransferStep {
  readonly id: Id;
  readonly skip?: 'locked' | 'incompatible';
  readonly set?: Record<string, Json>;
  readonly type?: Id;
  readonly layer?: Id | null;
}
export interface TransferPlan {
  readonly steps: readonly TransferStep[];
  readonly applied: number;
  readonly locked: number;
  readonly incompatible: number;
  readonly compat: Readonly<Record<TransferPart, boolean>>;
  readonly message: string;
}

const fitsType = (look: ModelView, spec: ModuleSpec, type: Id | undefined): boolean => {
  if (!type || !spec.typeFrom) return false;
  const r = look.store.get(type) as CompositeRecord | undefined;
  return !!r && r.k === spec.typeFrom.library && (!r.for || r.for.includes(spec.kind));
};

/** Computes what edit.apply changes on each target, skipping locked layers and incompatible cross-kind fields. */
export function transferPlan(
  look: ModelView,
  ids: readonly Id[],
  src: { readonly kind?: string; readonly type?: Id; readonly layer?: Id; readonly set?: Settings },
  parts: readonly TransferPart[] = ALL_TRANSFER_PARTS,
): TransferPlan {
  const want = new Set(parts), fromKind = src.kind;
  const firstTo = ids[0] ? look.store.element(ids[0]) : undefined;
  const firstSpec = firstTo ? look.modules.get(firstTo.k) : undefined;
  const sameFirst = !fromKind || !firstTo || fromKind === firstTo.k;
  const compat: Record<TransferPart, boolean> = {
    size: sameFirst,
    material: sameFirst || !!(firstSpec && fitsType(look, firstSpec, src.type)),
    look: sameFirst,
    layer: true,
  };
  const steps: TransferStep[] = [];
  let applied = 0, locked = 0, incompatible = 0;
  for (const id of ids) {
    const to = look.store.element(id);
    if (!to) continue;
    const spec = look.modules.get(to.k)!;
    const lyr = layerOf(to, look.store, look.modules);
    if (lyr?.locked) { locked++; steps.push({ id, skip: 'locked' }); continue; }
    const sameKind = !fromKind || fromKind === to.k;
    let any = false;
    const outSet: Record<string, Json> = {};
    if (sameKind) {
      for (const d of spec.settings) {
        if (isOwnSetting(d)) continue;
        const p = partOfGroup(d.group);
        if (!p || !want.has(p)) continue;
        outSet[d.key] = (src.set?.[d.key] ?? null) as Json;
        any = true;
      }
    }
    let type: Id | undefined;
    if (want.has('material') && spec.typeFrom) {
      if (sameKind && src.type) { type = src.type; any = true; }
      else if (!sameKind && fitsType(look, spec, src.type)) { type = src.type; any = true; }
    }
    let layer: Id | null | undefined;
    if (want.has('layer')) {
      layer = src.layer ?? null;
      any = true;
    }
    if (!any) { incompatible++; steps.push({ id, skip: 'incompatible' }); continue; }
    applied++;
    steps.push({ id, ...(Object.keys(outSet).length && { set: outSet }), ...(type !== undefined && { type }), ...(layer !== undefined && { layer }) });
  }
  const fromName = (fromKind && (look.modules.get(fromKind)?.name ?? fromKind) || 'element').toLowerCase();
  const toName = (firstTo && (look.modules.get(firstTo.k)?.name ?? firstTo.k) || 'element').toLowerCase();
  let message = '';
  if (!applied) {
    message = locked && !incompatible
      ? (locked === 1 ? 'This element is on a locked layer.' : `${locked} elements are on locked layers.`)
      : `A ${fromName} has nothing a ${toName} can use.`;
  } else if (locked || incompatible) {
    const why: string[] = [];
    if (locked) why.push(`${locked} on a locked layer`);
    if (incompatible) why.push(`${incompatible} incompatible`);
    message = `Skipped ${locked + incompatible}: ${why.join(', ')}.`;
  }
  return { steps, applied, locked, incompatible, compat, message };
}

export function sharedCommands({ look: base, run, setStyle }: Deps): CommandSpec[] {
  const line = ['path', 'area'] as const;
  const onSheet = (go: (tx: Tx, sheet: SheetRecord, a: Args, look: ModelView) => Refusal | void): Run => (tx, a, look) => { const s = find<SheetRecord>(look, 'sheet', a.sheet); return failed(s) ? s : go(tx, s, a, look); };
  const onView = (go: (tx: Tx, view: ViewRecord, a: Args, look: ModelView) => Refusal | void): Run => (tx, a, look) => { const v = find<ViewRecord>(look, 'view', a.view); return failed(v) ? v : go(tx, v, a, look); };
  const placedIn = (s: SheetRecord, key: unknown) => s.placed.find(p => p.key === key) ?? no('not-found', `Sheet ${s.number} has no placed view ${JSON.stringify(key)}.`);
  const camera = (name: ViewName) => inWindow('session', `view.${name}`, `centre?:point mmPerPixel?:number story?:story${name === 'plan' ? '' : ' around?:deg up?:deg stories3d?:choice=all|up-to cut3d?:object fade?:choice=off|soft|strong centreZ?:number'}`, (a, app) => {
    if (a.cut3d && !isCut(a.cut3d)) return no('bad-argument', CUT);
    const v = app.view.value, turn = name === '3d' ? 'turn3d' : 'turnIso';
    app.setStage({ at: 'model' });
    app.setView({ name, ...(a.centre && { centre: a.centre }), ...(a.mmPerPixel > 0 && { mmPerPixel: a.mmPerPixel }), ...(a.story && { story: a.story }), ...(a.stories3d && { stories3d: a.stories3d }),
      ...(a.cut3d && { cut3d: a.cut3d }), ...(a.fade && { fade: a.fade }), ...(a.centreZ !== undefined && { centreZ: a.centreZ }),
      ...((a.around !== undefined || a.up !== undefined) && { [turn]: { around: a.around ?? v[turn].around, up: Math.min(88, Math.max(-88, a.up ?? v[turn].up)) } }) });
  });

  return [
    // ── elements
    model('edit.settings', 'els:elements set?:settings type?:text layer?:layer story?:story label?:text note?:text', (tx, a, look) => {
      const { els, ...to } = a;
      if (!Object.keys(to).length) return no('bad-argument', 'Say what to change: set, type, layer, story, label or note.');
      for (const id of idsOf(els)) { const r = change(tx, look, id, to); if (r) return r; }
    }),
    model('edit.move', 'els:elements by?:point from?:point to?:point up?:mm keep?:yes-no settle?:yes-no', (tx, a, look) => {
      const by = a.by ?? (a.from && a.to ? minus(a.to, a.from) : a.up ? [0, 0] as const : null);
      return by ? look.edit.move(tx, idsOf(a.els), by, !!a.keep, a.up, a.settle ? look : undefined) : no('bad-argument', 'Say how far: by [x, y], or from and to, and up for the height.');
    }),
    model('edit.rotate', 'els:elements centre:point angle:deg keep?:yes-no', (tx, a, look) => look.edit.rotate(tx, idsOf(a.els), a.centre, a.angle, !!a.keep)),
    model('edit.mirror', 'els:elements a:point b:point keep?:yes-no', (tx, a, look) => look.edit.mirror(tx, idsOf(a.els), a.a, a.b, !!a.keep)),
    model('edit.multiply', 'els:elements how:object', (tx, a, look) => {
      const h = a.how as MultiplySpec | null, each = (v: unknown) => v === 'each' || v === 'total';
      const ok = h && (h.way === 'row' ? isPt(h.by) && each(h.spacing) : h.way === 'grid' ? h.by?.length === 2 && h.by.every(isPt) && h.count?.length === 2 : h.way === 'around' && isPt(h.centre) && Number.isFinite(h.angle) && each(h.spacing));
      return ok ? look.edit.multiply(tx, idsOf(a.els), h) : no('bad-argument', 'how is {way: "row", by, count, spacing}, {way: "grid", by: [u, v], count: [n, m]} or {way: "around", centre, angle, count, spacing}.');
    }),
    model('edit.stretch', 'part:part to:point attached?:object keep?:yes-no', (tx, a, look) => {
      const att = parseAttached(a.attached, look);
      return typeof att === 'object' && 'refused' in att ? att : look.edit.stretch(tx, a.part, a.to, att, look, a.keep);
    }),
    model('edit.split', 'els:elements at?:point line?:points crossings?:yes-no', (tx, a, look) => {
      if (a.line && a.line.length !== 2) return no('bad-argument', 'line needs two points.');
      const at = a.at ?? a.line ?? (a.crossings ? 'crossings' : null);
      return at ? look.edit.split(tx, idsOf(a.els), at, look) : no('bad-argument', 'Say where: at a point, along a line of two points, or crossings: true.');
    }, line),
    model('edit.cutPiece', 'el:element at:point', (tx, a, look) => look.edit.cutPiece(tx, a.el.el, a.at, look), ['path']),
    model('edit.trim', 'part:part to:part both?:yes-no', (tx, a, look) => {
      const goal = look.store.element(a.to.el)!, layer = layerOf(goal, look.store, look.modules);
      if (a.both && layer?.locked) return no('locked', `${nameOf(goal)} is on the locked layer ${layer.name}. Unlock the layer, or turn off "both".`);
      return look.edit.trim(tx, a.part, a.to, !!a.both, look);
    }, ['path']),
    // to: a point the copy goes through, instead of distance and side. count: several copies, each one further.
    model('edit.offset', 'part:part distance?:mm side?:side to?:point count?:count', (tx, a, look) => {
      const el = look.store.element(a.part.el)!, spot = spotOf(el, a.part.part), ring = ringOf(el, spot?.at === 'edge' ? spot.ring : -1);
      if (!ring) return no('not-found', `${nameOf(el)} has no part "${a.part.part}".`);
      let { distance, side } = a;
      if (a.to) {
        const pieces = piecesOf(ring, el.shape.base === 'area'), t = nearestT(spot?.at === 'edge' ? [pieces[spot.i]!] : pieces, a.to) - besideLine(look, el, a.part.part);
        distance ??= Math.abs(t);
        side ??= t < 0 ? 'right' : 'left';
      }
      if (distance === undefined || !side) return no('bad-argument', 'Give a distance and a side, or a point the copy goes through.');
      const many = el.shape.base === 'path' ? a.count ?? 1 : 1;
      if (many < 1 || many > 200) return no('out-of-range', 'count must be from 1 to 200.');
      for (let i = 1; i <= many; i++) { const r = look.edit.offset(tx, a.part, distance * i, side, look); if (r) return r; }
    }, line),
    model('edit.addCorner', 'part:part at:point attached?:object', (tx, a, look) => {
      const att = parseAttached(a.attached, look);
      return typeof att === 'object' && 'refused' in att ? att : look.edit.addCorner(tx, a.part, a.at, look, att);
    }, line),
    model('edit.removeCorner', 'part:part attached?:object', (tx, a, look) => {
      const att = parseAttached(a.attached, look);
      return typeof att === 'object' && 'refused' in att ? att : look.edit.removeCorner(tx, a.part, look, att);
    }, line),
    model('edit.roundCorner', 'part:part radius:mm attached?:object', (tx, a, look) => {
      const att = parseAttached(a.attached, look);
      return typeof att === 'object' && 'refused' in att ? att : look.edit.roundCorner(tx, a.part, a.radius, look, att);
    }, line),
    model('edit.chamferCorner', 'part:part distance:mm attached?:object', (tx, a, look) => {
      const att = parseAttached(a.attached, look);
      return typeof att === 'object' && 'refused' in att ? att : look.edit.chamferCorner(tx, a.part, a.distance, look, att);
    }, line),
    model('edit.round', 'els:elements radius?:mm arc?:deg attached?:object', (tx, a, look) => {
      if (a.radius === undefined && a.arc === undefined) return no('bad-argument', 'Give a radius, an arc in degrees, or both.');
      for (const id of idsOf(a.els)) { const r = look.edit.round!(tx, id, { ...(a.radius !== undefined && { radius: a.radius }), ...(a.arc !== undefined && { arc: a.arc }) }, a.attached === undefined ? true : a.attached); if (r) return r; }
    }),
    model('edit.curveEdge', 'part:part through?:point radius?:mm side?:side rise?:mm turn?:deg attached?:object', (tx, a, look) => {
      const att = parseAttached(a.attached, look);
      if (typeof att === 'object' && 'refused' in att) return att;
      const t = turnOf(a, look);
      return typeof t === 'number' ? look.edit.curveEdge(tx, a.part, t, att) : t;
    }, line),
    model('edit.heightChange', 'part:part change:object', (tx, a, look) => look.edit.heightChange(tx, a.part, a.change as EdgeChange | null), line),
    // turns: how far each side of the shape bends, 0 = straight.
    ...(['add', 'cut'] as const).map(how => model(`edit.${how}Area`, 'els:elements path:points turns?:object', (tx, a, look) => changeArea(tx, idsOf(a.els), a.path, a.turns ?? undefined, how, look), ['area'])),
    model('edit.apply', 'els:elements from?:text settings?:settings parts?:object', (tx, a, look) => {
      const el = a.from && look.store.element(a.from), fav = a.from && !el ? find<FavoriteRecord>(look, 'favorite', a.from) : null;
      if (fav && failed(fav)) return no('not-found', `There is no element or favorite ${JSON.stringify(a.from)}.`);
      const raw: Args | null = el || fav || a.settings, kind: string | undefined = el ? el.k : fav ? fav.for : a.settings?.kind;
      if (!raw) return no('bad-argument', 'Say what to apply: from an element or favorite, or settings.');
      const src = { kind, set: raw.set, type: raw.type, layer: raw.layer };
      const ids = idsOf(a.els);
      const useParts = Array.isArray(a.parts) ? (a.parts as TransferPart[]) : null;
      if (!useParts && kind) {
        for (const id of ids) {
          const to = tx.element(id)!;
          if (kind !== to.k) return no('not-for-this-element', `These settings are for a ${kind}, and ${nameOf(to)} is a ${to.k}.`);
        }
      }
      const plan = transferPlan(look, ids, src, useParts ?? ALL_TRANSFER_PARTS);
      if (!plan.applied) return no(plan.locked ? 'locked' : 'not-for-this-element', plan.message);
      for (const st of plan.steps) {
        if (st.skip) continue;
        const r = change(tx, look, st.id, { ...(st.set && { set: st.set }), ...(st.type !== undefined && { type: st.type }), ...(st.layer ? { layer: st.layer } : {}) });
        if (r) return r;
        if (st.layer === null) tx.patch(st.id, { layer: null } as object);
      }
    }),
    model('edit.delete', 'els:elements', (tx, a) => { for (const id of idsOf(a.els)) tx.remove(id); }),
    model('edit.unlink', 'els:elements link?:text', (tx, a) => {
      const key = a.link as string | undefined;
      for (const id of idsOf(a.els)) {
        const el = tx.element(id);
        if (!el?.links) continue;
        const next = key ? Object.fromEntries(Object.entries(el.links).filter(([k]) => k !== key && !k.startsWith(`${key}.`))) : {};
        if (Object.keys(next).length !== Object.keys(el.links).length) {
          tx.patch(id, { links: (Object.keys(next).length ? next : null) as Record<string, PartRef> });
        }
      }
    }),
    model('story.edit', `do:choice=addAbove|addBelow|edit|rename|delete story?:story name?:text type?:choice=${STORY_TYPES.join('|')} height?:mm level?:mm cut?:mm trace?:text combo?:text force?:yes-no`, storyEdit),
    model('edit.moveToStory', 'els:elements story:story', (tx, a, look) => {
      const ids = collectWithHoles(look, idsOf(a.els));
      if (!Array.isArray(ids)) return ids;
      for (const id of ids) tx.patch(id, { story: a.story });
    }),
    model('edit.copyToStories', 'els:elements stories:object', (tx, a, look) => {
      const raw = Array.isArray(a.stories) ? a.stories : [a.stories], targets: Id[] = [];
      for (const item of raw) {
        const s = find<StoryRecord>(look, 'story', item);
        if (failed(s)) return s;
        if (!targets.includes(s.id)) targets.push(s.id);
      }
      if (!targets.length) return no('bad-argument', 'Choose at least one story to copy to.');
      const ids = collectWithHoles(look, idsOf(a.els));
      if (!Array.isArray(ids)) return ids;
      const els = ids.map(id => tx.element(id)!);
      for (const storyId of targets) cloneInto(tx, look, els, storyId);
    }),
    model('group.make', 'els:elements', (tx, a, look) => make(tx, look.store, idsOf(a.els))),
    model('group.release', 'els:elements', (tx, a, look) => release(tx, look.store, idsOf(a.els))),
    model('edit.paste', 'items:object at:point story:story', (tx, a, look) => {
      const items = Array.isArray(a.items) ? a.items as ElementRecord[] : null;
      if (!items?.length) return no('bad-argument', 'Nothing copied to paste.');
      const pts = items.flatMap(e => e.shape.base === 'path' ? e.shape.pts : e.shape.base === 'area' ? e.shape.outline.pts : e.shape.base === 'point' ? [e.shape.at] : []);
      if (!pts.length) return no('bad-argument', 'Copy an element before pasting.');
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      return cloneInto(tx, look, items, a.story, [(a.at as Pt)[0] - (Math.min(...xs) + Math.max(...xs)) / 2, (a.at as Pt)[1] - (Math.min(...ys) + Math.max(...ys)) / 2]);
    }),

    // ── layers
    model('layer.set', 'layer:text hidden?:yes-no locked?:yes-no name?:text add?:yes-no', (tx, a, look) => {
      const names = all<LayerRecord>(look, 'layer').map(l => l.name), l = a.add ? { k: 'layer', id: '', name: a.layer } as LayerRecord : find<LayerRecord>(look, 'layer', a.layer);
      if (failed(l)) return l;
      const name = a.name || l.name;
      if ((a.add || name !== l.name) && names.includes(name)) return no('bad-argument', `There already is a layer ${name}. Choose another name.`);
      put(tx, { k: 'layer', id: l.id || tx.newId('l'), name, ...((a.hidden ?? l.hidden) && { hidden: true }), ...((a.locked ?? l.locked) && { locked: true }) });
    }),
    model('layer.combination', 'do:choice=apply|save|rename|delete name:text to?:text', (tx, a, look) => {
      const c = find<LayerComboRecord>(look, 'combo', a.name);
      if (a.do === 'save') return put(tx, { k: 'combo', id: failed(c) ? tx.newId('b') : c.id, name: failed(c) ? a.name : c.name, ...layersNow(look) });
      if (failed(c)) return c;
      if (a.do === 'apply') return applyCombo(tx, look, c);
      if (a.do === 'rename') {
        if (!a.to) return no('bad-argument', 'Give the new name in "to".');
        if (all<LayerComboRecord>(look, 'combo').some(x => x.id !== c.id && x.name === a.to)) return no('bad-argument', `There already is a combination ${a.to}. Choose another name.`);
        return put(tx, { ...c, name: a.to });
      }
      const used = all<ViewRecord>(look, 'view').filter(v => v.combo === c.id);
      if (used.length) return no('in-use', `${c.name} is used by the view ${used.map(v => v.name).join(', ')}. Give that view another combination first.`);
      tx.remove(c.id);
    }),

    // ── library
    model('library.material', 'do:choice=add|edit|delete item:text values?:settings replaceBy?:material', (tx, a, look) => {
      const m = a.do === 'add' ? { k: 'material', id: tx.newId('m'), name: a.item, priority: 500, hatch: 'none', colour: '#cccccc' } as MaterialRecord : find<MaterialRecord>(look, 'material', a.item);
      if (failed(m)) return m;
      if (a.do === 'delete') {
        const used = all<CompositeRecord>(look, 'composite').filter(c => c.skins.some(s => s.mat === m.id));
        // Elements, defaults and favorites can name a material directly, such as a column.
        const direct = [...look.store.project.records.values()].filter(r => 'set' in r && r.set && Object.values(r.set).includes(m.id)) as { readonly set: Settings }[];
        if ((used.length || direct.length) && (!a.replaceBy || a.replaceBy === m.id)) return no('in-use', `${m.name} is used in ${[...used.map(c => c.name), ...(direct.length ? [`${direct.length} element${direct.length === 1 ? '' : 's'} or defaults`] : [])].join(', ')}. Name another material in "replaceBy".`);
        for (const c of used) put(tx, { ...c, skins: c.skins.map(s => s.mat === m.id ? { ...s, mat: a.replaceBy } : s) });
        for (const r of direct) put(tx, { ...r, set: Object.fromEntries(Object.entries(r.set).map(([k, v]) => [k, v === m.id ? a.replaceBy : v])) } as unknown as AnyRecord);
        // A body read from a file names its materials inside. Without another one it keeps its place and shows plain.
        if (a.replaceBy) for (const r of all<DataRecord>(look, 'data')) { const bodies = r.set.bodies as readonly { readonly mat: Id }[] | undefined; if (bodies?.some(b => b.mat === m.id)) put(tx, { ...r, set: { ...r.set, bodies: bodies.map(b => b.mat === m.id ? { ...b, mat: a.replaceBy } : b) as unknown as Json } }); }
        return tx.remove(m.id);
      }
      const { pictureData, ...values } = (a.values ?? {}) as Args, merged: Record<string, unknown> = { ...m, ...values, k: 'material', id: m.id };
      for (const k of ['surface', 'surfaceSize', 'surfaceDir', 'picture', 'credit']) if (merged[k] === null || merged[k] === undefined) delete merged[k];
      const v = merged as unknown as MaterialRecord;
      if (Number.isFinite(v.priority) && (v.priority < 1 || v.priority > 999)) return no('out-of-range', `The priority is from 1 to 999: where two materials meet, the higher one keeps the place. ${v.priority} is outside that.`);
      if (!v.name || !Number.isFinite(v.priority) || !/^#[0-9a-f]{6}$/i.test(v.colour)) return no('bad-argument', 'A material needs a name, a priority as a number and a colour like #c98a6b.');
      put(tx, v);
      // The picture itself goes along once, however many materials show it.
      if (pictureData && v.picture && !all<DataRecord>(look, 'data').some(r => r.for === 'picture' && r.name === v.picture!.hash)) put(tx, { k: 'data', id: tx.newId('x'), for: 'picture', name: v.picture.hash, set: { data: pictureData } });
    }),
    // A body read from a file, for the element in "for". Its parts get a material each, unless one with that name and colour is there.
    model('library.model', 'do:choice=add|edit|delete item:text for?:text values?:settings', (tx, a, look) => {
      const r = a.do === 'add' ? { k: 'data', id: tx.newId('x'), for: a.for ?? '', name: a.item, set: {} } as DataRecord : find<DataRecord>(look, 'data', a.item);
      if (failed(r)) return r;
      if (a.do === 'delete') {
        const n = [...look.store.project.records.values()].filter(e => 'set' in e && e.set && Object.values(e.set).includes(r.id)).length;
        return n ? no('in-use', `${r.name} stands in the project ${n === 1 ? 'once' : `${n} times`}, or is what new ones start with. Delete or change those first.`) : tx.remove(r.id);
      }
      const { name = r.name, parts = [], bodies, ...rest } = (a.values ?? {}) as Args, known = all<MaterialRecord>(look, 'material');
      if (a.do === 'add' && !(Array.isArray(bodies) && Array.isArray(rest.size) && rest.size.length === 3)) return no('bad-argument', 'A body needs a size (across, deep, high) and bodies.');
      const mats = (parts as { name: string; colour: string; glass?: boolean }[]).map((p): Id => {
        if (p.glass) return 'm-kaca';
        const title = `${name}: ${p.name}`, old = known.find(m => m.name === title && m.colour === p.colour);
        if (old) return old.id;
        const m = { k: 'material', id: tx.newId('m'), name: freeName(title, known.map(x => x.name)), priority: 500, hatch: 'none', colour: p.colour } as MaterialRecord;
        known.push(m);
        put(tx, m);
        return m.id;
      });
      put(tx, { ...r, name, set: { ...r.set, ...rest, ...(bodies && { bodies: (bodies as { part: number }[]).map(({ part, ...b }) => ({ ...b, mat: mats[part] ?? 'm-kayu' })) as unknown as Json }) } });
    }),
    // A hatch of my own. material: gets it at once, in the same step. slot: 'hatch' (default) or 'surface'.
    model('library.hatch', 'do:choice=add|edit|delete item:text values?:settings material?:material slot?:choice=hatch|surface', (tx, a, look) => {
      const h = a.do === 'add' ? { k: 'hatch', id: tx.newId('h-'), name: a.item, size: 'paper', lines: [] } as HatchRecord : find<HatchRecord>(look, 'hatch', a.item);
      if (failed(h)) return h;
      if (a.do === 'delete') {
        const used = all<MaterialRecord>(look, 'material').filter(m => m.hatch === h.id || m.surface === h.id);
        return used.length ? no('in-use', `${used.map(m => m.name).join(', ')} still use${used.length === 1 ? 's' : ''} this hatch. Choose another one there first.`) : tx.remove(h.id);
      }
      const v = { ...h, ...a.values, k: 'hatch', id: h.id } as HatchRecord;
      if (!v.name || !['real', 'paper'].includes(v.size) || !v.lines?.length || v.lines.some(l => !(l.spacing > 0) || !Number.isFinite(l.angle) || !isPt(l.from))) return no('bad-argument', 'A hatch needs a name, size "real" or "paper", and lines with angle, from and a spacing above 0.');
      put(tx, v);
      const m = a.material && look.store.get(a.material) as MaterialRecord | undefined;
      if (m) put(tx, { ...m, [a.slot === 'surface' ? 'surface' : 'hatch']: h.id } as MaterialRecord);
    }),
    model('library.composite', 'do:choice=add|edit|delete item:text values?:settings replaceBy?:composite', (tx, a, look) => {
      const c = a.do === 'add' ? { k: 'composite', id: tx.newId('c'), name: a.item, for: [], skins: [] } as CompositeRecord : find<CompositeRecord>(look, 'composite', a.item);
      if (failed(c)) return c;
      if (a.do === 'delete') {
        const used = [...look.store.project.records.values()].filter(r => 'type' in r && r.type === c.id), els = used.filter(r => 'shape' in r).length;
        if (used.length && (!a.replaceBy || a.replaceBy === c.id)) return no('in-use', `${c.name} is used by ${els} element${els === 1 ? '' : 's'}${used.length > els ? ' and as a default or favorite' : ''}. Name another composite in "replaceBy".`);
        for (const r of used) put(tx, { ...r, type: a.replaceBy } as AnyRecord);
        return tx.remove(c.id);
      }
      const v = { ...c, ...a.values, k: 'composite', id: c.id } as CompositeRecord;
      if (!v.name || !v.for?.length || !v.skins?.length) return no('bad-argument', 'A composite needs a name, a list of the kinds it is for, and at least one skin.');
      for (const s of v.skins) {
        if (look.store.get(s.mat)?.k !== 'material') return no('not-found', `There is no material ${JSON.stringify(s.mat)}.`);
        if (!(s.t >= 1) || !['core', 'finish', 'other'].includes(s.role)) return no('out-of-range', 'Every skin is at least 1 mm thick and is core, finish or other.');
      }
      put(tx, v);
    }),
    model('library.favorite', 'do:choice=save|rename|delete name:text from?:element to?:text', (tx, a, look) => {
      const f = find<FavoriteRecord>(look, 'favorite', a.name);
      if (a.do === 'save') {
        const el = a.from && look.store.element(a.from.el);
        if (!el) return no('bad-argument', 'Name the element to take the settings from.');
        const joint = look.modules.get(el.k)?.settings.filter(pointsAway).map(d => d.key) ?? [], set = Object.fromEntries(Object.entries(el.set ?? {}).filter(([k]) => !joint.includes(k)));
        return put(tx, { k: 'favorite', id: failed(f) ? tx.newId('f') : f.id, name: a.name, for: el.k, ...(el.type && { type: el.type }), ...(el.layer && { layer: el.layer }), set });
      }
      if (failed(f)) return f;
      if (a.do === 'delete') return tx.remove(f.id);
      return a.to ? put(tx, { ...f, name: a.to }) : no('bad-argument', 'Give the new name in "to".');
    }),

    // ── guide lines and saved views
    model('view.guide', 'add?:object remove?:object', (tx, a, look) => {
      if (a.add) return isPt(a.add.at) && Number.isFinite(a.add.angle) ? put(tx, { k: 'guide', id: tx.newId('g'), at: a.add.at, angle: a.add.angle }) : no('bad-argument', 'add is {at: [x, y], angle}.');
      const list = all(look, 'guide').map(g => g.id), ids: Id[] = a.remove === 'all' ? list : [a.remove ?? []].flat();
      if (!a.remove || ids.some(id => !list.includes(id))) return no('not-found', 'Give add, or remove with guide line ids or "all".');
      ids.forEach(id => tx.remove(id));
    }),
    model('view.save', 'name:text state:settings folder?:text', (tx, a, look) => {
      const list = all<ViewRecord>(look, 'view'), name = freeName(a.name, list.map(v => v.name)), v = viewFrom(tx, look, a.state, name);
      return failed(v) ? v : put(tx, { k: 'view', id: tx.newId('v'), name, order: nextOrder(list), ...(a.folder && { folder: a.folder }), ...v } as ViewRecord);
    }),
    model('view.update', 'view:text state:settings', onView((tx, r, a, look) => {
      const v = viewFrom(tx, look, a.state, r.name, r), { orbit: _, crop: __, centreZ: ___, ...old } = r;
      return failed(v) ? v : put(tx, { ...old, ...v } as ViewRecord);
    })),
    model('view.rename', 'view:text name?:text folder?:text', onView((tx, r, a, look) => {
      if (a.name && all<ViewRecord>(look, 'view').some(v => v.id !== r.id && v.name === a.name)) return no('bad-argument', `There already is a view ${a.name}. Choose another name.`);
      const { folder, ...rest } = r, f = a.folder ?? folder;
      put(tx, { ...rest, name: a.name || r.name, ...(f && { folder: f }) });
    })),
    model('view.order', 'view:text order:number', onView((tx, r, a, look) => reorder(tx, all<ViewRecord>(look, 'view'), r, a.order))),
    model('view.duplicate', 'view:text name?:text', onView((tx, r, a, look) => {
      const list = all<ViewRecord>(look, 'view').sort(byOrder), copy = { ...r, id: tx.newId('v'), name: freeName(a.name ?? r.name, list.map(v => v.name)) };
      reorder(tx, list, copy, list.indexOf(r) + 1);
    })),
    model('view.delete', 'view:text', onView((tx, r, _, look) => {
      const on = all<SheetRecord>(look, 'sheet').filter(s => s.placed.some(p => p.view === r.id));
      return on.length ? no('in-use', `${r.name} is placed on sheet ${on.map(s => s.number).join(', ')}. Remove it there first.`) : tx.remove(r.id);
    })),

    // ── sheets
    model('sheet.new', 'name?:text number?:text paper?:choice=A4|A3|A2|A1|A0 portrait?:yes-no master?:text', (tx, a, look) => {
      const list = all<SheetRecord>(look, 'sheet').sort(byOrder), last = list.at(-1);
      if (a.number && list.some(s => s.number === a.number)) return no('bad-argument', `There already is a sheet ${a.number}. Choose another number.`);
      const std = !a.master && !last ? look.store.get('mr-std') as MasterRecord | undefined : undefined;
      const mId: Id | undefined = a.master ?? last?.master ?? (std?.k === 'master' ? std.id : undefined);
      const m = mId && mId !== BUILTIN_ID ? look.store.get(mId) as MasterRecord | undefined : undefined;
      const paper = a.paper ?? (m?.paper && m.paper !== 'custom' ? m.paper : last?.paper ?? 'A3');
      const portrait = a.portrait ?? (m ? m.portrait : last?.portrait);
      put(tx, { k: 'sheet', id: tx.newId('p'), number: a.number || nextMasterNumber(list, m ?? null), name: a.name || 'Plan', order: nextOrder(list), paper, ...(portrait && { portrait: true }), ...(mId && mId !== BUILTIN_ID && { master: mId }), placed: [] });
    }),
    model('sheet.rename', 'sheet:text name?:text number?:text paper?:choice=A4|A3|A2|A1|A0 portrait?:yes-no', onSheet((tx, s, a, look) => {
      if (a.number && all<SheetRecord>(look, 'sheet').some(x => x.id !== s.id && x.number === a.number)) return no('bad-argument', `There already is a sheet ${a.number}. Choose another number.`);
      const { portrait, ...rest } = s;
      put(tx, { ...rest, name: a.name || s.name, number: a.number || s.number, paper: a.paper ?? s.paper, ...((a.portrait ?? portrait) && { portrait: true }) });
    })),
    model('sheet.order', 'sheet:text order:number', onSheet((tx, s, a, look) => reorder(tx, all<SheetRecord>(look, 'sheet'), s, a.order))),
    model('sheet.duplicate', 'sheet:text name?:text', onSheet((tx, s, a, look) => {
      const list = all<SheetRecord>(look, 'sheet').sort(byOrder);
      reorder(tx, list, { ...s, id: tx.newId('p'), number: nextNumber(list), name: a.name ?? s.name }, list.indexOf(s) + 1);
    })),
    model('sheet.delete', 'sheet:text', onSheet((tx, s, _, look) => {
      tx.remove(s.id);
      for (const p of all<PublisherRecord>(look, 'publisher')) if (p.sheets !== 'all' && p.sheets.includes(s.id)) put(tx, { ...p, sheets: p.sheets.filter(x => x !== s.id) });
    })),
    // at: lower left corner of the frame, mm on paper. Left out = in the middle of the sheet.
    model('sheet.place', 'sheet:text view?:text study?:text at?:point size?:object scale?:number centre?:point centreZ?:number auto?:yes-no', onSheet((tx, s, a, look) => {
      const [W, H] = paperSize(s);
      if (a.study) {
        const fit = (n: number, max: number) => Math.min(max - 20, Math.max(40, Math.ceil(n)));
        const size = a.size ? pair(a.size) : [fit(160, W), fit(120, H)] as const;
        if (failed(size)) return size;
        const placed: PlacedView = { key: tx.newId('k'), view: `study:${a.study}`, study: String(a.study), at: a.at ?? [(W - size[0]) / 2, (H - size[1]) / 2], size, ...(a.auto && { auto: true as const }) };
        put(tx, { ...s, placed: [...s.placed, placed] });
        return;
      }
      if (!a.view) return no('bad-argument', 'Give a view or a schedule to place.');
      const v = find<ViewRecord>(look, 'view', a.view);
      if (failed(v)) return v;
      if (a.scale != null && !(a.scale > 0)) return no('out-of-range', 'The scale must be above 0: 50 means 1:50.');
      const b = v.view === 'plan' ? v.crop ?? modelBox(look, v.story) : null, k = a.scale ?? v.scale, edge = v.crop ? 0 : 20;
      const fit = (n: number, max: number) => Math.min(max - 20, Math.max(40, Math.ceil(n)));
      const size = a.size ? pair(a.size) : [fit(b ? (b[2] - b[0]) / k + edge : W * 0.6, W), fit(b ? (b[3] - b[1]) / k + edge : H * 0.6, H)] as const;
      if (failed(size)) return size;
      const cz = typeof a.centreZ === 'number' && Number.isFinite(a.centreZ) ? a.centreZ : undefined;
      const placed: PlacedView = { key: tx.newId('k'), view: v.id, at: a.at ?? [(W - size[0]) / 2, (H - size[1]) / 2], size, ...(a.scale && a.scale !== v.scale && { scale: a.scale }),
        // Kept from the start, so the picture in the frame doesn't slide when something is drawn elsewhere.
        centre: a.centre ?? (b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : v.centre), ...(cz !== undefined && { centreZ: cz }), ...(a.auto && { auto: true as const }) };
      put(tx, { ...s, placed: [...s.placed, placed] });
    })),
    model('schedule.config', 'id:text hidden?:object sortKey?:text sortDir?:choice=asc|desc', (tx, a, look) => {
      const recId = `sch-${a.id}`, old = look.store.get(recId) as DataRecord | undefined;
      const next = { ...(old?.set ?? {}) } as Record<string, Json>;
      if (a.hidden !== undefined) next.hidden = a.hidden as Json;
      if (a.sortKey !== undefined) next.sortKey = a.sortKey;
      if (a.sortDir !== undefined) next.sortDir = a.sortDir;
      tx.put({ k: 'data', id: recId, for: 'schedule', name: String(a.id), set: next } as DataRecord);
    }),
    model('sheet.unplace', 'sheet:text key:text', onSheet((tx, s, a) => { const p = placedIn(s, a.key); return failed(p) ? p : put(tx, { ...s, placed: s.placed.filter(x => x !== p) }); })),
    model('sheet.setPlaced', 'sheet:text key:text view?:text at?:point size?:object scale?:number centre?:point centreZ?:number caption?:text auto?:yes-no', onSheet((tx, s, a, look) => {
      const p = placedIn(s, a.key), v = a.view ? find<ViewRecord>(look, 'view', a.view) : null, size = a.size ? pair(a.size) : null;
      if (failed(p)) return p;
      if (v && failed(v)) return v;
      if (size && failed(size)) return size;
      if (a.scale != null && !(a.scale > 0)) return no('out-of-range', 'The scale must be above 0: 50 means 1:50.');
      const { sheet: _, key: __, auto, ...to } = a, next: Args = { ...p, ...to, ...(v && { view: v.id }) };
      // Moving or resizing a frame by hand pins it so later auto-layout leaves it where I put it.
      if (auto === true) next.auto = true;
      else if (auto === false || a.at !== undefined || a.size !== undefined) delete next.auto;
      // null goes back to the view's own. An empty caption stays: it means none.
      for (const k of ['scale', 'centre', 'centreZ', 'caption']) if (next[k] === null) delete next[k];
      put(tx, { ...s, placed: s.placed.map(x => x === p ? next as PlacedView : x) });
    })),
    model('sheet.bringToFront', 'sheet:text key:text', onSheet((tx, s, a) => {
      const p = placedIn(s, a.key);
      if (failed(p)) return p;
      put(tx, { ...s, placed: [...s.placed.filter(x => x !== p), p] });
    })),
    model('sheet.title', 'sheet:text values:settings', onSheet((tx, s, a) => {
      const { title, ...rest } = s, next = Object.fromEntries(Object.entries({ ...title, ...a.values }).filter(([, v]) => v !== null && v !== '')) as Settings;
      put(tx, { ...rest, ...(Object.keys(next).length && { title: next }) });
    })),
    // The title block words shared by all sheets, such as client and drawnBy.
    model('sheet.project', 'values:settings', (tx, a, look) => {
      const old = all<DataRecord>(look, 'data').find(r => r.for === 'sheet');
      const set = Object.fromEntries(Object.entries({ ...old?.set, ...a.values }).filter(([, v]) => v !== null && v !== '')) as Settings;
      put(tx, { k: 'data', id: old?.id ?? tx.newId('x'), for: 'sheet', set });
    }),
    model('publisher.save', 'name:text publisher?:text sheets?:object files?:choice=one|each fileName?:text colour?:choice=style|grey', (tx, a, look) => {
      const old = find<PublisherRecord>(look, 'publisher', a.publisher ?? a.name);
      if (a.publisher && failed(old)) return old;
      const was = failed(old) ? null : old, sheets = a.sheets ?? was?.sheets ?? 'all';
      if (sheets !== 'all' && !(Array.isArray(sheets) && sheets.every(id => look.store.get(id)?.k === 'sheet'))) return no('not-found', 'sheets is "all" or a list of sheet ids.');
      put(tx, { k: 'publisher', id: was?.id ?? tx.newId('u'), name: a.name, sheets, files: a.files ?? was?.files ?? 'one', fileName: a.fileName ?? was?.fileName ?? '{project} {date}', colour: a.colour ?? was?.colour ?? 'style' });
    }),
    model('publisher.delete', 'publisher:text', (tx, a, look) => { const p = find<PublisherRecord>(look, 'publisher', a.publisher); return failed(p) ? p : tx.remove(p.id); }),

    // ── what this window shows
    camera('plan'), camera('3d'), camera('iso'),
    inWindow('session', 'view.open', 'view:text', (a, app) => {
      const v = find<ViewRecord>(base, 'view', a.view);
      if (failed(v)) return v;
      if (v.section && !base.store.element(v.section)) return no('not-found', `The section or elevation that ${v.name} shows was deleted. Undo that, or delete this view.`);
      app.setStage({ at: 'model' });
      app.setView({ name: v.view, story: v.story, section: v.section, scale: v.scale, centre: v.centre, centreZ: v.centreZ, mmPerPixel: v.mmPerPixel, ...(v.orbit && { [v.view === '3d' ? 'turn3d' : 'turnIso']: v.orbit }), ...(v.stories3d && { stories3d: v.stories3d }), ...(v.orbit && { cut3d: v.cut3d, fade: v.fade }), ...(v.showAbove !== undefined && { showAbove: v.showAbove }) });
      setStyle(v.style);
      const r = base.store.get(v.combo) ? run([{ cmd: 'layer.combination', args: { do: 'apply', name: v.combo } }], { by: 'user', title: `Layers of ${v.name}` }) : null;
      return r && !r.ok ? r : undefined;
    }),
    inWindow('session', 'view.story', 'story?:story trace?:text traceOn?:yes-no showAbove?:yes-no stories3d?:choice=all|up-to', (a, app) => {
      let traceStory: Id | 'below' | 'above' | 'off' | undefined;
      if (a.trace !== undefined) {
        if (a.trace === 'below' || a.trace === 'above' || a.trace === 'off') traceStory = a.trace;
        else { const s = find<StoryRecord>(base, 'story', a.trace); if (failed(s)) return s; traceStory = s.id; }
      }
      app.setView({
        ...(a.story && { story: a.story }),
        ...(traceStory !== undefined && { traceStory }),
        ...(a.traceOn !== undefined && { traceOn: a.traceOn }),
        ...(a.showAbove !== undefined && { showAbove: a.showAbove }),
        ...(a.stories3d && { stories3d: a.stories3d }),
      });
    }),
    inWindow('session', 'view.grid', 'on?:yes-no', (a, app) => {
      const v = app.view.value, def = v.name === 'plan' || v.name === 'section';
      app.setView({ showGrid: a.on !== undefined ? !!a.on : !(v.showGrid ?? def) });
    }),
    inWindow('session', 'view.style', 'style:text', a => setStyle(a.style)),
    // to: 'all', 'selection', elements, or a box [left, bottom, right, top].
    inWindow('session', 'view.zoom', 'to?:object factor?:number at?:point', (a, app) => {
      const v = app.view.value;
      if (a.factor > 0) {
        const at: Pt = a.at ?? v.centre;
        return app.setView({ mmPerPixel: v.mmPerPixel / a.factor, centre: [at[0] + (v.centre[0] - at[0]) / a.factor, at[1] + (v.centre[1] - at[1]) / a.factor] });
      }
      const isBox = Array.isArray(a.to) && a.to.length === 4 && a.to.every(Number.isFinite), refs = isBox || !a.to || a.to === 'all' || a.to === 'selection' ? null : where.elements(a.to, base);
      if (refs && !refs.ok) return no('not-found', refs.say);
      const ids = a.to === 'selection' ? app.selection.value : refs?.ok ? idsOf(refs.value) : undefined, b: Box | null = isBox ? a.to : modelBox(base, v.story, ids);
      if (!b) return no('not-found', ids ? 'Nothing is selected. Select something, or fit everything.' : 'The drawing is empty, so there is nothing to fit.');
      const w = Math.max((globalThis.innerWidth || 1200) - 160, 100), h = Math.max((globalThis.innerHeight || 800) - 160, 100);
      app.setView({ centre: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], mmPerPixel: Math.max(0.7, (b[2] - b[0]) / w, (b[3] - b[1]) / h) });
    }),
    inWindow('session', 'view.snap', 'on:yes-no', (a, app) => app.setSnap(a.on)),
    inWindow('session', 'group.suspend', 'on:yes-no', (a, app) => app.suspendGroups(a.on)),
    inWindow('session', 'sheet.open', 'sheet:text', (a, app) => { const s = find<SheetRecord>(base, 'sheet', a.sheet); return failed(s) ? s : app.setStage({ at: 'sheet', sheet: s.id }); }),
    inWindow('session', 'master.open', 'master:text', (a, app) => app.setStage({ at: 'master', master: a.master })),
    inWindow('session', 'edit.undo', '', () => base.store.undo() ? undefined : no('nothing-to-undo', 'There is nothing to undo.')),
    inWindow('session', 'edit.redo', '', () => base.store.redo() ? undefined : no('nothing-to-undo', 'There is nothing to redo.')),
    inWindow('session', 'edit.pickUp', 'el:element', (a, app) => {
      const el = base.store.element(a.el.el)!;
      app.setPicked(cleanPicked(base.store, base.modules, el));
    }),
    inWindow('session', 'select.pick', 'els:elements how?:choice=replace|add|toggle', (a, app) => app.select(idsOf(a.els), a.how ?? 'replace')),
    inWindow('session', 'select.box', 'box:object touch:yes-no kind?:text how?:choice=replace|add|toggle', (a, app) => {
      const b = a.box;
      if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return no('bad-argument', 'box is [left, bottom, right, top] in mm.');
      const ids = hit.box([Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])], a.touch, { ...base, story: app.view.value.story });
      app.select(ids.filter(id => !a.kind || base.store.element(id)?.k === a.kind), a.how ?? 'replace');
    }),
    inWindow('session', 'select.find', 'where:object how?:choice=replace|add|toggle', (a, app) => { const r = where.elements(a.where, base); return r.ok ? app.select(idsOf(r.value), a.how ?? 'replace') : no(r.why, r.say); }),
    inWindow('session', 'select.clear', '', (_, app) => app.select([], 'replace')),
    inWindow('settings', 'settings.set', 'key:text value:object', (a, app) => app.settings.set(a.key as SettingKey, a.value as never)),
    inWindow('file', 'file.restore', 'keep:choice=mine|theirs', (a, app) => app.files.choose(a.keep), 'no'),
  ];
}

/** Distance to the left of the closest of these pieces. */
export const nearestT = (pieces: readonly ReturnType<typeof piecesOf>[number][], p: Pt): number =>
  pieces.map(q => { const [s, t] = band.st(q, p); return { t, far: Math.hypot(t, Math.max(0, -s, s - band.length(q))) }; }).reduce((x, y) => y.far < x.far ? y : x).t;
