/** The settings panel while a sheet is open, and the publisher sets. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { ArgValue, Id, PublisherRecord, SheetRecord, ViewRecord } from '../contracts';
import { chosen, panning, placing } from '../sheet/canvas';
import { ensureMasterCommands, fieldsInMaster, missingFields, resolveMaster } from '../sheet/master';
import { PAPER, projectFields, titleFields } from '../sheet/paper';
import { extent, fit3dFrame, problemsOn, scaleOf } from '../sheet/view';
import { Field, Num, Option, Pick, Row, Seg, Switch } from './fields';
import { Icon } from './icons';
import { masterUi, toLayout } from './later';
import { LookPicker } from './look';
import { app, BUILTIN_MASTER_ID, call, fold, labelOf, masters, menu, news, onSheet, openMaster, parseDeg, publishing, rev, run, say, sections, setting, sheets, stories, toggleMenu, views } from './state';
import './sheet.css';

export { chosen, createSheetCanvas, panning, placing } from '../sheet/canvas';

/** Like a field, but it can be emptied. */
function Words({ label, value, set }: { label: string; value: string; set(v: string): void }) {
  return <Row label={label}><input key={value} class="fld g2" aria-label={label} defaultValue={value} spellcheck={false} autocomplete="off"
    onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== value) set(v); }}
    onKeyDown={(e) => {
      if (e.key === 'Enter') e.currentTarget.blur();
      else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = value; e.currentTarget.blur(); }
    }} /></Row>;
}

const Part = ({ title, children }: { title: string; children: ComponentChildren }) => <section class="sec sheet"><h2>{title}</h2>{children}</section>;

const SCALES = [20, 50, 100, 200];

const busy = signal(false);
async function making(job: () => Promise<void>) {
  busy.value = true;
  publishing.value = null;
  try { await job(); } catch (e) {
    console.error(e);
    say.value = `The PDF could not be made: ${e instanceof Error ? e.message : e}`;
    news.value = { k: 'trouble' };
  }
  busy.value = false;
  publishing.value = false;
}
const publishPdf = (sheet: SheetRecord) => making(async () => {
  const p = await import('../sheet/publish');
  p.download(await p.publish(app, [sheet.id]), p.fileName('{project} {number} {name}', app.store.project, sheet));
});

function Frame({ sheet, frameKey }: { sheet: SheetRecord; frameKey: string }) {
  rev.value;
  const p = sheet.placed.find((x) => x.key === frameKey), v = p && app.store.get(p.view) as ViewRecord | undefined;
  if (!p || !v) return null;
  const set = (args: { readonly [arg: string]: ArgValue }) => !!run(call('sheet.setPlaced', { sheet: sheet.id, key: p.key, ...args }))?.ok;
  const scale = scaleOf(app, p);
  return <Part title={v.name}>
    {v.view !== '3d' && <>
      <Row label="Scale"><Seg label="Scale" value={scale} set={(s) => set({ scale: s })} list={SCALES.map((s) => ({ v: s, name: `1:${s}` }))} /></Row>
      <Row label="Other scale 1:"><Field label="Scale, 1 to" text={String(scale)} take={(t) => { const n = parseDeg(t.replace(/^1\s*:/, '')); return n !== null && n >= 1 && set({ scale: n }) ? String(n) : null; }} /></Row>
    </>}
    <Row label="Caption"><Switch label="Caption" on={p.caption !== ''} set={(on) => set({ caption: on ? null : '' })} /></Row>
    {p.caption !== '' && <Words key={p.key} label="Words" value={p.caption ?? v.name} set={(caption) => set({ caption: caption || null })} />}
    <Row label="Width"><Num label="Width" value={p.size[0]} min={10} set={(w) => set({ size: [w, p.size[1]] })} show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg} step={1} unit="mm" /></Row>
    <Row label="Height"><Num label="Height" value={p.size[1]} min={10} set={(h) => set({ size: [p.size[0], h] })} show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg} step={1} unit="mm" /></Row>
    <LookPicker value={v.style} onPick={(s) => {
      if (s.id !== v.style) run(call('view.update', { view: v.id, state: { style: s.id } as never }));
      (app.style as { value: typeof s }).value = s;
    }} />
    <button class="act g2" aria-pressed={panning.value} onClick={() => { panning.value = !panning.value; }}>{panning.value ? 'Stop moving' : 'Move drawing'}</button>{' '}
    <button class="act g2" onClick={() => {
      if (v.view === '3d') {
        const fitted = fit3dFrame(app, v, p.size);
        if (fitted) set({ centre: [...fitted.centre], centreZ: fitted.centreZ, scale: fitted.scale });
      } else {
        const e = extent(app, v, scale);
        set({ centre: e.centre, ...(e.centreZ !== undefined && { centreZ: e.centreZ }) });
      }
    }}>Centre again</button>{' '}
    <button class="act g2" onClick={() => { panning.value = false; chosen.value = null; run(call('sheet.unplace', { sheet: sheet.id, key: p.key })); }}>Remove from sheet</button>
  </Part>;
}

