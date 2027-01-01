import { computed, effect, signal, untracked } from '@preact/signals';
import { useLayoutEffect } from 'preact/hooks';
import type { CompositeRecord, HatchId, HatchRecord, Id, Json, Kind, MaterialRecord, ResolvedElement, Skin } from '../contracts';
import { sum } from '../core/num';
import { GREYS, type HatchOptions } from '../draw/hatch';
import { readPat, type Loaded } from '../draw/pat';
import { patternOf } from '../draw/patterns';
import { Section, add, composites, copyOf, free, hatchLines, thick } from './composite';
import { Field, Num, Option, Row, Seg } from './fields';
import { Icon } from './icons';
import './library.css';
import { SchemeList, schemeBack } from './scheme';
import { TypeList, picturedKinds } from './types';
import { app, boxFrom, call, gear, menu, pages, rev, run, say, selected, session, show, toggleMenu, type Page } from './state';
import { lastSettings, nameOfKind, pickSettings } from './tools';

// ───────────── where I am

const go = (page: Page) => { menu.value = null; pages.value = [...pages.value, page]; };
/** The page left last, so the list opens at its row. */
let left: Page | undefined;
const back = () => { left = pages.value.at(-1); if (pages.value.length > 1) pages.value = pages.value.slice(0, -1); else gear.value = false; };
/** A new one opens with its name selected. */
const born = (id: Id | null, instead = false) => {
  if (!id) return;
  menu.value = null;
  pages.value = [...(instead ? pages.value.slice(0, -1) : pages.value), id];
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#panel .lib input')?.focus());
};

// ───────────── who uses what

/** The strongest first. A file keeps no order of its own. */
const materials = computed(() => { rev.value; return [...app.store.project.records.values()].filter((r): r is MaterialRecord => r.k === 'material').sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name)); });
const elements = computed(() => { rev.value; return [...app.store.project.records.values()].flatMap((r) => ('shape' in r ? [app.resolve(r)] : [])); });
const holds = (c: CompositeRecord, mat: Id) => c.skins.some((s) => s.mat === mat);
/** "5 walls and 2 slabs", or nothing. */
function count(els: readonly ResolvedElement[]): string {
  return [...new Set(els.map((e) => e.kind))].map((k) => { const n = els.filter((e) => e.kind === k).length; return `${n} ${nameOfKind(k).toLowerCase()}${n > 1 ? 's' : ''}`; }).join(' and ');
}
const usedBy = (els: readonly ResolvedElement[]) => `Used by ${count(els)}. A change reaches ${els.length > 1 ? 'all of them' : 'it'} at once.`;
const plural = (kinds: readonly Kind[]) => [...new Set(kinds)].map((k) => `${nameOfKind(k).toLowerCase()}s`).join(' and ');
/** Defaults and favorites that name this composite. */
const startsWith = (id: Id) => [...app.store.project.records.values()].flatMap((r) => ((r.k === 'defaults' || r.k === 'favorite') && (r as { type?: Id }).type === id ? [(r as { for: Kind }).for] : []));

// A composite that is gone, by deleting or by undo, is also forgotten by the tool that would draw with it.
effect(() => {
  rev.value;
  if (!app) return;
  untracked(() => {
    for (const kind of app.host.modules.keys()) {
      const s = lastSettings(kind), now = session.picked.value;
      if (!s?.type || app.store.get(s.type)) continue;
      const { type: _, ...rest } = s;
      pickSettings(kind, rest);
      if (now !== s) session.setPicked(now);
    }
  });
});

// ───────────── changing. One change is one command, so one undo step

const edit = (r: CompositeRecord | MaterialRecord, values: Partial<CompositeRecord> | Partial<MaterialRecord>) =>
  !!run(call(`library.${r.k}`, { do: 'edit', item: r.id, values: values as unknown as Json }))?.ok;
const copyMaterial = ({ k: _, id: __, ...m }: MaterialRecord) => add('material', free(`${m.name} copy`, materials.value), m);

