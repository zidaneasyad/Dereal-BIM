/** Full-canvas calm schedule view: thin lines, no boxes in boxes, live with rev, inline edit, sort, hide columns, place on layout. */
import { useEffect, useState } from 'preact/hooks';
import type { DataRecord, Id, PlanItem, Settings, StudySpec, StudyTable } from '../contracts';
import { applyTableConfig, formatCell } from '../sheet/table';
import { getStudySync, loadStudy } from '../studies/index';
import { fit, model } from './stage';
import { app, call, onSchedule, openSaved, rev, run, session, sheets } from './state';

function FrontSvg({ items }: { readonly items: readonly PlanItem[] }) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const lines: { d: string; w: number; c: string }[] = [];
  for (const it of items) {
    if (it.t !== 'line') continue;
    for (const p of it.pieces) {
      x0 = Math.min(x0, p.a[0], p.b[0]); y0 = Math.min(y0, p.a[1], p.b[1]);
      x1 = Math.max(x1, p.a[0], p.b[0]); y1 = Math.max(y1, p.a[1], p.b[1]);
    }
  }
  if (!Number.isFinite(x0)) return null;
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 40;
  for (const it of items) {
    if (it.t !== 'line') continue;
    const w = it.pen === 'cut' ? 2.2 : it.pen === 'edge' ? 1.4 : 0.9;
    const c = it.pen === 'hatch' ? '#88888e' : it.pen === 'skin' ? '#66666d' : '#161617';
    for (const p of it.pieces) {
      lines.push({ d: `M${p.a[0]},${-p.a[1]}L${p.b[0]},${-p.b[1]}`, w, c });
    }
  }
  return <svg class="sch-svg" viewBox={`${x0 - pad} ${-y1 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    {lines.map((l, i) => <path key={i} d={l.d} fill="none" stroke={l.c} stroke-width={l.w} vector-effect="non-scaling-stroke" />)}
  </svg>;
}

export function ScheduleView() {
  const studyId = onSchedule.value;
  rev.value;
  const [spec, setSpec] = useState<StudySpec | null>(() => (studyId ? getStudySync(studyId) : null));
  const [edit, setEdit] = useState<{ row: number; col: string; val: string } | null>(null);
  const [colMenu, setColMenu] = useState(false);

  useEffect(() => {
    setEdit(null);
    setColMenu(false);
    if (!studyId) return;
    const hit = getStudySync(studyId);
    if (hit) { setSpec(hit); return; }
    let live = true;
    void loadStudy(studyId).then(s => { if (live) setSpec(s); });
    return () => { live = false; };
  }, [studyId]);

  if (!studyId || !spec) return null;
  const res = spec.run(model(), {});
  const raw: StudyTable | undefined = res.tables[0];
  if (!raw) return null;
  const cfg = (app.store.get(`sch-${studyId}`) as DataRecord | undefined)?.set as Settings | undefined;
  const hidden = new Set(Array.isArray(cfg?.hidden) ? (cfg.hidden as string[]) : []);
  const sortKey = typeof cfg?.sortKey === 'string' ? cfg.sortKey : '';
  const sortDir = cfg?.sortDir === 'desc' ? 'desc' : 'asc';
  const tbl = applyTableConfig(raw, cfg);
  const sel = new Set(session.selection.value);

  const toggleSort = (key: string) => {
    const nextDir = sortKey === key && sortDir === 'asc' ? 'desc' : 'asc';
    run(call('schedule.config', { id: studyId, sortKey: key, sortDir: nextDir }));
  };
  const toggleCol = (key: string) => {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key);
    else if (next.size < raw.columns.length - 1) next.add(key);
    run(call('schedule.config', { id: studyId, hidden: [...next] }));
  };
  const commitEdit = (els: readonly Id[], col: StudyTable['columns'][number], val: string) => {
    setEdit(null);
    const trimmed = val.trim();
    if (col.editable === 'label') {
      if (trimmed) run(call('edit.settings', { els: [...els], label: trimmed }));
    } else if (col.editable === 'mm' && col.settingKey) {
      const n = Number(trimmed);
      if (Number.isFinite(n) && n > 0) run(call('edit.settings', { els: [...els], set: { [col.settingKey]: n } }));
    } else if (col.editable === 'text' && col.settingKey) {
      run(call('edit.settings', { els: [...els], set: { [col.settingKey]: trimmed } }));
    }
  };
  const onRowClick = (els: readonly Id[], jump: boolean) => {
    if (!els.length) return;
    const same = els.every(id => sel.has(id));
    session.select([...els], 'replace');
    if (same && jump) {
      const el = app.store.element(els[0]!);
      if (el) {
        session.setStage({ at: 'model' });
        session.setView({ name: 'plan', story: el.story, section: undefined });
        setTimeout(() => fit(), 40);
      }
    }
  };
  const placeOnLayout = () => {
    let target = sheets.value[0];
    if (!target) {
      const before = new Set(sheets.value.map(s => s.id));
      run(call('sheet.new', { name: raw.name }));
      target = sheets.value.find(s => !before.has(s.id));
    }
    if (!target) return;
    run(call('sheet.place', { sheet: target.id, study: studyId }));
    openSaved(target);
  };

  return <div class="sch-view" role="region" aria-label={raw.name}>
    <div class="sch-inner">
      <div class="sch-head">
        <h1>{raw.name}</h1>
        <div class="sch-acts">
          <div class="sch-colwrap">
            <button class="act g2" onClick={() => setColMenu(v => !v)}>Columns</button>
            {colMenu && <div class="sch-colpop surface g2">
              {raw.columns.map(c => <label key={c.key}><input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} /> {c.title}</label>)}
            </div>}
          </div>
          <button class="act main g2" onClick={placeOnLayout}>To layout</button>
          <button class="act g2" onClick={() => session.setStage({ at: 'model' })}>Close</button>
        </div>
      </div>
      <div class="sch-scroll">
        <table class="sch-tbl">
          <thead>
            <tr>
              {tbl.columns.map(c => (
                <th key={c.key} onClick={() => c.kind !== 'preview' && toggleSort(c.key)} class={c.kind === 'preview' ? 'sch-prev' : 'sch-sort'}>
                  {c.title}{sortKey === c.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tbl.rows.length === 0 && <tr><td colSpan={tbl.columns.length} class="sch-empty">Nothing placed yet.</td></tr>}
            {tbl.rows.map((r, ri) => {
              const active = r.els.length > 0 && r.els.every(id => sel.has(id));
              return <tr key={ri} class={active ? 'on' : ''} onClick={(e) => onRowClick(r.els, e.detail === 1 && !(e.target as HTMLElement).closest('.sch-ed,.sch-in'))}>
                {tbl.columns.map(c => {
                  const isEdit = edit?.row === ri && edit?.col === c.key;
                  if (c.kind === 'preview') return <td key={c.key} class="sch-prev">{r.preview && <FrontSvg items={r.preview} />}</td>;
                  const rawVal = r.cells[c.key];
                  const shown = formatCell(c, rawVal);
                  return <td key={c.key} onClick={c.editable ? (e) => {
                    e.stopPropagation();
                    session.select([...r.els], 'replace');
                    setEdit({ row: ri, col: c.key, val: rawVal === undefined || rawVal === null ? '' : String(rawVal) });
                  } : undefined}>
                    {isEdit
                      ? <input class="sch-in" autoFocus value={edit.val}
                          onClick={(e) => e.stopPropagation()}
                          onInput={(e) => setEdit({ ...edit, val: (e.currentTarget as HTMLInputElement).value })}
                          onBlur={(e) => commitEdit(r.els, c, (e.currentTarget as HTMLInputElement).value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit(r.els, c, (e.currentTarget as HTMLInputElement).value);
                            if (e.key === 'Escape') setEdit(null);
                          }} />
                      : <span class={c.editable ? 'sch-ed' : ''}>{shown}</span>}
                  </td>;
                })}
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>
  </div>;
}
