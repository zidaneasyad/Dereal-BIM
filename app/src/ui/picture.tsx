/** Shared visual properties picture for walls, doors, and windows. Lazy-loaded after first plan paint. */
import type { Signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import type { ElementRecord, Id, Json, PictureSpec, PlanItem, ResolvedElement } from '../contracts';
import { openingFront } from '../studies/front';
import { hatchLines } from './composite';
import { buildPictureData, type PictureDimData } from './picture-data';
import { app, call, live, menu, openLibrary, rev, run } from './state';

export { buildPictureData };

interface Target {
  readonly kind: string;
  readonly spec: { readonly picture?: PictureSpec };
  readonly els: readonly ElementRecord[];
  readonly all: readonly ResolvedElement[];
  set(key: string, value: Json, half?: number): boolean;
}

const REF_LABEL: Record<string, string> = { outside: 'Outside', core: 'Core', centre: 'Centre', inside: 'Inside' };
const PANE_LABEL: Record<string, string> = { fixed: 'Fixed', casement: 'Casement', sliding: 'Sliding', 'top-hung': 'Awning' };
const thumbCache = new Map<string, string>();

/** Memoized SVG thumbnail markup for door leaf and window panelType pickers. */
export function choiceThumbSvg(settingKey: string, choice: string): string {
  const ck = `${settingKey}:${choice}`;
  const hit = thumbCache.get(ck);
  if (hit) return hit;
  const items = settingKey === 'leaf'
    ? openingFront(choice === 'double' ? 1600 : 900, 2100, { leaf: choice })
    : openingFront(1200, 1200, { sill: true, panes: 2, panelType: choice });
  const d = pathFromItems(items);
  const b = boundsOfItems(items);
  const pad = 120;
  const svg = `<svg viewBox="${b[0] - pad} ${-b[3] - pad} ${b[2] - b[0] + 2 * pad} ${b[3] - b[1] + 2 * pad}" width="32" height="24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
  thumbCache.set(ck, svg);
  return svg;
}

function boundsOfItems(items: readonly PlanItem[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) {
    if (it.t === 'line') for (const p of it.pieces) {
      x0 = Math.min(x0, p.a[0], p.b[0]); y0 = Math.min(y0, p.a[1], p.b[1]);
      x1 = Math.max(x1, p.a[0], p.b[0]); y1 = Math.max(y1, p.a[1], p.b[1]);
    }
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 1000, 1000];
}

function pathFromItems(items: readonly PlanItem[], filter?: (it: PlanItem) => boolean): string {
  const parts: string[] = [];
  for (const it of items) {
    if (it.t !== 'line' || (filter && !filter(it))) continue;
    for (const p of it.pieces) {
      if (Math.abs(p.turn) < 0.5) {
        parts.push(`M${p.a[0].toFixed(1)},${(-p.a[1]).toFixed(1)}L${p.b[0].toFixed(1)},${(-p.b[1]).toFixed(1)}`);
      } else {
        const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], chord = Math.hypot(dx, dy);
        const half = Math.abs(p.turn) * Math.PI / 360;
        const r = half > 1e-4 ? chord / (2 * Math.sin(half)) : chord;
        const large = Math.abs(p.turn) > 180 ? 1 : 0;
        const sweep = p.turn > 0 ? 0 : 1;
        parts.push(`M${p.a[0].toFixed(1)},${(-p.a[1]).toFixed(1)}A${r.toFixed(1)},${r.toFixed(1)} 0 ${large} ${sweep} ${p.b[0].toFixed(1)},${(-p.b[1]).toFixed(1)}`);
      }
    }
  }
  return parts.join('');
}

function rotateItems(items: readonly PlanItem[], angle: number): PlanItem[] {
  if (Math.abs(angle) < 1e-4) return [...items];
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const rot = ([x, y]: readonly [number, number]): [number, number] => [x * c - y * s, x * s + y * c];
  return items.map(it => it.t === 'line'
    ? { ...it, pieces: it.pieces.map(p => ({ a: rot(p.a), b: rot(p.b), turn: p.turn })) }
    : it);
}

function DimBadge({ d, x, y, vertical, hot, editing, onStart, onCommit, onCancel, onTab, onHover }: {
  d: PictureDimData; x: number; y: number; vertical?: boolean; hot: boolean; editing: boolean;
  onStart(): void; onCommit(val: number): void; onCancel(): void; onTab(): void; onHover(on: boolean): void;
}) {
  const [draft, setDraft] = useState(d.value !== null ? String(Math.round(d.value)) : '');
  const style = { left: `${x}px`, top: `${y}px` };
  if (editing && !d.readOnly) {
    return <input class="pic-in" style={style} autoFocus value={draft}
      aria-label={d.key}
      onInput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)}
      onBlur={() => { const n = Number(draft); if (Number.isFinite(n) && n >= 0) onCommit(n); else onCancel(); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { const n = Number(draft); if (Number.isFinite(n) && n >= 0) onCommit(n); else onCancel(); }
        else if (e.key === 'Tab') { e.preventDefault(); const n = Number(draft); if (Number.isFinite(n) && n >= 0) onCommit(n); onTab(); }
        else if (e.key === 'Escape') onCancel();
      }} />;
  }
  return <button type="button" class={`pic-dim ${hot ? 'hot' : ''} ${vertical ? 'v' : ''} ${d.readOnly ? 'ro' : ''} ${d.value === null ? 'various' : ''}`}
    style={style} disabled={d.readOnly} title={d.readOnly ? d.key : `Edit ${d.key}`}
    onPointerEnter={() => onHover(true)} onPointerLeave={() => onHover(false)}
    onClick={() => { if (!d.readOnly) { setDraft(d.value !== null ? String(Math.round(d.value)) : ''); onStart(); } }}>
    {d.text}
  </button>;
}

export function ElementPicture({ t, hoveredKey }: { readonly t: Target; readonly hoveredKey: Signal<string | null> }) {
  rev.value;
  const preview = live(app.tools.state).value.preview;
  const derive = preview ?? app.derive;
  const data = buildPictureData(app.store, derive, t);
  const [editing, setEditing] = useState<string | null>(null);
  if (!data || !t.spec.picture) return null;

  const editableKeys = data.dims.filter(d => !d.readOnly).map(d => d.key);
  const nextEdit = (key: string) => {
    const i = editableKeys.indexOf(key);
    setEditing(i >= 0 && editableKeys.length > 1 ? editableKeys[(i + 1) % editableKeys.length]! : null);
  };
  const commit = (key: string, val: number) => {
    setEditing(null);
    t.set(key, val);
  };

  // ── WALL SECTION VIEW ──
  if (data.views.includes('section')) {
    const c = data.composite;
    const total = c ? Math.max(40, c.skins.reduce((n, s) => n + s.t, 0)) : 140;
    const scale = Math.min(0.62, 130 / total);
    const w = total * scale, x0 = 120 - w / 2, y0 = 24, h = 76;
    const firstCore = c ? c.skins.findIndex(s => s.role === 'core') : 0;
    const lastCore = c ? c.skins.findLastIndex(s => s.role === 'core') : 0;
    let curX = x0;
    const coreX = c && firstCore > 0 ? x0 + c.skins.slice(0, firstCore).reduce((n, s) => n + s.t, 0) * scale : x0;
    const refPos: Record<string, number> = { outside: x0, core: coreX, centre: x0 + w / 2, inside: x0 + w };
    const hDim = data.dims.find(d => d.key === 'height');
    const tDim = data.dims.find(d => d.key === 'thickness');

    const openRefMenu = (pos: string, e: MouseEvent) => {
      e.preventDefault();
      if (!t.els.length) return;
      const by = e.currentTarget as HTMLElement;
      menu.value = {
        id: 'refMenu', by, place: 'field', width: 170, keys: false,
        body: () => <button class="mi g2" role="menuitem" onClick={() => {
          menu.value = null;
          run(call('wall.setReference', { els: t.els.map(el => el.id), refLine: pos }));
        }}>Move only the line ({REF_LABEL[pos]})</button>,
      };
    };

    return <div class="pic-wrap" aria-label="Wall section preview">
      <svg class="pic-svg" viewBox="0 0 240 128" aria-hidden="true">
        {/* Composite skins (or neutral schematic when multiple composites selected) */}
        {c ? c.skins.map((s, i) => {
          const sw = s.t * scale, sx = curX;
          curX += sw;
          const isCore = firstCore < 0 || (i >= firstCore && i <= lastCore);
          const mat = app.store.get(s.mat) as { hatch?: string } | undefined;
          const hatchD = mat?.hatch && mat.hatch !== 'solid' && mat.hatch !== 'none'
            ? hatchLines(mat.hatch as never, y0, h, sw)
            : '';
          return <g key={i} class="pic-layer" onClick={() => openLibrary(c.id)}>
            <rect x={sx} y={y0} width={sw} height={h} class={isCore ? 'pic-core' : 'pic-skin'} />
            {hatchD && <path d={hatchD} transform={`translate(${sx},0)`} class="pic-hatch" />}
          </g>;
        }) : <g>
          <rect x={x0} y={y0} width={w} height={h} class="pic-skin" stroke-dasharray="3 2" />
          <text x={120} y={y0 + h / 2 + 4} text-anchor="middle" class="pic-txt">Various</text>
        </g>}
        {/* Outside / inside quiet labels */}
        <text x={x0 - 8} y={y0 + h / 2 + 3} text-anchor="end" class="pic-cap">Out</text>
        <text x={x0 + w + 8} y={y0 + h / 2 + 3} text-anchor="start" class="pic-cap">In</text>
        {/* Reference lines (click to move wall, right-click to move only the line) */}
        {(['outside', 'core', 'centre', 'inside'] as const).map(pos => {
          const rx = refPos[pos]!;
          const on = data.refLine === pos;
          return <g key={pos} class="pic-ref" onClick={() => t.set('refLine', pos)} onContextMenu={(e) => openRefMenu(pos, e as unknown as MouseEvent)}>
            <line x1={rx} y1={y0 - 12} x2={rx} y2={y0 + h + 8} stroke="transparent" stroke-width="10" />
            <line x1={rx} y1={y0 - 10} x2={rx} y2={y0 + h + 6} class={on ? 'pic-ref-on' : 'pic-ref-off'} />
            {on && <circle cx={rx} cy={y0 - 10} r="3" fill="var(--accent)" />}
          </g>;
        })}
        {/* Dimension lines */}
        <line x1={x0} y1={y0 + h + 16} x2={x0 + w} y2={y0 + h + 16} class="pic-dline" />
        <line x1={x0} y1={y0 + h + 12} x2={x0} y2={y0 + h + 20} class="pic-dline" />
        <line x1={x0 + w} y1={y0 + h + 12} x2={x0 + w} y2={y0 + h + 20} class="pic-dline" />
        <line x1={214} y1={y0} x2={214} y2={y0 + h} class="pic-dline" />
        <line x1={210} y1={y0} x2={218} y2={y0} class="pic-dline" />
        <line x1={210} y1={y0 + h} x2={218} y2={y0 + h} class="pic-dline" />
      </svg>
      {tDim && <DimBadge d={tDim} x={120} y={y0 + h + 16} hot={hoveredKey.value === tDim.key} editing={false}
        onStart={() => {}} onCommit={() => {}} onCancel={() => {}} onTab={() => {}} onHover={(on) => { hoveredKey.value = on ? tDim.key : null; }} />}
      {hDim && <DimBadge d={hDim} x={214} y={y0 + h / 2} vertical hot={hoveredKey.value === hDim.key} editing={editing === hDim.key}
        onStart={() => setEditing(hDim.key)} onCommit={(v) => commit(hDim.key, v)} onCancel={() => setEditing(null)} onTab={() => nextEdit(hDim.key)} onHover={(on) => { hoveredKey.value = on ? hDim.key : null; }} />}
    </div>;
  }

  // ── OPENING FRONT + PLAN VIEW (DOOR / WINDOW) ──
  const isWindow = t.spec.picture.hotspots.some(h => h.id === 'pane');
  const [fx0, fy0, fx1, fy1] = boundsOfItems(data.frontItems);
  const fPad = 80, floorY = Math.min(fy0, -data.frontSill);
  const fvW = Math.max(200, fx1 - fx0 + 2 * fPad), fvH = Math.max(200, fy1 - floorY + 2 * fPad);
  const wDim = data.dims.find(d => d.key === 'width');
  const hDim = data.dims.find(d => d.key === 'height');
  const sDim = data.dims.find(d => d.key === 'sill');
  const fDim = data.dims.find(d => d.key === 'frameWidth');

  const rotPlan = rotateItems(data.planItems, data.planAngle);
  const [px0, py0, px1, py1] = boundsOfItems(rotPlan);
  const pPad = 90;

  const flipHinge = () => {
    if (isWindow) return;
    t.set('hinge', data.hinge === 'end' ? 'start' : 'end');
  };
  const flipSide = () => {
    if (isWindow) return;
    t.set('side', data.side === 'left' ? 'right' : 'left');
  };
  const cyclePane = () => {
    if (!isWindow) return;
    const order = ['fixed', 'casement', 'sliding', 'top-hung'];
    const next = order[(order.indexOf(data.panelType ?? 'casement') + 1) % order.length]!;
    t.set('panelType', next);
  };

  return <div class="pic-wrap" aria-label="Opening preview">
    <div class="pic-stage">
      <svg class="pic-svg" viewBox={`${fx0 - fPad} ${-fy1 - fPad} ${fvW} ${fvH}`} preserveAspectRatio="xMidYMid meet" onClick={() => (isWindow ? cyclePane() : flipHinge())}>
        {/* Floor line when sill exists */}
        {data.frontSill > 0 && <line x1={fx0 - 220} y1={data.frontSill} x2={fx1 + 220} y2={data.frontSill} class="pic-floor" vector-effect="non-scaling-stroke" />}
        <path d={pathFromItems(data.frontItems, i => i.t === 'line' && (i.pen === 'cut' || i.pen === 'edge'))} class="pic-ink" vector-effect="non-scaling-stroke" />
        <path d={pathFromItems(data.frontItems, i => i.t === 'line' && (i.pen === 'skin' || i.pen === 'hatch'))} class="pic-thin" vector-effect="non-scaling-stroke" />
        <title>{isWindow ? 'Click pane to cycle: Fixed, Casement, Sliding, Awning' : 'Click to flip hinge side'}</title>
      </svg>
      {isWindow && <span class="pic-tag" onClick={cyclePane}>{PANE_LABEL[data.panelType ?? 'casement'] ?? 'Casement'}</span>}
      {!isWindow && <span class="pic-tag" onClick={flipHinge}>Hinge: {data.hinge === 'end' ? 'Right' : 'Left'}</span>}
      {wDim && <DimBadge d={wDim} x={120} y={8} hot={hoveredKey.value === wDim.key} editing={editing === wDim.key}
        onStart={() => setEditing(wDim.key)} onCommit={(v) => commit(wDim.key, v)} onCancel={() => setEditing(null)} onTab={() => nextEdit(wDim.key)} onHover={(on) => { hoveredKey.value = on ? wDim.key : null; }} />}
      {hDim && <DimBadge d={hDim} x={218} y={56} vertical hot={hoveredKey.value === hDim.key} editing={editing === hDim.key}
        onStart={() => setEditing(hDim.key)} onCommit={(v) => commit(hDim.key, v)} onCancel={() => setEditing(null)} onTab={() => nextEdit(hDim.key)} onHover={(on) => { hoveredKey.value = on ? hDim.key : null; }} />}
      {sDim && <DimBadge d={sDim} x={24} y={76} vertical hot={hoveredKey.value === sDim.key} editing={editing === sDim.key}
        onStart={() => setEditing(sDim.key)} onCommit={(v) => commit(sDim.key, v)} onCancel={() => setEditing(null)} onTab={() => nextEdit(sDim.key)} onHover={(on) => { hoveredKey.value = on ? sDim.key : null; }} />}
      {fDim && <DimBadge d={fDim} x={120} y={108} hot={hoveredKey.value === fDim.key} editing={editing === fDim.key}
        onStart={() => setEditing(fDim.key)} onCommit={(v) => commit(fDim.key, v)} onCancel={() => setEditing(null)} onTab={() => nextEdit(fDim.key)} onHover={(on) => { hoveredKey.value = on ? fDim.key : null; }} />}
    </div>
    {rotPlan.length > 0 && <div class="pic-plan" onClick={flipSide} title={isWindow ? 'Plan view' : 'Click to flip opening side'}>
      <svg class="pic-svg" viewBox={`${px0 - pPad} ${-py1 - pPad} ${Math.max(100, px1 - px0 + 2 * pPad)} ${Math.max(100, py1 - py0 + 2 * pPad)}`} preserveAspectRatio="xMidYMid meet">
        <path d={pathFromItems(rotPlan, i => i.t === 'line' && i.pen !== 'below' && i.when !== 'merged')} class="pic-ink" vector-effect="non-scaling-stroke" />
        <path d={pathFromItems(rotPlan, i => i.t === 'line' && i.pen === 'below')} class="pic-thin" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
      </svg>
    </div>}
  </div>;
}
