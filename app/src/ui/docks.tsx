import type { TargetedMouseEvent } from 'preact';
import { computed, signal } from '@preact/signals';
import type { GroundLook, Orbit, SaveState, ViewName, ViewState } from '../contracts';
import { isOpen as isCutOpen } from '../core/slice';
import { outer, units } from '../core/group';
import { Option } from './fields';
import { Icon } from './icons';
import { lightUi, measureUi, navSettings, projectMenuUi, sheet as sheetPart, suggestUi, toLayout } from './later';
import { LayerList, ScaleList, StyleList, styleName } from './lists';
import { turnView, cut3d } from './stage';
import { worn } from '../themes/now';
import { moves, useMark } from './motion';
import { activePublisher, app, call, combo, fold, fromSheet, goHome, has, isOpen, inPlan, lastTransferMode, leave, live, menu, modelView, news, onMaster, onSheet, openSaved, openView, redoable, rev, run, say, scale, selected, session, setting, sheets, size, step, stories, storyId, toggleMenu, zoomFit, toolId, transferMode, transferParts, undoable, viewName } from './state';
import { allItems, dockSlots, itemOf, lastShown, remove, startTransfer, stop, toggle, toggleTransferPart, regroup, explains, usable, use, type Item } from './tools';

// ───────────── sizes, so that nothing has to be measured

export const sizes = computed(() => (setting('workspace.size') === 'compact' ? { btn: 30, top: 38, bottom: 32, panel: 248 } : { btn: 34, top: 44, bottom: 36, panel: 272 }));
/** Space taken by the docks when open. They count as open even when they aren't, so nothing moves. */
export const bands = computed(() => ({ top: sizes.value.top + 16, bottom: sizes.value.bottom + 16 }));
/** Width of the project corner. */
const corner = signal(220);

interface Knob { readonly id: string; readonly items: readonly Item[]; readonly face: { readonly name: string; readonly key: string; readonly icon: string }; readonly tool?: Item; readonly off?: boolean; act?(): void }
const width = (list: readonly (Knob | null)[]) => list.reduce((n, k) => n + (k ? sizes.value.btn + 2 : 11), 32);

const TRANSFER_SWITCHES: readonly { readonly id: import('../contracts').TransferPart; readonly name: string; readonly icon: string }[] = [
  { id: 'size', name: 'Size', icon: 'tSize' },
  { id: 'material', name: 'Material', icon: 'tMat' },
  { id: 'look', name: 'Look', icon: 'tLook' },
  { id: 'layer', name: 'Layer', icon: 'tLayer' },
];
const faces = computed(() => {
  const s = dockSlots(), shown = lastShown.value;
  const knob = (items: readonly Item[]): Knob => {
    const tool = items.find((i) => i.id === shown[items[0]!.id]) ?? items[0]!;
    return { id: items[0]!.id, items, tool, face: tool };
  };
  const fixed = (id: string, name: string, key: string, icon: string, act: () => void, off = false): Knob => ({ id, items: [], face: { name, key, icon }, act, off });
  const transfer = (mode: 'pick' | 'apply') => () => { const on = transferMode.value && lastTransferMode.value === mode; if (on) stop(); else startTransfer(mode); };
  const pipette = fixed('pipette', 'Pipette', 'Alt+click', 'pick', transfer('pick')), syringe = fixed('syringe', 'Syringe', 'Ctrl+Alt+click', 'syringe', transfer('apply'));
  const ids = selected.value.map((e) => e.id);
  const lay = (list: typeof s.draw) => list.map((i) => i && knob(i));
  return {
    draw: [fixed('select', 'Select', 'Esc', 'select', stop), fixed('measure', 'Measure', 'M', 'measure', () => measureUi.call((m) => m.startMeasure())), pipette, syringe, ...(s.draw.length ? [null] : []), ...lay(s.draw)],
    modify: [fixed('done', 'Done', 'Esc', 'select', () => { stop(); session.select([], 'replace'); }), pipette, syringe, ...(s.modify.length ? [null] : []), ...lay(s.modify), null,
      fixed('group', 'Group', 'Ctrl+G', 'group', () => regroup('group.make'), units(app.store, ids).length < 2),
      fixed('ungroup', 'Ungroup', 'Ctrl+Shift+G', 'ungroup', () => regroup('group.release'), !ids.some((id) => outer(app.store, id))),
      ...(has('edit.delete') ? [fixed('delete', 'Delete', 'Delete', 'trash', remove)] : [])],
  };
});
/** Something is selected and no drawing tool runs: the dock shows what can be done with it. */
const modifying = computed(() => selected.value.length > 0 && !itemOf(toolId.value)?.draws);
const LIGHT = 41 * 3.4 + 14;
/** The pixel light has its place as long as the whole dock fits beside it. */
const lit = computed(() => moves() && setting('motion.light') !== 'off' && corner.value + LIGHT + (worn.value.skin?.beside ?? 0) + 18 + Math.max(width(faces.value.draw), width(faces.value.modify)) <= size.value[0]);
const edge = computed(() => corner.value + (lit.value ? LIGHT + (worn.value.skin?.beside ?? 0) : 0));
/** Both faces share one width, so the arrow and the handle stay in place. */
export const topWidth = computed(() => Math.min(Math.max(width(faces.value.draw), width(faces.value.modify)), size.value[0] - edge.value - 18));

