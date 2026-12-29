import type { TargetedMouseEvent } from 'preact';
import { computed, signal } from '@preact/signals';
import type { GroundLook, Orbit, SaveState, StoredFile, ViewName, ViewState } from '../contracts';
import { outer, units } from '../core/group';
import { Field, Option } from './fields';
import { Icon } from './icons';
import { sheet as sheetPart, toLayout } from './later';
import { LayerList, ScaleList, StyleList, styleName } from './lists';
import { turnView } from './stage';
import { activePublisher, app, call, combo, fold, fromSheet, goHome, has, isOpen, inPlan, leave, live, menu, modelView, onSheet, openLibrary, openSaved, openView, redoable, rev, run, say, scale, selected, session, setting, sheets, size, step, stories, storyId, toggleMenu, toolId, undoable, viewName } from './state';
import { dockSlots, itemOf, lastShown, remove, stop, toggle, regroup, usable, use, type Item } from './tools';

// ───────────── sizes, so that nothing has to be measured

export const sizes = computed(() => (setting('workspace.size') === 'compact' ? { btn: 30, top: 38, bottom: 32, panel: 248 } : { btn: 34, top: 44, bottom: 36, panel: 272 }));
/** Space taken by the docks when open. They count as open even when they aren't, so nothing moves. */
export const bands = computed(() => ({ top: sizes.value.top + 16, bottom: sizes.value.bottom + 16 }));
/** Width of the project corner. */
const corner = signal(220);

interface Knob { readonly id: string; readonly items: readonly Item[]; readonly face: { readonly name: string; readonly key: string; readonly icon: string }; readonly tool?: Item; readonly off?: boolean; act?(): void }
const width = (list: readonly (Knob | null)[]) => list.reduce((n, k) => n + (k ? sizes.value.btn + 2 : 11), 32);

const faces = computed(() => {
  const s = dockSlots(), shown = lastShown.value;
  const knob = (items: readonly Item[]): Knob => {
    const tool = items.find((i) => i.id === shown[items[0]!.id]) ?? items[0]!;
    return { id: items[0]!.id, items, tool, face: tool };
  };
  const fixed = (id: string, name: string, key: string, icon: string, act: () => void, off = false): Knob => ({ id, items: [], face: { name, key, icon }, act, off });
  const ids = selected.value.map((e) => e.id);
  const lay = (list: typeof s.draw) => list.map((i) => i && knob(i));
  return {
    draw: [fixed('select', 'Select', 'Esc', 'select', stop), ...(s.draw.length ? [null] : []), ...lay(s.draw)],
    modify: [fixed('done', 'Done', 'Esc', 'select', () => { stop(); session.select([], 'replace'); }), ...(s.modify.length ? [null] : []), ...lay(s.modify), null,
      fixed('group', 'Group', 'Ctrl+G', 'group', () => regroup('group.make'), units(app.store, ids).length < 2),
      fixed('ungroup', 'Ungroup', 'Ctrl+Shift+G', 'ungroup', () => regroup('group.release'), !ids.some((id) => outer(app.store, id))),
      ...(has('edit.delete') ? [fixed('delete', 'Delete', 'Delete', 'trash', remove)] : [])],
  };
});
/** Something is selected and no drawing tool runs: the dock shows what can be done with it. */
const modifying = computed(() => selected.value.length > 0 && !itemOf(toolId.value)?.draws);
/** Both faces share one width, so the arrow and the handle stay in place. */
export const topWidth = computed(() => Math.min(Math.max(width(faces.value.draw), width(faces.value.modify)), size.value[0] - corner.value - 18));

const Grab = ({ dock, name, k }: { dock: string; name: string; k: string }) => {
  const on = isOpen(dock), up = (dock === 'top') === on;
  return <button class={`grab g2 ${up ? 'up' : ''}`} aria-expanded={on} aria-label={`${on ? 'Collapse' : 'Show'} ${name}`} data-tip={`${on ? 'Collapse' : 'Show'} ${name}`} data-key={k} onClick={() => fold(dock)}><Icon name="down" /></button>;
};
const toolRow = (i: Item) => <Option key={i.id} off={!usable(i)} k={i.key} name={<><Icon name={i.icon} />{i.name}</>} run={() => { menu.value = null; use(i); }} />;

