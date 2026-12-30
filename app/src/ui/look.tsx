/** Unified Look picker and inline editor used at the bottom dock, navigator view settings, and layout frame panel. */
import { useState } from 'preact/hooks';
import type { DrawShadow, DrawStyle, DrawTone, Fade, Id } from '../contracts';
import { lookPreviewSvg } from '../draw/look-preview';
import { allStyles, ensureStyleCommands, styleById, styleLabel } from '../draw/style';
import { styles as builtinStyles } from '../library/start';
import { Num, Row, Seg, Switch } from './fields';
import { app, call, rev, run, selected } from './state';
import './look.css';

const DEFAULT_TONE: DrawTone = { top: '#f5f5f4', light: '#e2e2e0', dark: '#c6c6c8', roomBand: false };
const DEFAULT_SHADOW: DrawShadow = { on: true, from: 135, up: 45, colour: '#222428', strength: 0.25, insideRooms: false };

const slugId = (name: string): Id => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'look';
  const existing = new Set(allStyles(app.store).map(s => s.id));
  let id: Id = `st-${base}`;
  for (let i = 2; existing.has(id); i++) id = `st-${base}-${i}`;
  return id;
};

export interface LookPickerProps {
  readonly value: Id;
  readonly onPick: (style: DrawStyle) => void;
  readonly allowEdit?: boolean;
  readonly compact?: boolean;
}

