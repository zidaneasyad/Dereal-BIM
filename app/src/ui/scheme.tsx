/** The scheme window: what is made of parts, seen from the front. A click picks a part, the buttons below change it. A page of the library window. */
import { signal } from '@preact/signals';
import type { HoleCut, Json, Kind, Pt, ResolvedElement, SchemeAct, SchemePart, Settings, ZRange } from '../contracts';
import { show } from '../core/edit/transform';
import { Num, Row, Seg } from './fields';
import { Icon } from './icons';
import { PICTURES, Setting, smallPicture, target, word } from './panel';
import { app, call, labelOf, rev, run } from './state';
import { nameOfKind } from './tools';

const picked = signal<string | null>(null);
/** Drawing a line: off, or its first point once that is clicked. */
const line = signal<{ readonly from: Pt | null; readonly to: Pt | null } | null>(null);
/** Esc takes back the line first. True when there was something to take back. */
export const schemeBack = () => { if (line.value) { line.value = line.value.from ? { from: null, to: null } : null; return true; } if (picked.value) { picked.value = null; return true; } return false; };

function seenOf(el: ResolvedElement, placed: boolean): { readonly el: ResolvedElement; readonly seen: { readonly z: ZRange; readonly holes: readonly HoleCut[] } } {
  if (!placed) return { el: { ...el, shape: { base: 'path', pts: [[0, 0], [6000, 0]] } }, seen: { z: [0, Number(el.set.height) || 1000], holes: [] } };
  const holes = [...app.store.project.records.values()].flatMap((r) => { const h = 'shape' in r && r.shape.base === 'hole' && r.shape.host === el.id ? app.derive.of(r.id)?.placed.hole : undefined; return h?.fits ? [h] : []; });
  return { el, seen: { z: app.derive.of(el.id)!.placed.z, holes } };
}