const Grab = ({ dock, name, k }: { dock: string; name: string; k: string }) => {
  const on = isOpen(dock), up = (dock === 'top') === on;
  return <button class={`grab g2 ${up ? 'up' : ''}`} aria-expanded={on} aria-label={`${on ? 'Collapse' : 'Show'} ${name}`} data-tip={`${on ? 'Collapse' : 'Show'} ${name}`} data-key={k} onClick={() => fold(dock)}><Icon name="down" /></button>;
};
const toolRow = (i: Item) => <Option key={i.id} off={!usable(i) && !explains(i)} k={i.key} name={<><Icon name={i.icon} />{i.name}</>} run={() => { menu.value = null; use(i); }} />;

export function TopDock() {
  const onPaper = onSheet.value, activeSheet = onPaper ? sheets.value.find((s) => s.id === onPaper) ?? null : null;
  const onM = onMaster.value, builtinM = onM === 'm-default' && !app.store.get('m-default');
  const sm = onPaper ? sheetPart.value : null;
  const sheetChosen = sm?.chosen.value ?? null;
  const sheetList: readonly (Knob | null)[] = activeSheet ? [
    { id: 'select', items: [], face: { name: 'Select', key: 'Esc', icon: 'select' }, act: () => { if (sm) { sm.placing.value = null; sm.panning.value = false; sm.chosen.value = null; } } },
    null,
    { id: 'addview', items: [], face: { name: 'Add view', key: '', icon: 'tolayout' } },
    ...(sheetChosen ? [{ id: 'unplace', items: [], face: { name: 'Remove from sheet', key: 'Delete', icon: 'trash' }, act: () => { if (sm) { sm.panning.value = false; sm.chosen.value = null; } run(call('sheet.unplace', { sheet: activeSheet.id, key: sheetChosen })); } }] : []),
  ] : [];
  const masterDrawList: readonly (Knob | null)[] = onM && !builtinM
    ? [{ id: 'select', items: [], face: { name: 'Select', key: 'Esc', icon: 'select' }, act: stop }, null, ...['line', 'fill', 'text'].flatMap((id) => { const it = allItems().find((x) => x.id === id); return it ? [{ id: it.id, items: [it], tool: it, face: it }] : []; })]
    : [{ id: 'select', items: [], face: { name: 'Select', key: 'Esc', icon: 'select' }, act: stop }];
  const masterOk = (k: Knob | null) => !k ? false : ['select', 'done', 'delete', 'group', 'ungroup'].includes(k.id) ? true : builtinM ? false : !!k.tool && usable(k.tool);
  const masterList = onM ? (modifying.value ? faces.value.modify.filter(masterOk) : masterDrawList) : faces.value[modifying.value ? 'modify' : 'draw'];
  const list = activeSheet ? sheetList : masterList;
  const running = activeSheet ? undefined : itemOf(toolId.value);
  const barWidth = activeSheet ? Math.min(width(sheetList), size.value[0] - edge.value - 18) : onM ? Math.min(width(masterList), size.value[0] - edge.value - 18) : topWidth.value;
  const mark = useMark<HTMLElement>('button.run,button.idle');
  const slot = (k: Knob, n: number) => {
    const on = activeSheet
      ? (k.id === 'addview' && (menu.value?.id === 'addview' || !!sm?.placing.value))
      : (k.id === 'measure' ? toolId.value === 'measure' : k.id === 'pipette' || k.id === 'syringe' ? !!transferMode.value && (lastTransferMode.value === 'apply') === (k.id === 'syringe') : !!running && k.items.includes(running));
    const off = k.tool ? !usable(k.tool) && !k.items.some(usable) : !!k.off;
    const isTransfer = k.id === 'pipette' || k.id === 'syringe';
    return <button key={k.id} style={{ '--n': n }} class={`slot g2 ${k.items.length > 1 ? 'more' : ''} ${on ? 'run' : k.id === 'select' && !running && !transferMode.value && !sm?.placing.value ? 'idle' : ''}`} disabled={off} aria-label={k.face.name} aria-pressed={k.tool || k.id === 'addview' || isTransfer ? on : undefined}
      data-tip={k.face.name} data-key={k.face.key} onClick={(e) => {
        const by = e.currentTarget, open = menu.value?.id === k.id;
        if (k.id === 'addview' && activeSheet) {
          sheetPart.call((m) => m.openAddViewMenu(by, activeSheet));
          return;
        }
        menu.value = null;
        if (k.act) return k.act();
        if (open) return;
        toggle(k.tool!);
        if (k.items.length > 1) toggleMenu({ id: k.id, by, place: 'down', width: 236, keys: false, body: () => k.items.map(toolRow) });
      }}><Icon name={k.face.icon} /></button>;
  };
  const left = `max(${edge.value + 10}px, calc(50% - ${barWidth / 2}px))`;
  if (!isOpen('top')) {
    const k = list.find((x) => x && running && x.items.includes(running)) ?? list[0]!;
    return <nav class="dock surface g2 shut" id="top" aria-label="Tools" style={{ left: '50%', transform: 'translateX(-50%)' }}>
      <button class={`slot g2 ${running ? 'run' : 'idle'}`} aria-label={`Show tools. Now: ${k.face.name}`} data-tip={k.face.name} data-key={k.face.key} onClick={() => fold('top')}><Icon name={k.face.icon} /></button>
      <Grab dock="top" name="tools" k="Ctrl+↑" /></nav>;
  }
  // What doesn't fit goes into one "more" button at the end.
  let fit = list.length;
  if (width(list) > barWidth) while (fit > 1 && width(list.slice(0, fit)) + sizes.value.btn > barWidth) fit--;
  const rest = list.slice(fit).filter((k) => k !== null);
  const tParts = transferParts.value;
  return <>
  <nav ref={mark} class="dock surface g2" id="top" aria-label="Tools" style={{ left, width: `${barWidth}px` }}>
    {list.slice(0, fit).map((k, i) => (k ? slot(k, i) : <span key={`gap${i}`} class="gap" />))}
    {rest.length > 0 && <button class="slot g2" aria-label="More" data-tip="More" onClick={(e) => toggleMenu({
      id: 'topmore', by: e.currentTarget, place: 'down', width: 236,
      body: () => rest.flatMap((k) => (k.act ? [<Option key={k.id} off={k.off} k={k.face.key} name={<><Icon name={k.face.icon} />{k.face.name}</>} run={() => { menu.value = null; k.act!(); }} />] : k.items.map(toolRow))),
    })}><Icon name="dots3" /></button>}
    <span class="fill" /><Grab dock="top" name="tools" k="Ctrl+↑" />
  </nav>
  {!activeSheet && !onM && transferMode.value === 'apply' && <div class="dock surface g2 tbar" role="group" aria-label="Transfer settings" style={{ left, top: `${sizes.value.top + 14}px` }}>
    {TRANSFER_SWITCHES.map((sw) => {
      const on = tParts.includes(sw.id);
      return <button key={sw.id} class={`slot g2 ${on ? 'run' : ''}`} aria-label={sw.name} aria-pressed={on} data-tip={sw.name} onClick={() => toggleTransferPart(sw.id)}><Icon name={sw.icon} /></button>;
    })}
  </div>}
  </>;
}