export function TopDock() {
  const onPaper = onSheet.value, activeSheet = onPaper ? sheets.value.find((s) => s.id === onPaper) ?? null : null;
  const sm = onPaper ? sheetPart.value : null;
  const sheetChosen = sm?.chosen.value ?? null;
  const sheetList: readonly (Knob | null)[] = activeSheet ? [
    { id: 'select', items: [], face: { name: 'Select', key: 'Esc', icon: 'select' }, act: () => { if (sm) { sm.placing.value = null; sm.panning.value = false; sm.chosen.value = null; } } },
    null,
    { id: 'addview', items: [], face: { name: 'Add view', key: '', icon: 'tolayout' } },
    ...(sheetChosen ? [{ id: 'unplace', items: [], face: { name: 'Remove from sheet', key: 'Delete', icon: 'trash' }, act: () => { if (sm) { sm.panning.value = false; sm.chosen.value = null; } run(call('sheet.unplace', { sheet: activeSheet.id, key: sheetChosen })); } }] : []),
  ] : [];
  const list = activeSheet ? sheetList : faces.value[modifying.value ? 'modify' : 'draw'];
  const running = activeSheet ? undefined : itemOf(toolId.value);
  const barWidth = activeSheet ? Math.min(width(sheetList), size.value[0] - corner.value - 18) : topWidth.value;
  const slot = (k: Knob) => {
    const on = activeSheet
      ? (k.id === 'addview' && (menu.value?.id === 'addview' || !!sm?.placing.value))
      : (!!running && k.items.includes(running));
    const off = k.tool ? !usable(k.tool) && !k.items.some(usable) : !!k.off;
    return <button key={k.id} class={`slot g2 ${k.items.length > 1 ? 'more' : ''} ${on ? 'run' : k.id === 'select' && !running && !sm?.placing.value ? 'idle' : ''}`} disabled={off} aria-label={k.face.name} aria-pressed={k.tool || k.id === 'addview' ? on : undefined}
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
  const left = `max(${corner.value + 10}px, calc(50% - ${barWidth / 2}px))`;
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
  return <nav class="dock surface g2" id="top" aria-label="Tools" style={{ left, width: `${barWidth}px` }}>
    {list.slice(0, fit).map((k, i) => (k ? slot(k) : <span key={`gap${i}`} class="gap" />))}
    {rest.length > 0 && <button class="slot g2" aria-label="More" data-tip="More" onClick={(e) => toggleMenu({
      id: 'topmore', by: e.currentTarget, place: 'down', width: 236,
      body: () => rest.flatMap((k) => (k.act ? [<Option key={k.id} off={k.off} k={k.face.key} name={<><Icon name={k.face.icon} />{k.face.name}</>} run={() => { menu.value = null; k.act!(); }} />] : k.items.map(toolRow))),
    })}><Icon name="dots3" /></button>}
    <span class="fill" /><Grab dock="top" name="tools" k="Ctrl+↑" />
  </nav>;
}

// ───────────── view dock

const ISO = 35.264;
const GROUNDS: readonly (readonly [GroundLook, string])[] = [['solid', 'Solid'], ['see-through', 'See-through'], ['off', 'Off']];
const corner4 = (o: Orbit, below = false): Orbit => ({ around: (Math.round((o.around - 45) / 90) * 90 + 405) % 360, up: below ? -ISO : ISO });
let beforeBelow: Partial<ViewState> | null = null;
/** 2D, 3D, Iso. Keeps the place, the size and the selection. Iso again turns to the next corner (below = from underneath). */
export function look(name: ViewName, below = false) {
  beforeBelow = null;
  const v = session.view.value, onPaper = !!onSheet.value;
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
  const v = session.view.value, onPaper = !!onSheet.value;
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
  const open = isOpen('bottom'), flat = inPlan.value, now = menu.value?.id, c = combo.value, snap = live(session.snapOn).value, off = live(session.suspended).value;
  const opt = (id: string, words: string, tip: string, more: { icon?: string; k?: string; off?: boolean }, act: (e: Click) => void) =>
    <button class={`opt g2 ${now === id ? 'open' : ''}`} id={`opt-${id}`} disabled={more.off} aria-haspopup="menu" aria-expanded={now === id} aria-label={`${tip}: ${words}`} data-tip={tip} data-key={more.k} onClick={act}>
      {more.icon && <Icon name={more.icon} small />}<span class="nm">{words}</span></button>;
  const groundNow = setting('scene.ground');
  return <nav class={`dock surface g2 ${open ? '' : 'shut'}`} id="bot" aria-label="View">
    <div class="views g2" role="group" aria-label="View">{VIEWS.map(([v, words, tip, k]) => {
      const on = !onSheet.value && viewName.value === v;
      return <button key={v} class={on ? 'on g2' : 'g2'} aria-pressed={on} aria-label={tip} data-tip={on && v === 'iso' ? 'Isometric, next corner' : tip} data-key={k} onClick={() => look(v)}>{words}</button>;
    })}</div>
    {flat ? opt('scale', `1:${scale.value}`, 'Scale', {}, (e) => toggleMenu({ id: 'scale', by: e.currentTarget, place: 'up', width: 120, body: () => <ScaleList /> }))
      : !onSheet.value && (() => {
          const upTo = live(session.view).value.stories3d === 'up-to', name = stories.value.find((s) => s.id === storyId.value)?.name ?? 'Storey';
          return <>
            <button class={`opt g2 ${upTo ? 'open' : ''}`} id="opt-stories3d" aria-pressed={upTo} aria-label="Storeys shown in 3D" data-tip={upTo ? 'Show all storeys' : `Only ${name} and below`}
              onClick={() => session.setView({ stories3d: upTo ? 'all' : 'up-to' })}><span class="nm">{upTo ? `Up to ${name}` : 'All storeys'}</span></button>
            {opt('ground', `Ground: ${groundNow}`, 'Ground', {}, (e) => toggleMenu({
              id: 'ground', by: e.currentTarget, place: 'up', width: 152,
              body: () => GROUNDS.map(([m, label]) => <Option key={m} name={label} on={groundNow === m} run={() => { menu.value = null; session.settings.set('scene.ground', m); }} />),
            }))}
          </>;
        })()}
    {open && <>
      <span class="gap" />
      {opt('layers', `${c.is?.name ?? 'Layers'}${c.changed ? ', changed' : ''}`, 'Layers', { icon: 'stack', k: 'Ctrl+L' }, (e) => openLayers(e.currentTarget))}
      {opt('style', styleName(live(app.style).value.id), 'Drawing style', { icon: 'style' }, (e) => toggleMenu({ id: 'style', by: e.currentTarget, place: 'up', body: () => <StyleList /> }))}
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

const saveLabel = (s: SaveState) => {
  switch (s.at) {
    case 'saved': return 'Saved in Drive';
    case 'waiting': case 'saving': return 'Saving';
    case 'two-versions': return 'Two versions';
    case 'browser-only': return s.failed ? 'Not saved' : s.needsPermission ? 'Reconnect Drive' : 'Saved here only';
  }
};
export const twoOpen = signal(true);
let lastStateAt: SaveState['at'] | null = null;
let lastFailed = false;
export const newProject = () => { menu.value = null; run(call('file.new', { name: 'Untitled' })); };
export const openFile = () => { menu.value = null; run(call('file.open')); };
export const saveFile = () => { menu.value = null; run(call('file.save')); };
const downloadCopy = () => { menu.value = null; run(call('file.save', { download: true })); };
const connectDrive = (pickNew: boolean) => {
  menu.value = null;
  app.connectDrive(pickNew).catch((e) => { say.value = String(e?.message ?? e); });
};
const test50Changes = import.meta.env.DEV ? async () => {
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
const files = signal<{ readonly others: readonly StoredFile[]; readonly copies: readonly StoredFile[] }>({ others: [], copies: [] });
const nameOf = (f: StoredFile) => f.path.replace(/\.dbim$/, ''), timeOf = (f: StoredFile) => new Date(f.stamp.modified).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const Files = ({ title, list, words }: { title: string; list: readonly StoredFile[]; words: (f: StoredFile) => string }) => (list.length ? <>
  <div class="hr" /><div class="cap">{title}</div>
  {list.map((f) => <Option key={f.path} name={words(f)} k={words === nameOf ? timeOf(f) : undefined} run={() => { menu.value = null; void app.openProject(f.path).then((r) => { if (!r.ok) say.value = r.say; }); }} />)}
</> : null);
export function openProject(by: Element) {
  Promise.all([app.projects(), app.files.backups()]).then(([all, copies]) => { files.value = { others: all.filter((f) => nameOf(f) !== app.store.project.header.name).slice(0, 10), copies: copies.slice(0, 5) }; });
  toggleMenu({
    id: 'file', by, place: 'down', width: 280,
    body: () => {
      const s = live(app.files.state).value;
      const drive = live(app.driveName).value;
      return <>
        {has('file.rename') && <><div class="cap">Name</div><div class="pad"><Field label="Project name" text={(rev.value, app.store.project.header.name)} take={(name) => { run(call('file.rename', { name })); return name; }} /></div><div class="hr" /></>}
        {!drive ? <Option name="Connect Google Drive folder" run={() => connectDrive(true)} />
          : s.at === 'browser-only' && s.needsPermission ? <>
              <Option name="Reconnect Drive" run={() => connectDrive(false)} />
              <Option name="Change Google Drive folder" k={drive} run={() => connectDrive(true)} />
            </>
          : <Option name="Change Google Drive folder" k={drive} run={() => connectDrive(true)} />}
        <div class="hr" />
        {has('file.new') && <Option name="New project" k="Ctrl+N" run={newProject} />}
        {has('file.open') && <Option name="Open file" k="Ctrl+O" run={openFile} />}
        {has('file.save') && <Option name="Save now" k="Ctrl+S" run={saveFile} />}
        {has('file.save') && <Option name="Download copy" run={downloadCopy} />}
        {has('library.composite') && <Option name="Composites and materials" run={() => openLibrary('composites')} />}
        {import.meta.env.DEV && <><div class="hr" /><Option name="Test: 50 quick changes" run={test50Changes} /></>}
        <Files title="Projects" list={files.value.others} words={nameOf} />
        <Files title="Earlier versions, open as a copy" list={files.value.copies} words={timeOf} />
      </>;
    },
  });
}

export function ProjectCorner() {
  const s = live(app.files.state).value, two = s.at === 'two-versions', needPerm = s.at === 'browser-only' && !!s.needsPermission, failed = s.at === 'browser-only' && !!s.failed;
  if (s.at === 'two-versions' && lastStateAt !== 'two-versions') twoOpen.value = true;
  if (s.at === 'browser-only' && s.failed && !lastFailed) say.value = s.why;
  lastStateAt = s.at;
  lastFailed = failed;
  rev.value;
  const back = !onSheet.value && fromSheet.value ? sheets.value.find((x) => x.id === fromSheet.value) : null;
  return <div class="quiet g2" id="tl" ref={(e) => { if (e) { const w = e.offsetWidth + 8; if (w !== corner.peek()) corner.value = w; } }}>
    <button class="q g2" aria-label={`Project: ${app.store.project.header.name}. Back to projects`} data-tip="All projects" onClick={() => { void goHome(); }}><b>{app.store.project.header.name}</b></button>
    <button class={`q ic g2 ${menu.value?.id === 'file' ? 'open' : ''}`} aria-haspopup="menu" aria-label="Project menu" data-tip="Project menu" onClick={(e) => openProject(e.currentTarget)}><Icon name="down" small /></button>
    <button class="q ic g2" disabled={!undoable.value} aria-label="Undo" data-tip="Undo" data-key="Ctrl+Z" onClick={() => step(true)}><Icon name="undo" small /></button>
    <button class="q ic g2" disabled={!redoable.value} aria-label="Redo" data-tip="Redo" data-key="Ctrl+Y" onClick={() => step(false)}><Icon name="redo" small /></button>
    <button class={`q g2 st ${failed ? 'warn' : two || needPerm ? 'note' : ''}`} data-tip={s.at === 'browser-only' ? s.why : undefined} aria-live="polite" onClick={() => {
      if (two) twoOpen.value = !twoOpen.value;
      else if (needPerm) connectDrive(false);
      else app.files.saveNow();
    }}>{saveLabel(s)}</button>
    {back && <button class="q g2 back-sheet" aria-label={`Back to ${back.number}`} data-tip={`Return to ${back.number} ${back.name}`} onClick={() => openSaved(back)}>Back to {back.number}</button>}
  </div>;
}

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
/** Opens once by itself. It can be closed, and drawing goes on. */
export function TwoVersions() {
  const s = live(app.files.state).value;
  if (s.at !== 'two-versions' || !twoOpen.value) return null;
  const choose = (which: 'mine' | 'theirs') => app.files.choose(which).catch((e) => { say.value = String(e?.message ?? e); });
  const line = (name: string, t: number, which: 'mine' | 'theirs') => <div class="ver"><div>{name}<small>{when(t)}</small></div>
    <button class={`act g2 ${which === 'mine' ? 'main' : ''}`} onClick={() => choose(which)}>Continue this one</button></div>;
  return <div id="two" class="surface g2 pop" role="dialog" aria-label="Two versions">
    <h1>{app.store.project.header.name} was changed in two places</h1><p>Both are kept. Which one do you want to continue?</p>
    {s.error && <p class="warn">{s.error}</p>}
    {line('This window', s.mine.modified, 'mine')}{line('The other one', s.theirs.modified, 'theirs')}
    <button class="btn g2" aria-label="Close" onClick={() => { twoOpen.value = false; }}><Icon name="cross" small /></button></div>;
}
