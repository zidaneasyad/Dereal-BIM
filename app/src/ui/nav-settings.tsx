/** Inline settings for navigator items: storeys, sections, elevations, saved views and layouts. Loaded when opened. */
import { signal } from '@preact/signals';
import type { ArgValue, Id, Json, SheetRecord, StoryRecord, StoryType, ViewRecord } from '../contracts';
import { storyComboOf, storyTypeOf } from '../core/stories';
import { STORY_DEFAULTS, STORY_TYPES, styles } from '../library/start';
import { Field, Num, Option, Row, Seg, Switch } from './fields';
import { Icon } from './icons';
import { SCALES, lookNow, styleName } from './lists';
import { app, call, combos, has, onSheet, openView, rev, run, session, show, stories } from './state';

const openPick = signal<string | null>(null);
const confirmDelete = signal<Id | null>(null);

const elementCount = (id: Id) => {
  let n = 0;
  for (const r of app.store.project.records.values()) if ('shape' in r && r.story === id) n++;
  return n;
};

function InlinePick({ id, label, value, list, set }: { id: string; label: string; value: string | null; list: readonly { v: string; name: string }[]; set(v: string): void }) {
  const open = openPick.value === id, cur = list.find((x) => x.v === value)?.name ?? 'None';
  return <>
    <Row label={label}><button class="fld g2" aria-expanded={open} onClick={() => { openPick.value = open ? null : id; }}><span class="nm">{cur}</span><Icon name="down" small /></button></Row>
    {open && <div class="in">{list.map((x) => <Option key={x.v} name={x.name} on={x.v === value} run={() => { openPick.value = null; set(x.v); }} />)}</div>}
  </>;
}

/** Inline text field that can also be cleared. */
function TextRow({ label, value, placeholder, set }: { label: string; value: string; placeholder?: string; set(v: string): void }) {
  return <Row label={label}><input key={value} class="fld g2" aria-label={label} defaultValue={value} placeholder={placeholder} spellcheck={false} autocomplete="off"
    onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== value) set(v); }}
    onKeyDown={(e) => {
      if (e.key === 'Enter') e.currentTarget.blur();
      else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = value; e.currentTarget.blur(); }
    }} /></Row>;
}

export function StorySettings({ story, close }: { story: StoryRecord; close(): void }) {
  const type = storyTypeOf(story), preset = STORY_DEFAULTS[type], count = elementCount(story.id), only = stories.value.length < 2;
  const edit = (args: Record<string, ArgValue>) => !!run(call('story.edit', { do: 'edit', story: story.id, ...args }))?.ok;
  const traceList = [
    { v: 'below', name: 'Below' }, { v: 'above', name: 'Above' }, { v: 'off', name: 'Off' },
    ...stories.value.filter((s) => s.id !== story.id).map((s) => ({ v: s.id, name: s.name })),
  ];
  return <div class="more">
    <Row label="Name"><Field label="Storey name" text={story.name} take={(name) => (name.trim() && edit({ name: name.trim() }) ? name.trim() : null)} /></Row>
    <InlinePick id={`${story.id}.t`} label="Type" value={type} list={STORY_TYPES.map((t) => ({ v: t, name: STORY_DEFAULTS[t].label }))} set={(t) => edit({ type: t as StoryType })} />
    <Row label="Level"><Num label="Level" value={story.level} set={(v) => edit({ level: v })} /></Row>
    <Row label="Height"><Num label="Height" value={story.height} min={100} max={30000} set={(v) => edit({ height: v })} /></Row>
    {preset.mode !== 'top' && <Row label="Cut"><Num label="Cut height" value={story.cut ?? preset.cut ?? 1100} min={-10000} max={30000} set={(v) => edit({ cut: v })} /></Row>}
    <InlinePick id={`${story.id}.r`} label="Trace" value={story.trace ?? preset.trace} list={traceList} set={(v) => edit({ trace: v })} />
    <InlinePick id={`${story.id}.l`} label="Layers" value={storyComboOf(story, app.store) ?? null} list={combos.value.map((c) => ({ v: c.id, name: c.name }))} set={(v) => edit({ combo: v })} />
    <div>
      <button class="act g2" onClick={() => run(call('story.edit', { do: 'addAbove', story: story.id }))}>Add above</button>
      <button class="act g2" onClick={() => run(call('story.edit', { do: 'addBelow', story: story.id }))}>Add below</button>
      {!only && (confirmDelete.value === story.id
        ? <button class="act main g2" onClick={() => { confirmDelete.value = null; close(); run(call('story.edit', { do: 'delete', story: story.id, force: true })); }}>Delete {count} element{count === 1 ? '' : 's'}</button>
        : <button class="act g2" onClick={() => { if (count) confirmDelete.value = story.id; else { close(); run(call('story.edit', { do: 'delete', story: story.id })); } }}>Delete</button>)}
    </div>
  </div>;
}