function Name({ r, all }: { r: CompositeRecord | MaterialRecord; all: readonly { id: Id; name: string }[] }) {
  return <Field label="Name" text={r.name} take={(name) => {
    if (all.some((x) => x.id !== r.id && x.name === name)) { say.value = `There already is a ${r.k} ${name}. Choose another name.`; return null; }
    return edit(r, { name }) ? name : null;
  }} />;
}

// ───────────── composites

const pick = signal<number | undefined>(undefined);
const matTab = signal<'hatch' | 'surface'>('hatch');
const Sample = ({ hatch, colour, w = 20, h = 20, opts }: { hatch: HatchId; colour?: string; w?: number; h?: number; opts?: HatchOptions }) =>
  <svg class="sam" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" style={colour && { background: colour }} aria-hidden="true">
    {hatch === 'solid' ? <rect width={w} height={h} fill={colour ? 'rgb(0 0 0/.55)' : 'var(--d-solid)'} /> : GREYS[hatch] ? <rect width={w} height={h} fill={GREYS[hatch]} /> : <path d={hatchLines(hatch, 0, h, w, opts)} />}
  </svg>;

/** The list of materials under a skin. */
function chooseMaterial(id: string, by: Element, now: Id | null, set: (mat: Id) => void) {
  toggleMenu({
    id, by, place: 'field', width: 240,
    body: () => <>
      {materials.value.map((m) => <Option key={m.id} on={m.id === now} name={<><Sample hatch={m.hatch} colour={m.colour} />{m.name}</>} run={() => { menu.value = null; if (m.id !== now) set(m.id); }} />)}
      <div class="foot">
        {now && <Option name="Edit this material" run={() => go(now)} />}
        <Option name="All materials" run={() => go('materials')} />
      </div>
    </>,
  });
}

function SkinRow({ c, i }: { c: CompositeRecord; i: number }) {
  const s = c.skins[i]!, m = app.store.get(s.mat) as MaterialRecord | undefined, name = m?.name ?? 'Missing';
  const put = (more: Partial<Skin>) => edit(c, { skins: c.skins.map((x, n) => (n === i ? { ...x, ...more } : x)) });
  const move = (by: number) => { const skins = [...c.skins]; skins.splice(i + by, 0, ...skins.splice(i, 1)); if (edit(c, { skins })) pick.value = i + by; };
  return <div class="skin" onPointerEnter={() => { pick.value = i; }} onPointerLeave={() => { pick.value = undefined; }}>
    <div class="ln">
      <button class="fld g2" aria-label={`Material, skin ${i + 1}: ${name}`} aria-haspopup="menu" onClick={(e) => chooseMaterial(`mat:${i}`, e.currentTarget, s.mat, (mat) => put({ mat }))}>
        <Sample hatch={m?.hatch ?? 'none'} colour={m?.colour} /><span class="nm">{name}</span><Icon name="down" small /></button>
      <Num label={`Thickness, ${name}`} value={s.t} min={1} max={5000} step={5} set={(t) => put({ t })} />
    </div>
    <div class="ln">
      {/* Mortar and the like count as finish everywhere, so two choices are enough. */}
      <Seg<'core' | 'finish'> label={`Role, ${name}`} value={s.role === 'core' ? 'core' : 'finish'} list={[{ v: 'core', name: 'Core' }, { v: 'finish', name: 'Finish' }]} set={(role) => put({ role })} />
      <button class="btn g2 up" aria-label={`Move ${name} up`} disabled={!i} onClick={() => move(-1)}><Icon name="down" small /></button>
      <button class="btn g2" aria-label={`Move ${name} down`} disabled={i === c.skins.length - 1} onClick={() => move(1)}><Icon name="down" small /></button>
      <button class="btn g2" aria-label={`Remove ${name}`} data-tip="Remove" disabled={c.skins.length === 1} onClick={() => edit(c, { skins: c.skins.filter((_, n) => n !== i) })}><Icon name="cross" small /></button>
    </div>
  </div>;
}

