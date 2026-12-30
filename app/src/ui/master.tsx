/** Lazy master layout UI: settings panel, SVG preview thumbnails, logo downscaling, anchor grid, fields, numbering, copy/paste. */
import { signal } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import type { ArgValue, Id, MasterAnchor, MasterAnchorY, MasterLogo, MasterRecord, Mm, Pt, SheetRecord } from '../contracts';
import { node } from '../draw/canvas';
import { masterHooks } from '../draw/hooks';
import { BUILTIN_ELEMENTS, BUILTIN_MASTER, BUILTIN_MASTER_ID, ensureMasterCommands, fieldsInMaster, loadStandardMaster, logoSource, masterBaseSize, masterDrawingArea, masterElements, masterFrameRect, masterOps, STD_MASTER_KEY } from '../sheet/master';
import { paintOps, PAPER } from '../sheet/paper';
import { Num, Pick, Row, Seg } from './fields';
import { Icon } from './icons';
import { NameLine } from './lists';
import { app, call, fold, masters, onMaster, openMaster, parseDeg, returnToPlan, rev, run, say, selected, session, setting, sheets } from './state';
import './sheet.css';

const deletingMaster = signal<Id | null>(null);
const renamingMaster = signal<Id | null>(null);
let areaDrag: readonly [number, number] | null = null;

masterHooks.paintBase = (ctx, m, v, dpr, repaint, exclude) => {
  const [mw, mh] = masterBaseSize(m);
  ctx.save();
  ctx.shadowColor = 'rgb(0 0 0 / 0.22)'; ctx.shadowBlur = 24 * dpr; ctx.shadowOffsetY = 6 * dpr;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, mw, mh);
  ctx.restore();
  ctx.strokeStyle = 'rgb(120 120 128 / 0.45)'; ctx.lineWidth = v.mmPerPixel; ctx.setLineDash([3 * v.mmPerPixel, 3 * v.mmPerPixel]);
  ctx.strokeRect(m.margins.left, m.margins.bottom, mw - m.margins.left - m.margins.right, mh - m.margins.top - m.margins.bottom);
  ctx.setLineDash([]);
  const paper = m.paper === 'custom' ? 'A3' : m.paper;
  const dummy: SheetRecord = { k: 'sheet', id: '__m', number: '', name: '', order: 0, paper, ...(m.portrait && { portrait: true }), placed: [] };
  const ops = masterOps(app.store.project, m, dummy, '1:100', {
    rawFields: true,
    style: app.style.value,
    modules: app.host.modules,
    targetSize: [mw, mh],
    exclude,
    logoImage: (lg) => logoSource(lg, repaint),
  });
  paintOps(ctx, ops, v.mmPerPixel);
};
masterHooks.paintLive = (ctx, m, v, p, X, Y, tool) => {
  const [ax, ay, aw, ah] = m.area, mpp = v.mmPerPixel;
  ctx.strokeStyle = p.accent; ctx.lineWidth = 1.25; ctx.setLineDash([5, 4]);
  ctx.strokeRect(X(ax), Y(ay + ah), aw / mpp, ah / mpp);
  ctx.setLineDash([]);
  if (!tool) for (const hx of [0, 0.5, 1]) for (const hy of [0, 0.5, 1]) {
    if (hx === 0.5 && hy === 0.5) continue;
    node(ctx, { ...p, floor: '#fff' }, X(ax + aw * hx), Y(ay + ah * hy), 4, false, false);
  }
};
masterHooks.within = (m) => {
  const [W, H] = masterBaseSize(m), mg = m.margins, [ax, ay, aw, ah] = m.area;
  return { points: [[0, 0], [W, 0], [W, H], [0, H], [mg.left, mg.bottom], [W - mg.right, mg.bottom], [W - mg.right, H - mg.top], [mg.left, H - mg.top], [ax, ay], [ax + aw, ay], [ax + aw, ay + ah], [ax, ay + ah]] as Pt[], lines: [], at: () => [] };
};
masterHooks.press = (m, p, r) => {
  if (m.id === BUILTIN_MASTER_ID) return false;
  if (areaDrag) {
    const [hx, hy] = areaDrag, [x0, y0, w0, h0] = m.area;
    let x1 = x0, y1 = y0, x2 = x0 + w0, y2 = y0 + h0;
    if (hx === 0) x1 = Math.min(x2 - 10, p[0]); else if (hx === 1) x2 = Math.max(x1 + 10, p[0]);
    if (hy === 0) y1 = Math.min(y2 - 10, p[1]); else if (hy === 1) y2 = Math.max(y1 + 10, p[1]);
    areaDrag = null;
    ensureMasterCommands(app.commands.specs);
    app.commands.run([{ cmd: 'master.update', args: { master: m.id, area: [x1, y1, x2 - x1, y2 - y1] } }], { by: 'user' });
    return true;
  }
  const [ax, ay, aw, ah] = m.area;
  for (const hx of [0, 0.5, 1]) for (const hy of [0, 0.5, 1]) {
    if (hx === 0.5 && hy === 0.5) continue;
    if (Math.hypot(p[0] - (ax + aw * hx), p[1] - (ay + ah * hy)) <= r) { areaDrag = [hx, hy]; return true; }
  }
  return false;
};

