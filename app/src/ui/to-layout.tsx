/** "To layout" picker with tiny paper previews, and one-step sending of current/saved/section views to a layout. */
import type { CommandCall, Id, Json, SheetRecord, StoryRecord, ViewRecord } from '../contracts';
import { allLooks } from '../core/looks';
import { autoViewName, findMatchingView, nextSheetNumber, planSheetLayout, type ViewSnapshot } from '../sheet/layout';
import { isValidLogoData, resolveMaster } from '../sheet/master';
import { drawingArea, frameRect, PAPER, paperSize } from '../sheet/paper';
import { lookNow } from './lists';
import { app, call, combo, layers, menu, openSaved, pendingFrame, rev, run, say, session, sheets, views } from './state';
import './to-layout.css';

type Paper = SheetRecord['paper'];
const LAST_KEY = 'bim-studio.lastSheet';
const PAPERS = Object.keys(PAPER) as Paper[];

export function lastSheetId(): Id | null {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}
function rememberSheet(id: Id) {
  try { localStorage.setItem(LAST_KEY, id); } catch { /* memory only */ }
}

const freeName = (base: string, used: readonly string[]) => {
  if (!used.includes(base)) return base;
  const numbered = /^(.*?) (\d+)$/.exec(base);
  if (numbered && numbered[2] === '1') {
    for (let n = 2; ; n++) {
      const t = `${numbered[1]} ${n}`;
      if (!used.includes(t)) return t;
    }
  }
  for (let n = 2; ; n++) {
    const t = `${base} (${n})`;
    if (!used.includes(t)) return t;
  }
};

/** Small crisp SVG thumbnail of one layout paper: frame, title strip and placed views. */
export function PaperThumb({ sheet }: { sheet: SheetRecord }) {
  const [w, h] = paperSize(sheet), [fx, fy, fw, fh] = frameRect(sheet, app.store.project), [ax, ay, aw, ah] = drawingArea(sheet, app.store.project);
  const logos = (resolveMaster(app.store.project, sheet).logos ?? []).filter((lg) => isValidLogoData(lg.data));
  const Y = (y: number, bh = 0) => h - y - bh;
  return <svg class="paper-pic" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
    <rect x={0.5} y={0.5} width={w - 1} height={h - 1} class="pp-bg" />
    <rect x={fx} y={Y(fy, fh)} width={fw} height={fh} class="pp-fr" />
    <rect x={ax} y={Y(ay, ah)} width={aw} height={ah} class="pp-tb" />
    {logos.map((lg) => (
      <image key={lg.key} href={lg.data} x={lg.at[0]} y={Y(lg.at[1], lg.size[1])} width={lg.size[0]} height={lg.size[1]} preserveAspectRatio="xMidYMid meet" />
    ))}
    {sheet.placed.map((p) => (
      <rect key={p.key} x={p.at[0]} y={Y(p.at[1], p.size[1])} width={p.size[0]} height={p.size[1]} class="pp-v" />
    ))}
  </svg>;
}

/** One item that can be sent to a layout: current view, a saved view, a section/elevation, or a storey plan. */
export type LayoutItem =
  | { readonly kind: 'current' }
  | { readonly kind: 'view'; readonly id: Id }
  | { readonly kind: 'section'; readonly id: Id }
  | { readonly kind: 'story'; readonly id: Id };