function removeComposite(c: CompositeRecord, by: Element) {
  // Before the first wall is drawn, the project still counts on the composite walls start with.
  const first = [...app.host.modules.values()].filter((m) => m.typeFrom?.first === c.id && !app.store.get(`d-${m.kind}`)).map((m) => m.kind);
  if (first.length) { say.value = `The first ${plural(first)} start with ${c.name}, so it stays for now.`; return; }
  const els = elements.value.filter((e) => e.type === c.id), starts = startsWith(c.id), kinds = [...els.map((e) => e.kind), ...starts];
  const drop = (to?: Id) => { menu.value = null; if (run(call('library.composite', { do: 'delete', item: c.id, ...(to && { replaceBy: to }) }))?.ok) back(); };
  if (!kinds.length) return drop();
  toggleMenu({
    id: 'swap', by, place: 'field', width: 240,
    body: () => <><div class="cap">{els.length ? `${count(els)} will use instead` : `New ${plural(starts)} will start with`}</div>
      {composites.value.filter((o) => o.id !== c.id && kinds.every((k) => o.for.includes(k))).map((o) => <Option key={o.id} name={o.name} k={show(thick(o))} run={() => drop(o.id)} />)}</>,
  });
}

function Composite({ c }: { c: CompositeRecord }) {
  const els = elements.value.filter((e) => e.type === c.id), total = thick(c);
  const wall = c.for.includes('wall'), slab = c.for.includes('slab'), flat = slab && !wall;
  const others = selected.value.filter((e) => c.for.includes(e.k) && app.resolve(e).type !== c.id);
  const useFor = (v: 'wall' | 'slab' | 'both') => {
    const kinds = [...c.for.filter((k) => k !== 'wall' && k !== 'slab'), ...(v === 'both' ? ['wall', 'slab'] : [v])];
    const kept = els.filter((e) => !kinds.includes(e.kind)), starts = startsWith(c.id).filter((k) => !kinds.includes(k));
    if (kept.length || starts.length) say.value = kept.length ? `${count(kept)} still use${kept.length > 1 ? '' : 's'} ${c.name}. Give them another composite first.` : `New ${plural(starts)} start with ${c.name}, so it stays usable for them.`;
    else edit(c, { for: kinds });
  };
  return <div class="lib">
    <Name r={c} all={composites.value} />
    <div class="hint"><span>{flat ? 'Top' : slab ? 'Outside or top' : 'Outside'}</span></div>
    <div class="big"><Section c={c} k={Math.min(0.7, 140 / total)} hot={pick.value} /></div>
    <div class="hint"><span>{flat ? 'Bottom' : slab ? 'Inside or bottom' : 'Inside'}</span><b>{show(total)} total</b></div>
    <div class="use">
      <p>{els.length ? usedBy(els) : 'Not used yet.'}</p>
      {others.length > 0 && <button class="act g2" onClick={() => run(call('edit.settings', { els: others.map((e) => e.id), type: c.id }))}>Use for {others.length} selected</button>}
      <button class="act g2" onClick={() => born(copyOf(c.id), true)}>Duplicate</button>
      <button class="act g2" aria-haspopup="menu" onClick={(e) => removeComposite(c, e.currentTarget)}>Delete</button>
    </div>
    {c.skins.map((_, i) => <SkinRow key={i} c={c} i={i} />)}
    <button class="add g2" aria-haspopup="menu" onClick={(e) => chooseMaterial('mat:+', e.currentTarget, null, (mat) => edit(c, { skins: [...c.skins, { mat, t: 15, role: 'finish' }] }))}>Add a skin</button>
    <Row label="Used for"><Seg label="Used for" value={wall && slab ? 'both' : wall ? 'wall' : slab ? 'slab' : null} set={useFor}
      list={[{ v: 'wall', name: 'Walls' }, { v: 'slab', name: 'Slabs' }, { v: 'both', name: 'Both' }] as const} /></Row>
  </div>;
}

// ───────────── materials

