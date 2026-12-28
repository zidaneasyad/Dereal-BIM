/** The settings panel while a sheet is open. */
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { ArgValue, SheetRecord, ViewRecord } from '../contracts';
import { chosen, placing } from '../sheet/canvas';
import { PAPER, titleFields, type TitleKey } from '../sheet/paper';
import { scaleOf } from '../sheet/view';
import { Field, Num, Option, Pick, Row, Seg } from './fields';
import { app, call, onSheet, parseDeg, rev, run, say, sheets, views } from './state';
import './sheet.css';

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

const TITLE: readonly (readonly [TitleKey, string])[] = [['project', 'Project'], ['drawing', 'Drawing'], ['client', 'Client'], ['drawnBy', 'Drawn by'], ['date', 'Date'], ['scale', 'Scale']];
const SCALES = [20, 50, 100, 200];

const busy = signal(false);
async function publishPdf(sheet: SheetRecord) {
  busy.value = true;
  try {
    const blob = await (await import('../sheet/publish')).publish(app, [sheet.id]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${app.store.project.header.name} ${sheet.number} ${sheet.name}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (e) {
    console.error(e);
    say.value = `The PDF could not be made: ${e instanceof Error ? e.message : e}`;
  }
  busy.value = false;
}

function Frame({ sheet, frameKey }: { sheet: SheetRecord; frameKey: string }) {
  const p = sheet.placed.find((x) => x.key === frameKey), v = p && app.store.get(p.view) as ViewRecord | undefined;
  if (!p || !v) return null;
  const set = (args: { readonly [arg: string]: ArgValue }) => !!run(call('sheet.setPlaced', { sheet: sheet.id, key: p.key, ...args }))?.ok;
  const scale = scaleOf(app, p);
  return <Part title={v.name}>
    <Row label="Scale"><Seg label="Scale" value={scale} set={(s) => set({ scale: s })} list={SCALES.map((s) => ({ v: s, name: `1:${s}` }))} /></Row>
    <Row label="Other scale 1:"><Field label="Scale, 1 to" text={String(scale)} take={(t) => { const n = parseDeg(t.replace(/^1\s*:/, '')); return n !== null && n >= 1 && set({ scale: n }) ? String(n) : null; }} /></Row>
    <Words key={p.key} label="Caption" value={p.caption ?? v.name} set={(caption) => set({ caption })} />
    <Row label="Width"><Num label="Width" value={p.size[0]} min={10} set={(w) => set({ size: [w, p.size[1]] })} show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg} step={1} unit="mm" /></Row>
    <Row label="Height"><Num label="Height" value={p.size[1]} min={10} set={(h) => set({ size: [p.size[0], h] })} show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg} step={1} unit="mm" /></Row>
    <button class="act g2" onClick={() => { chosen.value = null; run(call('sheet.unplace', { sheet: sheet.id, key: p.key })); }}>Remove from sheet</button>
  </Part>;
}

const MARK = { plan: '2D', '3d': '3D', iso: 'Iso' };

export function SheetPanel() {
  rev.value;
  const sheet = sheets.value.find((s) => s.id === onSheet.value);
  if (!sheet) return null;
  const id = sheet.id, fields = titleFields(app.store.project, sheet, '');
  const change = (cmd: string, args: { readonly [arg: string]: ArgValue }) => run(call(cmd, { sheet: id, ...args }));
  return <>
    <header><h1>Layout</h1><span class="id">{sheet.number}</span></header>
    <Part title="Sheet">
      <Words key={`${id}name`} label="Name" value={sheet.name} set={(name) => { if (name) change('sheet.rename', { name }); }} />
        <Words key={`${id}number`} label="Number" value={sheet.number} set={(number) => change('sheet.rename', { number })} />
        <Row label="Paper"><Pick label="Paper" value={sheet.paper} list={Object.keys(PAPER).map((v) => ({ v, name: v }))} set={(paper) => change('sheet.rename', { paper })} /></Row>
        <Row label="Direction"><Seg label="Direction" value={sheet.portrait ? 'portrait' : 'landscape'} list={[{ v: 'landscape', name: 'Landscape' }, { v: 'portrait', name: 'Portrait' }]}
          set={(d) => change('sheet.rename', { portrait: d === 'portrait' })} /></Row>
    </Part>
    {chosen.value && <Frame sheet={sheet} frameKey={chosen.value} />}
    <Part title="Add view">
      {views.value.map((v) => <Option key={v.id} name={v.name} k={MARK[v.view]} on={placing.value === v.id}
        run={() => { chosen.value = null; placing.value = placing.value === v.id ? null : v.id; }} />)}
      <p>{!views.value.length ? 'No saved views yet. Save one from the View Map.' : placing.value ? 'Click on the paper to place it.' : ''}</p>
    </Part>
    <Part title="Title block">
      {TITLE.map(([key, label]) => <Words key={id + key} label={label} value={key === 'scale' ? String(sheet.title?.scale ?? '') : fields[key]}
        set={(v) => change('sheet.title', { values: { [key]: v || null } })} />)}
    </Part>
    <div class="pdf"><button class="act main g2" disabled={busy.value} onClick={() => publishPdf(sheet)}>{busy.value ? 'Making the PDF' : 'PDF'}</button></div>
  </>;
}