// ───────────── view dock

const ISO = 35.264;
const GROUNDS: readonly (readonly [GroundLook, string])[] = [['solid', 'Solid'], ['see-through', 'See-through'], ['off', 'Off']];
const corner4 = (o: Orbit, below = false): Orbit => ({ around: (Math.round((o.around - 45) / 90) * 90 + 405) % 360, up: below ? -ISO : ISO });
let beforeBelow: Partial<ViewState> | null = null;
/** 2D, 3D, Iso. Keeps the place, the size and the selection. Iso again turns to the next corner (below = from underneath). */
export function look(name: ViewName, below = false) {
  beforeBelow = null;
  const v = session.view.value, onPaper = !!onSheet.value || !!onMaster.value;
  if (v.name === name && !onPaper) {
    if (name === 'iso') {
      const sameSide = (v.turnIso.up < 0) === below && Math.abs(Math.abs(v.turnIso.up) - ISO) < 0.01 && v.turnIso.around % 90 === 45;
      session.setView(turnView(v, corner4(v.turnIso, below), sameSide ? below : undefined));
    }
    return;
  }
  leave();
  menu.value = null; openView.value = null; activePublisher.value = null;
  stop();
  if (onPaper) session.setStage({ at: 'model' });
  const base: ViewState = { ...v, ...((onPaper || v.name === 'section') && modelView), name };
  session.setView({ ...((onPaper || v.name === 'section') && modelView), name, ...(name === 'iso' && turnView(base, corner4(base.turnIso, below))) });
}
/** Shift+F3: look from straight below (-88°); pressing again goes back to where I was. */
export function lookBelow() {
  const v = session.view.value, onPaper = !!onSheet.value || !!onMaster.value;
  if (beforeBelow && !onPaper && v.name === '3d' && v.turn3d.up <= -87.5) {
    session.setView(beforeBelow);
    beforeBelow = null;
    return;
  }
  const saved = onPaper && modelView ? modelView : v;
  beforeBelow = { name: saved.name, centre: saved.centre, centreZ: saved.centreZ, mmPerPixel: saved.mmPerPixel, turn3d: saved.turn3d, turnIso: saved.turnIso, section: saved.section };
  leave();
  menu.value = null; openView.value = null; activePublisher.value = null;
  stop();
  if (onPaper) session.setStage({ at: 'model' });
  const base: ViewState = { ...saved, name: '3d' };
  session.setView({ ...(onPaper && modelView), name: '3d', ...turnView(base, { around: base.turn3d.around, up: -88 }) });
}
const VIEWS: readonly (readonly [ViewName, string, string, string])[] = [['plan', '2D', '2D plan', 'F2'], ['3d', '3D', '3D', 'F3'], ['iso', 'Iso', 'Isometric', 'F4']];