const MARK = { plan: '2D', '3d': '3D', iso: 'Iso', section: 'Section' };

/** Which saved views are already placed on any layout, and which sheet number they appear on. */
function placedMap(): Map<Id, string> {
  const m = new Map<Id, string>();
  for (const s of sheets.value) for (const p of s.placed) if (!m.has(p.view)) m.set(p.view, s.number);
  return m;
}

/** Popover menu to add a saved view, storey plan, or section onto the open layout in one click. */
export function openAddViewMenu(by: Element, sheet: SheetRecord) {
  toggleMenu({
    id: 'addview', by, place: 'down', width: 256,
    body: () => {
      const used = placedMap(), m = toLayout.value;
      const place = (item: Parameters<NonNullable<typeof m>['addViewToOpenSheet']>[0]) => {
        if (m) m.addViewToOpenSheet(item, sheet);
      };
      return <>
        {views.value.length > 0 && <>
          <div class="cap">Saved views</div>
          {views.value.map((v) => {
            const on = used.get(v.id);
            return <Option key={v.id} name={on ? `${v.name} · ${on}` : v.name} k={MARK[v.view]} on={!!on} run={() => place({ kind: 'view', id: v.id })} />;
          })}
        </>}
        {stories.value.length > 0 && <>
          {views.value.length > 0 && <div class="hr" />}
          <div class="cap">Storeys</div>
          {stories.value.map((st) => <Option key={st.id} name={st.name} k="2D" run={() => place({ kind: 'story', id: st.id })} />)}
        </>}
        {sections.value.length > 0 && <>
          <div class="hr" />
          <div class="cap">Sections and elevations</div>
          {sections.value.map((sc) => <Option key={sc.id} name={sc.name} run={() => place({ kind: 'section', id: sc.id })} />)}
        </>}
      </>;
    },
  });
}

/** Quiet one-line helper shown on an empty layout, with an "Add view" button. */
export function EmptySheet() {
  rev.value;
  const sheet = sheets.value.find((s) => s.id === onSheet.value);
  if (!sheet || sheet.placed.length > 0) return null;
  return <div class="empty-sheet surface g2" role="region" aria-label="Empty layout">
    <span>This layout is empty. Add a view to place it on the paper.</span>
    <button class="act main g2" onClick={(e) => openAddViewMenu(e.currentTarget, sheet)}>Add view</button>
  </div>;
}

