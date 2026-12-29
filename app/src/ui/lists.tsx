import { batch, signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { ArgValue, Json, Id, SheetRecord, ViewRecord } from '../contracts';
import { styles } from '../library/start';
import { Option } from './fields';
import { Icon } from './icons';
import { sheet as sheetPart } from './later';
import { fit } from './stage';
import { StoryList, resetStories } from './stories';
import { app, applyCombo, call, combo, combos, has, human, layers, inSection, live, menu, onSheet, openSaved, openSection, openView, run, scale, sections, session, sheets, stories, storyId, viewName, views } from './state';

type Saved = ViewRecord | SheetRecord;

/** A name typed in place. Enter keeps it, Esc doesn't. Clicking away keeps it only when something was typed. */
function NameLine({ start, label, done }: { start: string; label: string; done(name: string | null): void }) {
  const ref = useRef<HTMLInputElement>(null), over = useRef(false);
  useEffect(() => { ref.current!.focus(); ref.current!.select(); }, []);
  const end = (keep: boolean) => { if (!over.current) { over.current = true; done((keep && ref.current?.value.trim()) || null); } };
  return <input ref={ref} class="fld g2 name" aria-label={label} defaultValue={start} spellcheck={false} onBlur={() => end(ref.current?.value !== start)}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); } else if (e.ctrlKey) e.stopPropagation(); }} />;
}

// ───────────── drawing style

const STYLE: Record<string, string> = { 'st-ded': 'DED hitam-putih', 'st-presentasi': 'Presentasi', 'st-sketsa': 'Sketsa' };
export const styleName = (id: Id) => STYLE[id] ?? human(id.replace(/^st-/, ''));
export const StyleList = () => <>{styles.map((s) => {
  const now = live(app.style).value.id;
  return <Option key={s.id} name={styleName(s.id)} on={s.id === now} off={s.id !== now && !has('view.style')} run={() => { menu.value = null; run(call('view.style', { style: s.id })); }} />;
})}</>;

export const SCALES = [20, 50, 100, 200];
export const ScaleList = () => <>{SCALES.map((s) => <Option key={s} name={`1:${s}`} on={s === scale.value} run={() => { menu.value = null; session.setView({ scale: s }); }} />)}</>;

// ───────────── View Map

/** Everything a view remembers: what I see now. */
const lookNow = (): { readonly [k: string]: ArgValue } => {
  const v = session.view.value;
  return {
    view: v.name, story: v.story, combo: combo.value.is?.id ?? '', style: app.style.value.id, scale: v.scale, centre: v.centre, mmPerPixel: v.mmPerPixel,
    ...(v.name === 'section' ? { section: v.section! } : v.name !== 'plan' && { orbit: { ...(v.name === '3d' ? v.turn3d : v.turnIso) } }),
    ...(v.stories3d && { stories3d: v.stories3d }), ...(v.showAbove !== undefined && { showAbove: v.showAbove }),
  };
};
export const VIEW = { plan: '2D', '3d': '3D', iso: 'Iso', section: 'Section' };
const sectionName = () => sections.value.find((s) => s.id === inSection.value)?.name;
export const placeName = () => {
  const sheet = onSheet.value && sheets.value.find((s) => s.id === onSheet.value);
  if (sheet) return `${sheet.number} ${sheet.name}`;
  return views.value.find((v) => v.id === openView.value)?.name ?? sectionName() ?? stories.value.find((s) => s.id === storyId.value)?.name ?? 'Views';
};

/** The row whose buttons are open, and the row whose name is being typed. "+view" and "+sheet" are the new ones. */
const unfolded = signal<Id | null>(null), naming = signal<Id | null>(null);
/** The publisher sets are shown in place of the list. */
const publishing = signal(false);