type Click = TargetedMouseEvent<HTMLButtonElement>;
export const openLayers = (by: Element) => toggleMenu({ id: 'layers', by, place: 'up', body: () => <LayerList /> });
export function ViewDock() {
  const open = isOpen('bottom'), flat = inPlan.value, onM = !!onMaster.value, now = menu.value?.id, c = combo.value, snap = live(session.snapOn).value, off = live(session.suspended).value;
  const opt = (id: string, words: string, tip: string, more: { icon?: string; k?: string; off?: boolean }, act: (e: Click) => void) =>
    <button class={`opt g2 ${now === id ? 'open' : ''}`} id={`opt-${id}`} disabled={more.off} aria-haspopup="menu" aria-expanded={now === id} aria-label={`${tip}: ${words}`} data-tip={tip} data-key={more.k} onClick={act}>
      {more.icon && <Icon name={more.icon} small />}<span class="nm">{words}</span></button>;
  const groundNow = setting('scene.ground');
  if (onM) return <nav class={`dock surface g2 ${open ? '' : 'shut'}`} id="bot" aria-label="View">
    {open && <button class={`opt ic g2 ${snap ? 'on' : ''}`} aria-pressed={snap} aria-label="Snap" data-tip={`Snap ${snap ? 'on' : 'off'}`} data-key="Q" onClick={() => session.setSnap(!snap)}><Icon name="magnet" small /></button>}
    <Grab dock="bottom" name="view bar" k="Ctrl+↓" />
  </nav>;
  return <nav class={`dock surface g2 ${open ? '' : 'shut'}`} id="bot" aria-label="View">
    <div ref={useMark<HTMLDivElement>('button.on')} class="views g2" role="group" aria-label="View">{VIEWS.map(([v, words, tip, k]) => {
      const on = !onSheet.value && viewName.value === v;
      return <button key={v} class={on ? 'on g2' : 'g2'} aria-pressed={on} aria-label={tip} data-tip={on && v === 'iso' ? 'Isometric, next corner' : tip} data-key={k} onClick={() => look(v)}>{words}</button>;
    })}</div>
    <button class="opt ic g2" id="opt-zoom" aria-label="Zoom to the selection, or to all" data-tip={session.selection.value.length ? 'Zoom to selection, again for all' : 'Zoom to all'} data-key="P" onClick={() => { leave(); zoomFit(); }}><Icon name="zoomfit" small /></button>
    {flat ? opt('scale', `1:${scale.value}`, 'Scale', {}, (e) => toggleMenu({ id: 'scale', by: e.currentTarget, place: 'up', width: 120, body: () => <ScaleList /> }))
      : !onSheet.value && (() => {
          const cut = isCutOpen(live(session.view).value.cut3d), upTo = live(session.view).value.stories3d === 'up-to', name = stories.value.find((s) => s.id === storyId.value)?.name ?? 'Storey';
          return <>
            <button class={`opt g2 ${upTo ? 'open' : ''}`} id="opt-stories3d" aria-pressed={upTo} aria-label="Storeys shown in 3D" data-tip={upTo ? 'Show all storeys' : `Only ${name} and below`}
              onClick={() => session.setView({ stories3d: upTo ? 'all' : 'up-to' })}><span class="nm">{upTo ? `Up to ${name}` : 'All storeys'}</span></button>
            {opt('ground', `Ground: ${groundNow}`, 'Ground', {}, (e) => toggleMenu({
              id: 'ground', by: e.currentTarget, place: 'up', width: 152,
              body: () => GROUNDS.map(([m, label]) => <Option key={m} name={label} on={groundNow === m} run={() => { menu.value = null; session.settings.set('scene.ground', m); }} />),
            }))}
            <span class="pair">
              <button class={`opt g2 ${cut ? 'open' : ''}`} id="opt-cut" aria-pressed={cut} aria-label="Cut" data-tip={cut ? 'Close the cut' : 'Cut open'} onClick={() => cut3d()?.toggleCut()}><Icon name="cutopen" small /><span class="nm">Cut</span></button>
              <button class={`opt ic g2 ${now === 'cut3d' ? 'open' : ''}`} id="opt-cut3d" aria-haspopup="menu" aria-expanded={now === 'cut3d'} aria-label="Kind of cut and distance" data-tip="Kind of cut, fade" onClick={(e) => toggleMenu({
                id: 'cut3d', by: e.currentTarget, place: 'up', width: 264, keys: false,
                body: () => { const m = navSettings.value; return m ? <m.CutMenu /> : <div class="cap">Loading…</div>; },
              })}><Icon name="down" small /></button>
            </span>
          </>;
        })()}
    {open && <>
      <span class="gap" />
      {opt('layers', `${c.is?.name ?? 'Layers'}${c.changed ? ', changed' : ''}`, 'Layers', { icon: 'stack', k: 'Ctrl+L' }, (e) => openLayers(e.currentTarget))}
      {(() => {
        const vv = live(session.view).value, gridOn = vv.showGrid ?? (vv.name === 'plan' || vv.name === 'section');
        return <button class={`opt ic g2 ${gridOn ? 'on' : ''}`} id="opt-grid" aria-pressed={gridOn} aria-label="Grid" data-tip={`Grid ${gridOn ? 'on' : 'off'}`} onClick={() => run(call('view.grid', { on: !gridOn }))}><Icon name="grid" small /></button>;
      })()}
      {flat && !onM && <button class={`opt ic g2 ${now === 'suggest' ? 'open' : ''}`} id="opt-suggest" aria-haspopup="menu" aria-expanded={now === 'suggest'} aria-label="What is missing" data-tip="What is missing in this drawing" onClick={(e) => toggleMenu({
        id: 'suggest', by: e.currentTarget, place: 'up', width: 304, keys: false,
        body: () => { const m = suggestUi.value; return m ? <m.SuggestList /> : <div class="cap">Looking…</div>; },
      })}><Icon name="magic" small /></button>}
      {opt('style', styleName(live(app.style).value.id), 'Drawing style', { icon: 'style' }, (e) => toggleMenu({ id: 'style', by: e.currentTarget, place: 'up', width: 304, keys: false, body: () => <StyleList /> }))}
      {!onSheet.value && has('sheet.place') && opt('tolayout', 'To layout', 'Send to layout', { icon: 'tolayout' }, (e) => toggleMenu({
        id: 'tolayout', by: e.currentTarget, place: 'up', width: 272,
        body: () => { const m = toLayout.value; return m ? <m.ToLayoutList items={[{ kind: 'current' }]} /> : <div class="cap">Loading layouts…</div>; },
      }))}
      <span class="gap" />
      <button class={`opt ic g2 ${snap ? 'on' : ''}`} disabled={!flat} aria-pressed={snap} aria-label="Snap" data-tip={`Snap ${snap ? 'on' : 'off'}`} data-key="Q" onClick={() => session.setSnap(!snap)}><Icon name="magnet" small /></button>
    </>}
    {(open || off) && <button class={`opt ic g2 ${off ? 'lit' : ''}`} aria-pressed={off} aria-label="Suspend groups" data-tip={off ? 'Groups are suspended' : 'Suspend groups'} data-key="Alt+G" onClick={() => session.suspendGroups(!off)}><Icon name="suspend" small /></button>}
    <Grab dock="bottom" name="view bar" k="Ctrl+↓" />
  </nav>;
}

