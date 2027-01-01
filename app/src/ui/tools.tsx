import { batch, computed, signal } from '@preact/signals';
import type { Grip, Id, Kind, Pt, Shape, ToolInput, ToolSpec, TransferPart } from '../contracts';
import { ALL_TRANSFER_PARTS, cleanPicked, transferPlan } from '../core/command/list';
import { nextWay } from '../core/tool/runner';
import { activeTransfer, altMode, app, call, gear, has, human, inSection, lastTransferMode, menu, modelView, nextAct, onMaster, onSheet, openSection, openView, palette, returnToPlan, run, say, selected, session, stories, toolId, transferHover, transferMode, transferParts, viewName, views } from './state';

/** Name, key and icon. The arrays below are the fixed order of the dock: one array is one button, null is a divider. */
const KNOWN: Record<string, readonly [name: string, key?: string, icon?: string]> = {
  grid: ['Grid', 'G'], wall: ['Wall', 'W'], curtainwall: ['Curtain wall', 'U', 'curtain'], door: ['Door', 'D'], window: ['Window', 'N'], cornerwindow: ['Corner window'],
  opening: ['Opening', 'O'], column: ['Column', 'C'], footing: ['Pad foundation'], stripfooting: ['Strip foundation'], beam: ['Beam', 'B'], slab: ['Slab', 'S'], roof: ['Roof', 'R'], shell: ['Shell'], stair: ['Stair', 'T'],
  railing: ['Railing', 'H'], gate: ['Gate'], zone: ['Zone', 'Z'], object: ['Object', 'I'], plant: ['Plant'], vine: ['Climbing plant'], dimension: ['Dimension', 'J', 'dim'], level: ['Level mark', 'E'],
  text: ['Text', 'X'], label: ['Label', 'A'], line: ['Line', 'L'], fill: ['Fill', 'F'], cutout: ['Cut-out', '', 'cutout'], section: ['Section', 'K'], elevation: ['Elevation', 'Y'], elevation4: ['Four elevations', '', 'elevations4'],
  'edit.move': ['Move', 'Ctrl+D'], 'edit.rotate': ['Rotate', 'Ctrl+E'], 'edit.mirror': ['Mirror', 'Ctrl+M'], 'edit.multiply': ['Multiply', 'Ctrl+U'],
  'edit.stretch': ['Stretch', 'Ctrl+H'], 'edit.split': ['Split', 'Ctrl+K'], 'edit.trim': ['Trim / extend', 'Ctrl+J'], 'edit.offset': ['Offset', 'Ctrl+I'],
  'edit.addArea': ['Add an area', '', 'plusarea'], 'edit.cutArea': ['Take away an area', '', 'minusarea'],
  'edit.addCorner': ['Add a corner', '', 'corner'], 'edit.roundCorner': ['Round a corner', '', 'corner'], 'edit.chamferCorner': ['Chamfer a corner', '', 'corner'],
  'edit.removeCorner': ['Remove a corner', '', 'corner'], 'edit.curveEdge': ['Curve an edge', '', 'edge'], 'edit.heightChange': ['Slope or step an edge', '', 'slope'],
};
const NEW = 'new';
const DRAW = [['grid'], ['wall', 'curtainwall'], ['door'], ['window', 'cornerwindow', 'opening'], ['column', 'footing', 'stripfooting'], ['beam'], ['slab'], ['roof', 'shell'], ['stair'], ['railing', 'gate'], ['zone'], ['object'], ['plant', 'vine'], [NEW], null,
  ['dimension', 'level'], ['text', 'label', 'line', 'fill'], ['section', 'elevation', 'elevation4', 'cutout']];
const MODIFY = [['edit.move'], ['edit.rotate'], ['edit.mirror'], ['edit.multiply'], null, ['edit.stretch'], ['edit.split'], ['edit.trim'], ['edit.offset'], ['edit.addArea', 'edit.cutArea'], null,
  ['edit.addCorner', 'edit.roundCorner', 'edit.chamferCorner', 'edit.removeCorner'], ['edit.curveEdge', 'edit.heightChange'], [NEW]];

