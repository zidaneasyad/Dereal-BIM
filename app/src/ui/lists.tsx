import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ArgValue, Id } from '../contracts';
import { styles } from '../library/start';
import { Option } from './fields';
import { Icon } from './icons';
import { app, applyCombo, call, combo, combos, has, human, layers, live, menu, run, scale, session } from './state';

/** A name typed in place. Enter keeps it, Esc doesn't. Clicking away keeps it only when something was typed. */
export function NameLine({ start, label, done }: { start: string; label: string; done(name: string | null): void }) {
  const ref = useRef<HTMLInputElement>(null), over = useRef(false);
  useLayoutEffect(() => { ref.current!.focus(); ref.current!.select(); }, []);
  const end = (keep: boolean) => { if (!over.current) { over.current = true; done((keep && ref.current?.value.trim()) || null); } };
  return <input ref={ref} class="fld g2 name" aria-label={label} defaultValue={start} spellcheck={false} onBlur={() => end(ref.current?.value !== start)}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); } else if (e.ctrlKey) e.stopPropagation(); }} />;
}

// ───────────── drawing style & scale

const STYLE: Record<string, string> = { 'st-ded': 'Working drawing', 'st-presentasi': 'Presentation', 'st-sketsa': 'Sketch' };
export const styleName = (id: Id) => STYLE[id] ?? human(id.replace(/^st-/, ''));
export const StyleList = () => <>{styles.map((s) => {
  const now = live(app.style).value.id;
  return <Option key={s.id} name={styleName(s.id)} on={s.id === now} off={s.id !== now && !has('view.style')} run={() => { menu.value = null; run(call('view.style', { style: s.id })); }} />;
})}</>;

export const SCALES = [20, 50, 100, 200];
export const ScaleList = () => <>{SCALES.map((s) => <Option key={s} name={`1:${s}`} on={s === scale.value} run={() => { menu.value = null; session.setView({ scale: s }); }} />)}</>;

/** Everything a view remembers: what I see now. */
export const lookNow = (): { readonly [k: string]: ArgValue } => {
  const v = session.view.value;
  return {
    view: v.name, story: v.story, combo: combo.value.is?.id ?? '', style: app.style.value.id, scale: v.scale, centre: v.centre, mmPerPixel: v.mmPerPixel,
    ...(v.name === 'section' ? { section: v.section! } : v.name !== 'plan' && { orbit: { ...(v.name === '3d' ? v.turn3d : v.turnIso) }, ...(v.centreZ !== undefined && { centreZ: v.centreZ }), cut3d: (v.cut3d ?? { kind: 'off' }) as unknown as ArgValue, fade: v.fade ?? 'off' }),
    ...(v.stories3d && { stories3d: v.stories3d }), ...(v.showAbove !== undefined && { showAbove: v.showAbove }),
  };
};
export const VIEW = { plan: '2D', '3d': '3D', iso: 'Iso', section: 'Section' } as const;

// ───────────── layers

const namingCombo = signal(false);
/** The layer whose name is being typed, or '+' for a new one. */
const namingLayer = signal<Id | '+' | null>(null);

export function LayerList() {
  const { is, changed } = combo.value;
  const put = (do_: string, name: string, to?: string) => run(call('layer.combination', { do: do_, name, ...(to && { to }) }));
  return <>
    {combos.value.map((c) => <Option key={c.id} name={c.id === is?.id && changed ? `${c.name}, changed` : c.name} on={c.id === is?.id} run={() => applyCombo(c.id)} />)}
    {changed && is && <Option name={`Update ${is.name}`} run={() => put('save', is.name)} />}
    {namingCombo.value ? <NameLine start={is?.name ?? ''} label="Name of the combination" done={(name) => { namingCombo.value = false; if (name) put('save', name); }} />
      : <Option name="Save as new combination" run={() => { namingCombo.value = true; }} />}
    <div class="hr" />
    {[...layers.value].sort((a, b) => a.name.localeCompare(b.name)).map((l) => <div key={l.id} class={l.hidden ? 'lay off g2' : 'lay g2'}>
      {namingLayer.value === l.id ? <NameLine start={l.name} label="Name of the layer" done={(name) => { namingLayer.value = null; if (name && name !== l.name) run(call('layer.set', { layer: l.id, name })); }} />
        : <button class="nm" data-tip="Rename" aria-label={`Rename ${l.name}`} onClick={() => { namingLayer.value = l.id; }}>{l.name}</button>}
      <button class="btn g2" aria-label={`Show ${l.name}`} aria-pressed={!l.hidden} onClick={() => run(call('layer.set', { layer: l.id, hidden: !l.hidden }))}><Icon name={l.hidden ? 'eyeoff' : 'eye'} small /></button>
      <button class={l.locked ? 'btn g2' : 'btn g2 u'} aria-label={`Lock ${l.name}`} aria-pressed={!!l.locked} onClick={() => run(call('layer.set', { layer: l.id, locked: !l.locked }))}><Icon name={l.locked ? 'lock' : 'unlock'} small /></button>
    </div>)}
    {namingLayer.value === '+' ? <NameLine start="" label="Name of the new layer" done={(name) => { namingLayer.value = null; if (name) run(call('layer.set', { layer: name, add: true })); }} />
      : <Option name="New layer" run={() => { namingLayer.value = '+'; }} />}
  </>;
}