// ───────────── project corner

const saveLabel = (s: SaveState) => s.at === 'saved' ? 'Saved in Drive' : s.at === 'two-versions' ? 'Two versions' : s.at === 'browser-only' ? (s.failed ? 'Not saved' : s.needsPermission ? 'Reconnect Drive' : 'Saved here only') : 'Saving';
export const twoOpen = signal(true);
let lastStateAt: SaveState['at'] | null = null;
let lastFailed = false;
export const newProject = () => { menu.value = null; run(call('file.new', { name: 'Untitled' })); };
export const openFile = () => { menu.value = null; run(call('file.open')); };
export const saveFile = () => { menu.value = null; run(call('file.save')); news.value = { k: 'save' }; };
export const downloadCopy = () => { menu.value = null; run(call('file.save', { download: true })); };
export const connectDrive = (pickNew: boolean) => {
  menu.value = null;
  app.connectDrive(pickNew).catch((e) => { say.value = String(e?.message ?? e); });
};
export const test50Changes = import.meta.env.DEV ? async () => {
  menu.value = null;
  const pickWall = () => [...app.store.project.records.values()].find((r) => 'shape' in r && r.shape.base === 'path')?.id;
  let id = pickWall();
  if (!id) {
    const [cx, cy] = session.view.value.centre;
    const r = app.commands.run([call('wall.draw', { path: [[cx - 1500, cy], [cx + 1500, cy]] })], { by: 'user' });
    if (r.ok) id = r.created[0]?.id;
    else { say.value = r.say; return; }
  }
  if (!id) return;
  for (let i = 0; i < 50; i++) {
    app.commands.run([call('edit.move', { els: id, by: [i % 2 === 0 ? 10 : -10, 0] })], { by: 'user' });
    await new Promise((r) => setTimeout(r, 15));
  }
  const s = app.files.state.value;
  say.value = s.at === 'browser-only' ? `50 quick changes done. Saved here only: ${s.why}` : '50 quick changes done. Saving to Drive shortly.';
} : () => {};
export function ProjectCorner() {
  const s = live(app.files.state).value, two = s.at === 'two-versions', needPerm = s.at === 'browser-only' && !!s.needsPermission, failed = s.at === 'browser-only' && !!s.failed;
  if (s.at === 'two-versions' && lastStateAt !== 'two-versions') twoOpen.value = true;
  if (s.at === 'browser-only' && s.failed && !lastFailed) say.value = s.why;
  lastStateAt = s.at;
  lastFailed = failed;
  rev.value;
  const back = !onSheet.value && fromSheet.value ? sheets.value.find((x) => x.id === fromSheet.value) : null;
  return <div class="quiet g2" id="tl" ref={(e) => { if (e) { const w = e.offsetWidth + 8; if (w !== corner.peek()) corner.value = w; } }}>
    <button class="q g2" aria-label={`Project: ${app.store.project.header.name}. Back to projects`} data-tip="All projects" onClick={() => { void goHome(); }}><i class="logo" aria-hidden="true" /><b>{app.store.project.header.name}</b></button>
    <button class={`q ic g2 ${menu.value?.id === 'file' ? 'open' : ''}`} aria-haspopup="menu" aria-label="Project menu" data-tip="Project menu" onClick={(e) => { const by = e.currentTarget; projectMenuUi.call((m) => m.openProject(by)); }}><Icon name="down" small /></button>
    <button class="q ic g2" disabled={!undoable.value} aria-label="Undo" data-tip="Undo" data-key="Ctrl+Z" onClick={() => step(true)}><Icon name="undo" small /></button>
    <button class="q ic g2" disabled={!redoable.value} aria-label="Redo" data-tip="Redo" data-key="Ctrl+Y" onClick={() => step(false)}><Icon name="redo" small /></button>
    <button class={`q g2 st ${failed ? 'warn' : two || needPerm ? 'note' : ''}`} data-tip={s.at === 'browser-only' ? s.why : undefined} aria-live="polite" onClick={() => {
      if (two) twoOpen.value = !twoOpen.value;
      else if (needPerm) connectDrive(false);
      else { void app.files.saveNow(); news.value = { k: 'save' }; }
    }}>{saveLabel(s)}</button>
    {lit.value && lightUi.value && <lightUi.value.Light alive={setting('motion.light') === 'alive'} />}
    {back && <button class="q g2 back-sheet" aria-label={`Back to ${back.number}`} data-tip={`Return to ${back.number} ${back.name}`} onClick={() => openSaved(back)}>Back to {back.number}</button>}
  </div>;
}