const CUT: readonly (readonly [HatchId, string])[] = [['none', 'Empty'], ['solid', 'Solid'], ['diagonal', 'Diagonal'], ['cross', 'Cross'], ['concrete', 'Concrete'], ['reinforced', 'Reinforced'], ['brick', 'Brick'], ['lightblock', 'Light block'], ['stone', 'Stone'], ['screed', 'Screed'], ['dots', 'Sand'], ['gravel', 'Gravel'], ['pebbles', 'Pebbles'], ['fill', 'Rubble'], ['earth', 'Earth'], ['clay', 'Clay'], ['wood', 'Wood'], ['endgrain', 'End grain'], ['plywood', 'Plywood'], ['studs', 'Studs'], ['soft', 'Wool'], ['rigid', 'Rigid'], ['steel', 'Steel'], ['glass', 'Glass'], ['water', 'Water'], ['waterproof', 'Waterproof'], ['grass', 'Grass'], ['grey-25', '25 %'], ['grey-50', '50 %'], ['grey-75', '75 %']];
/** Drawn in the size they have in the building. */
const SEEN: typeof CUT = [['f-panel', 'Panels'], ['f-brick', 'Brickwork'], ['f-block', 'Blockwork'], ['f-subway', 'Half bond'], ['f-tile', 'Tile 600'], ['f-tile-small', 'Tile 200'], ['f-hexagon', 'Hexagon'], ['f-plank', 'Boards'], ['f-herringbone', 'Herringbone'], ['f-parquet', 'Parquet'], ['f-paving', 'Paving'], ['f-roof', 'Roof tiles'], ['f-corrugated', 'Corrugated'], ['f-slats', 'Slats'], ['f-mesh', 'Mesh']];
const SURFACE_CHOICES: typeof CUT = [['none', 'None'], ...SEEN, ['gravel', 'Gravel'], ['pebbles', 'Pebbles'], ['dots', 'Sand'], ['stone', 'Stone'], ['grass', 'Grass'], ['diagonal', 'Diagonal'], ['cross', 'Cross']];
const own = computed(() => { rev.value; return [...app.store.project.records.values()].filter((r): r is HatchRecord => r.k === 'hatch').sort((a, b) => a.name.localeCompare(b.name)); });
const widest = (h: HatchRecord) => Math.max(...h.lines.map((l) => l.spacing));
/** One pattern goes in at once. A file with many shows their names first. */
async function loadPat(file: File, m: MaterialRecord, by: Element, slot: 'hatch' | 'surface') {
  const found = readPat(await file.text());
  const take = (p: Loaded) => { menu.value = null; const name = free(p.name, own.value); run(call('library.hatch', { do: 'add', item: name, values: { ...p, name } as unknown as Json, material: m.id, slot })); };
  if (!found.length) say.value = `${file.name} has no hatch pattern in it. A .pat file from AutoCAD, Revit or Rhino works.`;
  else if (found.length === 1) take(found[0]!);
  else toggleMenu({ id: 'pat', by, place: 'field', width: 240, body: () => <>{found.map((p) => <Option key={p.name} name={p.name} run={() => take(p)} />)}</> });
}
/** Size of a hatch of my own, because a .pat file often doesn't say it. */
function Own({ h }: { h: HatchRecord }) {
  const set = (values: object) => run(call('library.hatch', { do: 'edit', item: h.id, values: values as Json }))?.ok ?? false;
  const scale = (v: number) => { const k = v / widest(h); return set({ lines: h.lines.map((l) => ({ ...l, from: [l.from[0] * k, l.from[1] * k], spacing: l.spacing * k, ...(l.shift && { shift: l.shift * k }), ...(l.dash && { dash: l.dash.map((d) => d * k) }) })) }); };
  return <><Row label="Measured"><Seg label="Measured" value={h.size} set={(size) => set({ size })} list={[{ v: 'paper', name: 'On paper' }, { v: 'real', name: 'In building' }] as const} /></Row>
    <Row label="Widest spacing"><Num label="Widest spacing" value={widest(h)} min={0.1} max={5000} show={(v) => String(Math.round(v * 100) / 100)} parse={sum} set={scale} /></Row></>;
}
const COLOURS = ['#f7f6f2', '#eeeae2', '#d8c7a3', '#c98a6b', '#b5654a', '#b98d5f', '#7a5a3e', '#9c948a', '#d9dde2', '#b9bbbc', '#7d8894', '#4a4b4e', '#232325', '#a9c3d8', '#9fb09a', '#5f7560'];
const STEPS = ['Gives way', 'Mostly gives way', 'In between', 'Mostly runs through', 'Runs through'].map((name, i) => ({
  v: i, name, draw: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={`M8 14V${12 - i * 2.5}`} stroke="currentColor" stroke-width="5" /></svg>,
}));

