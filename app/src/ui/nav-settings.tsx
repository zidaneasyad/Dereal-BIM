/** Inline settings for navigator items: storeys, sections, elevations, saved views and layouts. Loaded when opened. */
import { signal } from '@preact/signals';
import type { ArgValue, Fade, Id, Json, SheetRecord, StoryRecord, StoryType, CutPlane, View3dCut, View3dLook, ViewRecord } from '../contracts';
import { cutsOf, isOpen } from '../core/slice';
import { storyComboOf, storyTypeOf } from '../core/stories';
import { STORY_DEFAULTS, STORY_TYPES } from '../library/start';
import { Field, Num, Option, Row, Seg, Switch } from './fields';
import { Icon } from './icons';
import { LookPicker } from './look';
import { cut3d } from './stage';
import { SCALES, lookNow } from './lists';
import { app, call, combos, cutChosen, has, inSection, live, menu, onSheet, openView, rev, run, say, sections, session, show, stories } from './state';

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
    <Row label="Rooms"><Switch label="Room labels" on={r.set.roomLabels !== false} set={(roomLabels) => put({ roomLabels })} /></Row>
    <div>
      {has('edit.delete') && <button class="act g2" onClick={() => { close(); run(call('edit.delete', { els: [id] })); }}>Delete</button>}
    </div>
  </div>;
}

const LOOK3D_LIST: readonly { v: View3dLook; name: string; top: string; left: string; right: string }[] = [
  { v: 'lines', name: 'Lines', top: 'none', left: 'none', right: 'none' },
  { v: 'white', name: 'White', top: '#ffffff', left: '#ffffff', right: '#ffffff' },
  { v: 'colour', name: 'Colour', top: '#e4ddd2', left: '#e4ddd2', right: '#e4ddd2' },
  { v: 'shaded', name: 'Shaded', top: '#f5f2ed', left: '#ded9d0', right: '#b8b2a8' },
];
const LookCube = ({ top, left, right }: { top: string; left: string; right: string }) =>
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <polygon points="8,1.5 14,4.8 8,8.1 2,4.8" fill={top} stroke="currentColor" stroke-width="1" />
    <polygon points="2,4.8 8,8.1 8,14.5 2,11.2" fill={left} stroke="currentColor" stroke-width="1" />
    <polygon points="8,8.1 14,4.8 14,11.2 8,14.5" fill={right} stroke="currentColor" stroke-width="1" />
  </svg>;

/** A box with the part that is taken away left out. */
const CUBE: readonly { v: CutPlane['kind'] | 'off'; name: string; d: string; face?: string }[] = [
  { v: 'off', name: 'Whole', d: 'M8 1.5l6 3.3v6.4l-6 3.3-6-3.3V4.8zM2 4.8l6 3.3 6-3.3M8 8.1v6.4' },
  { v: 'free', name: 'Upright cut', d: 'M8 1.5l6 3.3v6.4l-3 1.6M8 1.5L5 3.2M5 3.2l6 3.3 3-1.7', face: 'M5 3.2l6 3.3v6.3L5 9.5z' },
  { v: 'z', name: 'Level cut', d: 'M2 8v3.2l6 3.3 6-3.3V8M8 11.3v3.2', face: 'M8 4.7L14 8l-6 3.3L2 8z' },
  { v: 'story', name: 'At a storey', d: 'M2 6v5.2l6 3.3 6-3.3V6M8 9.3v5.2M2 8.7L8 12l6-3.3', face: 'M8 2.7L14 6 8 9.3 2 6z' },
  { v: 'section', name: 'At a section line', d: 'M1.5 11.5h13M4 11.5V7.5M12 11.5V7.5', face: 'M4 3l2.4 4.5H1.6zM12 3l2.4 4.5H9.6z' },
];
const CutCube = ({ d, face }: { d: string; face?: string }) =>
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" aria-hidden="true">{face && <path d={face} fill="currentColor" />}<path d={d} /></svg>;
const FADES = [{ v: 'off', name: 'Off' }, { v: 'soft', name: 'Soft' }, { v: 'strong', name: 'Strong' }] as const;