export function renumberLayouts() {
  const all = [...sheets.value].sort((a, b) => a.order - b.order);
  const groups = new Map<Id, SheetRecord[]>();
  for (const s of all) {
    const key = s.master ?? BUILTIN_MASTER_ID;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const finals = [...groups.entries()].flatMap(([mid, gs]) => {
    const m = masters.value.find((x) => x.id === mid), num = m?.numbering ?? { prefix: 'A-', start: 101, step: 1, pad: 3 };
    return gs.map((s, i) => ({ sheet: s.id, number: `${num.prefix}${String(num.start + i * Math.max(1, num.step || 1)).padStart(num.pad ?? 3, '0')}` }));
  });
  if (finals.length) run(...finals.map((f, i) => call('sheet.rename', { sheet: f.sheet, number: `~${i}` })), ...finals.map((f) => call('sheet.rename', f)));
}

export function MastersList() {
  rev.value;
  ensureMasterCommands(app.commands.specs);
  return <>{masters.value.map((m) => {
    const isNow = onMaster.value === m.id, isDef = m.id === BUILTIN_MASTER_ID;
    const inUse = sheets.value.filter((s) => (s.master ?? BUILTIN_MASTER_ID) === m.id).length;
    if (renamingMaster.value === m.id) return <NameLine key={m.id} start={m.name} label="Master name" done={(name) => {
      renamingMaster.value = null;
      if (name && name !== m.name) run(call('master.update', { master: m.id, name }));
    }} />;
    return <div key={m.id} class="saved g2">
      <div class="line">
        <button class={`mi g2 ${isNow ? 'on' : ''}`} aria-current={isNow ? 'true' : undefined} onClick={() => openMaster(m.id)}
          onDblClick={() => { if (!isDef) renamingMaster.value = m.id; }}>
          <span class="nm">{m.name}</span><span class="k">{m.paper}{m.portrait ? ' P' : ''}{inUse ? ` · ${inUse}` : ''}</span>
        </button>
        <span class="nav-acts">
          <button class="btn g2" aria-label={`Duplicate ${m.name}`} data-tip="Duplicate" onClick={() => { const nid = duplicateMaster(m.id); if (nid) openMaster(nid); }}><Icon name="copy" small /></button>
          {!isDef && <button class="btn g2" aria-label={`Delete ${m.name}`} data-tip="Delete" onClick={() => {
            if (inUse) deletingMaster.value = deletingMaster.value === m.id ? null : m.id;
            else { run(call('master.delete', { master: m.id })); if (onMaster.value === m.id) openMaster(BUILTIN_MASTER_ID); }
          }}>×</button>}
        </span>
      </div>
      {deletingMaster.value === m.id && <div class="more">
        <p>Used by {inUse} layout{inUse > 1 ? 's' : ''}. Move them to:</p>
        <div>
          {masters.value.filter((x) => x.id !== m.id).map((rep) => <button key={rep.id} class="act g2" onClick={() => {
            deletingMaster.value = null;
            run(call('master.delete', { master: m.id, replace: rep.id }));
            if (onMaster.value === m.id) openMaster(rep.id);
          }}>{rep.name}</button>)}
          <button class="act g2" onClick={() => { deletingMaster.value = null; }}>Cancel</button>
        </div>
      </div>}
    </div>;
  })}</>;
}

const PAPERS = [...Object.keys(PAPER), 'custom'] as const;
const MAX_LOGO_BYTES = 1024 * 1024;
const CLIP_KEY = 'bim-studio.master-clip';

const BUILTIN_FIELDS = [
  'project', 'client', 'address', 'architect', 'drawnBy', 'checked',
  'number', 'name', 'scale', 'date', 'revision', 'sheetOf', 'north', 'scaleBar',
] as const;

export const getMaster = (id: Id): MasterRecord =>
  (app.store.get(id) as MasterRecord | undefined) ?? BUILTIN_MASTER;

export function duplicateMaster(fromId: Id, name?: string): Id | null {
  ensureMasterCommands(app.commands.specs);
  const from = getMaster(fromId), els = masterElements(app.store.project, from);
  const before = new Set(masters.value.map((m) => m.id));
  const res = run(call('master.new', { from: from.id, ...(name && { name }), elements: els as unknown as any }));
  if (!res?.ok) return null;
  return masters.value.find((m) => !before.has(m.id))?.id ?? null;
}

/** Downscales any raster or SVG image (via <img> + canvas, never executing SVG) to <= 1 MB JPEG. */
async function loadLogoFile(file: File): Promise<Omit<MasterLogo, 'key' | 'at' | 'anchor'> | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 200, h = img.naturalHeight || 200;
    const maxDim = 640;
    if (w > maxDim || h > maxDim) { const k = maxDim / Math.max(w, h); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k)); }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let q = 0.85, data = canvas.toDataURL('image/jpeg', q);
    while (data.length * 0.75 > MAX_LOGO_BYTES && q > 0.3) { q -= 0.15; data = canvas.toDataURL('image/jpeg', q); }
    const mmW = 24, mmH = Math.max(6, Math.round(mmW * h / w * 10) / 10);
    return { data, px: [w, h], size: [mmW, mmH], name: file.name };
  } catch (e) {
    say.value = `Could not load logo: ${e instanceof Error ? e.message : e}`;
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Compact SVG thumbnail preview of a master layout (paper, frame, lines/fills, drawing area). */
export function MasterThumb({ master, sheet }: { master: MasterRecord; sheet?: Pick<SheetRecord, 'paper' | 'portrait'> }) {
  const target: readonly [Mm, Mm] = sheet ? (() => { const [a, b] = PAPER[sheet.paper]; return sheet.portrait ? [b, a] : [a, b]; })() : masterBaseSize(master);
  const [W, H] = target, [ax, ay, aw, ah] = masterDrawingArea(master, target), [fx, fy, fw, fh] = masterFrameRect(master, target);
  const els = masterElements(app.store.project, master);
  const Y = (y: number, bh = 0) => H - y - bh;
  const base = masterBaseSize(master);
  const map = (p: readonly [number, number], an: unknown): readonly [number, number] => {
    const a = Array.isArray(an) ? an : [0, 0];
    const axn = typeof a[0] === 'number' ? a[0] : a[0] === 'right' ? 1 : a[0] === 'center' ? 0.5 : 0;
    const ayn = typeof a[1] === 'number' ? a[1] : a[1] === 'top' ? 1 : a[1] === 'middle' ? 0.5 : 0;
    return [p[0] + axn * (W - base[0]), p[1] + ayn * (H - base[1])];
  };
  return <svg class="paper-pic" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ width: '100%', height: '100%', display: 'block' }}>
    <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="var(--surface)" stroke="var(--divider)" stroke-width={Math.max(2, W / 180)} />
    <rect x={fx} y={Y(fy, fh)} width={fw} height={fh} fill="none" stroke="var(--ink-2)" stroke-width={Math.max(2, W / 200)} />
    <rect x={ax} y={Y(ay, ah)} width={aw} height={ah} fill="var(--accent-soft)" stroke="var(--accent)" stroke-width={Math.max(1.5, W / 260)} stroke-dasharray={`${W / 60} ${W / 80}`} />
    {els.slice(0, 40).map((e) => {
      if (e.k !== 'line' || e.shape.base !== 'path') return null;
      const ans = Array.isArray(e.set?.anchors) ? e.set.anchors : null;
      const d = e.shape.pts.map((p, i) => {
        const [x, y] = map(p, ans?.[i] ?? e.set?.anchor);
        return `${i ? 'L' : 'M'}${x.toFixed(1)},${Y(y).toFixed(1)}`;
      }).join(' ');
      return <path key={e.id} d={d} fill="none" stroke="currentColor" stroke-width={Math.max(1.5, W / 240)} />;
    })}
  </svg>;
}

