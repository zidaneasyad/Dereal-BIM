/** Navigator panel: storeys, sections, elevations, saved views, layouts and publisher sets. */
import { batch, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { ArgValue, Id, Json, Mm, PublisherRecord, SheetRecord, StoryRecord, ViewRecord } from '../contracts';
import { sortedStories, storyComboOf, storyTypeOf } from '../core/stories';
import { STORY_DEFAULTS } from '../library/start';
import { bands } from './docks';
import { Icon } from './icons';
import { context, masterUi, navSettings, sheet as sheetPart } from './later';
import type { NavContextRequest } from './context';
import { NameLine, VIEW, lookNow } from './lists';
import type { PublisherDraft } from './sheet';
import { fit } from './stage';
import { STUDY_LIST } from '../studies/index';
import { activePublisher, app, applyCombo, BUILTIN_MASTER_ID, call, fold, has, inSection, isOpen, live, masters, menu, modelView, nextAct, onMaster, onSchedule, onSheet, openMaster, openSaved, openSchedule, openSection, openView, publishers, rev, run, sections, session, setting, sheets, show, size, stories, storyId, viewName, views } from './state';
import type { LayoutItem } from './to-layout';
import { itemOf, use } from './tools';

const NAV_KEY = 'bim-studio.nav';
const folded = signal<{ readonly [g: string]: boolean }>((() => {
  try { return JSON.parse(localStorage.getItem(NAV_KEY) ?? '{}'); } catch { return {}; }
})());
const isGroupOpen = (id: string) => (id === 'masters' ? folded.value[id] === true : folded.value[id] !== false);
function toggleGroup(id: string) {
  folded.value = { ...folded.value, [id]: !isGroupOpen(id) };
  try { localStorage.setItem(NAV_KEY, JSON.stringify(folded.value)); } catch { /* kept for this window */ }
}

const metres = (v: Mm) => `${Math.abs(v) < 5 ? '±' : v > 0 ? '+' : '−'}${(Math.abs(v) / 1000).toFixed(2)}`;
const READY_PUB: PublisherDraft = { name: 'All layouts', sheets: 'all', files: 'one', fileName: '{project} {date}', colour: 'style' };

const unfolded = signal<Id | null>(null);
const naming = signal<string | null>(null);
const navPicked = signal<readonly LayoutItem[]>([]);
const keyOf = (x: LayoutItem) => `${x.kind}:${'id' in x ? x.id : ''}`;
const isPicked = (item: LayoutItem) => navPicked.value.some((x) => keyOf(x) === keyOf(item));
const openItemSettings = (id: Id) => { activePublisher.value = null; unfolded.value = id; };
function bindRow(lay: LayoutItem | null, onOpen: () => void, req: Omit<NavContextRequest, 'x' | 'y' | 'onOpen' | 'layoutItems' | 'onRename' | 'onSettings'> & { readonly rename?: string | false; readonly settings?: () => void }) {
  const picked = !!lay && isPicked(lay);
  return {
    picked,
    onClick: (e: MouseEvent) => {
      if (lay && (e.ctrlKey || e.metaKey || e.shiftKey)) { navPicked.value = picked ? navPicked.value.filter((x) => keyOf(x) !== keyOf(lay)) : [...navPicked.value, lay]; return; }
      navPicked.value = [];
      onOpen();
    },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault(); e.stopPropagation();
      const layoutItems = lay ? (picked && navPicked.value.length > 1 ? navPicked.value : [lay]) : undefined;
      const { rename, settings, ...rest } = req;
      context.call((m) => m.openNavContext({
        x: e.clientX, y: e.clientY, ...rest, onOpen, ...(layoutItems && { layoutItems }),
        ...(rename !== false && { onRename: () => { naming.value = rename ?? rest.id; } }),
        onSettings: settings ?? (() => openItemSettings(rest.id)),
      }));
    },
  };
}