/** One tool in the dock. specs: the ways to draw it. */
export interface Item { readonly id: string; readonly name: string; readonly key: string; readonly icon: string; readonly specs: readonly ToolSpec[]; readonly draws: boolean; /** The element it makes, for a tool that draws. */ readonly kind: Kind }
export type Slot = readonly Item[] | null;

let slots: { draw: readonly Slot[]; modify: readonly Slot[] } | null = null;
/** The dock, made once from the modules and tools that exist. */
export function dockSlots() {
  if (slots) return slots;
  const own = new Set([...app.host.modules.values()].flatMap((m) => m.tools.map((t) => t.id)));
  // One element can have two buttons, such as a section and an elevation.
  const draw = new Map<string, ToolSpec[]>(), kinds = new Map<string, Kind>();
  for (const [k, m] of app.host.modules) for (const t of m.tools) {
    const own = t.id.split('.')[0]!, id = own in KNOWN ? own : k, l = draw.get(id);
    if (l) l.push(t); else { draw.set(id, [t]); kinds.set(id, k); }
  }
  const modify = new Map<string, ToolSpec[]>();
  for (const t of app.toolSpecs) if (!own.has(t.id) && t.command) modify.set(t.command, [...(modify.get(t.command) ?? []), t]);
  const lay = (order: readonly (readonly string[] | null)[], have: ReadonlyMap<string, readonly ToolSpec[]>, draws: boolean) => {
    const item = (id: string): Item[] => {
      const specs = have.get(id), k = KNOWN[id];
      return specs ? [{ id, specs, draws, kind: kinds.get(id) ?? id, name: k?.[0] ?? human(id.replace(/^.*\./, '')), key: k?.[1] ?? '', icon: k?.[2] ?? id.replace(/^.*\./, '') }] : [];
    };
    const placed = new Set(order.flatMap((o) => o ?? []));
    const out: Slot[] = order.flatMap((o): Slot[] => {
      if (!o) return [null];
      if (o[0] === NEW) return [...have.keys()].filter((id) => !placed.has(id)).map(item);
      const items = o.flatMap(item);
      return items.length ? [items] : [];
    });
    return out.filter((s, i) => s || (out[i - 1] && out.slice(i).some(Boolean)));
  };
  return slots = { draw: lay(DRAW, draw, true), modify: lay(MODIFY, modify, false) };
}
export const allItems = () => [...dockSlots().draw, ...dockSlots().modify].flatMap((s) => s ?? []);
export const itemOf = (tool: string | null) => (tool ? allItems().find((i) => i.specs.some((s) => s.id === tool)) : undefined);
export const nameOfKind = (kind: Kind) => app.host.modules.get(kind)?.name ?? KNOWN[kind]?.[0] ?? human(kind);
export const iconOfKind = (kind: Kind) => KNOWN[kind]?.[2] ?? kind;

/** The way of drawing used last per tool, the settings used last per element, and the tool shown last per group. */
const lastSpec = new Map<string, ToolSpec>();
const lastSet = new Map<Kind, ToolInput['settings']>();
export const lastShown = signal<{ readonly [group: string]: string }>({});
export const lastDrawTool = signal<Item | null>(null);

/** Changes the settings the next element will get, and remembers them. */
export function pickSettings(kind: Kind, s: ToolInput['settings']) {
  lastSet.set(kind, s);
  session.setPicked(s);
}
export const lastSettings = (kind: Kind) => lastSet.get(kind);