const Part = ({ title, children }: { title: string; children: preact.ComponentChildren }) => <section class="sec sheet"><h2>{title}</h2>{children}</section>;

function Words({ label, value, set }: { label: string; value: string; set(v: string): void }) {
  return <Row label={label}><input key={value} class="fld g2" aria-label={label} defaultValue={value} spellcheck={false} autocomplete="off"
    onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== value) set(v); }}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = value; e.currentTarget.blur(); } }} /></Row>;
}

function AnchorGrid({ value, set }: { value: readonly [MasterAnchor, MasterAnchorY]; set(v: readonly [MasterAnchor, MasterAnchorY]): void }) {
  const xs: readonly MasterAnchor[] = ['left', 'center', 'right'];
  const ys: readonly MasterAnchorY[] = ['top', 'middle', 'bottom'];
  const norm = (v: MasterAnchor | MasterAnchorY) => (v === 0 ? 'left' : v === 0.5 ? 'center' : v === 1 ? 'right' : v);
  const normY = (v: MasterAnchorY) => (v === 0 ? 'bottom' : v === 0.5 ? 'middle' : v === 1 ? 'top' : v);
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 24px)', gap: '3px' }}>
    {ys.flatMap((y) => xs.map((x) => {
      const on = norm(value[0]) === x && normY(value[1]) === y;
      return <button key={`${x}-${y}`} class={on ? 'btn g2 lit' : 'btn g2'} style={{ width: '24px', height: '24px', fontSize: '10px', border: '1px solid var(--divider)' }}
        aria-label={`Anchor ${x} ${y}`} aria-pressed={on} onClick={() => set([x, y])}>·</button>;
    }))}
  </div>;
}

