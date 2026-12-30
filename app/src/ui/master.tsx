/** Lazy master layout UI: settings panel, SVG thumbnails, logo editing & downscaling, anchor grid, fields, numbering, copy/paste. */
import { signal } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import type { ArgValue, Id, MasterAnchor, MasterAnchorY, MasterLogo, MasterRecord, Mm, Pt, SheetRecord } from '../contracts';
import { autoAnchor } from '../core/edit/transform';
import { node } from '../draw/canvas';
import { masterHooks } from '../draw/hooks';
import { BUILTIN_ELEMENTS, BUILTIN_MASTER, BUILTIN_MASTER_ID, ensureMasterCommands, fieldsInMaster, isValidLogoData, loadStandardMaster, logoSource, masterBaseSize, masterDrawingArea, masterElements, masterFrameRect, masterOps, MAX_LOGO_BYTES, parseAnchor, STD_MASTER_KEY, validateMaster } from '../sheet/master';
import { paintOps, PAPER, type Op } from '../sheet/paper';
import { Num, Pick, Row, Seg } from './fields';
import { Icon } from './icons';
import { NameLine } from './lists';
import { ElementControls, Section } from './panel';
import { app, call, fold, masters, onMaster, openMaster, parseDeg, returnToPlan, rev, run, say, selected, session, setting, sheets, toolId } from './state';
import { itemOf } from './tools';
import './sheet.css';

type AnchorX = MasterAnchor | 'both';
type AnchorY = MasterAnchorY | 'both';
type LogoDrag = {
  readonly key: string;
  readonly mode: 'move' | 'resize';
  readonly corner?: readonly [0 | 1, 0 | 1];
  readonly startPt: Pt;
  readonly startAt: Pt;
  readonly startSize: readonly [Mm, Mm];
  readonly curAt: Pt;
  readonly curSize: readonly [Mm, Mm];
};

const deletingMaster = signal<Id | null>(null);
const renamingMaster = signal<Id | null>(null);
const selectedLogo = signal<string | null>(null);
let areaDrag: readonly [number, number] | null = null;
let areaCur: readonly [Mm, Mm, Mm, Mm] | null = null;
let logoDrag: LogoDrag | null = null;

const isBuiltinRec = (m: MasterRecord) => m.id === BUILTIN_MASTER_ID && !app.store.get(BUILTIN_MASTER_ID);
const logoHitCorner = (lg: MasterLogo, p: Pt, r: number): readonly [0 | 1, 0 | 1] | null => {
  for (const cx of [0, 1] as const) for (const cy of [0, 1] as const) {
    if (Math.hypot(p[0] - (lg.at[0] + lg.size[0] * cx), p[1] - (lg.at[1] + lg.size[1] * cy)) <= r) return [cx, cy];
  }
  return null;
};
const logoInside = (lg: MasterLogo, p: Pt) =>
  p[0] >= lg.at[0] && p[0] <= lg.at[0] + lg.size[0] && p[1] >= lg.at[1] && p[1] <= lg.at[1] + lg.size[1];

const updateLogo = (m: MasterRecord, key: string, patch: Partial<MasterLogo> | null) => {
  ensureMasterCommands(app.commands.specs);
  const next = patch
    ? (m.logos ?? []).map(lg => lg.key === key ? { ...lg, ...patch } : lg)
    : (m.logos ?? []).filter(lg => lg.key !== key);
  run(call('master.update', { master: m.id, logos: next as unknown as ArgValue }));
};

const normX = (v: AnchorX): string => v === 0 ? 'left' : v === 0.5 ? 'center' : v === 1 ? 'right' : String(v);
const normY = (v: AnchorY): string => v === 0 ? 'bottom' : v === 0.5 ? 'middle' : v === 1 ? 'top' : String(v);