export function goToStory(id: Id) {
  const prev = app.store.get(session.view.value.story) as StoryRecord | undefined;
  const next = app.store.get(id) as StoryRecord | undefined;
  if (!next || next.k !== 'story') return;
  const wasSheet = !!(onSheet.value || onMaster.value), wasSec = !!inSection.value;
  batch(() => {
    openView.value = null;
    activePublisher.value = null;
    if (wasSheet) session.setStage({ at: 'model' });
    session.setView({
      ...((wasSheet || wasSec) && modelView),
      name: wasSheet || wasSec ? 'plan' : session.view.value.name,
      section: undefined,
      story: id,
    });
    const prevCombo = prev ? storyComboOf(prev, app.store) : undefined;
    const nextCombo = storyComboOf(next, app.store);
    if (nextCombo && nextCombo !== prevCombo) applyCombo(nextCombo);
  });
}

export function stepStory(dir: 1 | -1) {
  rev.value;
  const list = sortedStories(app.store), i = list.findIndex((s) => s.id === session.view.value.story);
  const next = list[i + dir];
  if (next) goToStory(next.id);
}

export const toggleTrace = () => session.setView({ traceOn: !session.view.value.traceOn });

const groupedViews = () => {
  const all = views.value;
  return all.flatMap((v, i) => (!v.folder ? [v] : all.findIndex((w) => w.folder === v.folder) === i ? all.filter((w) => w.folder === v.folder) : []));
};
const publisherList = (): readonly PublisherDraft[] => (publishers.value.length ? publishers.value : [READY_PUB]);

/** PageDown / PageUp: walks through storeys, sections, elevations, saved views, layouts and publisher sets in navigator order. */
export function walkNav(by: number) {
  rev.value;
  type Entry = { readonly key: string; open(): void };
  const list: Entry[] = [
    ...sortedStories(app.store).reverse().map((s): Entry => ({ key: `st:${s.id}`, open: () => goToStory(s.id) })),
    ...sections.value.filter((s) => s.kind === 'section').map((s): Entry => ({ key: `sc:${s.id}`, open: () => { openSection(s.id, () => fit()); } })),
    ...sections.value.filter((s) => s.kind === 'elevation').map((s): Entry => ({ key: `sc:${s.id}`, open: () => { openSection(s.id, () => fit()); } })),
    ...groupedViews().map((v): Entry => ({ key: `vw:${v.id}`, open: () => openSaved(v) })),
    ...sheets.value.map((s): Entry => ({ key: `sh:${s.id}`, open: () => openSaved(s) })),
    ...publisherList().map((p): Entry => ({ key: `pb:${p.id ?? 'ready'}`, open: () => { activePublisher.value = p.id ?? 'ready'; } })),
  ];
  if (!list.length) return;
  const cur = activePublisher.value ? `pb:${activePublisher.value}`
    : onSheet.value ? `sh:${onSheet.value}`
    : openView.value ? `vw:${openView.value}`
    : inSection.value ? `sc:${inSection.value}`
    : `st:${storyId.value}`;
  const at = list.findIndex((x) => x.key === cur);
  const next = list[at < 0 ? (by > 0 ? 0 : list.length - 1) : (at + by + list.length) % list.length];
  next?.open();
}

// ───────────── navigator group and rows

function Group({ id, title, count, addTip, onAdd, children }: { id: string; title: string; count: number; addTip?: string; onAdd?: () => void; children: ComponentChildren }) {
  const on = isGroupOpen(id);
  return <section class={on ? 'sec nav-g open' : 'sec nav-g'}>
    <div class="nav-hd">
      <button class="nav-tog" aria-expanded={on} onClick={() => toggleGroup(id)}>
        <Icon name="chev" small /><span class="nm">{title}</span>{!on && count > 0 && <em>{count}</em>}
      </button>
      {onAdd && <button class="btn g2" aria-label={addTip} data-tip={addTip} onClick={() => { if (!on) toggleGroup(id); onAdd(); }}><Icon name="plus" small /></button>}
    </div>
    {on && <div class="nav-body">{children}</div>}
  </section>;
}

