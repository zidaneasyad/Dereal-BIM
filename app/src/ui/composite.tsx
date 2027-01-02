import { computed } from '@preact/signals';
import type { CompositeRecord, HatchId, HatchRecord, Id, Json, Kind, MaterialRecord, Pt } from '../contracts';
import { GREYS, hatch as paint, type HatchOptions } from '../draw/hatch';
import { patternOf } from '../draw/patterns';
import { Option } from './fields';
import { app, call, has, menu, openLibrary, rev, run, show } from './state';

const K = 0.25; // px per mm, the same for every section, so a thicker wall looks thicker
const WIDE = 220;

/** Screen px for a millimetre on paper. */
const PX = 4.5;
/** Pixels for a millimetre in the building, so that a sample shows a few bricks or boards whatever their size. */
const realPx = (hatch: HatchId, own?: HatchRecord, size?: readonly [number] | readonly [number, number]) => {
  const unit = patternOf(hatch)?.unit;
  const base = size?.[0] && unit ? Math.max(unit[0], unit[1]) * (size[0] / Math.min(unit[0], unit[1])) * 2 : patternOf(hatch)?.real ?? (own ? Math.max(...own.lines.map((l) => l.spacing)) * 4 : 48);
  return 48 / Math.max(1, base);
};
/** The lines of a hatch in a band of w x h at height y. */
export function hatchLines(hatch: HatchId, y: number, h: number, w: number, opts?: HatchOptions, record?: HatchRecord): string {
  let p = '';
  const own = record ?? (hatch.startsWith('h-') ? app.store.get(hatch) as HatchRecord | undefined : undefined);
  if (hatch === 'studs') for (let x = 14; x < w; x += 36) p += `M${x} ${y}v${h}M${x + 5} ${y}v${h}`;
  // The real hatch, upside down because the screen counts from the top.
  else for (const [a, b, c, d] of paint([[[[0, 0], [w, 0]], [[w, 0], [w, h]], [[w, h], [0, h]], [[0, h], [0, 0]]].map(([a, b]) => ({ a: a as unknown as Pt, b: b as unknown as Pt, turn: 0 }))], hatch, PX, own, realPx(hatch, own, opts?.size), opts).lines) p += `M${a.toFixed(1)} ${(y + h - b).toFixed(1)}L${c.toFixed(1)} ${(y + h - d).toFixed(1)}`;
  return p;
}
/** The build-up as a true section, outside on top. hot: the skin that is pointed at. */
function draw(c: CompositeRecord, k: number, hot?: number): string {
  const total = thick(c) * k;
  const first = c.skins.findIndex((s) => s.role === 'core'), last = c.skins.findLastIndex((s) => s.role === 'core');
  let y = 0, out = '', lines = '';
  c.skins.forEach((s, i) => {
    const h = s.t * k, clip = `cp-${c.id}-${i}-${k}`, hatch: HatchId = (app.store.get(s.mat) as MaterialRecord | undefined)?.hatch ?? 'none';
    const box = `M0 ${y}h${WIDE}v${h}H0z`, solid = hatch === 'solid' || (hatch === 'concrete' && h < 1.8 * PX), core = first < 0 || (i >= first && i <= last);
    out += `<path class="${solid ? 'c-so' : core ? 'c-co' : 'c-pl'}" d="${box}"${GREYS[hatch] ? ` style="fill:${GREYS[hatch]}"` : ''}/>`;
    const p = solid ? '' : hatchLines(hatch, y, h, WIDE);
    if (p) out += `<clipPath id="${clip}"><path d="${box}"/></clipPath><path class="c-h" clip-path="url(#${clip})" d="${p}"/>`;
    if (i === hot) lines += `<path class="c-hot" d="${box}"/>`;
    if (i === first) lines += `<path class="c-c" d="M0 ${y + 0.8}h${WIDE}"/>`;
    else if (i) lines += `<path class="c-l" d="M0 ${y}h${WIDE}"/>`;
    y += h;
    if (i === last) lines += `<path class="c-c" d="M0 ${y - 0.8}h${WIDE}"/>`;
  });
  return `${out}<path class="c-l" d="M0 .4h${WIDE}M0 ${total - 0.4}h${WIDE}"/>${lines}`;
}
export const thick = (c: CompositeRecord) => c.skins.reduce((n, s) => n + s.t, 0);
export const Section = ({ c, k = K, hot }: { c: CompositeRecord; k?: number; hot?: number }) =>
  <svg viewBox={`0 0 ${WIDE} ${thick(c) * k}`} height={thick(c) * k} preserveAspectRatio="none" aria-hidden="true" dangerouslySetInnerHTML={{ __html: draw(c, k, hot) }} />;

export const composites = computed(() => { rev.value; return [...app.store.project.records.values()].filter((r): r is CompositeRecord => r.k === 'composite').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); });

export const free = (name: string, used: readonly { name: string }[]) => { let n = 1, t = name; while (used.some((u) => u.name === t)) t = `${name} ${++n}`; return t; };
export function add(what: 'composite' | 'material', name: string, values: object): Id | null {
  const before = new Set(app.store.project.records.keys());
  if (!run(call(`library.${what}`, { do: 'add', item: name, values: { ...values, name } as Json }))?.ok) return null;
  return [...app.store.project.records.values()].find((r) => r.k === what && !before.has(r.id))?.id ?? null;
}
export function copyOf(id: Id): Id | null {
  const { k: _, id: __, ...c } = app.store.get(id) as CompositeRecord;
  return add('composite', free(`${c.name} copy`, composites.value), c);
}

/** The current build-up, drawn. A click opens the list beside the panel. value null = several. */
export function CompositeField({ kind, value, several, set }: { kind: Kind; value: Id | null; several: readonly Id[]; set(id: Id): void }) {
  const all = composites.value, now = several.flatMap((id) => all.find((c) => c.id === id) ?? []), one = now.length === 1 ? now[0]! : null;
  return <button class="comp g2" aria-label={`Composite, ${one ? one.name : 'various'}`} aria-haspopup="menu" aria-expanded={menu.value?.id === 'composite'}
    onClick={(e) => {
      const by = e.currentTarget;
      menu.value = menu.value?.id === 'composite' ? null : {
        id: 'composite', by, place: 'side', width: 272, keys: true,
        body: () => <>{composites.value.filter((c) => c.for.includes(kind)).map((c) =>
          <button key={c.id} class={`cmp g2 ${c.id === value ? 'on' : ''}`} role="menuitem" onClick={() => { menu.value = null; if (c.id !== value) set(c.id); }}>
            <Section c={c} /><span class="t"><span class="nm">{c.name}</span><b>{show(thick(c))}</b></span>
          </button>)}
          {has('library.composite') && <div class="foot">
            {value && app.store.get(value) && <>
              <Option name="Edit this composite" run={() => openLibrary(value)} />
              <Option name="New from this" run={() => { const id = copyOf(value); if (id) { set(id); openLibrary(id); } }} />
            </>}
            <Option name="All composites" run={() => openLibrary('composites')} />
          </div>}</>,
      };
    }}>
    {now.slice(0, 2).map((c) => <Section key={c.id} c={c} />)}
    <span class="t">{one ? <><span class="nm">{one.name}</span><b>{show(thick(one))} finished</b></>
      : <><span class="nm various">{now.length ? 'Various' : 'Choose'}</span><b>{now.slice(0, 3).map((c) => show(thick(c))).join(', ')}</b></>}</span>
  </button>;
}