function removeMaterial(m: MaterialRecord, by: Element) {
  const all = [...app.store.project.records.values()], own = (set?: object) => Object.values(set ?? {}).includes(m.id);
  const starts = [...app.host.modules.values()].filter((s) => s.settings.some((d) => d.type === 'material' && d.initial === m.id)).map((s) => s.kind)
    .concat(all.flatMap((r) => ((r.k === 'defaults' || r.k === 'favorite') && own((r as { set?: object }).set) ? [(r as { for: Kind }).for] : [])));
  if (starts.length) { say.value = `New ${plural(starts)} start with ${m.name}, so it stays.`; return; }
  const inside = composites.value.filter((c) => holds(c, m.id)), direct = all.flatMap((r) => ('shape' in r && own(r.set) ? [r] : []));
  const drop = (to?: Id) => {
    menu.value = null;
    const swaps = direct.map((r) => call('edit.settings', { els: [r.id], set: Object.fromEntries(Object.entries(r.set!).filter(([, v]) => v === m.id).map(([key]) => [key, to!])) }));
    if (run(...swaps, call('library.material', { do: 'delete', item: m.id, ...(to && { replaceBy: to }) }))?.ok) back();
  };
  if (!inside.length && !direct.length) return drop();
  toggleMenu({
    id: 'swap', by, place: 'field', width: 240,
    body: () => <><div class="cap">{[inside.length && `${inside.length} composite${inside.length > 1 ? 's' : ''}`, count(direct.map((r) => app.resolve(r)))].filter(Boolean).join(' and ')} will use instead</div>
      {materials.value.filter((o) => o.id !== m.id).map((o) => <Option key={o.id} name={<><Sample hatch={o.hatch} colour={o.colour} />{o.name}</>} run={() => drop(o.id)} />)}</>,
  });
}

