import { computed } from '@preact/signals';
import type { CompositeRecord, HatchId, Id, Kind, MaterialRecord } from '../contracts';
import { app, menu, rev, show } from './state';

const K = 0.25; // px per mm, the same for every section, so a thicker wall looks thicker
const WIDE = 220;

/** The build-up as a small true section, outside on top. */
function draw(c: CompositeRecord): string {
  const total = thick(c) * K;
  const first = c.skins.findIndex((s) => s.role === 'core'), last = c.skins.findLastIndex((s) => s.role === 'core');
  let y = 0, out = '', lines = '';
  c.skins.forEach((s, i) => {
    const h = s.t * K, hatch: HatchId = (app.store.get(s.mat) as MaterialRecord | undefined)?.hatch ?? 'none';
    const box = `M0 ${y}h${WIDE}v${h}H0z`, solid = hatch === 'solid' || hatch === 'concrete', core = first < 0 || (i >= first && i <= last);
    out += `<path class="${solid ? 'c-so' : core ? 'c-co' : 'c-pl'}" d="${box}"/>`;
    let p = '';
    if (hatch === 'studs') for (let x = 14; x < WIDE; x += 36) p += `M${x} ${y}v${h}M${x + 5} ${y}v${h}`;
    else if (hatch === 'dots') for (let x = 3, n = 0; x < WIDE; x += 5, n++) p += `M${x} ${y + h * (n % 2 ? 0.3 : 0.7)}h.8`;
    else if (hatch !== 'none' && !solid) {
      for (let x = -h; x < WIDE + h; x += hatch === 'brick' ? 6 : 11) {
        p += `M${x} ${y + h}l${h} ${-h}`;
        if (hatch === 'brick') p += `M${x + 1.8} ${y + h}l${h} ${-h}`;
        if (hatch === 'cross') p += `M${x} ${y}l${h} ${h}`;
      }
    }
    if (p) out += `<clipPath id="cp-${c.id}-${i}"><path d="${box}"/></clipPath><path class="c-h" clip-path="url(#cp-${c.id}-${i})" d="${p}"/>`;
    if (i === first) lines += `<path class="c-c" d="M0 ${y + 0.8}h${WIDE}"/>`;
    else if (i) lines += `<path class="c-l" d="M0 ${y}h${WIDE}"/>`;
    y += h;
    if (i === last) lines += `<path class="c-c" d="M0 ${y - 0.8}h${WIDE}"/>`;
  });
  return `${out}<path class="c-l" d="M0 .4h${WIDE}M0 ${total - 0.4}h${WIDE}"/>${lines}`;
}
const thick = (c: CompositeRecord) => c.skins.reduce((n, s) => n + s.t, 0);
const Section = ({ c }: { c: CompositeRecord }) =>
  <svg viewBox={`0 0 ${WIDE} ${thick(c) * K}`} height={thick(c) * K} preserveAspectRatio="none" aria-hidden="true" dangerouslySetInnerHTML={{ __html: draw(c) }} />;

const composites = computed(() => { rev.value; return [...app.store.project.records.values()].filter((r): r is CompositeRecord => r.k === 'composite'); });

/** The current build-up, drawn. A click opens the list beside the panel. value null = several. */
export function CompositeField({ kind, value, several, set }: { kind: Kind; value: Id | null; several: readonly Id[]; set(id: Id): void }) {
  const all = composites.value, now = several.flatMap((id) => all.find((c) => c.id === id) ?? []), one = now.length === 1 ? now[0]! : null;
  return <button class="comp g2" aria-label={`Composite, ${one ? one.name : 'various'}`} aria-haspopup="menu" aria-expanded={menu.value?.id === 'composite'}
    onClick={(e) => {
      const by = e.currentTarget;
      menu.value = menu.value?.id === 'composite' ? null : {
        id: 'composite', by, place: 'side', width: 272, keys: true,
        body: () => composites.value.filter((c) => c.for.includes(kind)).map((c) =>
          <button key={c.id} class={`cmp g2 ${c.id === value ? 'on' : ''}`} role="menuitem" onClick={() => { menu.value = null; if (c.id !== value) set(c.id); }}>
            <Section c={c} /><span class="t"><span class="nm">{c.name}</span><b>{show(thick(c))}</b></span>
          </button>),
      };
    }}>
    {now.slice(0, 2).map((c) => <Section key={c.id} c={c} />)}
    <span class="t">{one ? <><span class="nm">{one.name}</span><b>{show(thick(one))} finished</b></>
      : <><span class="nm various">{now.length ? 'Various' : 'Choose'}</span><b>{now.slice(0, 3).map((c) => show(thick(c))).join(', ')}</b></>}</span>
  </button>;
}