function snapshotFor(item: LayoutItem): { readonly snap: ViewSnapshot; readonly existing: ViewRecord | null; readonly sheetTitle: string } | null {
  if (item.kind === 'view') {
    const v = app.store.get(item.id) as ViewRecord | undefined;
    if (!v || v.k !== 'view') return null;
    return {
      snap: {
        view: v.view, story: v.story, section: v.section, combo: v.combo, style: v.style,
        scale: v.scale, centre: v.centre, ...(v.centreZ !== undefined && { centreZ: v.centreZ }), mmPerPixel: v.mmPerPixel,
        ...(v.orbit && { orbit: v.orbit }), ...(v.stories3d && { stories3d: v.stories3d }), ...(v.showAbove !== undefined && { showAbove: v.showAbove }),
      },
      existing: v,
      sheetTitle: v.name,
    };
  }
  const v = session.view.value;
  const comboId = combo.value.is?.id ?? '';
  const styleId = app.style.value.id;
  if (item.kind === 'section') {
    const looks = allLooks(app.store, app.host).find((l) => l.id === item.id)?.looks;
    const snap: ViewSnapshot = {
      view: 'section', story: v.story, section: item.id, combo: comboId, style: styleId,
      scale: v.scale, centre: [0, 0], mmPerPixel: v.mmPerPixel,
    };
    return { snap, existing: findMatchingView(app.store, snap), sheetTitle: looks?.title ?? 'Potongan' };
  }
  if (item.kind === 'story') {
    const st = app.store.get(item.id) as StoryRecord | undefined;
    const snap: ViewSnapshot = {
      view: 'plan', story: item.id, combo: comboId, style: styleId,
      scale: v.scale, centre: v.centre, mmPerPixel: v.mmPerPixel,
      ...(v.showAbove !== undefined && { showAbove: v.showAbove }),
    };
    return { snap, existing: findMatchingView(app.store, snap), sheetTitle: st?.name ? `Denah ${st.name}` : 'Denah' };
  }
  const now = lookNow();
  const snap: ViewSnapshot = {
    view: now.view as ViewSnapshot['view'],
    story: now.story as Id,
    ...(now.section && { section: now.section as Id }),
    combo: (now.combo as Id) || '',
    style: (now.style as Id) || styleId,
    scale: now.scale as number,
    centre: now.centre as [number, number],
    ...(typeof now.centreZ === 'number' && { centreZ: now.centreZ }),
    mmPerPixel: now.mmPerPixel as number,
    ...(now.orbit && { orbit: now.orbit as unknown as ViewSnapshot['orbit'] }),
    ...(now.stories3d && { stories3d: now.stories3d as ViewSnapshot['stories3d'] }),
    ...(now.showAbove !== undefined && { showAbove: now.showAbove as boolean }),
  };
  return { snap, existing: findMatchingView(app.store, snap), sheetTitle: autoViewName(app.store, app.host, snap) };
}