/** Cut open and distance: the same for the live view and for a saved one. */
function CutRows({ id, view, at = 0, set }: { id: string; view: { readonly cut3d?: View3dCut; readonly fade?: Fade; readonly centre: readonly [number, number]; readonly story: Id; readonly around?: number }; /** Which of several. */ at?: number; set(state: { readonly cut3d?: View3dCut; readonly fade?: Fade }): boolean }) {
  const all = cutsOf(view.cut3d), i = Math.min(at, Math.max(0, all.length - 1)), cut: CutPlane | { readonly kind: 'off' } = (isOpen(view.cut3d) && all[i]) || { kind: 'off' }, a = cut.kind === 'free' ? cut.around * Math.PI / 180 : 0;
  const put = (next: CutPlane | { readonly kind: 'off' }) => set({ cut3d: next.kind === 'off' ? { kind: 'many', cuts: all, off: true } : { kind: 'many', cuts: all.length ? all.map((c, k) => (k === i ? next : c)) : [next] } });
  // How far the cut stands from the start of the project, in the direction it is opened from.
  const along = cut.kind === 'free' ? cut.at[0] * Math.cos(a) + cut.at[1] * Math.sin(a) : 0;
  const first = (k: CutPlane['kind'] | 'off'): CutPlane | { readonly kind: 'off' } | null => k === 'off' ? { kind: k }
    : k === 'story' ? { kind: k, story: view.story }
      : k === 'section' ? (sections.value[0] ? { kind: k, section: sections.value[0].id } : null)
        : k === 'z' ? { kind: k, z: ((app.store.get(view.story) as StoryRecord | undefined)?.level ?? 0) + 1200 }
          // Opened from the side I look from, square to the building.
          : cut3d()?.freshCut() ?? { kind: 'free', at: [Math.round(view.centre[0]), Math.round(view.centre[1])], around: (Math.round((view.around ?? 270) / 90) * 90) % 360 };
  return <>
    <Row label="Cut"><Seg label="Cut open" value={cut.kind} list={CUBE.map(({ v, name, d, face }) => ({ v, name, draw: <CutCube d={d} face={face} /> }))} set={(k) => {
      const next = first(k);
      if (next) put(next); else say.value = 'Draw a section line in plan first. An upright cut works without one.';
    }} /></Row>
    {cut.kind === 'story' && <InlinePick id={`${id}.cs`} label="Storey" value={cut.story} list={stories.value.map((s) => ({ v: s.id, name: s.name }))} set={(story) => put({ kind: 'story', story })} />}
    {cut.kind === 'section' && <InlinePick id={`${id}.cx`} label="Section" value={cut.section} list={sections.value.map((s) => ({ v: s.id, name: s.name }))} set={(section) => put({ kind: 'section', section })} />}
    {cut.kind === 'z' && <Row label="Height"><Num label="Cut height" value={cut.z} min={-30000} max={60000} set={(z) => put({ ...cut, z })} /></Row>}
    {cut.kind === 'free' && <>
      <Row label="Place"><Num label="Cut place" value={Math.round(along)} set={(v) => put({ ...cut, at: [cut.at[0] + Math.cos(a) * (v - along), cut.at[1] + Math.sin(a) * (v - along)] })} /></Row>
      <Row label="From"><Num label="Opened from" value={cut.around} show={(v) => String(Math.round(v * 10) / 10)} parse={(t) => (Number.isFinite(Number(t.replace(',', '.'))) ? Number(t.replace(',', '.')) : null)} step={15} unit="°" set={(v) => put({ ...cut, around: ((v % 360) + 360) % 360 })} /></Row>
    </>}
    <Row label="Fade"><Seg label="Fade with distance" value={view.fade ?? 'off'} list={FADES} set={(fade) => set({ fade })} /></Row>
  </>;
}

/** The cuts of the live 3D view. */
export function CutMenu() {
  const v = live(session.view).value, on = isOpen(v.cut3d), around = (v.name === 'iso' ? v.turnIso : v.turn3d).around;
  return <div class="cutmenu">
    <CutRows id="live" view={{ ...v, around }} at={cutChosen.value ?? 0} set={(state) => { session.setView(state); return true; }} />
    <div class="hr" />
    <Option name={<><Icon name="plus" />Add an upright cut</>} run={() => { menu.value = null; cut3d()?.addCut('free'); }} />
    <Option name={<><Icon name="plus" />Add a level cut</>} run={() => { menu.value = null; cut3d()?.addCut('z'); }} />
    {on && <Option name={<><Icon name="eye" />Look straight at it</>} run={() => { menu.value = null; cut3d()?.squareCut(); }} />}
  </div>;
}

export function ViewSettings({ view, close }: { view: ViewRecord; close(): void }) {
  const ref = { view: view.id };
  const patch = (state: { readonly [k: string]: ArgValue }) => !!run(call('view.update', { ...ref, state: state as unknown as Json }))?.ok;
  const is3d = view.view === '3d' || view.view === 'iso';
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
      <LookPicker value={view.style} onPick={(s) => {
        if (s.id !== view.style) patch({ style: s.id });
        if (openView.value === view.id) (app.style as { value: typeof s }).value = s;
      }} />
      {is3d && <>
        <Row label="Looks"><Seg label="3D drawing look" value={view.look3d ?? 'shaded'} list={LOOK3D_LIST.map((l) => ({ v: l.v, name: l.name, draw: <LookCube top={l.top} left={l.left} right={l.right} /> }))} set={(look3d) => patch({ look3d })} /></Row>
        <Row label="Pattern"><Switch label="Material pattern" on={!!view.pattern3d} set={(pattern3d) => patch({ pattern3d })} /></Row>
        <Row label="Cut faces"><Seg label="Cut face fill" value={view.cutFill3d ?? 'hatch'} list={[{ v: 'hatch', name: 'Hatch' }, { v: 'solid', name: 'Solid' }]} set={(cutFill3d) => patch({ cutFill3d })} /></Row>
        <CutRows id={view.id} view={view} set={(state) => patch(state as { readonly [k: string]: ArgValue })} />
      </>}
      {!is3d && <Row label="Rooms"><Switch label="Room labels" on={view.roomLabels !== false} set={(roomLabels) => patch({ roomLabels })} /></Row>}
      <Row label="Grid"><Switch label="Show grid" on={view.showGrid ?? !is3d} set={(showGrid) => {
        if (patch({ showGrid }) && openView.value === view.id) session.setView({ showGrid });
      }} /></Row>
    </>}
    <div>
      {has('view.update') && !onSheet.value && inSection.value !== view.id && <button class="act g2" onClick={() => { openView.value = view.id; patch(lookNow()); }}>Update to what I see</button>}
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