masterHooks.clear = () => { selectedLogo.value = null; logoDrag = null; areaDrag = null; areaCur = null; };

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
  const [ax, ay, aw, ah] = areaCur ?? m.area, mpp = v.mmPerPixel;
  ctx.strokeStyle = p.accent; ctx.lineWidth = 1.25; ctx.setLineDash([5, 4]);
  ctx.strokeRect(X(ax), Y(ay + ah), aw / mpp, ah / mpp);
  ctx.setLineDash([]);
  if (!tool && !isBuiltinRec(m)) {
    for (const hx of [0, 0.5, 1]) for (const hy of [0, 0.5, 1]) {
      if (hx === 0.5 && hy === 0.5) continue;
      node(ctx, { ...p, floor: '#fff' }, X(ax + aw * hx), Y(ay + ah * hy), 4, false, false);
    }
  }
  const selLg = !tool && selectedLogo.value ? (m.logos ?? []).find(lg => lg.key === selectedLogo.value) : null;
  if (selLg) {
    const [lx, ly] = logoDrag?.key === selLg.key ? logoDrag.curAt : selLg.at;
    const [lw, lh] = logoDrag?.key === selLg.key ? logoDrag.curSize : selLg.size;
    ctx.strokeStyle = p.accent; ctx.lineWidth = 1.5;
    ctx.strokeRect(X(lx), Y(ly + lh), lw / mpp, lh / mpp);
    for (const cx of [0, 1]) for (const cy of [0, 1]) {
      node(ctx, { ...p, floor: '#fff' }, X(lx + lw * cx), Y(ly + lh * cy), 4.5, false, false);
    }
    node(ctx, { ...p, floor: '#fff' }, X(lx + lw / 2), Y(ly + lh / 2), 4, false, true);
  }
};

masterHooks.within = (m) => {
  const [W, H] = masterBaseSize(m), mg = m.margins, [ax, ay, aw, ah] = m.area;
  return { points: [[0, 0], [W, 0], [W, H], [0, H], [mg.left, mg.bottom], [W - mg.right, mg.bottom], [W - mg.right, H - mg.top], [mg.left, H - mg.top], [ax, ay], [ax + aw, ay], [ax + aw, ay + ah], [ax, ay + ah]] as Pt[], lines: [], at: () => [] };
};

masterHooks.move = (m, pt, repaintLive) => {
  if (areaDrag) {
    const [hx, hy] = areaDrag, [x0, y0, w0, h0] = m.area;
    let x1 = x0, y1 = y0, x2 = x0 + w0, y2 = y0 + h0;
    if (hx === 0) x1 = Math.min(x2 - 10, pt[0]); else if (hx === 1) x2 = Math.max(x1 + 10, pt[0]);
    if (hy === 0) y1 = Math.min(y2 - 10, pt[1]); else if (hy === 1) y2 = Math.max(y1 + 10, pt[1]);
    areaCur = [x1, y1, x2 - x1, y2 - y1];
    repaintLive();
    return;
  }
  if (!logoDrag) return;
  const dx = pt[0] - logoDrag.startPt[0], dy = pt[1] - logoDrag.startPt[1];
  if (logoDrag.mode === 'move') {
    logoDrag = { ...logoDrag, curAt: [Math.round((logoDrag.startAt[0] + dx) * 10) / 10, Math.round((logoDrag.startAt[1] + dy) * 10) / 10] };
  } else {
    const [cx, cy] = logoDrag.corner!, [sw, sh] = logoDrag.startSize, [sx, sy] = logoDrag.startAt;
    const anchorX = cx ? sx : sx + sw, anchorY = cy ? sy : sy + sh;
    const ratio = sh / Math.max(1, sw);
    const reqW = Math.max(4, Math.abs(pt[0] - anchorX));
    const reqH = Math.max(4, Math.abs(pt[1] - anchorY));
    const w = Math.max(reqW, reqH / ratio), h = w * ratio;
    const nx = cx ? anchorX : anchorX - w, ny = cy ? anchorY : anchorY - h;
    logoDrag = { ...logoDrag, curAt: [Math.round(nx * 10) / 10, Math.round(ny * 10) / 10], curSize: [Math.round(w * 10) / 10, Math.round(h * 10) / 10] };
  }
  repaintLive();
};