type Saved = ViewRecord | SheetRecord;

function SavedRow({ r, list }: { r: Saved; list: readonly Saved[] }) {
  const now = !activePublisher.value && r.id === (onSheet.value ?? openView.value), at = list.indexOf(r), k = r.k, ref = { [k]: r.id };
  const says = r.k === 'view' ? (r.view === '3d' ? VIEW[r.view] : `${VIEW[r.view]} · 1:${r.scale}`) : `${r.paper}${r.portrait ? ' P' : ''}`;
  const open = unfolded.value === r.id, ns = open ? navSettings.value : null;
  const move = (by: number) => {
    run(call(`${k}.order`, { ...ref, order: at + by }));
    if (k === 'sheet') nextAct.value = { label: 'Renumber layouts', run: () => masterUi.call((mu) => mu.renumberLayouts()) };
  };
  if (naming.value === r.id) return <NameLine start={r.name} label="Name" done={(name) => { naming.value = null; if (name && name !== r.name) run(call(`${k}.rename`, { ...ref, name })); }} />;
  const onKey = (e: KeyboardEvent) => {
    if (!e.altKey || !has(`${k}.order`)) return;
    if (e.key === 'ArrowUp' && at > 0) { e.preventDefault(); move(-1); }
    else if (e.key === 'ArrowDown' && at < list.length - 1) { e.preventDefault(); move(1); }
  };
  const close = () => { unfolded.value = null; };
  const inUse = r.k === 'view' && sheets.value.some((s) => s.placed.some((p) => p.view === r.id));
  const row = bindRow(r.k === 'view' ? { kind: 'view', id: r.id } : null, () => openSaved(r), {
    row: r.k === 'view' ? 'view' : 'sheet', id: r.id,
    ...(!has(`${k}.rename`) && { rename: false as const }),
    ...(has(`${k}.duplicate`) && { onDuplicate: () => { run(call(`${k}.duplicate`, ref)); } }),
    ...(has(`${k}.delete`) && !inUse && { onDelete: () => { run(call(`${k}.delete`, ref)); } }),
  });
  return <div class={open ? 'saved open g2' : 'saved g2'}>
    <div class="line">
      <button class={`mi g2 ${now ? 'on' : ''} ${row.picked ? 'picked' : ''}`} aria-current={now ? 'true' : undefined}
        onClick={row.onClick} onContextMenu={row.onContextMenu}
        onDblClick={() => { if (has(`${k}.rename`)) naming.value = r.id; }} onKeyDown={onKey}>
        <span class="nm">{r.k === 'sheet' ? `${r.number} ${r.name}` : r.name}</span><span class="k">{says}</span>
      </button>
      <span class="nav-acts">
        {has(`${k}.order`) && list.length > 1 && <>
          <button class="btn g2 nav-mv" aria-label={`Move ${r.name} up`} data-tip="Move up" disabled={at === 0} onClick={() => move(-1)}><Icon name="down" small /></button>
          <button class="btn g2" aria-label={`Move ${r.name} down`} data-tip="Move down" disabled={at === list.length - 1} onClick={() => move(1)}><Icon name="down" small /></button>
        </>}
        <button class="btn g2" aria-label={`Settings for ${r.name}`} aria-expanded={open} onClick={() => { activePublisher.value = null; unfolded.value = open ? null : r.id; }}><Icon name="dots3" small /></button>
      </span>
    </div>
    {open && ns && (r.k === 'view' ? <ns.ViewSettings view={r} close={close} /> : <ns.LayoutSettings sheet={r} close={close} />)}
  </div>;
}