/** Sends one or more items to an existing sheet or a brand new paper sheet in ONE undo step, opens the sheet, and selects what was placed. */
export function sendToLayout(items: readonly LayoutItem[], target: SheetRecord | Paper): boolean {
  menu.value = null;
  const resolved = items.flatMap((it) => { const s = snapshotFor(it); return s ? [s] : []; });
  if (!resolved.length) return false;

  const isNew = typeof target === 'string';
  const sheetNumber = isNew ? nextSheetNumber(sheets.value) : target.number;
  const sheetName = isNew ? (resolved.length === 1 ? resolved[0]!.sheetTitle : 'Denah') : target.name;
  const virtualSheet: SheetRecord = isNew
    ? (() => {
        const std = app.store.get('mr-std') as import('../contracts').MasterRecord | undefined;
        return { k: 'sheet', id: '__new__', number: sheetNumber, name: sheetName, order: sheets.value.length, paper: target, ...(std?.k === 'master' && { master: std.id }), placed: [] };
      })()
    : target;

  // Build virtual ViewRecords for smart placement & auto-reflow calculation.
  const usedViewNames = views.value.map((v) => v.name);
  const prepared = resolved.map((entry, idx) => {
    const name = entry.existing ? entry.existing.name : freeName(autoViewName(app.store, app.host, entry.snap), usedViewNames);
    if (!entry.existing) usedViewNames.push(name);
    const vRec: ViewRecord = entry.existing ?? {
      k: 'view', id: `__tmp_${app.store.rev}_${idx}`, name, order: 0,
      view: entry.snap.view, story: entry.snap.story, combo: entry.snap.combo, style: entry.snap.style,
      scale: entry.snap.scale, centre: entry.snap.centre, ...(entry.snap.centreZ !== undefined && { centreZ: entry.snap.centreZ }), mmPerPixel: entry.snap.mmPerPixel,
      ...(entry.snap.section && { section: entry.snap.section }),
      ...(entry.snap.orbit && { orbit: entry.snap.orbit }),
      ...(entry.snap.stories3d && { stories3d: entry.snap.stories3d }),
      ...(entry.snap.showAbove !== undefined && { showAbove: entry.snap.showAbove }),
    };
    return { ...entry, name, vRec };
  });

  const plan = planSheetLayout(app, virtualSheet, prepared.map((p) => p.vRec));

  const calls: CommandCall[] = [];
  const savedKeys = new Set<string>();
  for (const p of prepared) {
    if (!p.existing && !savedKeys.has(p.name)) {
      savedKeys.add(p.name);
      calls.push(call('view.save', { name: p.name, state: p.snap as unknown as Json }));
    }
  }
  if (isNew) calls.push(call('sheet.new', { paper: target, number: sheetNumber, name: sheetName }));
  const sheetRef = isNew ? sheetNumber : target.id;
  for (const m of plan.moves) {
    calls.push(call('sheet.setPlaced', {
      sheet: sheetRef,
      key: m.key,
      at: [...m.at],
      size: [...m.size],
      scale: m.scale,
      centre: [...m.centre],
      ...(m.centreZ !== undefined && { centreZ: m.centreZ }),
      auto: true,
    }));
  }
  prepared.forEach((p, i) => {
    const pl = plan.placed[i]!;
    calls.push(call('sheet.place', {
      sheet: sheetRef,
      view: p.existing ? p.existing.id : p.name,
      at: [...pl.at],
      size: [...pl.size],
      ...(pl.scale !== p.vRec.scale && { scale: pl.scale }),
      centre: [...pl.centre],
      ...(pl.centreZ !== undefined && { centreZ: pl.centreZ }),
      auto: true,
    }));
  });

  const beforeKeys = new Set(typeof target === 'string' ? [] : target.placed.map((p) => p.key));
  const res = run(...calls);
  if (!res?.ok) return false;

  const actual = sheets.value.find((s) => (isNew ? s.number === sheetNumber : s.id === target.id));
  if (!actual) return true;
  rememberSheet(actual.id);
  const newKey = actual.placed.find((p) => !beforeKeys.has(p.key))?.key ?? actual.placed.at(-1)?.key ?? null;
  pendingFrame.value = newKey;
  openSaved(actual);
  if (plan.note) say.value = plan.note;
  return true;
}

/** Places a saved view (or current storey plan) directly onto an already-open layout in its largest free space. */
export function addViewToOpenSheet(item: LayoutItem, sheet: SheetRecord): boolean {
  return sendToLayout([item], sheet);
}

/** The "To layout" / "Place on layout" popover list with A4–A0 new layout buttons and paper thumbnails. */
export function ToLayoutList({ items, onDone }: { items: readonly LayoutItem[]; onDone?: () => void }) {
  rev.value;
  layers.value;
  const list = sheets.value;
  const last = lastSheetId();
  const go = (target: SheetRecord | Paper) => {
    if (sendToLayout(items, target)) onDone?.();
  };
  return <div class="tolay">
    <div class="cap">New layout</div>
    <div class="papers" role="group" aria-label="New layout paper size">
      {PAPERS.map((p) => (
        <button key={p} class="paper-btn g2" role="menuitem" onClick={() => go(p)}>{p}</button>
      ))}
    </div>
    {list.length > 0 && <>
      <div class="hr" />
      <div class="cap">Layouts</div>
      {list.map((s) => (
        <button key={s.id} class={`mi lay-row g2 ${s.id === last ? 'on' : ''}`} role="menuitem" onClick={() => go(s)}>
          <PaperThumb sheet={s} />
          <span class="lay-meta">
            <span class="nm"><b>{s.number}</b> {s.name}</span>
            <small>{s.paper}{s.portrait ? ' portrait' : ''} · {s.placed.length ? `${s.placed.length} view${s.placed.length === 1 ? '' : 's'}` : 'empty'}</small>
          </span>
        </button>
      ))}
    </>}
  </div>;
}
