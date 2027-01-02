/** One window for everything that comes from files: objects, surfaces, hatches, materials. Drop, look, put right, save. */
import { batch, effect, signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { CommandCall, Credit, DataRecord, HatchId, HatchRecord, Id, Json, MaterialRecord } from '../contracts';
import { sum } from '../core/num';
import type { In } from '../import/files';
import { dropOwn, listOwn, saveOwn, type OwnItem } from '../import/own';
import { UNITS, type How } from '../import/shape';
import type { Draft, Read } from '../import/take';
import { drawBody, drawPlan, thumbOf } from './body-view';
import { free, hatchLines } from './composite';
import { Field, Num, Row, Seg } from './fields';
import { Icon } from './icons';
import { CUT, SURFACES } from './hatch-names';
import { app, call, dataFor, openLibrary, run, say, show } from './state';
import { takeUp } from './types';

type Item = Read & { readonly n: number };
/** What was read and isn't saved yet. */
const read = signal<readonly Item[]>([]), chosen = signal<number | null>(null), busy = signal(''), own = signal<readonly OwnItem[] | null>(null), search = signal('');
let next = 0;
const refresh = () => listOwn().then((l) => { own.value = l; }, () => { own.value = []; say.value = 'This browser keeps no library. Imported things still go into the project.'; });
const swap = (n: number, more: Partial<Read>) => { read.value = read.value.map((r) => (r.n === n ? { ...r, ...more } : r)); };
const gone = (ns: readonly number[]) => batch(() => { read.value = read.value.filter((r) => !ns.includes(r.n)); if (ns.includes(chosen.value!)) chosen.value = null; });

const KINDS = [['object', 'Objects'], ['surface', 'Surfaces'], ['hatch', 'Hatches'], ['material', 'Materials']] as const;
const coloursOf = (d: Draft & { kind: 'object' }) => (d.raw.parts.length ? d.raw.parts.map((p) => p.colour) : ['#d9dde2']);

// ───────────── files in

async function bring(files: Promise<readonly In[]>) {
  if (busy.value) { say.value = 'Still reading the last files. Try again in a moment.'; return; }
  openLibrary('import');
  busy.value = 'Opening files';
  const before = read.value.length;
  try {
    const list = await files, { take } = await import('../import/take');
    if (!list.length) { say.value = 'There are no files in it.'; return; }
    const { left } = await take(list, (r) => { read.value = [...read.value, { ...r, n: ++next }]; }, (done, of, name) => { busy.value = `${done} of ${of}: ${name}`; });
    const fresh = read.value.slice(before), good = fresh.filter((r) => r.draft);
    if (good.length === 1) chosen.value = good[0]!.n;
    say.value = !fresh.length ? 'There is nothing in it that can be used here.' : left ? `${left} other file${left > 1 ? 's were' : ' was'} left out, such as texts and extra pictures.` : '';
  } catch (e) { console.error(e); say.value = 'These files could not be read.'; } finally { busy.value = ''; }
}
const bytesOf = async (f: File, path = f.webkitRelativePath || f.name): Promise<In> => ({ path, bytes: new Uint8Array(await f.arrayBuffer()) });
async function walk(e: FileSystemEntry): Promise<In[]> {
  if (e.isFile) return [await bytesOf(await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)), e.fullPath.replace(/^\//, ''))];
  const reader = (e as FileSystemDirectoryEntry).createReader(), all: FileSystemEntry[] = [];
  // A folder gives its content in portions of 100.
  for (;;) { const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no)); if (!some.length) break; all.push(...some); }
  return (await Promise.all(all.map(walk))).flat();
}
/** Dropped anywhere in the app. The entries have to be taken out at once; they are gone after the event. */
export const dropped = (entries: readonly FileSystemEntry[]) => void bring(Promise.all(entries.map(walk)).then((l) => l.flat()));
const picked = (list: FileList | null) => { if (list?.length) void bring(Promise.all([...list].map((f) => bytesOf(f)))); };

// ───────────── out: to the library, and into the project