export function copyMaster(m: MasterRecord) {
  const els = masterElements(app.store.project, m);
  const payload = JSON.stringify({ kind: 'bim-master', master: m, elements: els });
  try { localStorage.setItem(CLIP_KEY, payload); } catch { /* ignore */ }
  navigator.clipboard?.writeText(payload).catch(() => {});
  say.value = `Copied master "${m.name}".`;
}

export async function pasteMaster(): Promise<Id | null> {
  let raw = '';
  try { raw = (await navigator.clipboard?.readText()) ?? ''; } catch { /* fallback below */ }
  if (!raw || !raw.includes('bim-master')) { try { raw = localStorage.getItem(CLIP_KEY) ?? ''; } catch { /* ignore */ } }
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.kind !== 'bim-master' || !parsed.master) return null;
    ensureMasterCommands(app.commands.specs);
    const before = new Set(masters.value.map((m) => m.id));
    const res = run(call('master.import', { master: parsed.master, elements: parsed.elements ?? [] }));
    if (!res?.ok) return null;
    return masters.value.find((m) => !before.has(m.id))?.id ?? null;
  } catch { return null; }
}

export function saveStandardMaster(m: MasterRecord) {
  const els = masterElements(app.store.project, m);
  try {
    localStorage.setItem(STD_MASTER_KEY, JSON.stringify({ kind: 'bim-master', master: m, elements: els }));
    say.value = `Saved "${m.name}" as your standard for new projects.`;
  } catch { say.value = 'Could not save standard master.'; }
}

