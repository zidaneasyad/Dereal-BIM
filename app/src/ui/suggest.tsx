/** The list behind the magic button: what this drawing misses, shown as a ghost, added only when asked. */
import { signal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import type { Id, PlanItem } from '../contracts';
import { pictureOf } from '../core/section';
import { suggest, type Suggestion } from '../suggest';
import { Option, Switch } from './fields';
import { Icon } from './icons';
import { carry, model } from './stage';
import { app, menu, rev, run, session } from './state';

const KEY = 'bim-studio.dismissed';
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };
const off = signal<readonly string[]>([]), gone = signal(read());

const ghost = (list: readonly Suggestion[]) => {
  const calls = list.flatMap((s) => s.calls);
  if (!calls.length) return carry(null);
  const { result, derive } = app.commands.preview(calls);
  const ids: Id[] = result.ok ? [...new Set([...result.created, ...result.changed].map((c) => c.id))] : [];
  carry(ids.flatMap((id): readonly PlanItem[] => derive.of(id)?.plans.flatMap((p) => p.items) ?? []));
};

export function SuggestList() {
  const v = session.view.value, name = v.name === 'section' ? 'section' : 'plan', story = name === 'section' ? v.section! : v.story, here = `${app.store.project.header.name}|${story}|`;
  const found = useMemo(() => {
    const left = name === 'section' ? (pictureOf(app.store, app.derive, app.host, story, { scale: v.scale })?.box[0] ?? 0) - 1500 : undefined;
    return suggest(model(), { name, story, scale: v.scale, left });
  }, [rev.value, story, v.scale]);
  const list = found.filter((s) => !gone.value.includes(here + s.key)), on = list.filter((s) => !off.value.includes(s.key));
  useEffect(() => { ghost(on); }, [list.length, off.value, found]);
  useEffect(() => () => { carry(null); off.value = []; }, []);
  if (!list.length) return <div class="cap">No suggestions for this drawing</div>;
  const dismiss = (s: Suggestion) => { gone.value = [...gone.value, here + s.key]; try { localStorage.setItem(KEY, JSON.stringify(gone.value)); } catch { /* only until the app closes */ } };
  return <>
    {list.map((s, i) => <div key={s.key}>
      {s.group !== list[i - 1]?.group && <div class="cap">{s.group}</div>}
      <div class="lay" onPointerEnter={() => ghost([s])} onPointerLeave={() => ghost(on)}>
        <span class="nm">{s.name}</span>
        <button class="btn ic" aria-label={`Don't suggest ${s.name} here again`} data-tip="Don't suggest this here again" onClick={() => dismiss(s)}><Icon name="cross" small /></button>
        <Switch label={s.name} on={on.includes(s)} set={(yes) => { off.value = yes ? off.value.filter((k) => k !== s.key) : [...off.value, s.key]; }} />
      </div>
    </div>)}
    <div class="foot"><Option off={!on.length} name={on.length === list.length ? 'Add all' : `Add ${on.length}`} run={() => { menu.value = null; run(...on.flatMap((s) => s.calls)); }} /></div>
  </>;
}