export function SheetPanel() {
  rev.value;
  const sheet = sheets.value.find((s) => s.id === onSheet.value);
  if (!sheet) return null;
  ensureMasterCommands(app.commands.specs);
  const id = sheet.id, fields = titleFields(app.store.project, sheet, ''), shared = projectFields(app.store.project);
  const activeMaster = resolveMaster(app.store.project, sheet);
  const usedFields = fieldsInMaster(app.store.project, activeMaster);
  const emptyFields = missingFields(app.store.project, activeMaster, sheet, '');
  const customKeys = usedFields.filter((k) => !['project', 'client', 'drawnBy', 'drawing', 'name', 'number', 'scale', 'date', 'sheetOf'].includes(k));
  const fieldLabel = (k: string) => ({ project: 'Project', client: 'Client', address: 'Address', architect: 'Architect', drawnBy: 'Drawn by', checked: 'Checked', number: 'Sheet number', name: 'Sheet name', drawing: 'Drawing', scale: 'Scale', date: 'Date', revision: 'Revision', sheetOf: 'Sheet x of y' } as Record<string, string>)[k] ?? k;
  const change = (cmd: string, args: { readonly [arg: string]: ArgValue }) => run(call(cmd, { sheet: id, ...args }));
  const switchMaster = (masterId: Id) => {
    const before = new Map(sheet.placed.map((p) => [p.key, p.at.join(',') + '|' + p.size.join(',')]));
    const res = change('sheet.master', { master: masterId });
    if (res?.ok) {
      const after = sheets.value.find((s) => s.id === id);
      const moved = after ? after.placed.filter((p) => before.get(p.key) !== p.at.join(',') + '|' + p.size.join(',')).length : 0;
      if (moved) say.value = `${moved} view${moved > 1 ? 's' : ''} moved inside the new drawing area.`;
    }
  };
  const title = (values: { readonly [k: string]: string | boolean | null }) => change('sheet.title', { values });
  const used = placedMap();
  const MT = masterUi.value?.MasterThumb;
  const add = <Part title="Views">
    <div class="sheet-add">
      <button class="act main g2" onClick={(e) => openAddViewMenu(e.currentTarget, sheet)}>Add view</button>
    </div>
    {views.value.map((v) => {
      const on = used.get(v.id);
      return <Option key={v.id} name={v.name} k={on ? `${on} · ${MARK[v.view]}` : MARK[v.view]} on={placing.value === v.id}
        run={() => { chosen.value = null; panning.value = false; placing.value = placing.value === v.id ? null : v.id; }} />;
    })}
    <p>{!views.value.length ? 'No saved views yet. Use Add view above, or To layout from any drawing.' : placing.value ? 'Click on the paper to place it.' : ''}</p>
  </Part>;
  return <>
    <header><h1>Layout</h1><span class="id">{sheet.number}</span><button class={`btn g2 ${setting('workspace.panelSide') === 'left' ? 'flip' : ''}`} aria-label="Collapse properties" data-tip="Collapse properties" onClick={() => fold('props')}><Icon name="chev" small /></button></header>
    {!sheet.placed.length && add}
    {chosen.value && <Frame sheet={sheet} frameKey={chosen.value} />}
    {panning.value && <p class="hint">Click to take hold of the drawing, then click to put it down.</p>}
    {sheet.placed.length > 0 && add}
    <Part title="Master">
      <div class="master-grid">
        {masters.value.map((m) => {
          const on = (sheet.master ?? BUILTIN_MASTER_ID) === m.id;
          return <button key={m.id} class={`btn g2 master-card ${on ? 'on' : ''}`}
            aria-label={m.name} aria-pressed={on} onClick={() => switchMaster(m.id)}>
            <span class="master-pic">{MT ? <MT master={m} sheet={sheet} /> : null}</span>
            <span class="nm">{m.name}</span>
          </button>;
        })}
      </div>
      <button class="act g2" onClick={() => openMaster(sheet.master ?? BUILTIN_MASTER_ID)}>Edit master</button>
    </Part>
    <Part title="This layout">
      <Words key={`${id}name`} label="Name" value={sheet.name} set={(name) => { if (name) change('sheet.rename', { name }); }} />
      <Words key={`${id}number`} label="Number" value={sheet.number} set={(number) => change('sheet.rename', { number })} />
      <Row label="Paper"><Pick label="Paper" value={sheet.paper} list={Object.keys(PAPER).map((v) => ({ v, name: v }))} set={(paper) => change('sheet.rename', { paper })} /></Row>
      <Row label="Direction"><Seg label="Direction" value={sheet.portrait ? 'portrait' : 'landscape'} list={[{ v: 'landscape', name: 'Landscape' }, { v: 'portrait', name: 'Portrait' }]}
        set={(d) => change('sheet.rename', { portrait: d === 'portrait' })} /></Row>
      <Words key={`${id}drawing`} label="Drawing" value={fields.drawing} set={(v) => title({ drawing: v || null })} />
      <Words key={`${id}scale`} label="Scale" value={String(sheet.title?.scale ?? '')} set={(v) => title({ scale: v || null })} />
      <Words key={`${id}date`} label="Date" value={fields.date} set={(v) => title({ date: v || null })} />
      <Row label="North arrow"><Switch label="North arrow" on={sheet.title?.north !== false} set={(on) => title({ north: on ? null : false })} /></Row>
      <Row label="Scale bar"><Switch label="Scale bar" on={sheet.title?.scaleBar !== false} set={(on) => title({ scaleBar: on ? null : false })} /></Row>
    </Part>
    <Part title="All layouts">
      {([['project', 'Project'], ['client', 'Client'], ['drawnBy', 'Drawn by']] as const).map(([key, label]) =>
        <Words key={key} label={label} value={String(shared[key] ?? (key === 'project' ? app.store.project.header.name : ''))}
          set={(v) => run(call('sheet.project', { values: { [key]: v || null } }))} />)}
      {customKeys.map((key) =>
        <Words key={key} label={key} value={String(shared[key] ?? '')}
          set={(v) => run(call('sheet.project', { values: { [key]: v || null } }))} />)}
      {emptyFields.length > 0 && <p class="master-note">Empty: {emptyFields.map(fieldLabel).join(', ')}</p>}
    </Part>
    <div class="pdf"><button class="act main g2" disabled={busy.value} onClick={() => publishPdf(sheet)}>{busy.value ? 'Making the PDF' : 'PDF'}</button></div>
  </>;
}