function Material({ m }: { m: MaterialRecord }) {
  const inside = composites.value.filter((c) => holds(c, m.id)), ids = inside.map((c) => c.id);
  const slot = matTab.value;
  const surfaceId: HatchId = m.surface ?? 'none';
  const activeId: HatchId = slot === 'surface' ? surfaceId : m.hatch;
  const mine = own.value.find((h) => h.id === activeId);
  const surfPat = surfaceId !== 'none' ? patternOf(surfaceId) : undefined;
  const surfUnit = surfPat?.unit;
  const surfW = m.surfaceSize?.[0] ?? surfUnit?.[0] ?? surfPat?.tile?.w ?? 0;
  const surfH = m.surfaceSize?.[1] ?? (m.surfaceSize?.length === 1 ? m.surfaceSize[0] : surfUnit?.[1] ?? surfPat?.tile?.h ?? surfW);
  const els = elements.value.filter((e) => (e.type && ids.includes(e.type)) || Object.values(e.set).includes(m.id));
  const pickSlot = (h: HatchId) => {
    if (slot === 'surface') {
      if (h === 'none') edit(m, { surface: undefined, surfaceSize: undefined, surfaceDir: undefined });
      else if (h !== surfaceId) edit(m, { surface: h, surfaceSize: undefined });
    } else if (h !== m.hatch) {
      edit(m, { hatch: h });
    }
  };
  const labelOf = (id: HatchId) => [...CUT, ...SEEN].find(([h]) => h === id)?.[1] ?? own.value.find((o) => o.id === id)?.name ?? (id === 'none' ? 'None' : id);
  const setSize = (w: number, h?: number) => edit(m, { surfaceSize: h && h !== w ? [Math.round(w), Math.round(h)] : [Math.round(w)] });
  return <div class="lib">
    <Name r={m} all={materials.value} />
    <div class="use">
      <p>{els.length ? usedBy(els) : inside.length ? `In ${inside.length} composite${inside.length > 1 ? 's' : ''}, not drawn yet.` : 'Not used yet.'}</p>
      <button class="act g2" onClick={() => born(copyMaterial(m), true)}>Duplicate</button>
      <button class="act g2" aria-haspopup="menu" onClick={(e) => removeMaterial(m, e.currentTarget)}>Delete</button>
    </div>
    <Row label="Colour"><Sample hatch="none" colour={m.colour} /><Field label="Colour" text={m.colour} take={(t) => { const colour = `#${t.replace('#', '').toLowerCase()}`; return edit(m, { colour }) ? colour : null; }} /></Row>
    <div class="swt" role="group" aria-label="Colours">{COLOURS.map((c) => <button key={c} class={`g2 ${c === m.colour ? 'on' : ''}`} style={{ background: c }} aria-label={c} aria-pressed={c === m.colour} onClick={() => { if (c !== m.colour) edit(m, { colour: c }); }} />)}</div>
    <div class="cs" role="tablist" aria-label="Cut and Surface">
      <button role="tab" aria-selected={slot === 'hatch'} class={`cs-card g2 ${slot === 'hatch' ? 'on' : ''}`} onClick={() => { matTab.value = 'hatch'; }}>
        <span class="cs-lbl">Cut</span>
        <Sample hatch={m.hatch} w={96} h={42} />
        <span class="cs-nm">{labelOf(m.hatch)}</span>
      </button>
      <button role="tab" aria-selected={slot === 'surface'} class={`cs-card g2 ${slot === 'surface' ? 'on' : ''}`} onClick={() => { matTab.value = 'surface'; }}>
        <span class="cs-lbl">Surface</span>
        <Sample hatch={surfaceId} w={96} h={42} opts={{ size: m.surfaceSize, dir: m.surfaceDir, surface: true }} />
        <span class="cs-nm">{surfaceId === 'none' ? 'None' : labelOf(surfaceId)}</span>
      </button>
    </div>
    {slot === 'surface' && surfaceId !== 'none' && <div class="surf-opts">
      {surfW > 0 && <Row label="Size">
        <Num label="Surface width" value={surfW} min={10} max={5000} step={10} set={(w) => setSize(w, m.surfaceSize?.[1] ?? (surfUnit && surfUnit[0] !== surfUnit[1] ? surfUnit[1] : undefined))} />
        <span class="cap">×</span>
        <Num label="Surface height" value={surfH} min={10} max={5000} step={10} set={(h) => setSize(surfW, h)} />
      </Row>}
      <Row label="Direction"><Seg<'level' | 'along'> label="Surface direction" value={m.surfaceDir ?? 'level'} list={[{ v: 'level', name: 'Level' }, { v: 'along', name: 'Along side' }]} set={(surfaceDir) => edit(m, { surfaceDir })} /></Row>
    </div>}
    {slot === 'hatch' ? (
      ([['Cut', CUT], ['Seen, in real size', SEEN], ['My own', own.value.map((h) => [h.id as HatchId, h.name] as const)]] as const).map(([title, list]) => list.length > 0 && <>
        <div class="cap">{title}</div>
        <div class="hat" role="group" aria-label={title}>{list.map(([h, name]) => <button key={h} class={`g2 ${h === m.hatch ? 'on' : ''}`} title={name} aria-pressed={h === m.hatch} onClick={() => pickSlot(h)}>
          <Sample hatch={h} w={48} h={28} /><span class="nm">{name}</span></button>)}</div></>)
    ) : (
      ([['Surface', SURFACE_CHOICES], ['My own', own.value.map((h) => [h.id as HatchId, h.name] as const)]] as const).map(([title, list]) => list.length > 0 && <>
        <div class="cap">{title}</div>
        <div class="hat" role="group" aria-label={title}>{list.map(([h, name]) => <button key={h} class={`g2 ${h === surfaceId ? 'on' : ''}`} title={name} aria-pressed={h === surfaceId} onClick={() => pickSlot(h)}>
          <Sample hatch={h} w={48} h={28} opts={{ surface: true }} /><span class="nm">{name}</span></button>)}</div></>)
    )}
    {mine && <Own h={mine} />}
    <label class="act g2 pat">Load .pat file<input type="file" accept=".pat,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0], by = e.currentTarget.parentElement!; e.currentTarget.value = ''; if (f) void loadPat(f, m, by, slot); }} /></label>
    <Row label="At a joint">{null}</Row>
    <div class="prio"><Seg label="At a joint" value={Math.min(4, Math.max(0, Math.floor(m.priority / 200)))} list={STEPS} set={(i) => edit(m, { priority: i * 200 + 100 })} />
      <Num label="Priority" value={m.priority} min={1} max={999} show={String} parse={sum} set={(v) => edit(m, { priority: Math.round(v) })} /></div>
    <div class="hint"><span>Gives way</span><span style={{ marginRight: '66px' }}>Runs through</span></div>
  </div>;
}