export function SchemeList({ kind }: { kind: Kind }) {
  rev.value;
  const t = target.value, spec = app.host.modules.get(kind)!, scheme = spec.scheme!;
  if (!t || t.kind !== kind || !t.all.length) return <div class="lib"><p class="cap">Select a {nameOfKind(kind).toLowerCase()}, or take its tool.</p></div>;
  const { el, seen } = seenOf(t.all[0]!, t.els.length > 0), parts = scheme.view(el, seen), now = parts.find((p) => p.name === picked.value), acts = now ? scheme.acts(el, now.name, seen) : [];
  const sizes = scheme.sizes?.(el, seen) ?? [], big = sizes.findIndex((_, i) => `size.${i}` === picked.value), size = sizes[big];
  const all = parts.flatMap((p) => p.area), x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1])), pad = (y1 - y0) * 0.04;
  // Room for the sizes below and to the left, in letters of the same size at any height.
  const text = (y1 - y0) / 17, room = sizes.length ? text * 1.9 : 0;
  const d = (p: readonly Pt[]) => (p.length ? `M${p.map((q) => `${q[0].toFixed(1)} ${(-q[1]).toFixed(1)}`).join('L')}z` : '');
  const at = (e: MouseEvent): Pt => {
    const svg = e.currentTarget as SVGSVGElement, m = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse()), p: Pt = [m.x, -m.y], near = (x1 - x0) / 40;
    // Corners and middles of the panels first, then steps of 50.
    const spots = parts.filter((q) => q.look !== 'frame').flatMap((q) => q.area.flatMap((a, i): Pt[] => { const b = q.area[(i + 1) % q.area.length]!; return [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]; }));
    const best = spots.map((q) => ({ q, d: Math.hypot(q[0] - p[0], q[1] - p[1]) })).sort((a, b) => a.d - b.d)[0];
    return best && best.d < near ? best.q : [Math.round(p[0] / 50) * 50, Math.round(p[1] / 50) * 50];
  };
  /** What I do to one part is for the one that is shown, also when more are selected. */
  const one = (key: string, v: Json) => (t.els.length > 1 ? !!run(call('edit.settings', { els: [el.id], set: { [key]: v } }))?.ok : t.set(key, v));
  const pick = (p: SchemePart) => { if (!line.value) picked.value = p.name === picked.value ? null : p.name; };
  const click = (e: MouseEvent) => {
    if (!line.value) return;
    const q = at(e), from = line.value.from;
    if (!from) { line.value = { from: q, to: q }; return; }
    if (Math.hypot(q[0] - from[0], q[1] - from[1]) < 10) return;
    const made = scheme.draw!(el, from, q);
    line.value = { from: null, to: null };
    one(made.key, made.value);
  };
  const sized = (set: Settings) => !!run(call('edit.settings', { els: [el.id], set }))?.ok;
  const give = (set: Settings) => (t.els.length ? sized(set) : Object.entries(set).reduce((ok, [k, v]) => t.set(k, v) && ok, true));
  const set = (a: SchemeAct, v: Json) => { const ok = one(a.key, v); if (ok && !(a.on !== undefined)) picked.value = null; return ok; };
  const choices = acts.filter((a) => a.name in PICTURES), hidden = scheme.hides?.(el.set) ?? [];
  return <div class="lib scheme">
    {t.els.length > 1 && <div class="cap">{labelOf(t.els[0]!)}</div>}
    <div class="frontbox"><svg style={{ minWidth: `${Math.round(((x1 - x0 + 2 * pad + room) / (y1 - y0 + 2 * pad + room)) * 130)}px` }} class={line.value ? 'front line' : 'front'} viewBox={`${x0 - pad - room} ${-y1 - pad} ${x1 - x0 + 2 * pad + room} ${y1 - y0 + 2 * pad + room}`} onClick={click}
      onPointerMove={(e) => { if (line.value?.from) line.value = { from: line.value.from, to: at(e) }; }}>
      {parts.map((p) => <g key={p.name} class={`${p.look}${p.name === picked.value ? ' on' : ''}`} onClick={() => pick(p)}>
        <path d={d(p.area)} />{!!p.lines?.length && <path class="in" d={p.lines.map(d).join('')} />}</g>)}
      {sizes.map((z, i) => {
        const up = z.way === 'up', m = (z.from + z.to) / 2, d = z.to - z.from, x = up ? x0 - room * 0.62 : x0 + m, y = up ? -(y0 + m) : -y0 + room * 0.62, name = `size.${i}`, say = show(d), fits = say.length * text * 0.56 < d;
        return <g key={name} class={`size${name === picked.value ? ' on' : ''}`} role="button" aria-label={`${z.name} ${say}`} onClick={() => { if (!line.value) picked.value = name === picked.value ? null : name; }}>
          <path d={up ? `M${x0 - room} ${-(y0 + z.from)}H${x0}V${-(y0 + z.to)}H${x0 - room}z` : `M${x0 + z.from} ${-y0}H${x0 + z.to}V${-y0 + room}H${x0 + z.from}z`} />
          <path class="tick" d={up ? `M${x0 - room * 0.2} ${-(y0 + z.from)}V${-(y0 + z.to)}` : `M${x0 + z.from} ${-y0 + room * 0.2}H${x0 + z.to}`} />
          {fits && <text x={x} y={y} font-size={text} text-anchor="middle" dominant-baseline="central" transform={up ? `rotate(-90 ${x} ${y})` : undefined}>{say}</text>}
        </g>;
      })}
      {line.value?.from && <path class="new" d={`M${line.value.from[0]} ${-line.value.from[1]}L${line.value.to![0]} ${-line.value.to![1]}`} />}
    </svg></div>
    <div class="part">
      <span class="nm">{line.value ? (line.value.from ? 'End of the line' : 'Start of the line') : now ? now.what : size ? `${size.name} ${show(size.to - size.from)}` : sizes.length ? 'Click a part or a size to change it' : 'Click a part to change it'}</span>
      {scheme.draw && <button class={`btn g2 ${line.value ? 'on' : ''}`} aria-label="Draw a line" aria-pressed={!!line.value} data-tip="Draw a line" onClick={() => { picked.value = null; line.value = line.value ? null : { from: null, to: null }; }}><Icon name="line" small /></button>}
    </div>
    {size && !line.value && <div class="acts" key={picked.value}>
      <Row label="Only this one"><Num label="Only this one" value={size.to - size.from} min={50} set={(v) => give(size.one(v))} /></Row>
      <Row label="All the same"><Num label="All the same" value={size.to - size.from} min={100} set={(v) => give(size.all(v))} /></Row>
    </div>}
    {now && !line.value && <div class="acts">
      {choices.length > 0 && <Seg label={now.what} value={choices.find((a) => a.on)?.name ?? null} list={choices.map((a) => ({ v: a.name, name: word(a.name), draw: smallPicture(a.name) }))} set={(n) => { const a = choices.find((x) => x.name === n)!; set(a, a.value!); }} />}
      {acts.filter((a) => a.with).map((a) => <Row key={a.name} label={a.name}><Num label={a.name} value={a.mm!} min={0} set={(v) => set(a, a.with!(v))} /></Row>)}
      {acts.some((a) => !a.with && !choices.includes(a)) && <div class="btns">{acts.filter((a) => !a.with && !choices.includes(a)).map((a) => <button key={a.name} class={`act g2 ${a.on ? 'on' : ''}`} onClick={() => set(a, a.value!)}>{a.name}</button>)}</div>}
    </div>}
    {scheme.keys.map(([title, keys]) => <section key={title}>
      <div class="cap">{title}</div>
      {keys.filter((k) => !hidden.includes(k)).map((k) => <Setting key={k} t={t} def={spec.settings.find((s) => s.key === k)!} />)}
    </section>)}
    {scheme.own && t.all.some((r) => r.set[scheme.own!]) && <button class="add" onClick={() => { picked.value = null; t.set(scheme.own!, null); }}>Undo all changes by hand</button>}
  </div>;
}