masterHooks.key = (m, e) => {
  if (isBuiltinRec(m)) return false;
  if (e.key === 'Escape') {
    if (logoDrag || areaDrag) { logoDrag = null; areaDrag = null; areaCur = null; return true; }
    if (selectedLogo.value) { selectedLogo.value = null; return true; }
    return false;
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLogo.value) {
    const key = selectedLogo.value;
    selectedLogo.value = null;
    logoDrag = null;
    updateLogo(m, key, null);
    return true;
  }
  return false;
};

masterHooks.press = (m, p, r) => {
  if (isBuiltinRec(m)) return true;
  if (logoDrag) {
    const d = logoDrag;
    logoDrag = null;
    const paper = masterBaseSize(m);
    const anchor = autoAnchor(paper, [d.curAt[0], d.curAt[1], d.curAt[0] + d.curSize[0], d.curAt[1] + d.curSize[1]], false);
    updateLogo(m, d.key, { at: d.curAt, size: d.curSize, anchor: [anchor[0] === 'both' ? 'left' : anchor[0], anchor[1] === 'both' ? 'bottom' : anchor[1]] });
    return true;
  }
  if (areaDrag) {
    const [hx, hy] = areaDrag, [x0, y0, w0, h0] = m.area;
    let x1 = x0, y1 = y0, x2 = x0 + w0, y2 = y0 + h0;
    if (hx === 0) x1 = Math.min(x2 - 10, p[0]); else if (hx === 1) x2 = Math.max(x1 + 10, p[0]);
    if (hy === 0) y1 = Math.min(y2 - 10, p[1]); else if (hy === 1) y2 = Math.max(y1 + 10, p[1]);
    areaDrag = null; areaCur = null;
    ensureMasterCommands(app.commands.specs);
    app.commands.run([{ cmd: 'master.update', args: { master: m.id, area: [x1, y1, x2 - x1, y2 - y1] } }], { by: 'user' });
    return true;
  }
  const logos = m.logos ?? [];
  if (selectedLogo.value) {
    const sel = logos.find(lg => lg.key === selectedLogo.value);
    if (sel) {
      const corner = logoHitCorner(sel, p, r);
      if (corner) { logoDrag = { key: sel.key, mode: 'resize', corner, startPt: p, startAt: sel.at, startSize: sel.size, curAt: sel.at, curSize: sel.size }; return true; }
      if (logoInside(sel, p)) { logoDrag = { key: sel.key, mode: 'move', startPt: p, startAt: sel.at, startSize: sel.size, curAt: sel.at, curSize: sel.size }; return true; }
    }
  }
  const hitLogo = [...logos].reverse().find(lg => logoInside(lg, p));
  if (hitLogo) {
    selectedLogo.value = hitLogo.key;
    session.select([], 'replace');
    return true;
  }
  const [ax, ay, aw, ah] = m.area;
  for (const hx of [0, 0.5, 1]) for (const hy of [0, 0.5, 1]) {
    if (hx === 0.5 && hy === 0.5) continue;
    if (Math.hypot(p[0] - (ax + aw * hx), p[1] - (ay + ah * hy)) <= r) { selectedLogo.value = null; areaDrag = [hx, hy]; areaCur = m.area; return true; }
  }
  if (selectedLogo.value) selectedLogo.value = null;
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
const CLIP_KEY = 'bim-studio.master-clip';

const FIELD_CHOICES: readonly (readonly [string, string])[] = [
  ['project', 'Project'],
  ['client', 'Client'],
  ['address', 'Address'],
  ['architect', 'Architect'],
  ['drawnBy', 'Drawn by'],
  ['checked', 'Checked'],
  ['number', 'Sheet number'],
  ['name', 'Sheet name'],
  ['drawing', 'Drawing'],
  ['scale', 'Scale'],
  ['date', 'Date'],
  ['revision', 'Revision'],
  ['sheetOf', 'Sheet x of y'],
  ['north', 'North arrow'],
  ['scaleBar', 'Scale bar'],
];
const fieldLabel = (k: string) => FIELD_CHOICES.find(([id]) => id === k)?.[1] ?? k;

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
    if (!isValidLogoData(data)) { say.value = 'Logo rejected. Use a JPEG or PNG image up to 1 MB.'; return null; }
    const mmW = 24, mmH = Math.max(6, Math.round(mmW * h / w * 10) / 10);
    return { data, px: [w, h], size: [mmW, mmH], name: file.name };
  } catch (e) {
    say.value = `Could not load logo: ${e instanceof Error ? e.message : e}`;
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const opToSvgPath = (cmds: readonly Extract<Op, { t: 'stroke' }>['cmds'][number][], Y: (y: number) => number): string => {
  const out: string[] = [];
  let px = NaN, py = NaN;
  for (const c of cmds) {
    if (c[0] === 'Z') { out.push('Z'); continue; }
    if (c[0] === 'A') {
      const [, cx, cy, r, a0, a1] = c;
      const sx = cx + r * Math.cos(a0), sy = cy + r * Math.sin(a0);
      const ex = cx + r * Math.cos(a1), ey = cy + r * Math.sin(a1);
      if (Number.isNaN(px) || Math.hypot(sx - px, sy - py) > 1e-2) out.push(`M${sx.toFixed(1)},${Y(sy).toFixed(1)}`);
      const sweep = a1 > a0 ? 0 : 1; // Y is flipped in SVG
      const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
      out.push(`A${r.toFixed(1)},${r.toFixed(1)} 0 ${large} ${sweep} ${ex.toFixed(1)},${Y(ey).toFixed(1)}`);
      px = ex; py = ey;
    } else {
      out.push(`${c[0]}${c[1].toFixed(1)},${Y(c[2]).toFixed(1)}`);
      px = c[1]; py = c[2];
    }
  }
  return out.join(' ');
};

/** SVG thumbnail preview of a master layout (white paper, dark ink, curves, fills, logos). */
export function MasterThumb({ master, sheet }: { master: MasterRecord; sheet?: Pick<SheetRecord, 'paper' | 'portrait'> }) {
  const target: readonly [Mm, Mm] = sheet ? (() => { const [a, b] = PAPER[sheet.paper]; return sheet.portrait ? [b, a] : [a, b]; })() : masterBaseSize(master);
  const [W, H] = target, [ax, ay, aw, ah] = masterDrawingArea(master, target), [fx, fy, fw, fh] = masterFrameRect(master, target);
  const dummy: SheetRecord = { k: 'sheet', id: '__t', number: '', name: '', order: 0, paper: sheet?.paper ?? (master.paper === 'custom' ? 'A3' : master.paper), ...(sheet?.portrait ?? master.portrait ? { portrait: true } : {}), placed: [] };
  const ops = masterOps(app.store.project, master, dummy, '1:100', { rawFields: true, style: app.style.value, modules: app.host.modules, targetSize: target });
  const Y = (y: number, bh = 0) => H - y - bh;
  return <svg class="master-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
    <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="#ffffff" stroke="#d0d0d4" stroke-width={Math.max(2, W / 180)} />
    <rect x={ax} y={Y(ay, ah)} width={aw} height={ah} fill="#eef3ff" stroke="#2354d8" stroke-width={Math.max(1.5, W / 260)} stroke-dasharray={`${W / 60} ${W / 80}`} />
    <rect x={fx} y={Y(fy, fh)} width={fw} height={fh} fill="none" stroke="#161617" stroke-width={Math.max(1.8, W / 200)} />
    {ops.map((op, i) => {
      if (op.t === 'fill') return <path key={i} d={opToSvgPath(op.cmds, y => Y(y))} fill={op.colour} />;
      if (op.t === 'stroke' && op.gap === undefined) return <path key={i} d={opToSvgPath(op.cmds, y => Y(y))} fill="none" stroke={op.colour} stroke-width={Math.max(1.5, op.width * 2.5)} />;
      if (op.t === 'image') {
        const lg = (master.logos ?? []).find(l => l.px[0] === op.px?.[0] && l.px[1] === op.px?.[1]);
        return lg && isValidLogoData(lg.data) ? <image key={i} href={lg.data} x={op.at[0]} y={Y(op.at[1], op.size[1])} width={op.size[0]} height={op.size[1]} preserveAspectRatio="xMidYMid meet" /> : null;
      }
      return null;
    })}
  </svg>;
}

const Part = ({ title, children }: { title: string; children: preact.ComponentChildren }) => <section class="sec sheet"><h2>{title}</h2>{children}</section>;

function Words({ label, value, set }: { label: string; value: string; set(v: string): void }) {
  return <Row label={label}><input key={value} class="fld g2" aria-label={label} defaultValue={value} spellcheck={false} autocomplete="off"
    onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== value) set(v); }}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = value; e.currentTarget.blur(); } }} /></Row>;
}