export function LookPicker({ value, onPick, allowEdit = true }: LookPickerProps) {
  rev.value;
  ensureStyleCommands(app.commands.specs);
  const list = allStyles(app.store);
  const active = styleById(value, app.store) ?? list[0]!;
  const isBuiltin = builtinStyles.some(s => s.id === active.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DrawStyle>(active);
  const [saveName, setSaveName] = useState('');
  const [naming, setNaming] = useState(false);

  const openEditor = () => {
    setDraft(structuredClone(active));
    setEditing(!editing);
    setNaming(false);
  };

  const patch = (next: Partial<DrawStyle>) => {
    const merged: DrawStyle = { ...draft, ...next };
    setDraft(merged);
    if (!isBuiltin) {
      run(call('style.save', { id: active.id, name: styleLabel(active.id, app.store), style: merged as never }));
    }
    onPick(merged);
  };

  const patchTone = (next: Partial<DrawTone> | null) => {
    if (!next) {
      const { tone: _, ...rest } = draft;
      setDraft(rest);
      onPick(rest);
      return;
    }
    patch({ tone: { ...(draft.tone ?? DEFAULT_TONE), ...next } });
  };

  const patchShadow = (next: Partial<DrawShadow> | null) => {
    if (!next) {
      const { shadow: _, ...rest } = draft;
      setDraft(rest);
      onPick(rest);
      return;
    }
    patch({ shadow: { ...(draft.shadow ?? DEFAULT_SHADOW), ...next } });
  };

  const patchColour = (next: Partial<NonNullable<DrawStyle['colour']>> | null) => {
    if (!next) {
      const { colour: _, ...rest } = draft;
      setDraft(rest);
      onPick(rest);
      return;
    }
    const merged = { ...(draft.colour ?? {}), ...next };
    patch({ colour: merged });
  };

  const saveAs = () => {
    const trimmed = saveName.trim();
    if (!trimmed) return;
    const id = slugId(trimmed);
    const saved: DrawStyle = { ...draft, id, name: trimmed };
    const res = run(call('style.save', { id, name: trimmed, style: saved as never }));
    if (res?.ok) {
      setNaming(false);
      setSaveName('');
      onPick(saved);
    }
  };

  const removeCustom = () => {
    const fallback = builtinStyles[0]!;
    const res = run(call('style.delete', { id: active.id }));
    if (res?.ok) {
      setEditing(false);
      onPick(fallback);
    }
  };

  const selIds = selected.value.map(e => e.id);

  return <div class="look-picker">
    <div class="look-grid" role="listbox" aria-label="Drawing looks">
      {list.map((s) => {
        const on = s.id === value;
        const name = styleLabel(s.id, app.store);
        return <button key={s.id} type="button" role="option" aria-selected={on} class={`look-card g2 ${on ? 'on' : ''}`}
          onClick={() => { setDraft(s); onPick(s); }}>
          <div class="look-thumb" dangerouslySetInnerHTML={{ __html: lookPreviewSvg(s) }} />
          <span class="look-name">{name}</span>
        </button>;
      })}
    </div>

    {allowEdit && <>
      <div class="look-actions">
        <button type="button" class="act g2" aria-expanded={editing} onClick={openEditor}>{editing ? 'Done editing' : 'Edit look'}</button>
        {!isBuiltin && <button type="button" class="act g2" onClick={removeCustom}>Delete</button>}
      </div>

      {editing && <div class="look-editor">
        <div class="look-group">
          <div class="look-group-head">Distance</div>
          <Row label="Fade"><Seg label="Fade" value={(draft.fade ?? 'off') as Fade} list={[{ v: 'off', name: 'Off' }, { v: 'soft', name: 'Soft' }, { v: 'strong', name: 'Strong' }]} set={(fade) => patch({ fade: fade as Fade })} /></Row>
        </div>

        <div class="look-group">
          <div class="look-group-head">Tone</div>
          <Row label="Tone"><Switch label="Flat tone" on={!!draft.tone} set={(on) => patchTone(on ? DEFAULT_TONE : null)} /></Row>
          {draft.tone && <>
            <Row label="Greys">
              <div class="look-swatches">
                <input type="color" class="look-col" aria-label="Top tone" value={draft.tone.top} onInput={(e) => patchTone({ top: e.currentTarget.value })} />
                <input type="color" class="look-col" aria-label="Light side tone" value={draft.tone.light} onInput={(e) => patchTone({ light: e.currentTarget.value })} />
                <input type="color" class="look-col" aria-label="Dark side tone" value={draft.tone.dark} onInput={(e) => patchTone({ dark: e.currentTarget.value })} />
              </div>
            </Row>
            <Row label="Rooms"><Switch label="Room floor and ceiling band" on={!!draft.tone.roomBand} set={(roomBand) => patchTone({ roomBand })} /></Row>
          </>}
        </div>

        <div class="look-group">
          <div class="look-group-head">Shadow</div>
          <Row label="Shadow"><Switch label="Sharp shadow" on={!!draft.shadow?.on} set={(on) => patchShadow(on ? { ...DEFAULT_SHADOW, ...(draft.shadow ?? {}), on: true } : { ...(draft.shadow ?? DEFAULT_SHADOW), on: false })} /></Row>
          {draft.shadow?.on && <>
            <Row label="From"><Num label="Sun from" value={draft.shadow.from} min={0} max={360} step={15} unit="°" show={(v) => String(Math.round(v))} set={(from) => { patchShadow({ from }); return true; }} /></Row>
            <Row label="Height"><Num label="Sun height" value={draft.shadow.up} min={5} max={85} step={5} unit="°" show={(v) => String(Math.round(v))} set={(up) => { patchShadow({ up }); return true; }} /></Row>
            <Row label="Dark"><Num label="Shadow strength" value={Math.round(draft.shadow.strength * 100)} min={5} max={95} step={5} unit="%" show={(v) => String(Math.round(v))} set={(v) => { patchShadow({ strength: v / 100 }); return true; }} /></Row>
            <Row label="Colour"><input type="color" class="look-col" aria-label="Shadow colour" value={draft.shadow.colour} onInput={(e) => patchShadow({ colour: e.currentTarget.value })} /></Row>
            <Row label="In rooms"><Switch label="Shadow inside closed rooms" on={!!draft.shadow.insideRooms} set={(insideRooms) => patchShadow({ insideRooms })} /></Row>
          </>}
        </div>

        <div class="look-group">
          <div class="look-group-head">Cut</div>
          <Row label="Fill"><Seg label="Cut fill" value={draft.poche} list={[{ v: 'hatch', name: 'Hatch' }, { v: 'solid', name: 'Solid' }, { v: 'white', name: 'White' }, { v: 'colour', name: 'Colour' }]} set={(poche) => patch({ poche: poche as DrawStyle['poche'] })} /></Row>
          {draft.poche === 'colour' && <>
            <Row label="Colour"><input type="color" class="look-col" aria-label="Cut colour" value={draft.cutColour ?? '#c63b32'} onInput={(e) => patch({ cutColour: e.currentTarget.value })} /></Row>
            <Row label="Hatch"><Switch label="Hatch on cut colour" on={!!draft.cutHatch} set={(cutHatch) => patch({ cutHatch })} /></Row>
          </>}
        </div>

        <div class="look-group">
          <div class="look-group-head">Colour</div>
          <Row label="Lines">
            <div class="look-swatches">
              <input type="color" class="look-col" aria-label="Line colour" value={draft.colour?.lines ?? '#161617'} onInput={(e) => patchColour({ lines: e.currentTarget.value })} />
              {draft.colour?.lines && <button type="button" class="act g2" onClick={() => patchColour({ lines: undefined })}>Reset</button>}
            </div>
          </Row>
          <Row label="Paper">
            <div class="look-swatches">
              <input type="color" class="look-col" aria-label="Paper colour" value={draft.colour?.paper ?? '#ffffff'} onInput={(e) => patchColour({ paper: e.currentTarget.value })} />
              {draft.colour?.paper && <button type="button" class="act g2" onClick={() => patchColour({ paper: undefined })}>Reset</button>}
            </div>
          </Row>
          <Row label="Only these">
            <div class="look-actions">
              <button type="button" class="act g2" disabled={!selIds.length} onClick={() => patchColour({ only: selIds })}>From selection ({selIds.length})</button>
              {draft.colour?.only?.length ? <button type="button" class="act g2" onClick={() => patchColour({ only: undefined })}>Clear</button> : null}
            </div>
          </Row>
        </div>

        <div class="hr" />
        {naming ? <div class="look-save-row">
          <input class="fld g2" aria-label="New look name" placeholder="Look name" value={saveName} onInput={(e) => setSaveName(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveAs(); } else if (e.key === 'Escape') { e.stopPropagation(); setNaming(false); } }} />
          <button type="button" class="act main g2" onClick={saveAs}>Save</button>
        </div> : <button type="button" class="act main g2" onClick={() => { setSaveName(`${styleLabel(active.id, app.store)} copy`); setNaming(true); }}>Save as...</button>}
      </div>}
    </>}
  </div>;
}