export function applyStandardMaster(): Id | null {
  const std = loadStandardMaster();
  if (!std) return null;
  ensureMasterCommands(app.commands.specs);
  const before = new Set(masters.value.map((m) => m.id));
  const res = run(call('master.import', { master: std.master as unknown as any, elements: std.elements as unknown as any }));
  if (!res?.ok) return null;
  return masters.value.find((m) => !before.has(m.id))?.id ?? null;
}

export function MasterPanel() {
  rev.value;
  ensureMasterCommands(app.commands.specs);
  const id = onMaster.value;
  const fileRef = useRef<HTMLInputElement>(null);
  const [customField, setCustomField] = useState('');
  if (!id) return null;
  const isBuiltin = id === BUILTIN_MASTER_ID && !app.store.get(BUILTIN_MASTER_ID);
  const master = getMaster(id);
  const base = masterBaseSize(master);
  const update = (args: { readonly [k: string]: ArgValue }) => !!run(call('master.update', { master: id, ...args }))?.ok;
  const selEl = selected.value[0];
  const selAnchor: readonly [MasterAnchor, MasterAnchorY] = Array.isArray(selEl?.set?.anchor)
    ? selEl!.set!.anchor as unknown as readonly [MasterAnchor, MasterAnchorY]
    : ['left', 'bottom'];
  const usedFields = fieldsInMaster(app.store.project, master);

  const insertField = (name: string) => {
    const clean = name.replace(/[^A-Za-z0-9_]/g, '');
    if (!clean) return;
    if (selEl && selEl.k === 'text') {
      run(call('edit.settings', { els: [selEl.id], set: { text: `${String(selEl.set?.text ?? '')}{${clean}}` } }));
    } else {
      run(call('text.place', { at: [base[0] / 2, master.margins.bottom + 10], story: id, text: `{${clean}}`, set: { size: 3 } }));
    }
    setCustomField('');
  };

  return <>
    <header>
      <h1>Master</h1><span class="id">{master.name}</span>
      <button class={`btn g2 ${setting('workspace.panelSide') === 'left' ? 'flip' : ''}`} aria-label="Collapse properties" onClick={() => fold('props')}><Icon name="chev" small /></button>
    </header>
    {isBuiltin && <Part title="Built-in master">
      <p style={{ fontSize: '12px', opacity: 0.75 }}>Duplicate this master to move the title block, draw, or add fields.</p>
      <button class="act main g2" onClick={() => { const nid = duplicateMaster(BUILTIN_MASTER_ID); if (nid) openMaster(nid); }}>Duplicate to edit</button>
    </Part>}
    <Part title="Paper and margins">
      <Words label="Name" value={master.name} set={(name) => { if (name) update({ name }); }} />
      <Row label="Paper"><Pick label="Paper" value={master.paper} list={PAPERS.map((v) => ({ v, name: v === 'custom' ? 'Custom' : v }))}
        set={(paper) => update({ paper, ...(paper === 'custom' && { size: [...base] }) })} /></Row>
      {master.paper === 'custom' ? <>
        <Row label="Width"><Num label="Width" value={base[0]} min={50} set={(w) => update({ size: [w, base[1]] })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} unit="mm" /></Row>
        <Row label="Height"><Num label="Height" value={base[1]} min={50} set={(h) => update({ size: [base[0], h] })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} unit="mm" /></Row>
      </> : <Row label="Direction"><Seg label="Direction" value={master.portrait ? 'portrait' : 'landscape'} list={[{ v: 'landscape', name: 'Landscape' }, { v: 'portrait', name: 'Portrait' }]}
        set={(d) => update({ portrait: d === 'portrait' })} /></Row>}
      {(['left', 'right', 'top', 'bottom'] as const).map((side) =>
        <Row key={side} label={side === 'left' ? 'Left (bind)' : side[0]!.toUpperCase() + side.slice(1)}>
          <Num label={side} value={master.margins[side]} min={0} set={(v) => update({ margins: { ...master.margins, [side]: v } })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} unit="mm" />
        </Row>)}
    </Part>
    <Part title="Drawing area">
      {(['X', 'Y', 'Width', 'Height'] as const).map((lb, i) =>
        <Row key={lb} label={lb}><Num label={`Area ${lb}`} value={master.area[i]!} min={0}
          set={(v) => { const a = [...master.area]; a[i] = v; return update({ area: a }); }}
          show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg} step={1} unit="mm" /></Row>)}
    </Part>
    {!isBuiltin && <>
      <Part title="Logo">
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!f) return;
          const img = await loadLogoFile(f);
          if (!img) return;
          const logo: MasterLogo = { key: `lg-${Date.now().toString(36)}`, at: [master.margins.left + 2, master.margins.bottom + 2], anchor: ['left', 'bottom'], ...img };
          update({ logos: [...(master.logos ?? []), logo] as unknown as ArgValue });
        }} />
        <button class="act g2" onClick={() => fileRef.current?.click()}>Add logo image</button>
        {(master.logos ?? []).map((lg) => <Row key={lg.key} label={lg.name || 'Logo'}>
          <button class="btn g2" aria-label="Remove logo" onClick={() => update({ logos: (master.logos ?? []).filter((x) => x.key !== lg.key) as unknown as ArgValue })}>×</button>
        </Row>)}
      </Part>
      <Part title="Hold to edge">
        {selEl ? <Row label="Anchor"><AnchorGrid value={selAnchor} set={(a) => run(call('edit.settings', { els: [selEl.id], set: { anchor: a as unknown as any } }))} /></Row>
          : <p style={{ fontSize: '12px', opacity: 0.7 }}>Select a line, fill, or text on the master to pin it to an edge or corner.</p>}
      </Part>
      <Part title="Fields">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' }}>
          {BUILTIN_FIELDS.map((f) => <button key={f} class="act g2" style={{ fontSize: '11px', padding: '2px 6px' }} onClick={() => insertField(f)}>{`{${f}}`}</button>)}
        </div>
        <Row label="Own field">
          <input class="fld g2" placeholder="e.g. Dosen" value={customField} onInput={(e) => setCustomField(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && customField.trim()) insertField(customField.trim()); }} />
          <button class="act g2" onClick={() => customField.trim() && insertField(customField.trim())}>Add</button>
        </Row>
        {usedFields.length > 0 && <p style={{ fontSize: '11px', opacity: 0.7 }}>Used: {usedFields.map((f) => `{${f}}`).join(', ')}</p>}
      </Part>
      <Part title="Numbering">
        <Words label="Prefix" value={master.numbering?.prefix ?? 'A-'} set={(prefix) => update({ numbering: { prefix, start: master.numbering?.start ?? 101, step: master.numbering?.step ?? 1, pad: master.numbering?.pad ?? 3 } })} />
        <Row label="First"><Num label="First number" value={master.numbering?.start ?? 101} min={0} set={(start) => update({ numbering: { prefix: master.numbering?.prefix ?? 'A-', start: Math.round(start), step: master.numbering?.step ?? 1, pad: master.numbering?.pad ?? 3 } })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} /></Row>
        <Row label="Step"><Num label="Step" value={master.numbering?.step ?? 1} min={1} set={(step) => update({ numbering: { prefix: master.numbering?.prefix ?? 'A-', start: master.numbering?.start ?? 101, step: Math.round(step), pad: master.numbering?.pad ?? 3 } })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} /></Row>
      </Part>
    </>}
    <Part title="Share">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        <button class="act g2" onClick={() => copyMaster(master)}>Copy master</button>
        <button class="act g2" onClick={async () => { const nid = await pasteMaster(); if (nid) openMaster(nid); }}>Paste master</button>
        <button class="act g2" onClick={() => saveStandardMaster(master)}>Save as standard</button>
      </div>
    </Part>
    <div class="pdf"><button class="act main g2" onClick={() => {
      const target = sheets.value[0];
      if (target) session.setStage({ at: 'sheet', sheet: target.id });
      else returnToPlan();
    }}>Done</button></div>
  </>;
}
export { BUILTIN_ELEMENTS, BUILTIN_MASTER, BUILTIN_MASTER_ID };