/** Which base shapes a tool can work on. Left out = all. */
function bases(item: Item): readonly Shape['base'][] | undefined {
  return app.commands.specs.get(item.id)?.on ?? item.specs[0]!.steps.find((s) => s.only?.base)?.only?.base;
}
const selectedBases = computed(() => [...new Set(selected.value.map((e) => e.shape.base))]);
const fits = (item: Item) => { const on = bases(item); return !on || selectedBases.value.every((b) => on.includes(b)); };
/** What can be drawn on top of a section or an elevation. */
const NOTES = ['dimension', 'text', 'line', 'fill'];
/** Can't be used in 3D, but a click says where it can. */
export const explains = (item: Item) => item.draws && NOTES.includes(item.id) && !onSheet.value && ['3d', 'iso'].includes(viewName.value);
export function usable(item: Item): boolean {
  if (onSheet.value) return false;
  if (onMaster.value) return item.draws ? ['line', 'fill', 'text'].includes(item.id) : fits(item);
  // What 3D doesn't show can't be drawn there either.
  const section = inSection.value;
  if (section) return item.draws ? NOTES.includes(item.id) : selected.value.every((e) => e.story === section) && fits(item);
  if (item.draws) { const m = app.host.modules.get(item.kind); return viewName.value === 'plan' || viewName.value === 'section' || !!m && (m.base === 'hole' || m.offers.includes('volume')); }
  return fits(item);
}

/** Shows a quiet one-click way back to the last floor plan when a drawing shortcut is pressed on a layout. */
export function promptOpenPlan() {
  const sid = modelView?.story ?? session.view.value.story;
  const plan = stories.value.find((s) => s.id === sid)?.name;
  say.value = 'Open a plan to draw.';
  nextAct.value = { label: plan ? `Open ${plan}` : 'Open plan', run: returnToPlan };
}

export function use(item: Item, spec: ToolSpec = lastSpec.get(item.id) ?? item.specs[0]!, preset?: Partial<ToolInput>, keep = false) {
  if (onSheet.value) { if (item.draws) promptOpenPlan(); return; }
  if (!usable(item)) {
    // Dimensions and texts lie on a drawing, not in space.
    if (explains(item)) {
      const v = views.value.find((x) => x.id === openView.value && x.view === 'iso');
      say.value = v ? `${item.name} goes on a drawing of this view.` : 'Save this as an isometric view and open it as a drawing to write on it.';
      nextAct.value = v ? { label: 'Open as drawing', run: () => { say.value = ''; nextAct.value = null; openSection(v.id); } } : null;
    }
    return;
  }
  if (spec.steps.length === 0) { stop(); run(call(spec.command, { story: session.view.value.story })); return; }
  // Another way to do what runs from a clicked spot, chosen in the panel, goes on from that spot.
  const from = palette.value;
  if (from && item.specs.some((s) => s.id === from.tool) && item.specs.includes(spec)) { lastSpec.set(item.id, spec); return takeUp(from.grip, spec, from.now, false); }
  if (!item.draws && !preset && !selected.value.length) return;
  if (!preset) lastSpec.set(item.id, spec);
  batch(() => {
    stop();
    gear.value = false; palette.value = null;
    const group = [...dockSlots().draw, ...dockSlots().modify].find((s) => s?.includes(item));
    if (group && group.length > 1) lastShown.value = { ...lastShown.value, [group[0]!.id]: item.id };
    if (item.draws) { lastDrawTool.value = item; session.select([], 'replace'); }
    session.setPicked(item.draws ? lastSet.get(item.kind) ?? { set: {} } : keep ? { set: { keep: true } } : null);
    app.tools.start(spec.id, preset);
  });
  focusWords();
}
/** Starts an action at a clicked spot of a selected element, or goes on from the same spot with another one. */
export function takeUp(grip: Grip, spec: ToolSpec, now: string, keep: boolean, from = grip, attached?: boolean) {
  batch(() => {
    stop();
    session.setPicked(keep ? { set: { keep: true } } : null);
    app.tools.start(spec, attached !== undefined ? { attached } : undefined, from);
    palette.value = { grip, now, tool: spec.id };
  });
}
/** The way that was used last. */
export const wayOf = (item: Item) => lastSpec.get(item.id) ?? item.specs[0]!;
/** A tool that places words takes them straight from the keyboard. */
export function focusWords() {
  if (itemOf(toolId.value)?.id === 'text') requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#panel input[aria-label=Text]')?.focus());
}
/** Leaves the running tool, however many clicks it has. */
export function stop() {
  for (let i = 0; i < 99 && app.tools.state.value.tool; i++) app.tools.key('Escape');
  transferMode.value = null;
  transferHover.value = null;
}
export function toggle(item: Item) {
  if (item.specs.some((s) => s.id === toolId.value) && !item.draws) stop();
  else use(item);
}