function LookRows({ items }: { items: readonly { readonly id: Id; readonly name: string; readonly rawName: string }[] }) {
  return <>{items.map((s) => {
    const now = !activePublisher.value && s.id === inSection.value && !openView.value, open = unfolded.value === s.id, ns = open ? navSettings.value : null;
    if (naming.value === s.id) return <NameLine key={s.id} start={s.rawName} label="Name" done={(name) => {
      naming.value = null;
      if (name && name !== s.rawName) run(call('edit.settings', { els: [s.id], set: { name } }));
    }} />;
    const row = bindRow({ kind: 'section', id: s.id }, () => { openSection(s.id, () => fit()); }, {
      row: 'look', id: s.id,
      ...(has('edit.delete') && { onDelete: () => { run(call('edit.delete', { els: [s.id] })); } }),
    });
    return <div key={s.id} class={open ? 'saved open g2' : 'saved g2'}>
      <div class="line">
        <button class={`mi g2 ${now ? 'on' : ''} ${row.picked ? 'picked' : ''}`} aria-current={now ? 'true' : undefined}
          onClick={row.onClick} onContextMenu={row.onContextMenu}
          onDblClick={() => { naming.value = s.id; }}>
          <span class="nm">{s.name}</span>
        </button>
        <span class="nav-acts">
          <button class="btn g2" aria-label={`Settings for ${s.name}`} aria-expanded={open} onClick={() => { activePublisher.value = null; unfolded.value = open ? null : s.id; }}><Icon name="dots3" small /></button>
        </span>
      </div>
      {open && ns && <ns.SectionSettings id={s.id} close={() => { unfolded.value = null; }} />}
    </div>;
  })}</>;
}

const startTool = (id: string) => { const item = itemOf(id); if (item) use(item); };

