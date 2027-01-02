/** The types and parts of what I draw or selected, chosen by picture. A page of the library window. */
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { DataRecord, Json, Kind, SettingDef, Settings } from '../contracts';
import { Seg } from './fields';
import { Icon } from './icons';
import { target, word } from './panel';
import { keyOf, known, want } from './pick';
import { app, dataFor, openLibrary } from './state';
import { allItems, nameOfKind, use } from './tools';

const STORE = 'bim-studio.types', RECENT = 6;
interface Own { readonly recent: readonly string[]; readonly favourites: readonly string[] }
const own = signal<Own>((() => { try { return { recent: [], favourites: [], ...JSON.parse(localStorage.getItem(STORE) ?? '{}') }; } catch { return { recent: [], favourites: [] }; } })());
function keep(next: Own) {
  own.value = next;
  try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* kept for this window */ }
}
const search = signal('');

/** One thing that can be chosen: a value of a setting. */
interface Item { readonly def: SettingDef; readonly value: Json; readonly name: string; readonly group: string; readonly id: string; /** Read from a file. */ readonly data?: DataRecord }
function itemsOf(kind: Kind): Item[] {
  return app.host.modules.get(kind)!.settings.flatMap((def) => {
    const p = def.pictured;
    if (!p) return [];
    const title = word(def.key), one = (value: Json, name: string, group = title): Item => ({ def, value, name, group, id: `${kind}.${def.key}.${value}` });
    const mine = def.allowOwnData ? dataFor(kind).map((r): Item => ({ ...one(r.id, r.name ?? '', 'My own'), id: `own.${r.set.hash}`, data: r })) : [];
    if (p.groups) return [...mine, ...p.groups.flatMap(([group, values]) => values.map((v) => one(v, word(v), group)))];
    return p.values ? p.values.map(([v, name]) => one(v, name)) : def.choices!.map((v) => one(v, word(v)));
  });
}

function Card({ kind, item, set, on, choose }: { kind: Kind; item: Item; set: Settings; on: boolean; choose(): void }) {
  const ref = useRef<HTMLDivElement>(null), [, drawn] = useState(0);
  const made = { ...set, [item.def.key]: item.value }, extra = item.data ? [item.data] : [], key = keyOf(kind, made, extra), pictures = known(key);
  useEffect(() => {
    if (pictures !== undefined) return;
    let leave: (() => void) | undefined;
    const draw = () => { leave = want(app.host, kind, made, item.def.pictured, () => drawn((n) => n + 1), extra); };
    const seen = new IntersectionObserver(([e]) => { leave?.(); leave = undefined; if (e!.isIntersecting) draw(); });
    seen.observe(ref.current!);
    return () => { seen.disconnect(); leave?.(); };
  }, [key, pictures === undefined]);
  const fav = own.value.favourites.includes(item.id);
  return <div class={`type g2 ${on ? 'on' : ''}`} ref={ref}>
    <button class="pick g2" aria-pressed={on} onClick={choose}>
      <span class="two">{pictures ? <><img alt="Plan" src={pictures.plan} /><img alt="3D" src={pictures.view} /></> : <><i /><i /></>}</span>
      <span class="nm">{item.name}</span>
    </button>
    <button class="star g2" aria-label={`Favourite ${item.name}`} aria-pressed={fav} data-tip="Favourite"
      onClick={() => keep({ ...own.value, favourites: fav ? own.value.favourites.filter((x) => x !== item.id) : [...own.value.favourites, item.id] })}><Icon name="star" small /></button>
  </div>;
}

/** The elements that have something to choose by picture. */
export const picturedKinds = () => [...app.host.modules.values()].filter((m) => m.settings.some((s) => s.pictured)).map((m) => m.kind);

/** Takes up the tool of a kind with this value, such as one's own chair. */
export function takeUp(kind: Kind, key: string, value: Json) {
  const item = allItems().find((i) => i.draws && i.kind === kind);
  if (item) use(item);
  target.value?.set(key, value);
}

export function TypeList({ kind }: { kind: Kind }) {
  const t = target.value, mine = t?.kind === kind ? t : null;
  const first = mine?.all[0];
  // The pictures show it with its own numbers, without the type mark.
  const set: Settings = { ...first?.set, mark: false };
  if (!app.host.modules.get(kind)!.settings.some((s) => s.key === 'mark')) delete (set as Record<string, Json>).mark;
  const tab = (k: Kind) => {
    const item = allItems().find((i) => i.draws && i.kind === k);
    if (item) use(item);
    search.value = '';
    openLibrary(`pick:${k}`);
  };
  const all = itemsOf(kind), q = search.value.trim().toLowerCase(), by = new Map(all.map((i) => [i.id, i]));
  const found = q ? all.filter((i) => `${i.name} ${i.group}`.toLowerCase().includes(q)) : all;
  const marked = (title: string, ids: readonly string[]) => [title, q ? [] : ids.flatMap((id) => by.get(id) ?? [])] as const;
  const groups = [marked('Favourites', own.value.favourites), marked('Recent', own.value.recent), ...[...new Set(found.map((i) => i.group))].map((g) => [g, found.filter((i) => i.group === g)] as const)];
  const choose = (i: Item) => {
    if (!mine) tab(kind);
    if (target.value?.set(i.def.key, i.value)) keep({ ...own.value, recent: [i.id, ...own.value.recent.filter((x) => x !== i.id)].slice(0, RECENT) });
  };
  return <div class="lib types">
    <div class="row"><Seg label="Element" value={kind} set={tab} list={picturedKinds().map((k) => ({ v: k, name: nameOfKind(k) }))} /></div>
    <input class="fld find" type="search" aria-label="Search" placeholder="Search" value={search.value} onInput={(e) => { search.value = e.currentTarget.value; }} />
    {app.host.modules.get(kind)!.settings.some((s) => s.allowOwnData) && <button class="add g2" onClick={() => openLibrary('import')}>Import from files</button>}
    {groups.map(([title, list]) => list.length > 0 && <section key={title}>
      <div class="cap">{title}</div>
      <div class="grid">{list.map((i) => <Card key={i.id} kind={kind} item={i} set={set} choose={() => choose(i)}
        on={!!mine && mine.all.every((r) => r.set[i.def.key] === i.value)} />)}</div>
    </section>)}
    {!found.length && <p class="cap">Nothing called "{search.value}".</p>}
  </div>;
}
