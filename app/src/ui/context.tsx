/** Context menus (right click + Shift+F10 / Menu key) and cross-storey / cross-project copy & paste. */
import { batch, signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { CompositeRecord, ContextActionSpec, ElementRecord, Grip, Id, Json, PlacedView, Pt, SheetRecord, ViewRecord } from '../contracts';
import { band } from '../core/geo/band';
import { outer } from '../core/group';
import { gripAt } from '../core/tool/grip';
import { chosen } from '../sheet/canvas';
import { alignPlaced, fitPlaced, placedAt, USUAL_SCALES } from '../sheet/layout';
import { PAPER } from '../sheet/paper';
import { look } from './docks';
import { Icon } from './icons';
import { goToStory, toggleTrace } from './navigator';
import { actionsAt, runAction } from './palette';
import { cut3d, fit, highlight, hitsAt, model, mouse, over3d, pointAt, roomLabelAt } from './stage';
import { app, applyCombo, BUILTIN_MASTER_ID, call, combo, combos, cutChosen, fold, gear, group, has, human, inPlan, inSection, isOpen, labelOf, layers, leave, live, menu, onSheet, openMaster, openSaved, openSection, rev, run, sections, selected, session, sheets, stories, toolId, views } from './state';
import { addViewToOpenSheet, sendToLayout, type LayoutItem } from './to-layout';
import { allItems, applyTo, itemOf, lastDrawTool, nameOfKind, pickUp, regroup, remove, runQuick, stop, usable, use } from './tools';
import './context.css';

type Paper = SheetRecord['paper'];
const CLIP_KEY = 'bim-studio.clip';
const PAPERS = Object.keys(PAPER) as Paper[];
let memClip: readonly ElementRecord[] = [];

// ───────────── clipboard (Ctrl+C / Ctrl+V)

function readClip(): readonly ElementRecord[] {
  try {
    const raw = localStorage.getItem(CLIP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { items?: ElementRecord[] };
      if (Array.isArray(parsed.items)) return parsed.items;
    }
  } catch { /* fall back to memory */ }
  return memClip;
}

export const hasClipboard = () => readClip().length > 0;

/** Copies selected elements (and any openings hosted in them) so they can be pasted on another storey or project. */
export function copySelection(): boolean {
  const sel = selected.value;
  if (!sel.length) return false;
  const ids = new Set(sel.map((e) => e.id));
  const extras: ElementRecord[] = [];
  for (const r of app.store.project.records.values()) {
    if ('shape' in r && r.shape.base === 'hole' && ids.has(r.shape.host) && (!r.shape.also || ids.has(r.shape.also)) && !ids.has(r.id)) {
      ids.add(r.id);
      extras.push(r);
    }
  }
  const items = [...sel, ...extras];
  memClip = items;
  try { localStorage.setItem(CLIP_KEY, JSON.stringify({ items })); } catch { /* memory only */ }
  return true;
}

/** Pastes copied elements at a model point (or the view centre) in one undo step, selecting what was pasted. */
export function pasteAt(pt?: Pt | null): boolean {
  const items = readClip();
  if (!items.length || onSheet.value) return false;
  const at = pt ?? (mouse.over && inPlan.value ? pointAt(mouse.x, mouse.y) : null) ?? session.view.value.centre;
  const story = inSection.value ?? session.view.value.story;
  const res = run(call('edit.paste', { items: items as unknown as Json, at: [...at], story }));
  if (res?.ok && res.created.length) {
    session.select(res.created.map((c) => c.id), 'replace');
    return true;
  }
  return false;
}

/** Selects every visible element on the active storey (or active drawing). */
export function selectAllVisible(): boolean {
  if (onSheet.value) return false;
  const hidden = new Set(layers.value.filter((l) => l.hidden).map((l) => l.id));
  const sec = inSection.value, cur = session.view.value.story, plan = inPlan.value;
  const ids: Id[] = [];
  for (const r of app.store.project.records.values()) {
    if (!('shape' in r)) continue;
    const lid = r.layer ?? app.host.modules.get(r.k)?.defaultLayer ?? '';
    if (hidden.has(lid)) continue;
    if (sec) { if (r.story !== sec) continue; }
    else if (plan) { if (r.story !== cur) continue; }
    else if (app.store.element(r.story)) continue;
    ids.push(r.id);
  }
  if (!ids.length) return false;
  session.select(ids, 'replace');
  return true;
}

/** Selects every visible element matching type, kind, or layer, here or across all storeys. */
export function selectSame(el: ElementRecord, by: 'type' | 'kind' | 'layer', allStories: boolean) {
  const hidden = new Set(layers.value.filter((l) => l.hidden).map((l) => l.id));
  const effLayer = (e: ElementRecord) => e.layer ?? app.host.modules.get(e.k)?.defaultLayer ?? '';
  const targetLayer = effLayer(el), targetType = app.resolve(el).type;
  const ids: Id[] = [];
  for (const r of app.store.project.records.values()) {
    if (!('shape' in r)) continue;
    if (!allStories && r.story !== el.story) continue;
    if (allStories && app.store.element(r.story)) continue;
    const lid = effLayer(r);
    if (hidden.has(lid)) continue;
    if (by === 'type' && (r.k !== el.k || app.resolve(r).type !== targetType)) continue;
    if (by === 'kind' && r.k !== el.k) continue;
    if (by === 'layer' && lid !== targetLayer) continue;
    ids.push(r.id);
  }
  if (ids.length) session.select(ids, 'replace');
}

/** Applies copied settings onto all given elements in one undo step via edit.apply. */
function pasteSettings(ids: readonly Id[]): boolean {
  if (!session.picked.value?.kind || !ids.length) return false;
  applyTo(ids[0]!, ids);
  return true;
}

// ───────────── menu model

export type CtxItem =
  | { readonly sep: true }
  | { readonly cap: string }
  | {
      readonly label: string;
      readonly key?: string;
      readonly on?: boolean;
      readonly run?: () => void;
      readonly sub?: readonly CtxItem[];
      readonly onHover?: (over: boolean) => void;
    };

interface CtxState {
  readonly x: number;
  readonly y: number;
  readonly items: readonly CtxItem[];
}

const ctx = signal<CtxState | null>(null);
const subPath = signal<readonly number[]>([]);

export const isOpenContext = () => ctx.value !== null;
export function closeContext() {
  if (!ctx.value) return;
  highlight(null);
  batch(() => { ctx.value = null; subPath.value = []; });
}

export const countCtxRows = (items: readonly CtxItem[]): number =>
  items.reduce((n, it) => n + ('label' in it ? 1 : 0), 0);

function tidy(groups: readonly (readonly CtxItem[])[]): CtxItem[] {
  const out: CtxItem[] = [];
  for (const g of groups) {
    if (!g.length) continue;
    if (out.length) out.push({ sep: true });
    out.push(...g);
  }
  return out;
}

function layoutSubmenu(items: readonly LayoutItem[]): CtxItem[] {
  const paperRows: CtxItem[] = PAPERS.map((p) => ({
    label: `New layout · ${p}`,
    run: () => { sendToLayout(items, p); },
  }));
  const existing: CtxItem[] = sheets.value.map((s) => ({
    label: `${s.number} ${s.name}`,
    key: s.paper,
    run: () => { sendToLayout(items, s); },
  }));
  return tidy([paperRows, existing]);
}

function focusPropertiesPanel() {
  gear.value = false;
  if (!isOpen('props')) fold('props');
  requestAnimationFrame(() => document.querySelector<HTMLElement>('#panel input, #panel .body button')?.focus());
}

/** Checks if a world point lies away from the start/end tips of a path so splitting there won't refuse. */
function canSplitAt(el: ElementRecord, p: Pt): boolean {
  if (el.shape.base !== 'path') return false;
  const pts = el.shape.pts;
  if (pts.length < 2) return false;
  const pieces = pts.slice(0, -1).map((a, i) => ({ a, b: pts[i + 1]!, turn: el.shape.base === 'path' ? el.shape.turns?.[i] ?? 0 : 0 }));
  const best = pieces.reduce((acc, q, k) => {
    const [s, t] = band.st(q, p), L = band.length(q), d = Math.hypot(t, Math.max(0, -s, s - L));
    return d < acc.d ? { k, s, L, d } : acc;
  }, { k: 0, s: 0, L: 0, d: Infinity });
  return !((best.k === 0 && best.s < 2) || (best.k === pieces.length - 1 && best.s > best.L - 2));
}

function moduleActionItem(c: ContextActionSpec, el: ElementRecord, sameIds: readonly Id[], worldPt: Pt | null, grip: Grip | null): CtxItem | null {
  const resolved = app.resolve(el);
  if ('when' in c && c.when) {
    const v = resolved.set[c.when.key];
    if (c.when.is !== undefined && v !== c.when.is) return null;
    if (c.when.not !== undefined && v === c.when.not) return null;
  }
  if ('split' in c) {
    if (!worldPt || grip?.what === 'node' || !canSplitAt(el, worldPt)) return null;
    return { label: c.label, run: () => { run(call('edit.split', { els: [el.id], at: [...worldPt] })); } };
  }
  if ('cmd' in c) {
    if (!has(c.cmd)) return null;
    return { label: c.label, run: () => { stop(); runQuick(c.cmd, sameIds); } };
  }
  if ('area' in c) {
    if (el.shape.base !== 'area') return null;
    const item = allItems().find((i) => i.id === (c.area === 'add' ? 'edit.addArea' : 'edit.cutArea'));
    if (!item || !usable(item)) return null;
    return { label: c.label, run: () => { use(item); } };
  }
  if ('tool' in c) {
    const spec = app.toolSpecs.find((t) => t.id === c.tool);
    if (!spec) return null;
    return {
      label: c.label,
      run: () => {
        stop();
        const step0 = spec.steps[0];
        if (step0?.ask === 'element') app.tools.start(spec.id, { parts: { [step0.key]: { el: el.id } } });
        else app.tools.start(spec.id);
      },
    };
  }
  if ('picker' in c && c.picker === 'type') {
    const tf = app.host.modules.get(el.k)?.typeFrom;
    if (!tf) return null;
    const comps = [...app.store.project.records.values()].filter(
      (r): r is CompositeRecord => r.k === tf.library && 'for' in r && r.for.includes(el.k),
    );
    if (!comps.length) return null;
    return {
      label: c.label,
      sub: comps.map((comp) => ({
        label: comp.name,
        on: el.type === comp.id,
        run: () => { run(call('edit.settings', { els: sameIds, type: comp.id })); },
      })),
    };
  }
  if ('picker' in c && typeof c.picker === 'object') {
    const key = c.picker.setting;
    const def = app.host.modules.get(el.k)?.settings.find((d) => d.key === key);
    if (!def || def.type !== 'choice' || !def.choices?.length) return null;
    const cur = resolved.set[def.key];
    return {
      label: c.label,
      sub: def.choices.map((choice) => ({
        label: human(choice),
        on: cur === choice,
        run: () => { run(call('edit.settings', { els: sameIds, set: { [def.key]: choice } })); },
      })),
    };
  }
  return null;
}

// ───────────── stage context menus

function drawingMenu(): CtxItem[] {
  const s = app.tools.state.value, item = itemOf(s.tool);
  const marks = s.marks ?? [];
  const main: CtxItem[] = [];
  if (s.preview || marks.length >= 2) {
    main.push({ label: 'Finish', key: 'Enter', run: () => { app.tools.key('Enter'); } });
  }
  if (marks.length >= 1) {
    main.push({ label: 'Back one point', key: 'Backspace', run: () => { app.tools.key('Backspace'); } });
  }
  if (marks.length >= 3) {
    main.push({
      label: 'Close',
      run: () => {
        app.tools.move(marks[0]!, { shift: false });
        app.tools.click();
      },
    });
  }
  const ways: CtxItem[] = item && item.specs.length > 1
    ? item.specs.map((sp) => ({
      label: human(sp.mode ?? item.name),
      on: sp.id === s.tool,
      run: () => { if (sp.id !== s.tool) use(item, sp); },
    }))
    : [];
  const cancel: CtxItem[] = [{ label: 'Cancel', key: 'Esc', run: stop }];
  return tidy([main, ways, cancel]);
}

function emptyDrawingMenu(worldPt: Pt | null): CtxItem[] {
  const top: CtxItem[] = [];
  if (hasClipboard()) top.push({ label: 'Paste here', key: 'Ctrl+V', run: () => { pasteAt(worldPt); } });
  const hasAny = [...app.store.project.records.values()].some((r) => 'shape' in r && (!inPlan.value || r.story === (inSection.value ?? session.view.value.story)));
  if (hasAny) top.push({ label: 'Select all', key: 'Ctrl+A', run: () => { selectAllVisible(); } });
  const lastTool = lastDrawTool.value;
  if (lastTool && usable(lastTool)) top.push({ label: `${lastTool.name} again`, key: lastTool.key || undefined, run: () => { use(lastTool); } });

  const curCombo = combo.value.is;
  const layerSub = tidy([
    combos.value.map((c): CtxItem => ({
      label: c.name,
      on: curCombo?.id === c.id && !combo.value.changed,
      run: () => { applyCombo(c.id); },
    })),
    layers.value.map((l): CtxItem => ({
      label: l.hidden ? `Show ${l.name}` : `Hide ${l.name}`,
      on: !l.hidden,
      run: () => { run(call('layer.set', { layer: l.id, hidden: !l.hidden })); },
    })),
  ]);

  const viewGroup: CtxItem[] = [
    ...(session.selection.value.length ? [{ label: 'Zoom to selection', key: 'P', run: () => { leave(); fit(); } }] : []),
    { label: 'Zoom to all', key: 'Shift+Home', run: () => { leave(); fit(true); } },
    { label: 'Send to layout', sub: layoutSubmenu([{ kind: 'current' }]) },
    ...(inPlan.value && !inSection.value ? [{ label: 'Trace', key: 'Alt+F2', on: !!session.view.value.traceOn, run: toggleTrace }] : []),
    ...(layerSub.length ? [{ label: 'Layers', sub: layerSub }] : []),
  ];
  return tidy([top, viewGroup]);
}

function sheetMenu(sheet: SheetRecord, placed: PlacedView | null): CtxItem[] {
  if (!placed) {
    return tidy([
      [{ label: 'Edit master', run: () => openMaster(sheet.master ?? BUILTIN_MASTER_ID) }],
      [{ label: 'Add view', sub: tidy([
        stories.value.map((st) => ({ label: st.name, key: '2D', run: () => addViewToOpenSheet({ kind: 'story', id: st.id }, sheet) })),
        sections.value.map((sc) => ({ label: sc.name, run: () => addViewToOpenSheet({ kind: 'section', id: sc.id }, sheet) })),
        views.value.map((v) => ({ label: v.name, run: () => addViewToOpenSheet({ kind: 'view', id: v.id }, sheet) })),
      ]) }],
      [{ label: 'Zoom to all', key: 'P', run: () => fit() }],
    ]);
  }
  chosen.value = placed.key;
  const viewRec = app.store.get(placed.view) as ViewRecord | undefined;
  const curScale = placed.scale ?? viewRec?.scale ?? 100;

  const main: CtxItem[] = [];
  if (viewRec) {
    main.push({ label: 'Open', run: () => { if (viewRec.view === 'iso') openSection(viewRec.id, undefined, sheet.id); else openSaved(viewRec, sheet.id); } });
    if (viewRec.view !== '3d') {
      main.push({
        label: 'Scale',
        sub: USUAL_SCALES.map((sc) => ({
          label: `1:${sc}`,
          on: curScale === sc,
          run: () => { run(call('sheet.setPlaced', { sheet: sheet.id, key: placed.key, scale: sc })); },
        })),
      });
    }
    main.push({
      label: 'Fit to drawing',
      run: () => {
        const fitted = fitPlaced(app, sheet, placed, viewRec);
        run(call('sheet.setPlaced', {
          sheet: sheet.id,
          key: placed.key,
          at: [...fitted.at],
          size: [...fitted.size],
          centre: [...fitted.centre],
          ...(fitted.centreZ !== undefined && { centreZ: fitted.centreZ }),
          ...(fitted.scale !== undefined && { scale: fitted.scale }),
        }));
      },
    });
  }
  if (sheet.placed.length > 1 && sheet.placed.at(-1)?.key !== placed.key) {
    main.push({ label: 'Bring to front', run: () => { run(call('sheet.bringToFront', { sheet: sheet.id, key: placed.key })); } });
  }
  const align = (how: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => () => {
    const at = alignPlaced(sheet, placed.key, how);
    if (at) run(call('sheet.setPlaced', { sheet: sheet.id, key: placed.key, at: [...at] }));
  };
  main.push({
    label: 'Align',
    sub: tidy([
      [{ label: 'Left', run: align('left') }, { label: 'Centre', run: align('center') }, { label: 'Right', run: align('right') }],
      [{ label: 'Top', run: align('top') }, { label: 'Middle', run: align('middle') }, { label: 'Bottom', run: align('bottom') }],
    ]),
  });

  const end: CtxItem[] = [{
    label: 'Remove',
    key: 'Delete',
    run: () => {
      chosen.value = null;
      run(call('sheet.unplace', { sheet: sheet.id, key: placed.key }));
    },
  }];
  return tidy([main, end]);
}

const MAX_ROWS = 12;

function elementMenu(el: ElementRecord, clickedId: Id, worldPt: Pt | null, grip: Grip | null, underIds: readonly Id[]): CtxItem[] {
  const sel = selected.value, ids = sel.map((e) => e.id);
  const sameKindIds = sel.filter((e) => e.k === el.k).map((e) => e.id);
  const spec = app.host.modules.get(el.k);
  const elName = spec?.name ?? nameOfKind(el.k);

  // 1. Spot-specific actions straight from actionsAt(grip) — single source of truth with the palette.
  const spotItems: CtxItem[] = [];
  const skipSpot = new Set(['Move', 'Copy', 'Rotate', 'Mirror', ...(spec?.contextMenu?.map((c) => c.label) ?? [])]);
  if (grip) {
    for (const a of actionsAt(grip)) {
      if (grip.what === 'body' && (skipSpot.has(a.name) || a.run)) continue;
      if (grip.what !== 'body' && skipSpot.has(a.name)) continue;
      spotItems.push({ label: a.name, run: () => { runAction(a, grip); } });
    }
  }

  // 2. Module-declared context lines + generic capability lines (zero kind names).
  const modItems: CtxItem[] = [];
  if (spec?.offers.includes('looks')) {
    modItems.push({ label: 'Open', run: () => { openSection(el.id, () => fit()); } });
  }
  const declared = spec?.contextMenu ?? [];
  for (const c of declared) {
    const item = moduleActionItem(c, el, sameKindIds, worldPt, grip);
    if (item) modItems.push(item);
  }
  if (spec?.offers.includes('looks')) {
    modItems.push({ label: 'Send to layout', sub: layoutSubmenu([{ kind: 'section', id: el.id }]) });
  }
  const derived = app.derive.of(el.id);
  const hostItems: CtxItem[] = [];
  let hostStart = -1;
  if (worldPt && derived?.placed.offers.hosting) {
    const hasStrip = !!derived.placed.strip;
    for (const m of app.host.modules.values()) {
      const h = m.onHostMenu;
      if (!h || (h.requiresStrip && !hasStrip) || !has(h.cmd)) continue;
      hostItems.push({
        label: h.label,
        run: () => {
          const r = run(call(h.cmd, { host: el.id, at: [...worldPt] }));
          if (r?.ok && r.created.length) session.select(r.created.map((x) => x.id), 'replace');
        },
      });
    }
    if (hostItems.length > 2) modItems.push({ label: 'Add here', sub: hostItems });
    else if (hostItems.length) {
      hostStart = modItems.length;
      modItems.push(...hostItems);
    }
  }
  if (spec?.typeFrom?.library === 'composite' && !declared.some((c) => 'picker' in c && c.picker === 'type')) {
    const compItem = moduleActionItem({ label: 'Composite', picker: 'type' }, el, sameKindIds, worldPt, grip);
    if (compItem) modItems.push(compItem);
  }

  // At a spot (side, node, top, base), the spot's lines come first and the element's own lines fold into "<Name> ▸".
  const atSpot = !!grip && grip.what !== 'body' && spotItems.length > 0;
  let headMod: CtxItem[] = atSpot && modItems.length
    ? [{ label: elName, sub: modItems }]
    : modItems;

  // 3. Overlapping elements under the pointer.
  const belowItems: CtxItem[] = [];
  const underEls = underIds.flatMap((id) => app.store.element(id) ?? []);
  if (underEls.length >= 2) {
    belowItems.push({
      label: 'Below this',
      sub: underEls.map((u) => ({
        label: `${labelOf(u)} · ${nameOfKind(u.k)}`,
        on: ids.includes(u.id),
        onHover: (over) => { highlight(over ? u.id : null); },
        run: () => { highlight(null); session.select([u.id], 'replace'); },
      })),
    });
  }

  // 4. Transform & storeys folded into one "Move & copy ▸" group.
  const findMod = (id: string) => allItems().find((i) => i.id === id);
  const moveItem = findMod('edit.move'), rotItem = findMod('edit.rotate'), mirItem = findMod('edit.mirror');
  const moveSub: CtxItem[] = [];
  if (moveItem && usable(moveItem)) {
    moveSub.push({ label: 'Move', key: 'Ctrl+D', run: () => { use(moveItem); } });
    moveSub.push({ label: 'Copy', key: 'Ctrl+Shift+D', run: () => { use(moveItem, undefined, undefined, true); } });
  }
  if (rotItem && usable(rotItem)) moveSub.push({ label: 'Rotate', key: 'Ctrl+E', run: () => { use(rotItem); } });
  if (mirItem && usable(mirItem)) moveSub.push({ label: 'Mirror', key: 'Ctrl+M', run: () => { use(mirItem); } });

  const otherStories = !inSection.value ? stories.value.filter((st) => st.id !== el.story) : [];
  const storySub: CtxItem[] = otherStories.length ? [
    {
      label: 'Copy to storey',
      sub: otherStories.map((st) => ({
        label: st.name,
        run: () => { run(call('edit.copyToStories', { els: ids, stories: [st.id] })); },
      })),
    },
    {
      label: 'Move to storey',
      sub: otherStories.map((st) => ({
        label: st.name,
        run: () => { run(call('edit.moveToStory', { els: ids, story: st.id })); },
      })),
    },
  ] : [];
  const moveGroupSub = tidy([moveSub, storySub]);
  const transformItems: CtxItem[] = moveGroupSub.length ? [{ label: 'Move & copy', sub: moveGroupSub }] : [];

  // 5. Select the same + Copy/Paste settings.
  const multiStory = stories.value.length > 1 && !inSection.value;
  const effType = app.resolve(el).type;
  const sameSub = tidy([
    [
      ...(effType ? [{ label: 'Same type', run: () => { selectSame(el, 'type', false); } }] : []),
      { label: 'Same kind', run: () => { selectSame(el, 'kind', false); } },
      { label: 'Same layer', run: () => { selectSame(el, 'layer', false); } },
    ],
    multiStory ? [
      ...(effType ? [{ label: 'Same type (all storeys)', run: () => { selectSame(el, 'type', true); } }] : []),
      { label: 'Same kind (all storeys)', run: () => { selectSame(el, 'kind', true); } },
      { label: 'Same layer (all storeys)', run: () => { selectSame(el, 'layer', true); } },
    ] : [],
  ]);
  let selectItems: CtxItem[] = [{ label: 'Select the same', sub: sameSub }];
  const copySub: CtxItem[] = [
    { label: 'Copy settings', key: 'Alt+click', run: () => { pickUp(el.id); } },
    ...(session.picked.value?.kind ? [{ label: 'Paste settings', key: 'Ctrl+Alt+click', run: () => { pasteSettings(selected.value.some((e) => e.id === el.id) ? selected.value.map((e) => e.id) : [el.id]); } }] : []),
  ];
  let copyItems: CtxItem[] = [...copySub];

  // 6. Layer ▸ (with Hide & Lock inside) and Group ▸ (with Ungroup & Edit in group inside).
  const curLayerId = el.layer ?? spec?.defaultLayer ?? '';
  const curLayer = layers.value.find((l) => l.id === curLayerId);
  const layerSub = tidy([
    curLayer ? [
      { label: 'Hide this layer', run: () => { run(call('layer.set', { layer: curLayer.id, hidden: true })); } },
      { label: 'Lock', run: () => { run(call('layer.set', { layer: curLayer.id, locked: true })); } },
    ] : [],
    layers.value.map((l): CtxItem => ({
      label: l.name,
      on: l.id === curLayerId,
      run: () => { run(call('edit.settings', { els: ids, layer: l.id })); },
    })),
  ]);
  const orgItems: CtxItem[] = [];
  if (layerSub.length) orgItems.push({ label: 'Layer', sub: layerSub });

  const units = new Set(sel.filter((e) => e.shape.base !== 'hole').map((e) => outer(app.store, e.id) ?? e.id));
  const inGroup = !!outer(app.store, clickedId);
  const grpSub: CtxItem[] = [];
  if (units.size >= 2 && !group.value) grpSub.push({ label: 'Group', key: 'Ctrl+G', run: () => { regroup('group.make'); } });
  if (group.value) grpSub.push({ label: 'Ungroup', key: 'Ctrl+Shift+G', run: () => { regroup('group.release'); } });
  if (inGroup && !live(session.suspended).value) {
    grpSub.push({
      label: 'Edit in group',
      run: () => { batch(() => { session.suspendGroups(true); session.select([clickedId], 'replace'); }); },
    });
  }
  if (grpSub.length === 1 && 'label' in grpSub[0]! && grpSub[0]!.label === 'Group') orgItems.push(grpSub[0]!);
  else if (grpSub.length) orgItems.push({ label: 'Group', sub: grpSub });

  // 7. View jump, Settings, Delete.
  const endItems: CtxItem[] = [];
  if (!inSection.value) {
    if (inPlan.value) {
      endItems.push({ label: 'Show in 3D', key: 'F3', run: () => { look('3d'); requestAnimationFrame(() => fit()); } });
    } else {
      endItems.push({
        label: 'Show in plan',
        key: 'F2',
        run: () => {
          if (el.story && el.story !== session.view.value.story) goToStory(el.story);
          else look('plan');
          requestAnimationFrame(() => fit());
        },
      });
    }
  }
  let settingsRow: CtxItem = { label: 'Settings', key: 'Ctrl+T', run: focusPropertiesPanel };
  const deleteRow: CtxItem[] = has('edit.delete') ? [{ label: 'Delete', key: 'Delete', run: remove }] : [];

  const total = () =>
    spotItems.length + headMod.length + belowItems.length + transformItems.length
    + selectItems.length + copyItems.length + orgItems.length + endItems.length + 1 + deleteRow.length;

  // Keep every menu at or under 12 rows without hiding any action.
  if (total() > MAX_ROWS && copyItems.length) {
    settingsRow = { label: 'Settings', sub: tidy([[{ label: 'Properties', key: 'Ctrl+T', run: focusPropertiesPanel }], copySub]) };
    copyItems = [];
  }
  if (total() > MAX_ROWS && !atSpot && hostStart >= 0 && hostItems.length === 2) {
    headMod = [...headMod.slice(0, hostStart), { label: 'Add here', sub: hostItems }, ...headMod.slice(hostStart + hostItems.length)];
  }
  if (total() > MAX_ROWS && !atSpot && headMod.length > 1) {
    headMod = [{ label: elName, sub: modItems }];
  }
  let leadSpot = spotItems;
  if (total() > MAX_ROWS && selectItems.length && transformItems.length === 1 && 'sub' in transformItems[0]!) {
    transformItems[0] = { ...transformItems[0], sub: tidy([transformItems[0].sub ?? [], selectItems]) };
    selectItems = [];
  }
  if (total() > MAX_ROWS && leadSpot.length > 4) {
    const keep = Math.max(1, leadSpot.length - (total() - MAX_ROWS) - 1);
    leadSpot = [...leadSpot.slice(0, keep), { label: 'More', sub: leadSpot.slice(keep) }];
  }

  return tidy([leadSpot, headMod, belowItems, transformItems, [...selectItems, ...copyItems], orgItems, [...endItems, settingsRow, ...deleteRow]]);
}

/** Opens the right-click menu on the main canvas (plan, 3D/iso, open layout, or while drawing). */
export function openStageContext(x: number, y: number) {
  menu.value = null;
  highlight(null);

  if (onSheet.value) {
    const sheet = sheets.value.find((s) => s.id === onSheet.value);
    if (!sheet) return;
    const p = pointAt(x, y);
    const hit = p ? placedAt(sheet, p) : null;
    const items = sheetMenu(sheet, hit);
    if (items.length) batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
    return;
  }

  if (toolId.value) {
    const items = drawingMenu();
    if (items.length) batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
    return;
  }

  if (inPlan.value) {
    const p = pointAt(x, y);
    const label = p && roomLabelAt(p);
    if (label?.moved) {
      const items: CtxItem[] = [{ label: 'Back to its place', run: () => { run(call('section.roomLabel', { section: inSection.value!, room: label.id, reset: true })); } }];
      batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
      return;
    }
    const list = p ? hitsAt(p) : [];
    const underIds = [...new Set(list.map((h) => h.id))];
    const topId = underIds[0];
    if (!topId) {
      const items = emptyDrawingMenu(p);
      if (items.length) batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
      return;
    }
    if (!session.selection.value.includes(topId)) session.select([topId], 'replace');
    const el = app.store.element(topId);
    if (!el) return;
    const grip = p ? gripAt(p, 8 * session.view.value.mmPerPixel, model(), session.selection.value) : null;
    const items = elementMenu(el, topId, p, grip, underIds);
    if (items.length) batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
    return;
  }

  // 3D / isometric view.
  const hit3 = over3d(x, y), space = cut3d(), cut = hit3 && !hit3.grip ? space?.overCut(x, y, !!hit3.other || session.selection.value.length > 0) : null;
  if (space && cut) {
    const { i } = cut, plane = space.cutAt(i)!;
    session.select([], 'replace');
    cutChosen.value = i;
    const items: CtxItem[] = [
      { label: 'Open from the other side', key: 'Space', run: () => space.turnCut(i) },
      { label: 'Move', run: () => space.startCut('move', i) },
      ...(plane.kind === 'z' || plane.kind === 'story' ? [] : [{ label: 'Rotate', run: () => space.startCut('turn', i) }]),
      { label: 'Look straight at it', run: () => space.squareCut(i) },
      { sep: true },
      { label: plane.off ? 'Turn on' : 'Turn off', run: () => space.hideCut(i) },
      { label: 'Delete', key: 'Delete', run: () => space.removeCut(i) },
    ];
    batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
    return;
  }
  const topId = hit3?.grip?.id ?? hit3?.other ?? null;
  if (!topId) {
    const items = emptyDrawingMenu(pointAt(x, y));
    if (items.length) batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
    return;
  }
  if (!session.selection.value.includes(topId)) session.select([topId], 'replace');
  const el = app.store.element(topId);
  if (!el) return;
  const grip = hit3?.grip ?? over3d(x, y)?.grip ?? null;
  const items = elementMenu(el, topId, grip?.at ?? pointAt(x, y), grip, [topId]);
  if (items.length) batch(() => { ctx.value = { x, y, items }; subPath.value = []; });
}

// ───────────── navigator context menu

export interface NavContextRequest {
  readonly x: number;
  readonly y: number;
  readonly row: 'story' | 'look' | 'view' | 'sheet' | 'publisher';
  readonly id: Id;
  readonly layoutItems?: readonly LayoutItem[];
  readonly onOpen: () => void;
  readonly onRename?: () => void;
  readonly onDuplicate?: () => void;
  readonly onSettings?: () => void;
  readonly onDelete?: () => void;
}

export function openNavContext(req: NavContextRequest) {
  menu.value = null;
  highlight(null);
  const first: CtxItem[] = [{ label: 'Open', run: req.onOpen }];
  if (req.row === 'view' && (app.store.get(req.id) as ViewRecord | undefined)?.view === 'iso') first.push({ label: 'Open as drawing', run: () => { openSection(req.id); } });
  if (req.layoutItems?.length) {
    const n = req.layoutItems.length;
    first.push({
      label: n > 1 ? `Place ${n} views on layout` : 'Place on layout',
      sub: layoutSubmenu(req.layoutItems),
    });
  }
  const mid: CtxItem[] = [];
  if (req.onRename) mid.push({ label: 'Rename', run: req.onRename });
  if (req.onDuplicate) mid.push({ label: 'Duplicate', run: req.onDuplicate });
  if (req.onSettings) mid.push({ label: 'Settings', run: req.onSettings });
  const end: CtxItem[] = req.onDelete ? [{ label: 'Delete', run: req.onDelete }] : [];
  const items = tidy([first, mid, end]);
  if (items.length) batch(() => { ctx.value = { x: req.x, y: req.y, items }; subPath.value = []; });
}

// ───────────── keyboard handling

function itemsAtDepth(root: readonly CtxItem[], path: readonly number[], depth: number): readonly CtxItem[] {
  let list = root;
  for (let d = 0; d < depth; d++) {
    const it = list[path[d]!];
    if (!it || !('sub' in it) || !it.sub) return [];
    list = it.sub;
  }
  return list;
}

function activeMenuEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.ctx-menu[data-depth="${subPath.value.length}"]`)
    ?? document.querySelector<HTMLElement>('.ctx-menu');
}

/** Handles arrows, letters, Enter, Space and Esc while a context menu is open. */
export function handleContextKey(e: KeyboardEvent): boolean {
  if (!ctx.value) return false;
  const k = e.key, path = subPath.value;
  if (k === 'Escape') {
    if (path.length) {
      const idx = path.at(-1)!, next = path.slice(0, -1);
      subPath.value = next;
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`.ctx-menu[data-depth="${next.length}"] [data-idx="${idx}"]`)?.focus();
      });
    } else closeContext();
    return true;
  }
  const box = activeMenuEl();
  if (!box) return false;
  const depth = Number(box.dataset.depth ?? 0);
  const rows = [...box.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    rows[(at + (k === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + rows.length) % rows.length]?.focus();
    return true;
  }
  if (k === 'ArrowRight') {
    const cur = rows[at];
    const idx = cur?.dataset.idx ? Number(cur.dataset.idx) : -1;
    const item = idx >= 0 ? itemsAtDepth(ctx.value.items, path, depth)[idx] : null;
    if (item && 'sub' in item && item.sub?.length) {
      const next = [...path.slice(0, depth), idx];
      subPath.value = next;
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`.ctx-menu[data-depth="${next.length}"] [role=menuitem]`)?.focus();
      });
    }
    return true;
  }
  if (k === 'ArrowLeft') {
    if (path.length) {
      const idx = path.at(-1)!, next = path.slice(0, -1);
      subPath.value = next;
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`.ctx-menu[data-depth="${next.length}"] [data-idx="${idx}"]`)?.focus();
      });
    }
    return true;
  }
  if (k === 'Enter' || k === ' ') {
    const cur = rows[at];
    if (cur) cur.click();
    return true;
  }
  if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
    const up = k.toUpperCase();
    const match = [...rows.slice(at + 1), ...rows.slice(0, at + 1)].find((r) => r.textContent?.trim().toUpperCase().startsWith(up));
    match?.focus();
    return true;
  }
  return false;
}

// ───────────── view component

function clampPos(x: number, y: number, w: number, h: number): [number, number] {
  const W = innerWidth, H = innerHeight, pad = 8;
  const left = x + w <= W - pad ? x : Math.max(pad, x - w);
  const top = y + h <= H - pad ? y : Math.max(pad, H - h - pad);
  return [Math.max(pad, Math.min(left, W - w - pad)), Math.max(pad, Math.min(top, H - h - pad))];
}

function MenuPane({ items, depth, path, x, y, parentIdx }: {
  items: readonly CtxItem[];
  depth: number;
  path: readonly number[];
  x?: number;
  y?: number;
  parentIdx?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const openIdx = path[depth] ?? null;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (depth === 0 && x !== undefined && y !== undefined) {
      const [l, t] = clampPos(x, y, el.offsetWidth, el.offsetHeight);
      el.style.left = `${Math.round(l)}px`;
      el.style.top = `${Math.round(t)}px`;
      return;
    }
    if (parentIdx === undefined) return;
    const anchor = document.querySelector<HTMLElement>(`.ctx-menu[data-depth="${depth - 1}"] [data-idx="${parentIdx}"]`);
    if (!anchor) return;
    const r = anchor.getBoundingClientRect(), W = innerWidth, H = innerHeight, pad = 8;
    const w = el.offsetWidth, h = el.offsetHeight;
    const left = r.right + w <= W - pad ? r.right - 2 : Math.max(pad, r.left - w + 2);
    const top = Math.max(pad, Math.min(r.top - 5, H - h - pad));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }, [items, depth, x, y, parentIdx]);

  const subItem = openIdx !== null ? items[openIdx] : null;
  return <>
    <div ref={ref} data-depth={depth} class={`menu ctx-menu ${depth > 0 ? 'ctx-sub' : ''} surface g2 pop`} role="menu">
      {items.map((it, i) => {
        if ('sep' in it) return <div key={`s${i}`} class="hr" role="separator" />;
        if ('cap' in it) return <div key={`c${i}`} class="cap">{it.cap}</div>;
        const hasSub = !!it.sub?.length;
        return <button key={`${it.label}${i}`} data-idx={i}
          class={`mi g2 ${it.on ? 'on' : ''} ${hasSub ? 'has-sub' : ''} ${openIdx === i ? 'open' : ''}`}
          role="menuitem" aria-haspopup={hasSub ? 'menu' : undefined} aria-expanded={hasSub ? openIdx === i : undefined}
          onPointerEnter={() => {
            it.onHover?.(true);
            if (hasSub) subPath.value = [...path.slice(0, depth), i];
            else if (path.length > depth) subPath.value = path.slice(0, depth);
          }}
          onPointerLeave={() => it.onHover?.(false)}
          onClick={() => {
            if (hasSub) {
              const closing = openIdx === i;
              subPath.value = closing ? path.slice(0, depth) : [...path.slice(0, depth), i];
              if (!closing) requestAnimationFrame(() => document.querySelector<HTMLElement>(`.ctx-menu[data-depth="${depth + 1}"] [role=menuitem]`)?.focus());
              return;
            }
            closeContext();
            it.run?.();
          }}>
          <span class="nm">{it.label}</span>
          {it.key && <span class="k">{it.key}</span>}
          {hasSub && <span class="sub-arr" aria-hidden="true"><Icon name="chev" small /></span>}
        </button>;
      })}
    </div>
    {subItem && 'sub' in subItem && subItem.sub && (
      <MenuPane items={subItem.sub} depth={depth + 1} path={path} parentIdx={openIdx!} />
    )}
  </>;
}

export function ContextMenu() {
  rev.value;
  const state = ctx.value, path = subPath.value;

  useEffect(() => {
    if (!state) return;
    const onScroll = () => closeContext();
    addEventListener('resize', onScroll);
    return () => removeEventListener('resize', onScroll);
  }, [state]);

  if (!state) return null;
  return <MenuPane items={state.items} depth={0} path={path} x={state.x} y={state.y} />;
}