// ───────────── publisher sets

export type PublisherDraft = Omit<PublisherRecord, 'k' | 'id'> & { readonly id?: Id };
const READY: PublisherDraft = { name: 'All layouts', sheets: 'all', files: 'one', fileName: '{project} {date}', colour: 'style' };

export function PublisherSettings({ set, onSaved, onDeleted }: { set: PublisherDraft; onSaved(id: Id): void; onDeleted(): void }) {
  rev.value;
  const sets = [...app.store.project.records.values()].filter((r): r is PublisherRecord => r.k === 'publisher' && !('shape' in r));
  const all = sheets.value, chosenSheets = set.sheets === 'all' ? all : all.filter((s) => set.sheets.includes(s.id));
  const save = (more: Partial<PublisherDraft>) => {
    const next = { ...set, ...more };
    if (run(call('publisher.save', { ...(set.id && { publisher: set.id }), name: next.name, sheets: next.sheets, files: next.files, fileName: next.fileName, colour: next.colour }))?.ok) {
      const id = set.id ?? [...app.store.project.records.values()].find((r): r is PublisherRecord => r.k === 'publisher' && !('shape' in r) && r.name === next.name)?.id;
      if (id) onSaved(id);
    }
  };
  const wrong = problemsOn(app, chosenSheets), n = wrong.length;
  if (!all.length) return <div class="pub"><p>There are no layouts yet. Add a layout first.</p></div>;
  return <div class="pub">
    <Words key={`${set.id ?? 'ready'}name`} label="Set" value={set.name} set={(name) => { if (name && !sets.some((s) => s.name === name && s.id !== set.id)) save({ name }); }} />
    <Row label="Layouts"><Seg label="Layouts" value={set.sheets === 'all' ? 'all' : 'some'} list={[{ v: 'all', name: 'All' }, { v: 'some', name: 'Chosen' }]}
      set={(v) => save({ sheets: v === 'all' ? 'all' : all.map((s) => s.id) })} /></Row>
    {set.sheets !== 'all' && all.map((s) => <Row key={s.id} label={s.number}><span class="nm">{s.name}</span>
      <Switch label={`${s.number} ${s.name}`} on={set.sheets.includes(s.id)}
        set={(on) => save({ sheets: all.filter((x) => (x.id === s.id ? on : set.sheets.includes(x.id))).map((x) => x.id) })} /></Row>)}
    <Row label="Files"><Seg label="Files" value={set.files} list={[{ v: 'one' as const, name: 'One PDF' }, { v: 'each' as const, name: 'One each' }]} set={(files) => save({ files })} /></Row>
    <Words key={`${set.id ?? 'ready'}file`} label="File name" value={set.fileName} set={(fileName) => save({ fileName: fileName || READY.fileName })} />
    <p>{'{project} {number} {name} {date}'}</p>
    <Row label="Colour"><Seg label="Colour" value={set.colour} list={[{ v: 'style' as const, name: 'As drawn' }, { v: 'grey' as const, name: 'Grey' }]} set={(colour) => save({ colour })} /></Row>
    {set.id && <div class="acts"><button class="act g2" onClick={() => { run(call('publisher.delete', { publisher: set.id! })); onDeleted(); }}>Delete set</button></div>}
    {!chosenSheets.length && <p>Switch on at least one layout.</p>}
    {n > 0 && <p role="status">{n === 1 ? '1 element on these layouts has a problem' : `${n} elements on these layouts have a problem`}: {wrong.slice(0, 3).map(labelOf).join(', ')}{n > 3 && ' and more'}. You can still publish.</p>}
    <button class="act main g2 go" disabled={busy.value || !chosenSheets.length}
      onClick={() => making(async () => (await import('../sheet/publish')).publishSet(app, set, (part) => { publishing.value = part; }))}>{busy.value ? 'Publishing' : 'Publish'}</button>
  </div>;
}