export function remove() {
  const ids = session.selection.value;
  if (ids.length && has('edit.delete')) { stop(); run(call('edit.delete', { els: ids })); }
}
/** Ctrl+R: what is being placed, or else the selection, a quarter turn around its reference point. */
export function turn(by: number) {
  if (toolId.value && app.tools.turn?.(by)) return;
  const ids = session.selection.value, els = ids.flatMap((id) => app.store.element(id) ?? []), section = inSection.value;
  if (!els.length || !has('edit.rotate') || (section && els.some((e) => e.story !== section))) return;
  const boxes = els.flatMap((e) => app.derive.of(e.id)?.placed.box ?? []), xs = boxes.flatMap((v, i) => (i % 2 ? [] : [v])), ys = boxes.flatMap((v, i) => (i % 2 ? [v] : []));
  const one = els.length === 1 && els[0]!.shape.base === 'point' ? (els[0]!.shape as { at: Pt }).at : null;
  run(call('edit.rotate', { els: [...ids], centre: [...(one ?? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2])], angle: by }));
}
/** G while drawing: the next way of the same tool that can take the points clicked so far. False when nothing is being drawn. */
export function nextMethod(): boolean {
  const item = itemOf(toolId.value);
  if (!item?.draws) return false;
  const at = item.specs.findIndex((s) => s.id === toolId.value);
  for (let i = 1; i < item.specs.length; i++) {
    const spec = item.specs[(at + i) % item.specs.length]!;
    let done: boolean | undefined = false;
    batch(() => { done = app.tools.swap?.(spec.id); });
    if (done) { lastSpec.set(item.id, spec); break; }
  }
  return true;
}
export function regroup(cmd: 'group.make' | 'group.release') {
  const els = session.selection.value;
  if (els.length) { stop(); run(call(cmd, { els })); }
}
export function pickUp(id: Id) {
  const el = app.store.element(id);
  if (!el) return;
  const cleaned = cleanPicked(app.store, app.host.modules, el);
  pickSettings(el.k, cleaned);
  say.value = '';
}
function lookForTransfer() {
  return { store: app.store, derive: app.derive, modules: app.host.modules } as unknown as Parameters<typeof transferPlan>[0];
}
export function targetsForTransfer(id: Id): readonly Id[] {
  const sel = session.selection.value;
  return sel.includes(id) ? sel : [id];
}
export function previewTransfer(id: Id | null) {
  transferHover.value = id;
  if (transferMode.value !== 'apply') return;
  const picked = session.picked.value;
  if (!id || !picked?.kind) {
    syringePreview.value = null;
    return;
  }
  const els = targetsForTransfer(id);
  const plan = transferPlan(lookForTransfer(), els, picked, transferParts.value);
  const go = plan.steps.filter((s) => !s.skip).map((s) => s.id);
  if (!go.length) { syringePreview.value = null; return; }
  const res = app.commands.preview([call('edit.apply', { els: go, settings: picked, parts: [...transferParts.value] })]);
  syringePreview.value = res.result.ok ? res.derive : null;
}
/** Live draft preview shown by canvas.ts and space.ts while Syringe hovers an element. */
export const syringePreview = signal<import('../contracts').DeriveApi | null>(null);
export function startTransfer(mode: 'pick' | 'apply') {
  if (onSheet.value) return;
  const hasPicked = !!session.picked.value?.kind;
  const next: 'pick' | 'apply' = mode === 'apply' && !hasPicked ? 'pick' : mode;
  batch(() => {
    stop();
    gear.value = false; palette.value = null; menu.value = null;
    lastTransferMode.value = mode;
    transferMode.value = next;
    syringePreview.value = null;
    say.value = '';
  });
}
export function toggleTransferPart(part: TransferPart) {
  const cur = transferParts.value;
  const next = cur.includes(part) ? cur.filter((p) => p !== part) : ALL_TRANSFER_PARTS.filter((p) => p === part || cur.includes(p));
  transferParts.value = next;
  if (transferHover.value) previewTransfer(transferHover.value);
}
export function drawWithPicked() {
  const kind = session.picked.value?.kind;
  if (!kind) return;
  const item = allItems().find((i) => i.draws && i.kind === kind);
  if (!item) return;
  transferMode.value = null;
  transferHover.value = null;
  syringePreview.value = null;
  altMode.value = null;
  use(item);
}
/** Puts the picked settings on one element (or all selected elements if it is selected) via edit.apply. */
export function applyTo(id: Id, forceEls?: readonly Id[]) {
  const picked = session.picked.value;
  if (!picked?.kind) { pickUp(id); return; }
  const els = forceEls ?? targetsForTransfer(id);
  const plan = transferPlan(lookForTransfer(), els, picked, transferParts.value);
  if (!plan.applied) { say.value = plan.message; return; }
  const go = plan.steps.filter((s) => !s.skip).map((s) => s.id);
  const r = run(call('edit.apply', { els: go, settings: picked, parts: [...transferParts.value] }));
  if (r?.ok && plan.message) say.value = plan.message;
  else if (r?.ok) say.value = '';
  syringePreview.value = null;
}
/** Label shown in the syringe chip: kind icon, type name, and per-part compatibility for the hovered target. */
export function transferChipInfo(hoverId: Id | null) {
  const picked = session.picked.value;
  if (!picked?.kind) return null;
  const kind = picked.kind;
  const typeRec = picked.type ? app.store.get(picked.type) as { name?: string } | undefined : undefined;
  const label = typeRec?.name ?? nameOfKind(kind);
  const icon = iconOfKind(kind);
  if (!hoverId) return { icon, label, compat: null as Readonly<Record<TransferPart, boolean>> | null, warn: '' };
  const plan = transferPlan(lookForTransfer(), targetsForTransfer(hoverId), picked, transferParts.value);
  return { icon, label, compat: plan.compat, warn: !plan.applied ? plan.message : '' };
}
export function isTransferActive() { return !!activeTransfer.value; }
/** Commands of a module that need nothing but the element, such as swapping its two sides. */
export const quickCommands = (kind: Kind) => (app.host.modules.get(kind)?.commands ?? [])
  .filter((c) => c.scope === 'model' && c.args.length === 1 && (c.args[0]!.name === 'els' || c.args[0]!.name === 'el'));
export const runQuick = (cmd: string, ids: readonly Id[]) => {
  const many = app.commands.specs.get(cmd)?.args.some((a) => a.name === 'els');
  run(...(many ? [call(cmd, { els: ids })] : ids.map((el) => call(cmd, { el }))));
};
/** Space: an opening takes its next position, as while placing it; anything else gets the first command that turns it round. */
export function flip() {
  const kinds = [...new Set(selected.value.map((e) => e.k))];
  const turns = selected.value.flatMap((e) => {
    const next = e.shape.base === 'hole' && nextWay(app.host.modules.get(e.k)?.settings ?? [], (d) => app.resolve(e).set[d.key]);
    return next ? [call('edit.settings', { els: [e.id], set: next })] : [];
  });
  if (turns.length) return void run(...turns);
  for (const k of kinds) {
    const c = quickCommands(k).find((q) => /\.(flip|reverse)$/.test(q.name));
    if (c) runQuick(c.name, selected.value.filter((e) => e.k === k).map((e) => e.id));
  }
}
