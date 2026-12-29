/** Reusable storey list and settings component. Designed to live in the bottom dock now and move straight into the right navigator (T8). */
import { batch, signal } from '@preact/signals';
import type { Id, Mm, StoryRecord, StoryType } from '../contracts';
import { sortedStories, storyComboOf, storyTypeOf } from '../core/stories';
import { STORY_DEFAULTS, STORY_TYPES } from '../library/start';
import { Field, Num, Option, Row } from './fields';
import { Icon } from './icons';
import { app, applyCombo, call, combos, inSection, live, menu, modelView, onSheet, openView, rev, run, session, stories, storyId } from './state';

const metres = (v: Mm) => `${Math.abs(v) < 5 ? '±' : v > 0 ? '+' : '−'}${(Math.abs(v) / 1000).toFixed(2)}`;
const openId = signal<Id | null>(null);
const openPick = signal<string | null>(null);
const confirmDelete = signal<Id | null>(null);

export const resetStories = () => batch(() => { openId.value = null; openPick.value = null; confirmDelete.value = null; });

export function goToStory(id: Id) {
  const prev = app.store.get(session.view.value.story) as StoryRecord | undefined;
  const next = app.store.get(id) as StoryRecord | undefined;
  if (!next || next.k !== 'story') return;
  const wasSheet = !!onSheet.value, wasSec = !!inSection.value;
  batch(() => {
    openView.value = null;
    if (wasSheet) session.setStage({ at: 'model' });
    session.setView({
      ...((wasSheet || wasSec) && modelView),
      name: wasSheet || wasSec ? 'plan' : session.view.value.name,
      section: undefined,
      story: id,
    });
    const prevCombo = prev ? storyComboOf(prev, app.store) : undefined;
    const nextCombo = storyComboOf(next, app.store);
    if (nextCombo && nextCombo !== prevCombo) applyCombo(nextCombo);
  });
}

export function stepStory(dir: 1 | -1) {
  rev.value;
  const list = sortedStories(app.store), i = list.findIndex((s) => s.id === session.view.value.story);
  const next = list[i + dir];
  if (next) goToStory(next.id);
}

export const toggleTrace = () => session.setView({ traceOn: !session.view.value.traceOn });

const elementCount = (id: Id) => {
  let n = 0;
  for (const r of app.store.project.records.values()) if ('shape' in r && r.story === id) n++;
  return n;
};

function InlinePick({ id, label, value, list, set }: { id: string; label: string; value: string | null; list: readonly { v: string; name: string }[]; set(v: string): void }) {
  const open = openPick.value === id, cur = list.find((x) => x.v === value)?.name ?? 'None';
  return <>
    <Row label={label}><button class="fld g2" aria-expanded={open} onClick={() => { openPick.value = open ? null : id; }}><span class="nm">{cur}</span><Icon name="down" small /></button></Row>
    {open && <div class="in">{list.map((x) => <Option key={x.v} name={x.name} on={x.v === value} run={() => { openPick.value = null; set(x.v); }} />)}</div>}
  </>;
}

export function StorySettings({ story }: { story: StoryRecord }) {
  const type = storyTypeOf(story), preset = STORY_DEFAULTS[type], count = elementCount(story.id), only = stories.value.length < 2;
  const edit = (args: Record<string, any>) => !!run(call('story.edit', { do: 'edit', story: story.id, ...args }))?.ok;
  const traceList = [
    { v: 'below', name: 'Below' },
    { v: 'above', name: 'Above' },
    { v: 'off', name: 'Off' },
    ...stories.value.filter((s) => s.id !== story.id).map((s) => ({ v: s.id, name: s.name })),
  ];
  return <div class="more">
    <Row label="Name"><Field label="Story name" text={story.name} take={(name) => (name.trim() && edit({ name: name.trim() }) ? name.trim() : null)} /></Row>
    <InlinePick id={`${story.id}.t`} label="Type" value={type} list={STORY_TYPES.map((t) => ({ v: t, name: STORY_DEFAULTS[t].label }))} set={(t) => edit({ type: t as StoryType })} />
    <Row label="Level"><Num label="Level" value={story.level} set={(v) => edit({ level: v })} /></Row>
    <Row label="Height"><Num label="Height" value={story.height} min={100} max={30000} set={(v) => edit({ height: v })} /></Row>
    {preset.mode !== 'top' && <Row label="Cut"><Num label="Cut height" value={story.cut ?? preset.cut ?? 1100} min={-10000} max={30000} set={(v) => edit({ cut: v })} /></Row>}
    <InlinePick id={`${story.id}.r`} label="Trace" value={story.trace ?? preset.trace} list={traceList} set={(v) => edit({ trace: v })} />
    <InlinePick id={`${story.id}.l`} label="Layers" value={storyComboOf(story, app.store) ?? null} list={combos.value.map((c) => ({ v: c.id, name: c.name }))} set={(v) => edit({ combo: v })} />
    <div>
      <button class="act g2" onClick={() => run(call('story.edit', { do: 'addAbove', story: story.id }))}>Add above</button>
      <button class="act g2" onClick={() => run(call('story.edit', { do: 'addBelow', story: story.id }))}>Add below</button>
      {!only && (confirmDelete.value === story.id
        ? <button class="act main g2" onClick={() => { confirmDelete.value = null; openId.value = null; run(call('story.edit', { do: 'delete', story: story.id, force: true })); }}>Delete {count} element{count === 1 ? '' : 's'}</button>
        : <button class="act g2" onClick={() => { if (count) confirmDelete.value = story.id; else { openId.value = null; run(call('story.edit', { do: 'delete', story: story.id })); } }}>Delete</button>)}
    </div>
  </div>;
}

export function StoryList() {
  rev.value;
  const list = sortedStories(app.store).reverse(), v = live(session.view).value, now = storyId.value;
  return <>
    <div class="cap">Storeys</div>
    {list.map((s) => {
      const t = storyTypeOf(s), isNow = s.id === now && !onSheet.value && !inSection.value && !openView.value, open = openId.value === s.id;
      return <div key={s.id} class={open ? 'saved open g2' : 'saved g2'}>
        <div class="line">
          <button class={`mi g2 ${isNow ? 'on' : ''}`} role="menuitem" aria-current={isNow ? 'true' : undefined} onClick={() => { menu.value = null; goToStory(s.id); }}>
            <span class="nm">{s.name}</span>
            <span class="k">{t !== 'floor' ? `${STORY_DEFAULTS[t].label} · ` : ''}{metres(s.level)}</span>
          </button>
          <button class="btn g2" aria-label={`Settings for ${s.name}`} aria-expanded={open} onClick={() => { confirmDelete.value = null; openId.value = open ? null : s.id; }}><Icon name="dots3" small /></button>
        </div>
        {open && <StorySettings story={s} />}
      </div>;
    })}
    <div class="saved"><div class="line">
      <button class="act g2" onClick={() => run(call('story.edit', { do: 'addAbove' }))}>+ Above</button>
      <button class="act g2" onClick={() => run(call('story.edit', { do: 'addBelow' }))}>+ Below</button>
    </div></div>
    <Option name="Trace other storey" k="Alt+F2" on={!!v.traceOn} run={() => toggleTrace()} />
    <Option name="Edges above" on={v.showAbove !== false} run={() => session.setView({ showAbove: v.showAbove === false })} />
  </>;
}