/** The one that is in the project now, added when it isn't there yet. */
function inProject(o: OwnItem): Id | null {
  const records = () => [...app.store.project.records.values()], before = new Set(app.store.project.records.keys()), fresh = (k: string) => records().find((r) => r.k === k && !before.has(r.id))?.id ?? null;
  const v = o.values, mats = records().filter((r): r is MaterialRecord => r.k === 'material'), hatches = records().filter((r): r is HatchRecord => r.k === 'hatch');
  if (o.kind === 'object') {
    const have = dataFor('object'), old = have.find((r) => r.set.hash === v.hash);
    if (old) return old.id;
    return run(call('library.model', { do: 'add', item: free(o.name, have as readonly (DataRecord & { name: string })[]), for: 'object', values: v }))?.ok ? dataFor('object').find((r) => !before.has(r.id))?.id ?? null : null;
  }
  const add = (cmd: string, values: object, more: Record<string, Json> = {}): CommandCall => call(cmd, { do: 'add', item: o.name, values: values as Json, ...more });
  if (o.kind === 'hatch') {
    const old = hatches.find((h) => h.name === o.name && JSON.stringify(h.lines) === JSON.stringify(v.lines));
    return old?.id ?? (run(add('library.hatch', { ...v, name: free(o.name, hatches) }))?.ok ? fresh('hatch') : null);
  }
  const old = mats.find((m) => m.name === o.name && (o.kind === 'surface' ? m.picture?.hash === (v.picture as { hash: string }).hash : m.colour === (v.colour ?? m.colour)));
  if (old) return old.id;
  let values: object = v;
  if (o.kind === 'material') {
    const { name: _, hatch, surface, ...rest } = v as Record<string, string>, idOf = (name: string | undefined, list: readonly (readonly [HatchId, string])[]) => { const t = name?.toLowerCase(); return t && (list.find(([id, n]) => id === t || n.toLowerCase() === t)?.[0] ?? hatches.find((h) => h.name.toLowerCase() === t)?.id); };
    const cut = idOf(hatch, CUT), seen = idOf(surface, SURFACES);
    values = { ...rest, ...(cut && { hatch: cut }), ...(seen && seen !== 'none' && { surface: seen }) };
  }
  return run(add('library.material', { ...values, name: free(o.name, mats) }))?.ok ? fresh('material') : null;
}
function useIt(o: OwnItem) {
  const id = inProject(o);
  if (!id) return;
  if (o.kind === 'object') { takeUp('object', 'block', id); return; }
  if (o.kind === 'hatch') { say.value = `${o.name} is in this project. Find it under "My own" in any material.`; return; }
  openLibrary(id);
}
async function keep(list: readonly Item[]): Promise<OwnItem[]> {
  const out: OwnItem[] = [];
  for (const { name, credit, draft } of list) {
    if (!draft) continue;
    const thumb = draft.kind === 'object' ? thumbOf(draft.made, coloursOf(draft)) : draft.kind === 'surface' ? await small(draft.picture) : undefined;
    try { out.push(await saveOwn(name, credit, draft, thumb)); } catch { say.value = `${name} could not be saved: this browser has no room left.`; break; }
  }
  gone(list.slice(0, out.length).map((r) => r.n));
  await refresh();
  return out;
}
async function small(src: string): Promise<string> {
  const i = new Image(), c = document.createElement('canvas');
  i.src = src;
  await i.decode();
  c.width = c.height = 72;
  c.getContext('2d')!.drawImage(i, 0, 0, 72, 72);
  return c.toDataURL('image/jpeg', 0.8);
}

// ───────────── the window

const Strokes = ({ hatch, w, h }: { hatch: { readonly lines: HatchRecord['lines']; readonly size: 'real' | 'paper' }; w: number; h: number }) =>
  <svg class="sam" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d={hatchLines('h-new', 0, h, w, undefined, { k: 'hatch', id: 'h-new', name: '', ...hatch })} /></svg>;
const Small = ({ r }: { r: { readonly thumb?: string; readonly colour?: string } }) => (r.thumb ? <img class="thumb" alt="" src={r.thumb} /> : <span class="thumb" style={r.colour && { background: r.colour }} />);
const sizeText = ([w, d, h]: readonly number[]) => [w!, d!, h!].map((v) => show(v)).join(' × ');