export function SectionSettings({ id, close }: { id: Id; close(): void }) {
  rev.value;
  const el = app.store.element(id);
  if (!el) return null;
  const r = app.resolve(el), put = (set: Record<string, Json>) => !!run(call('edit.settings', { els: [id], set }))?.ok;
  return <div class="more">
    <Row label="Name"><Field label="Marker name" text={String(r.set.name ?? '')} take={(name) => (name.trim() && put({ name: name.trim() }) ? name.trim() : null)} /></Row>
    <Row label="Looks"><Seg label="Looks side" value={String(r.set.looks ?? 'left')} list={[{ v: 'left', name: 'Left' }, { v: 'right', name: 'Right' }]} set={(looks) => put({ looks })} /></Row>
    <Row label="Depth"><Num label="Depth" value={Number(r.set.depth ?? 0)} min={0} max={1000000} show={(v) => (v ? show(v) : 'Everything')} set={(depth) => put({ depth })} /></Row>
    <Row label="Width"><Seg label="Width" value={String(r.set.width ?? 'everything')} list={[{ v: 'everything', name: 'All' }, { v: 'line', name: 'Line' }]} set={(width) => put({ width })} /></Row>
    <Row label="Marker"><Seg label="Marker" value={String(r.set.marker ?? 'section')} list={[{ v: 'section', name: 'Section' }, { v: 'elevation', name: 'Elevation' }]} set={(marker) => put({ marker })} /></Row>
    <Row label="Room labels"><Switch label="Room labels" on={r.set.roomLabels !== false} set={(roomLabels) => put({ roomLabels })} /></Row>
    <div>
      {has('edit.delete') && <button class="act g2" onClick={() => { close(); run(call('edit.delete', { els: [id] })); }}>Delete</button>}
    </div>
  </div>;
}

export function ViewSettings({ view, close }: { view: ViewRecord; close(): void }) {
  const ref = { view: view.id };
  const patch = (state: { readonly [k: string]: ArgValue }) => !!run(call('view.update', { ...ref, state: state as unknown as Json }))?.ok;
  return <div class="more">
    {has('view.rename') && <Row label="Name"><Field label="View name" text={view.name} take={(name) => (name.trim() && run(call('view.rename', { ...ref, name: name.trim() }))?.ok ? name.trim() : null)} /></Row>}
    {has('view.rename') && <TextRow label="Folder" value={view.folder ?? ''} placeholder="None" set={(folder) => run(call('view.rename', { ...ref, folder }))} />}
    {has('view.update') && <>
      {view.view !== '3d' && <InlinePick id={`${view.id}.sc`} label="Scale" value={String(view.scale)} list={SCALES.map((s) => ({ v: String(s), name: `1:${s}` }))} set={(v) => {
        const scale = Number(v);
        if (patch({ scale }) && openView.value === view.id) session.setView({ scale });
      }} />}
      <InlinePick id={`${view.id}.cb`} label="Layers" value={view.combo} list={combos.value.map((c) => ({ v: c.id, name: c.name }))} set={(combo) => {
        run(call('layer.combination', { do: 'apply', name: combo }), call('view.update', { ...ref, state: { combo } as unknown as Json }));
      }} />
      <InlinePick id={`${view.id}.st`} label="Style" value={view.style} list={styles.map((s) => ({ v: s.id, name: styleName(s.id) }))} set={(style) => {
        if (patch({ style }) && openView.value === view.id && has('view.style')) run(call('view.style', { style }));
      }} />
      {view.view !== '3d' && view.view !== 'iso' && <Row label="Room labels"><Switch label="Room labels" on={view.roomLabels !== false} set={(roomLabels) => patch({ roomLabels })} /></Row>}
    </>}
    <div>
      {has('view.update') && !onSheet.value && <button class="act g2" onClick={() => { openView.value = view.id; patch(lookNow()); }}>Update to what I see</button>}
      {has('view.duplicate') && <button class="act g2" onClick={() => run(call('view.duplicate', ref))}>Duplicate</button>}
      {has('view.delete') && <button class="act g2" onClick={() => { close(); run(call('view.delete', ref)); }}>Delete</button>}
    </div>
  </div>;
}

const PAPERS = ['A4', 'A3', 'A2', 'A1', 'A0'] as const;

export function LayoutSettings({ sheet, close }: { sheet: SheetRecord; close(): void }) {
  const ref = { sheet: sheet.id };
  const change = (args: { readonly [k: string]: ArgValue }) => !!run(call('sheet.rename', { ...ref, ...args }))?.ok;
  return <div class="more">
    {has('sheet.rename') && <>
      <Row label="Name"><Field label="Layout name" text={sheet.name} take={(name) => (name.trim() && change({ name: name.trim() }) ? name.trim() : null)} /></Row>
      <Row label="Number"><Field label="Layout number" text={sheet.number} take={(number) => (number.trim() && change({ number: number.trim() }) ? number.trim() : null)} /></Row>
      <InlinePick id={`${sheet.id}.pp`} label="Paper" value={sheet.paper} list={PAPERS.map((p) => ({ v: p, name: p }))} set={(paper) => change({ paper })} />
      <Row label="Direction"><Seg label="Direction" value={sheet.portrait ? 'portrait' : 'landscape'} list={[{ v: 'landscape', name: 'Landscape' }, { v: 'portrait', name: 'Portrait' }]}
        set={(d) => change({ portrait: d === 'portrait' })} /></Row>
    </>}
    <div>
      {has('sheet.duplicate') && <button class="act g2" onClick={() => run(call('sheet.duplicate', ref))}>Duplicate</button>}
      {has('sheet.delete') && <button class="act g2" onClick={() => { close(); run(call('sheet.delete', ref)); }}>Delete</button>}
    </div>
  </div>;
}