function AnchorGrid({ value, stretch, set }: { value: readonly [AnchorX, AnchorY] | null; stretch?: boolean; set(v: readonly [AnchorX, AnchorY]): void }) {
  const xs: readonly AnchorX[] = ['left', 'center', 'right'];
  const ys: readonly AnchorY[] = ['top', 'middle', 'bottom'];
  const ax = value ? normX(value[0]) : '', ay = value ? normY(value[1]) : '';
  return <>
    <div class="anchor-grid">
      {ys.flatMap((y) => xs.map((x) => {
        const on = ax === x && ay === y;
        return <button key={`${x}-${y}`} class={on ? 'btn g2 lit anchor-btn' : 'btn g2 anchor-btn'}
          aria-label={`Anchor ${x} ${y}`} aria-pressed={on} onClick={() => set([x, y])}>·</button>;
      }))}
    </div>
    {stretch && <div class="stretch-row">
      <button class={`act g2 ${ax === 'both' ? 'lit' : ''}`} aria-pressed={ax === 'both'}
        onClick={() => set([ax === 'both' ? 'left' : 'both', (value?.[1] ?? 'bottom') as AnchorY])}>Stretch X</button>
      <button class={`act g2 ${ay === 'both' ? 'lit' : ''}`} aria-pressed={ay === 'both'}
        onClick={() => set([(value?.[0] ?? 'left') as AnchorX, ay === 'both' ? 'bottom' : 'both'])}>Stretch Y</button>
    </div>}
  </>;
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
  if (!raw.trim()) {
    say.value = 'Nothing copied to paste. Copy a master first.';
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.kind !== 'bim-master') {
      say.value = 'Clipboard does not hold a master layout.';
      return null;
    }
    const err = validateMaster(parsed.master, parsed.elements);
    if (err) { say.value = err; return null; }
    ensureMasterCommands(app.commands.specs);
    const before = new Set(masters.value.map((m) => m.id));
    const res = run(call('master.import', { master: parsed.master, elements: parsed.elements ?? [] }));
    if (!res?.ok) return null;
    return masters.value.find((m) => !before.has(m.id))?.id ?? null;
  } catch {
    say.value = 'Could not paste master: the data is damaged.';
    return null;
  }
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
  const master = getMaster(id);
  const isBuiltin = isBuiltinRec(master);
  const base = masterBaseSize(master);
  const update = (args: { readonly [k: string]: ArgValue }) => !!run(call('master.update', { master: id, ...args }))?.ok;
  const selEls = selected.value;
  const selIds = selEls.map(e => e.id);
  const selLg = selectedLogo.value ? (master.logos ?? []).find(lg => lg.key === selectedLogo.value) ?? null : null;

  const anchorPairs = selEls.map(e => parseAnchor(e.set?.anchor));
  const commonAnchor: readonly [AnchorX, AnchorY] | null = selLg
    ? (selLg.anchor ?? ['left', 'bottom'])
    : anchorPairs.length && anchorPairs.every(a => normX(a[0]) === normX(anchorPairs[0]![0]) && normY(a[1]) === normY(anchorPairs[0]![1]))
      ? anchorPairs[0]!
      : null;

  const usedFields = fieldsInMaster(app.store.project, master);
  const insertField = (name: string) => {
    const clean = name.replace(/[{}]/g, '').trim();
    if (!clean) return;
    if (selEls.length === 1 && selEls[0]!.k === 'text') {
      run(call('edit.settings', { els: [selEls[0]!.id], set: { text: `${String(selEls[0]!.set?.text ?? '')}{${clean}}` } }));
    } else {
      run(call('text.place', { at: [base[0] / 2, master.margins.bottom + 10], story: id, text: `{${clean}}`, set: { size: 3 } }));
    }
    setCustomField('');
  };

  if (isBuiltin) {
    return <>
      <header>
        <h1>Master</h1><span class="id">{master.name}</span>
        <button class={`btn g2 ${setting('workspace.panelSide') === 'left' ? 'flip' : ''}`} aria-label="Collapse properties" onClick={() => fold('props')}><Icon name="chev" small /></button>
      </header>
      <Part title="Built-in master">
        <p class="master-note">Duplicate this master to edit the frame, title block, logos, or fields.</p>
        <button class="act main g2" onClick={() => { const nid = duplicateMaster(BUILTIN_MASTER_ID); if (nid) openMaster(nid); }}>Duplicate to edit</button>
      </Part>
      <div class="pdf"><button class="act main g2" onClick={() => {
        const target = sheets.value[0];
        if (target) session.setStage({ at: 'sheet', sheet: target.id });
        else returnToPlan();
      }}>Done</button></div>
    </>;
  }

  const singleLine = selEls.length === 1 && selEls[0]!.k === 'line';
  const curWidth = singleLine && typeof selEls[0]!.set?.width === 'number' ? selEls[0]!.set!.width : null;
  const curColour = selEls.length === 1 && typeof selEls[0]!.set?.colour === 'string' ? selEls[0]!.set!.colour : '';

  return <>
    <header>
      <h1>Master</h1><span class="id">{master.name}</span>
      <button class={`btn g2 ${setting('workspace.panelSide') === 'left' ? 'flip' : ''}`} aria-label="Collapse properties" onClick={() => fold('props')}><Icon name="chev" small /></button>
    </header>

    {(selEls.length > 0 || selLg || itemOf(toolId.value)?.draws) && <Part title={selLg ? `Selected: ${selLg.name || 'Logo'}` : selEls.length ? `Selected (${selEls.length})` : `Draw ${itemOf(toolId.value)?.name ?? ''}`}>
      {(selEls.length > 0 || itemOf(toolId.value)?.draws) && !selLg && <ElementControls />}
      {singleLine && <Row label="Width"><Num label="Line width" value={curWidth} min={0} max={10} step={0.05} unit="mm"
        show={(n) => n.toFixed(2)} parse={parseDeg}
        set={(v) => !!run(call('edit.settings', { els: selIds, set: { width: v > 0 ? v : null } }))?.ok} /></Row>}
      {selEls.length === 1 && <Words label="Colour" value={curColour}
        set={(v) => { run(call('edit.settings', { els: selIds, set: { colour: v || null } })); }} />}
      {selLg && <>
        <Row label="Width"><Num label="Logo width" value={selLg.size[0]} min={4} step={1} unit="mm"
          show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg}
          set={(w) => { const r = selLg.size[1] / Math.max(1, selLg.size[0]); updateLogo(master, selLg.key, { size: [w, Math.round(w * r * 10) / 10] }); return true; }} /></Row>
        <button class="act g2" onClick={() => { selectedLogo.value = null; updateLogo(master, selLg.key, null); }}>Remove logo</button>
      </>}
      {(selEls.length > 0 || selLg) && <Row label="Hold to edge">
        <AnchorGrid value={commonAnchor} stretch={!selLg && selEls.some(e => e.k === 'line' || e.k === 'fill')}
          set={(a) => {
            if (selLg) updateLogo(master, selLg.key, { anchor: [a[0] === 'both' ? 'left' : a[0], a[1] === 'both' ? 'bottom' : a[1]] });
            else run(call('edit.settings', { els: selIds, set: { anchor: a as unknown as any, anchors: null } }));
          }} />
      </Row>}
    </Part>}

    <Part title="Fields">
      <div class="field-list">
        {FIELD_CHOICES.map(([key, label]) => <button key={key} class="act g2 field-chip" onClick={() => insertField(key)}>{label}</button>)}
      </div>
      <Row label="Own field">
        <input class="fld g2" placeholder="Name of the field" value={customField} onInput={(e) => setCustomField(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && customField.trim()) insertField(customField.trim()); }} />
        <button class="act g2" onClick={() => customField.trim() && insertField(customField.trim())}>Add</button>
      </Row>
      {usedFields.length > 0 && <p class="master-note">Used: {usedFields.map(fieldLabel).join(', ')}</p>}
    </Part>

    <Part title="Logo">
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/svg+xml,image/*" hidden onChange={async (e) => {
        const f = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!f) return;
        const img = await loadLogoFile(f);
        if (!img) return;
        const key = `lg-${Date.now().toString(36)}`;
        const logo: MasterLogo = { key, at: [master.margins.left + 2, master.margins.bottom + 2], anchor: ['left', 'bottom'], ...img };
        if (update({ logos: [...(master.logos ?? []), logo] as unknown as ArgValue })) selectedLogo.value = key;
      }} />
      <button class="act g2" onClick={() => fileRef.current?.click()}>Add logo image</button>
      {(master.logos ?? []).map((lg) => <Row key={lg.key} label={lg.name || 'Logo'}>
        <button class={`act g2 ${selectedLogo.value === lg.key ? 'lit' : ''}`} onClick={() => { session.select([], 'replace'); selectedLogo.value = lg.key; }}>Select</button>
        <button class="btn g2" aria-label="Remove logo" onClick={() => { if (selectedLogo.value === lg.key) selectedLogo.value = null; updateLogo(master, lg.key, null); }}>×</button>
      </Row>)}
    </Part>

    <Part title="Drawing area">
      {(['X', 'Y', 'Width', 'Height'] as const).map((lb, i) =>
        <Row key={lb} label={lb}><Num label={`Area ${lb}`} value={master.area[i]!} min={0}
          set={(v) => { const a = [...master.area]; a[i] = v; return update({ area: a }); }}
          show={(n) => String(Math.round(n * 10) / 10)} parse={parseDeg} step={1} unit="mm" /></Row>)}
    </Part>

    <Section id="master.paper" title="Paper and margins" short={`${master.paper}${master.portrait ? ' P' : ''}`} open={false}>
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
    </Section>

    <Section id="master.num" title="Numbering" short={master.numbering?.prefix ?? 'A-'} open={false}>
      <Words label="Prefix" value={master.numbering?.prefix ?? 'A-'} set={(prefix) => update({ numbering: { prefix, start: master.numbering?.start ?? 101, step: master.numbering?.step ?? 1, pad: master.numbering?.pad ?? 3 } })} />
      <Row label="First"><Num label="First number" value={master.numbering?.start ?? 101} min={0} set={(start) => update({ numbering: { prefix: master.numbering?.prefix ?? 'A-', start: Math.round(start), step: master.numbering?.step ?? 1, pad: master.numbering?.pad ?? 3 } })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} /></Row>
      <Row label="Step"><Num label="Step" value={master.numbering?.step ?? 1} min={1} set={(step) => update({ numbering: { prefix: master.numbering?.prefix ?? 'A-', start: master.numbering?.start ?? 101, step: Math.round(step), pad: master.numbering?.pad ?? 3 } })} show={(n) => String(Math.round(n))} parse={parseDeg} step={1} /></Row>
    </Section>

    <Section id="master.share" title="Share" open={false}>
      <div class="share-row">
        <button class="act g2" onClick={() => copyMaster(master)}>Copy master</button>
        <button class="act g2" onClick={async () => { const nid = await pasteMaster(); if (nid) openMaster(nid); }}>Paste master</button>
        <button class="act g2" onClick={() => saveStandardMaster(master)}>Save as standard</button>
      </div>
    </Section>

    <div class="pdf"><button class="act main g2" onClick={() => {
      const target = sheets.value[0];
      if (target) session.setStage({ at: 'sheet', sheet: target.id });
      else returnToPlan();
    }}>Done</button></div>
  </>;
}
export { BUILTIN_ELEMENTS, BUILTIN_MASTER, BUILTIN_MASTER_ID };