export function Navigator() {
  rev.value;
  const side = setting('workspace.panelSide') === 'left' ? 'right' : 'left';
  const [, h] = size.value, top = bands.value.top;
  if (!isOpen('nav')) {
    return <button id="nav-strip" class={`strip surface g2 ${side === 'right' ? 'flip' : ''}`} aria-label="Show navigator" data-tip="Show navigator"
      style={{ [side]: '8px', top: `${top}px` }} onClick={() => fold('nav')}><Icon name="chev" small /></button>;
  }

  const storyList = sortedStories(app.store).reverse(), v = live(session.view).value, nowStory = storyId.value;
  const allLooks = sections.value;
  const secList = allLooks.filter((s) => s.kind === 'section');
  const elevList = allLooks.filter((s) => s.kind === 'elevation');
  const viewList = groupedViews();
  const sheetList = sheets.value;
  const pubList = publisherList();
  const PublisherSettings = activePublisher.value ? sheetPart.value?.PublisherSettings : null;
  const StorySettings = unfolded.value && storyList.some((s) => s.id === unfolded.value) ? navSettings.value?.StorySettings : null;

  const createSaved = (kind: 'view' | 'sheet', start: string, args: () => { readonly [k: string]: ArgValue }, label: string) =>
    <NameLine start={start} label={label} done={(name) => {
      naming.value = null;
      if (!name) return;
      const before = new Set([...views.value, ...sheets.value].map((r) => r.id));
      run(call(kind === 'view' ? 'view.save' : 'sheet.new', { name, ...args() }));
      if (kind === 'sheet') {
        const s = sheets.value.find((x) => !before.has(x.id));
        if (s) openSaved(s);
      } else {
        openView.value = views.value.find((x) => !before.has(x.id))?.id ?? openView.value;
      }
    }} />;

  const addPublisher = () => {
    const existing = publishers.value;
    if (!existing.length) run(call('publisher.save', { name: READY_PUB.name, sheets: READY_PUB.sheets, files: READY_PUB.files, fileName: READY_PUB.fileName, colour: READY_PUB.colour }));
    const used = [...app.store.project.records.values()].filter((r): r is PublisherRecord => r.k === 'publisher' && !('shape' in r)).map((r) => r.name);
    let n = 2;
    while (used.includes(`Set ${n}`)) n++;
    const name = `Set ${n}`;
    if (run(call('publisher.save', { name, sheets: 'all', files: 'one', fileName: READY_PUB.fileName, colour: 'style' }))?.ok) {
      activePublisher.value = publishers.value.find((r) => r.name === name)?.id ?? null;
    }
  };

  let viewFolder: string | undefined;
  const secTitle = allLooks.find((s) => s.id === inSection.value)?.name;

  return <aside id="nav" class="surface g2" aria-label="Navigator" style={{ [side]: '16px', top: `${top}px`, maxHeight: `${h - top - bands.value.bottom}px` }}>
    <header>
      <h1>Navigator</h1>
      <button class={`btn g2 ${side === 'left' ? 'flip' : ''}`} aria-label="Collapse navigator" data-tip="Collapse navigator" onClick={() => fold('nav')}><Icon name="chev" small /></button>
    </header>

    <Group id="storeys" title="Storeys" count={storyList.length} addTip="Add storey above" onAdd={() => run(call('story.edit', { do: 'addAbove' }))}>
      {storyList.map((s) => {
        const t = storyTypeOf(s), isNow = s.id === nowStory && !onSheet.value && !onMaster.value && !inSection.value && !openView.value && !activePublisher.value, open = unfolded.value === s.id;
        if (naming.value === s.id) return <NameLine key={s.id} start={s.name} label="Storey name" done={(name) => {
          naming.value = null;
          if (name && name !== s.name) run(call('story.edit', { do: 'rename', story: s.id, name }));
        }} />;
        const row = bindRow({ kind: 'story', id: s.id }, () => { menu.value = null; goToStory(s.id); }, {
          row: 'story', id: s.id,
          ...(storyList.length > 1 && { onDelete: () => { run(call('story.edit', { do: 'delete', story: s.id })); } }),
        });
        return <div key={s.id} class={open ? 'saved open g2' : 'saved g2'}>
          <div class="line">
            <button class={`mi g2 ${isNow ? 'on' : ''} ${row.picked ? 'picked' : ''}`} aria-current={isNow ? 'true' : undefined}
              onClick={row.onClick} onContextMenu={row.onContextMenu}
              onDblClick={() => { naming.value = s.id; }}>
              <span class="nm">{s.name}</span>
              <span class="k">{t !== 'floor' ? `${STORY_DEFAULTS[t].label} · ` : ''}{metres(s.level)} · {show(s.height)}</span>
            </button>
            <span class="nav-acts">
              <button class="btn g2" aria-label={`Settings for ${s.name}`} aria-expanded={open} onClick={() => { activePublisher.value = null; unfolded.value = open ? null : s.id; }}><Icon name="dots3" small /></button>
            </span>
          </div>
          {open && StorySettings && <StorySettings story={s} close={() => { unfolded.value = null; }} />}
        </div>;
      })}
      <div class="nav-opts">
        <button class={`nav-chip g2 ${v.traceOn ? 'on' : ''}`} aria-pressed={!!v.traceOn} data-tip="Trace other storey" data-key="Alt+F2" onClick={toggleTrace}>Trace</button>
        <button class={`nav-chip g2 ${v.showAbove !== false ? 'on' : ''}`} aria-pressed={v.showAbove !== false} onClick={() => session.setView({ showAbove: v.showAbove === false })}>Edges above</button>
      </div>
    </Group>

    <Group id="sections" title="Sections" count={secList.length} addTip="Draw section" onAdd={() => startTool('section.draw')}>
      <LookRows items={secList} />
    </Group>

    <Group id="elevations" title="Elevations" count={elevList.length} addTip="Draw elevation" onAdd={() => startTool('elevation.draw')}>
      <LookRows items={elevList} />
    </Group>

    <Group id="views" title="Saved views" count={viewList.length}
      addTip="Save this view" onAdd={!onSheet.value && has('view.save') ? () => { naming.value = '+view'; } : undefined}>
      {viewList.map((vw) => {
        const f = vw.folder, head = f && f !== viewFolder ? <div class="cap">{f}</div> : null;
        viewFolder = f;
        return <div key={vw.id} class={f ? 'in' : undefined}>{head}<SavedRow r={vw} list={viewList} /></div>;
      })}
      {naming.value === '+view' && createSaved('view', secTitle ?? (viewName.value === 'plan' ? `${stories.value.find((s) => s.id === nowStory)?.name ?? 'Floor 1'} plan` : viewName.value === '3d' ? 'Perspective 1' : 'Isometric 1'), () => ({ state: lookNow() as unknown as Json }), 'View name')}
    </Group>

    <Group id="sheets" title="Layouts" count={sheetList.length}
      addTip="New layout" onAdd={has('sheet.new') ? () => { naming.value = '+sheet'; } : undefined}>
      {sheetList.map((s) => <SavedRow key={s.id} r={s} list={sheetList} />)}
      {naming.value === '+sheet' && createSaved('sheet', 'Plan', () => ({}), 'Layout name')}
      <div class="in">
        <Group id="masters" title="Masters" count={masters.value.length} addTip="New master"
          onAdd={() => masterUi.call((mu) => { const nid = mu.duplicateMaster(BUILTIN_MASTER_ID); if (nid) openMaster(nid); })}>
          {masterUi.value && <masterUi.value.MastersList />}
        </Group>
      </div>
    </Group>

    <Group id="schedules" title="Schedules" count={STUDY_LIST.length}>
      {STUDY_LIST.map((st) => {
        const isNow = onSchedule.value === st.id;
        return <div key={st.id} class="line">
          <button class={`mi g2 ${isNow ? 'on' : ''}`} aria-current={isNow ? 'true' : undefined} onClick={() => openSchedule(st.id)}>
            <span class="nm">{st.name}</span>
          </button>
        </div>;
      })}
    </Group>

    <Group id="publishers" title="Publisher sets" count={pubList.length} addTip="New publisher set" onAdd={addPublisher}>
      {pubList.map((pub) => {
        const key = pub.id ?? 'ready', isNow = activePublisher.value === key;
        if (naming.value === `pub:${key}`) return <NameLine key={key} start={pub.name} label="Publisher set name" done={(name) => {
          naming.value = null;
          if (!name || name === pub.name || publishers.value.some((x) => x.name === name && x.id !== pub.id)) return;
          if (run(call('publisher.save', { ...(pub.id && { publisher: pub.id }), name, sheets: pub.sheets, files: pub.files, fileName: pub.fileName, colour: pub.colour }))?.ok && !pub.id) {
            const created = publishers.value.find((r) => r.name === name);
            if (created && isNow) activePublisher.value = created.id;
          }
        }} />;
        const row = bindRow(null, () => { unfolded.value = null; activePublisher.value = isNow ? null : key; }, {
          row: 'publisher', id: key, rename: `pub:${key}`,
          settings: () => { unfolded.value = null; activePublisher.value = key; },
          ...(pub.id && { onDelete: () => { run(call('publisher.delete', { publisher: pub.id! })); activePublisher.value = null; } }),
        });
        return <div key={key} class={isNow ? 'saved open g2' : 'saved g2'}>
          <div class="line">
            <button class={`mi g2 ${isNow ? 'on' : ''}`} aria-current={isNow ? 'true' : undefined}
              onClick={row.onClick} onContextMenu={row.onContextMenu}
              onDblClick={() => { naming.value = `pub:${key}`; }}>
              <span class="nm">{pub.name}</span>
              <span class="k">{pub.sheets === 'all' ? `${sheetList.length || 'All'}` : `${pub.sheets.length}`}</span>
            </button>
          </div>
          {isNow && PublisherSettings && <PublisherSettings set={pub} onSaved={(id) => { activePublisher.value = id; }} onDeleted={() => { activePublisher.value = null; }} />}
        </div>;
      })}
    </Group>
  </aside>;
}