function SavedRow({ r, list }: { r: Saved; list: readonly Saved[] }) {
  const now = r.id === (onSheet.value ?? openView.value), at = list.indexOf(r), k = r.k, ref = { [k]: r.id };
  // The combination and the style are always named, so it is clear what opening does.
  const says = r.k === 'view' ? `${VIEW[r.view]}, 1:${r.scale}` : `${r.paper}${r.portrait ? ' portrait' : ''}`;
  if (naming.value === r.id) return <NameLine start={r.name} label="Name" done={(name) => { naming.value = null; if (name && name !== r.name) run(call(`${k}.rename`, { ...ref, name })); }} />;
  const move = (by: number) => run(call(`${k}.order`, { ...ref, order: at + by }));
  return <div class={unfolded.value === r.id ? 'saved open g2' : 'saved g2'}>
    <div class="line">
      <button class={`mi g2 ${now ? 'on' : ''}`} role="menuitem" aria-current={now ? 'true' : undefined} onClick={() => openSaved(r)}>
        <span class="nm">{r.k === 'sheet' ? `${r.number} ${r.name}` : r.name}</span><span class="k">{says}</span></button>
      <button class="btn g2" aria-label={`Change ${r.name}`} aria-expanded={unfolded.value === r.id} onClick={() => { unfolded.value = unfolded.value === r.id ? null : r.id; }}><Icon name="dots3" small /></button>
    </div>
    {unfolded.value === r.id && <div class="more">
      {r.k === 'view' && <p>{combos.value.find((c) => c.id === r.combo)?.name ?? 'Missing combination'}, {styleName(r.style)}</p>}
      <div>
        {r.k === 'view' && has('view.update') && !onSheet.value && <button class="act g2" onClick={() => { openView.value = r.id; run(call('view.update', { ...ref, state: lookNow() as unknown as Json })); }}>Update to what I see</button>}
        {has(`${k}.rename`) && <button class="act g2" onClick={() => { naming.value = r.id; }}>Rename</button>}
        {has(`${k}.duplicate`) && <button class="act g2" onClick={() => run(call(`${k}.duplicate`, ref))}>Duplicate</button>}
        {has(`${k}.delete`) && <button class="act g2" onClick={() => run(call(`${k}.delete`, ref))}>Delete</button>}
        {has(`${k}.order`) && <>
          <button class="act g2" aria-label="Move up" disabled={at === 0} onClick={() => move(-1)}><Icon name="down" small /></button>
          <button class="act g2" aria-label="Move down" disabled={at === list.length - 1} onClick={() => move(1)}><Icon name="down" small /></button></>}
      </div>
    </div>}
  </div>;
}
function Rows({ list }: { list: readonly Saved[] }) {
  let folder: string | undefined;
  return <>{list.map((r) => {
    const f = r.k === 'view' ? r.folder : undefined, head = f && f !== folder ? <div class="cap">{f}</div> : null;
    folder = f;
    return <div key={r.id} class={f ? 'in' : undefined}>{head}<SavedRow r={r} list={list} /></div>;
  })}</>;
}
export function ViewMap() {
  // Views in a folder stand together, at the place of the folder's first view.
  const all = views.value, grouped = all.flatMap((v, i) => (!v.folder ? [v] : all.findIndex((w) => w.folder === v.folder) === i ? all.filter((w) => w.folder === v.folder) : []));
  const fresh = (kind: 'view' | 'sheet', start: string, args: () => { readonly [k: string]: ArgValue }, words: string) => has(kind === 'view' ? 'view.save' : 'sheet.new') && (naming.value === `+${kind}`
    ? <NameLine start={start} label={words} done={(name) => {
        naming.value = null;
        if (!name) return;
        const before = new Set([...views.value, ...sheets.value].map((r) => r.id));
        run(call(kind === 'view' ? 'view.save' : 'sheet.new', { name, ...args() }));
        // A new layout opens at once, with the saved views ready to be placed.
        const sheet = kind === 'sheet' && sheets.value.find((s) => !before.has(s.id));
        if (sheet) openSaved(sheet);
        // What I just saved is what I am looking at.
        if (kind === 'view') openView.value = views.value.find((v) => !before.has(v.id))?.id ?? openView.value;
      }} />
    : <Option name={words} run={() => { naming.value = `+${kind}`; }} />);
  const Publisher = publishing.value && sheetPart.value?.Publisher;
  if (Publisher) return <Publisher back={() => { publishing.value = false; }} />;
  return <>
    <StoryList />
    <div class="hr" />
    <div class="cap">Views</div>
    <Rows list={grouped} />
    {!onSheet.value && fresh('view', sectionName() ?? `${stories.value.find((s) => s.id === storyId.value)?.name ?? ''} ${VIEW[viewName.value]}`.trim(), () => ({ state: lookNow() as unknown as Json }), 'Save this view')}
    {sections.value.length > 0 && <><div class="hr" /><div class="cap">Sections and elevations</div>{sections.value.map((s) => <Option key={s.id} name={s.name} on={s.id === inSection.value && !openView.value} run={() => { openSection(s.id, fit); }} />)}</>}
    {(has('sheet.new') || sheets.value.length > 0) && <><div class="hr" /><div class="cap">Layouts</div><Rows list={sheets.value} />{fresh('sheet', 'Denah', () => ({}), 'New layout')}
      <Option name="Publish" run={() => { publishing.value = true; }} /></>}
  </>;
}
export const resetMap = () => batch(() => { unfolded.value = null; naming.value = null; publishing.value = false; resetStories(); });

// ───────────── layers

export function LayerList() {
  const { is, changed } = combo.value;
  const put = (do_: string, name: string, to?: string) => run(call('layer.combination', { do: do_, name, ...(to && { to }) }));
  return <>
    {combos.value.map((c) => <Option key={c.id} name={c.id === is?.id && changed ? `${c.name}, changed` : c.name} on={c.id === is?.id} run={() => applyCombo(c.id)} />)}
    {changed && is && <Option name={`Update ${is.name}`} run={() => put('save', is.name)} />}
    {naming.value === '+combo' ? <NameLine start={is?.name ?? ''} label="Name of the combination" done={(name) => { naming.value = null; if (name) put('save', name); }} />
      : <Option name="Save as new combination" run={() => { naming.value = '+combo'; }} />}
    <div class="hr" />
    {layers.value.map((l) => <div key={l.id} class={l.hidden ? 'lay off g2' : 'lay g2'}>
      <span class="nm">{l.name}</span>
      <button class="btn g2" aria-label={`Show ${l.name}`} aria-pressed={!l.hidden} onClick={() => run(call('layer.set', { layer: l.id, hidden: !l.hidden }))}><Icon name={l.hidden ? 'eyeoff' : 'eye'} small /></button>
      <button class={l.locked ? 'btn g2' : 'btn g2 u'} aria-label={`Lock ${l.name}`} aria-pressed={!!l.locked} onClick={() => run(call('layer.set', { layer: l.id, locked: !l.locked }))}><Icon name={l.locked ? 'lock' : 'unlock'} small /></button>
    </div>)}
  </>;
}