// ───────────── the panel

function List({ page }: { page: Page }) {
  const flip = (p: Page) => { pages.value = [...pages.value.slice(0, -1), p]; };
  return <div class="lib">
    <div class="row"><Seg label="Library" value={page} set={flip} list={[{ v: 'composites', name: 'Composites' }, { v: 'materials', name: 'Materials' }]} /></div>
    {page === 'composites' ? <>
      <button class="add g2" onClick={() => born(add('composite', free('New composite', composites.value), { for: ['wall'], skins: [{ mat: materials.value[0]!.id, t: 100, role: 'core' }] }))}>New composite</button>
      {composites.value.map((c) => <button key={c.id} class="cmp g2" data-row={c.id} onClick={() => go(c.id)}><Section c={c} /><span class="t"><span class="nm">{c.name}</span><b>{show(thick(c))}</b></span></button>)}
    </> : <>
      <button class="add g2" onClick={() => born(add('material', free('New material', materials.value), {}))}>New material</button>
      {materials.value.map((m) => <button key={m.id} class="mat g2" data-row={m.id} onClick={() => go(m.id)}><Sample hatch={m.hatch} colour={m.colour} /><span class="nm">{m.name}</span><span class="k">{m.priority}</span></button>)}
    </>}
  </div>;
}

export function LibraryPanel() {
  rev.value;
  const page = pages.value.at(-1)!, r = app.store.get(page) as CompositeRecord | MaterialRecord | undefined, list = page === 'composites' || page === 'materials';
  const types = page.startsWith('pick:') && picturedKinds().includes(page.slice(5)) ? page.slice(5) : null;
  const parts = page.startsWith('scheme:') && app.host.modules.get(page.slice(7))?.scheme ? page.slice(7) : null;
  const gone = !list && !types && !parts && !r;
  useLayoutEffect(() => {
    pick.value = undefined;
    // Undone while it was open.
    if (gone) return back();
    document.getElementById('panel')!.scrollTop = 0;
    if (list) document.querySelector(`#panel [data-row="${left}"]`)?.scrollIntoView({ block: 'center' });
  }, [page, gone]);
  // Esc: one page back. Lists, boxes and half-typed fields go first.
  useLayoutEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || menu.value || boxFrom.value || e.target instanceof HTMLInputElement) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!schemeBack()) back();
    };
    addEventListener('keydown', esc, true);
    return () => removeEventListener('keydown', esc, true);
  }, []);
  if (gone) return null;
  return <>
    <header>
      {pages.value.length > 1 ? <button class="btn g2 back" aria-label="Back" data-tip="Back" data-key="Esc" onClick={back}><Icon name="chev" small /></button> : <Icon name="stack" />}
      <h1>{list ? 'Library' : types ? nameOfKind(types) : parts ? `${nameOfKind(parts)}: parts` : r!.k === 'composite' ? 'Composite' : 'Material'}</h1>
      <button class="btn g2" aria-label="Close" data-tip="Close" onClick={() => { gear.value = false; }}><Icon name="cross" small /></button>
    </header>
    {types ? <TypeList key={types} kind={types} /> : parts ? <SchemeList key={parts} kind={parts} /> : list ? <List page={page} /> : r!.k === 'composite' ? <Composite key={page} c={r as CompositeRecord} /> : <Material key={page} m={r as MaterialRecord} />}
  </>;
}
