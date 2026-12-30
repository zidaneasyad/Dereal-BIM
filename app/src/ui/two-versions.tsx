/** Lazy TwoVersions dialog, fetched only when a Drive/local conflict exists. */
import { Icon } from './icons';
import { twoOpen } from './docks';
import { app, live, say } from './state';

const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function TwoVersions() {
  const s = live(app.files.state).value;
  if (s.at !== 'two-versions' || !twoOpen.value) return null;
  const choose = (which: 'mine' | 'theirs') => app.files.choose(which).catch((e) => { say.value = String(e?.message ?? e); });
  const line = (name: string, t: number, which: 'mine' | 'theirs') => <div class="ver"><div>{name}<small>{when(t)}</small></div>
    <button class={`act g2 ${which === 'mine' ? 'main' : ''}`} onClick={() => choose(which)}>Continue this one</button></div>;
  return <div id="two" class="surface g2 pop" role="dialog" aria-label="Two versions">
    <h1>{app.store.project.header.name} was changed in two places</h1><p>Both are kept. Which one do you want to continue?</p>
    {s.error && <p class="warn">{s.error}</p>}
    {line('This window', s.mine.modified, 'mine')}{line('The other one', s.theirs.modified, 'theirs')}
    <button class="btn g2" aria-label="Close" onClick={() => { twoOpen.value = false; }}><Icon name="cross" small /></button></div>;
}