function ObjectForm({ r, d }: { r: Item; d: Draft & { kind: 'object' } }) {
  const view = useRef<HTMLCanvasElement>(null), plan = useRef<HTMLCanvasElement>(null), { how, made } = d;
  useEffect(() => { drawBody(view.current!, made, coloursOf(d)); drawPlan(plan.current!, made); }, [made]);
  const set = (more: Partial<How>, symbol = d.plan) => void import('../import/take').then(({ objectFrom }) => swap(r.n, { draft: objectFrom(d.raw, { ...how, ...more }, symbol) }));
  const load = (f: File | undefined) => { if (f) void Promise.all([bytesOf(f), import('../import/take')]).then(async ([file, { planFrom }]) => set({}, { raw: await planFrom(file), turn: 0 })).catch((e) => { say.value = `${f.name}: ${e.message}`; }); };
  return <>
    <div class="imp-views"><canvas ref={view} width={360} height={300} role="img" aria-label="Beside a person of 1.80 m" /><canvas ref={plan} width={360} height={300} role="img" aria-label="Plan, with its back to the wall" /></div>
    <Row label="Size"><span class="val">{sizeText(made.size)}</span></Row>
    <Row label="Drawn in"><Seg label="Drawn in" value={how.unit} set={(unit) => { set({ unit }); }} list={UNITS.map(([name, v]) => ({ v, name }))} /></Row>
    {d.raw.parts.length > 0 && <Row label="Up is"><Seg<'y' | 'z'> label="Up is" value={how.up} set={(up) => { set({ up }); }} list={[{ v: 'y', name: 'Y' }, { v: 'z', name: 'Z' }]} /></Row>}
    {!d.raw.parts.length && <Row label="Height in 3D"><Num label="Height in 3D" value={how.high} min={0} max={10000} set={(high) => { set({ high }); return true; }} /></Row>}
    <Row label="Its back"><button class="act g2" onClick={() => set({ turn: (how.turn + 1) % 4 }, d.plan && { ...d.plan, turn: d.plan.turn + 1 })}>Turn 90°</button></Row>
    {made.had > 2000 && <Row label="Detail"><Seg<How['detail']> label="Detail" value={how.detail} set={(detail) => { set({ detail }); }} list={[{ v: 'light', name: 'Light' }, { v: 'medium', name: 'Medium' }, { v: 'full', name: 'Full' }]} /></Row>}
    {made.had > 6000 && <p class="cap">Heavy: {made.had.toLocaleString('en')} faces in the file, {made.kept.toLocaleString('en')} kept.</p>}
    {d.raw.parts.length > 0 && <Row label="Plan symbol"><label class="act g2">{d.plan ? 'Another DXF' : 'Use a DXF'}<input type="file" accept=".dxf" hidden onChange={(e) => { load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
      {d.plan && <button class="act g2" onClick={() => set({}, undefined)}>From the body</button>}</Row>}
    {d.raw.parts.length > 1 && <div class="parts">{d.raw.parts.map((p) => <span key={p.name + p.colour} class="thumb" style={{ background: p.colour }} title={p.glass ? `${p.name}, glass` : p.name} />)}</div>}
  </>;
}
function SurfaceForm({ r, d }: { r: Item; d: Draft & { kind: 'surface' } }) {
  const put = (w: number) => { swap(r.n, { draft: { ...d, size: [w, Math.round(w * d.size[1] / d.size[0])] } }); return true; };
  const extra = Object.keys(d.maps);
  return <><img class="wide" alt={r.name} src={d.picture} />
    <Row label="Real width"><Num label="Real width" value={d.size[0]} min={10} max={20000} step={50} set={put} /></Row>
    <Row label="Real height"><span class="val">{show(d.size[1])}</span></Row>
    {extra.length > 0 && <p class="cap">The {extra.join(' and ')} go along in your library. 3D doesn't show them yet.</p>}</>;
}
function HatchForm({ r, d }: { r: Item; d: Draft & { kind: 'hatch' } }) {
  const { hatch } = d, wide = Math.max(...hatch.lines.map((l) => l.spacing));
  const put = (more: object) => { swap(r.n, { draft: { kind: 'hatch', hatch: { ...hatch, ...more } } }); return true; };
  const scale = (v: number) => { const k = v / wide; return put({ lines: hatch.lines.map((l) => ({ ...l, from: [l.from[0] * k, l.from[1] * k], spacing: l.spacing * k, ...(l.shift && { shift: l.shift * k }), ...(l.dash && { dash: l.dash.map((x) => x * k) }) })) }); };
  return <><div class="wide"><Strokes hatch={hatch} w={180} h={60} /></div>
    <Row label="Measured"><Seg label="Measured" value={hatch.size} set={(size) => { put({ size }); }} list={[{ v: 'paper', name: 'On paper' }, { v: 'real', name: 'In building' }] as const} /></Row>
    <Row label="Widest spacing"><Num label="Widest spacing" value={wide} min={0.1} max={5000} show={(v) => String(Math.round(v * 100) / 100)} parse={sum} set={scale} /></Row>
    <Row label="File was in inches"><button class="act g2" onClick={() => scale(wide * 25.4)}>× 25.4</button></Row></>;
}
function Form({ r }: { r: Item }) {
  const d = r.draft!, credit = (key: keyof Credit, label: string) => <Row label={label}><Field label={label} text={r.credit[key] ?? ''} placeholder="Not known" take={(t) => { swap(r.n, { credit: { ...r.credit, [key]: t } }); return t; }} /></Row>;
  return <div class="imp-form">
    <Row label="Name"><Field label="Name" text={r.name} take={(name) => { swap(r.n, { name }); return name; }} /></Row>
    {d.kind === 'object' ? <ObjectForm r={r} d={d} /> : d.kind === 'surface' ? <SurfaceForm r={r} d={d} /> : d.kind === 'hatch' ? <HatchForm r={r} d={d} />
      : <><Row label="Cut hatch"><span class="val">{d.row.hatch ?? 'Empty'}</span></Row><Row label="Surface"><span class="val">{d.row.surface ?? 'None'}</span></Row></>}
    {r.notes.map((n) => <p key={n} class="cap">{n}.</p>)}
    {credit('source', 'Source')}{credit('author', 'Author')}{credit('licence', 'Licence')}
    <div class="btns"><button class="act main g2" onClick={() => void keep([r]).then(([o]) => { if (o) useIt(o); })}>{d.kind === 'object' ? 'Save and place' : 'Save and use'}</button>
      <button class="act g2" onClick={() => void keep([r])}>Save</button></div>
  </div>;
}

export function Import() {
  const good = read.value.filter((r) => r.draft), bad = read.value.filter((r) => !r.draft), q = search.value.trim().toLowerCase(), mine = (own.value ?? []).filter((o) => o.name.toLowerCase().includes(q));
  useEffect(() => { if (!own.peek()) void refresh(); }, []);
  const what = (d: Draft) => (d.kind === 'object' ? sizeText(d.made.size) : d.kind === 'surface' ? `${show(d.size[0])} × ${show(d.size[1])}` : d.kind === 'hatch' ? 'Hatch' : 'Material');
  return <div class="imp">
    <div class="drop">
      <b>{busy.value || 'Drop files or a folder'}</b>
      <div class="btns"><label class="act g2">Files<input type="file" multiple hidden onChange={(e) => { picked(e.currentTarget.files); e.currentTarget.value = ''; }} /></label>
        <label class="act g2">Folder<input type="file" multiple hidden ref={(i) => { if (i) i.webkitdirectory = true; }} onChange={(e) => { picked(e.currentTarget.files); e.currentTarget.value = ''; }} /></label></div>
      <p>Objects: GLB, OBJ, FBX, DXF. Surfaces: pictures. Hatches: PAT. Materials: CSV, JSON. Also in a ZIP.</p>
      <p>GSM, RFA and SKP are closed formats: export them as GLB, OBJ or FBX first. DWG: save as DXF.</p>
    </div>
    {good.length > 0 && <section><div class="cap">Ready to save, {good.length}</div>
      {good.map((r) => <div key={r.n} class={r.n === chosen.value ? 'one on' : 'one'}>
        <button class="mat g2" aria-expanded={r.n === chosen.value} onClick={() => { chosen.value = r.n === chosen.value ? null : r.n; }}><Small r={r.draft!.kind === 'surface' ? { thumb: r.draft!.picture } : { colour: r.draft!.kind === 'material' ? r.draft!.row.colour : r.draft!.kind === 'object' ? coloursOf(r.draft!)[0] : undefined }} /><span class="nm">{r.name}</span><span class="k">{what(r.draft!)}</span></button>
        <button class="btn g2" aria-label={`Leave out ${r.name}`} data-tip="Leave out" onClick={() => gone([r.n])}><Icon name="cross" small /></button>
        {r.n === chosen.value && <Form r={r} />}</div>)}
      {good.length > 1 && <div class="btns"><button class="act main g2" onClick={() => void keep(good)}>Save all</button></div>}</section>}
    {bad.length > 0 && <section><div class="cap">Can't be used, {bad.length}</div>
      {bad.map((r) => <p key={r.n} class="bad"><b>{r.file.split('/').at(-1)}</b> {r.why}</p>)}
      <div class="btns"><button class="act g2" onClick={() => gone(bad.map((r) => r.n))}>Clear</button></div></section>}
    {(own.value?.length ?? 0) > 0 && <section><div class="cap">My library, in this browser</div>
      {own.value!.length > 12 && <input class="fld find" type="search" aria-label="Search" placeholder="Search" value={search.value} onInput={(e) => { search.value = e.currentTarget.value; }} />}
      {KINDS.map(([kind, title]) => { const list = mine.filter((o) => o.kind === kind); return list.length > 0 && <div key={kind}><div class="cap">{title}</div>
        {list.map((o) => <div key={o.id} class="one"><button class="mat g2" data-tip={[o.credit.source, o.credit.author, o.credit.licence].filter(Boolean).join(' · ') || undefined} onClick={() => useIt(o)}><Small r={{ thumb: o.thumb, colour: o.values.colour as string | undefined }} /><span class="nm">{o.name}</span><span class="k">{o.kind === 'object' ? sizeText(o.values.size as number[]) : ''}</span></button>
          <button class="btn g2" aria-label={`Take ${o.name} out of my library`} data-tip="Take out of my library" onClick={() => void dropOwn(o.id).then(refresh)}><Icon name="cross" small /></button></div>)}</div>; })}</section>}
  </div>;
}
