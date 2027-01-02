import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Icon } from './icons';
import { quietly, roll, useMark } from './motion';
import { menu, parse, setting, show, toggleMenu, toolId } from './state';

export const Row = ({ label, children }: { label: string; children: ComponentChildren }) =>
  <div class="row"><span class="lb" title={label}>{label}</span>{children}</div>;

interface FieldProps {
  readonly label: string;
  /** null = several values. */
  readonly text: string | null;
  /** Applies what was typed and gives the text to show, or null to bring the old value back. */
  take(typed: string): string | null;
  /** Arrow keys. big = with Shift. */
  nudge?(typed: string, up: number, big: boolean): string | null;
  readonly unit?: string;
  readonly placeholder?: string;
}
/** One click selects everything, typing replaces it, empty is allowed until it is left, Esc restores. */
export function Field({ label, text, take, nudge, unit, placeholder }: FieldProps) {
  const ref = useRef<HTMLInputElement>(null), was = useRef(''), typed = useRef(false), fresh = useRef(false);
  useLayoutEffect(() => {
    const i = ref.current!;
    was.current = text ?? '';
    if (typed.current) return;
    if (i.value !== was.current) { const old = i.value; quietly(() => roll(i, old, was.current)); i.value = was.current; }
    if (document.activeElement === i) i.select();
  }, [text]);
  const commit = () => {
    if (!typed.current) return;
    typed.current = false;
    const i = ref.current!, v = i.value.trim();
    i.value = (v && take(v)) || was.current;
  };
  const keys = (e: KeyboardEvent) => {
    const i = ref.current!;
    if (e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      commit();
      if (toolId.value) i.blur(); else i.select();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      typed.current = false;
      i.value = was.current;
      i.blur();
    } else if (e.ctrlKey && /^[zy]$/i.test(e.key)) {
      // Half-typed text undoes itself; otherwise the drawing does.
      if (typed.current) e.stopPropagation();
    } else if (nudge && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const n = nudge(i.value, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
      if (n !== null) { i.value = n; typed.current = true; }
    }
  };
  return <span class={unit ? 'nf u' : 'nf'}>
    <input ref={ref} class="fld g2" aria-label={label} placeholder={text === null ? 'Various' : placeholder} inputMode={nudge ? 'decimal' : 'text'} spellcheck={false} autocomplete="off"
      onInput={() => { typed.current = true; }} onBlur={commit} onKeyDown={keys}
      onPointerDown={() => { fresh.current = document.activeElement !== ref.current; }}
      onFocus={() => ref.current!.select()} onPointerUp={() => { if (fresh.current) ref.current!.select(); }} />
    {unit && <i>{unit}</i>}
  </span>;
}

interface NumProps {
  readonly label: string;
  readonly value: number | null;
  set(v: number): boolean;
  readonly min?: number;
  readonly max?: number;
  readonly show?: (v: number) => string;
  readonly parse?: (t: string) => number | null;
  readonly step?: number;
  readonly unit?: string;
}
/** A length by default: kept in mm, shown in the chosen unit. */
export function Num({ label, value, set, min = -Infinity, max = Infinity, show: out = show, parse: read = parse, step = 10, unit }: NumProps) {
  const u = setting('units.length');
  const keep = (v: number) => Math.min(max, Math.max(min, v));
  return <Field label={label} text={value === null ? null : out(value)} unit={unit ?? (out === show && u !== 'mm' ? u : undefined)}
    take={(t) => { const n = read(t); if (n === null) return null; const v = keep(n); return v === value || set(v) ? out(v) : null; }}
    nudge={(t, up, big) => { const n = read(t); return n === null ? null : out(keep(n + up * step * (big ? 10 : 1))); }} />;
}

export function Switch({ label, on, set }: { label: string; on: boolean | null; set(v: boolean): void }) {
  return <button class={`sw ${on ? 'on' : on === null ? 'mix' : ''}`} role="switch" aria-checked={on ?? 'mixed'} aria-label={label} onClick={() => set(!on)} />;
}

export interface Choice<T> { readonly v: T; readonly name: string; readonly draw?: ComponentChildren }
/** again: the choice that does something new at every click. */
export function Seg<T>({ label, value, list, set, again }: { label: string; value: T | null; list: readonly Choice<T>[]; set(v: T): void; again?: T }) {
  return <div ref={useMark<HTMLDivElement>('button.on')} class="seg g2" role="group" aria-label={label}>
    {list.map((c) => <button key={String(c.v)} class={`g2 ${c.v === value ? 'on' : ''}`} aria-pressed={c.v === value} aria-label={c.name} data-tip={c.draw ? c.name : undefined}
      onClick={() => { if (c.v !== value || c.v === again) set(c.v); }}>{c.draw ?? c.name}</button>)}
  </div>;
}

export const Option = ({ name, on, k, run, off }: { name: ComponentChildren; on?: boolean; k?: string; run(): void; off?: boolean }) =>
  <button class={`mi g2 ${on ? 'on' : ''}`} role="menuitem" disabled={off} aria-current={on ? 'true' : undefined} onClick={run}><span class="nm">{name}</span>{k && <span class="k">{k}</span>}</button>;

/** Our own list, never the browser's. */
export function Pick<T extends string>({ label, value, list, set, tag }: { label: string; value: T | null; list: readonly Choice<T>[]; set(v: T): void; tag?: string }) {
  const id = `pick:${label}:${tag ?? ''}`;
  return <button class={`fld g2 ${value === null ? 'various' : ''}`} aria-label={`${label}${tag ? `, ${tag}` : ''}`} aria-haspopup="menu" aria-expanded={menu.value?.id === id}
    onClick={(e) => toggleMenu({
      id, by: e.currentTarget, place: 'field',
      body: () => list.map((c) => <Option key={c.v} name={c.name} on={c.v === value} run={() => { menu.value = null; if (c.v !== value) set(c.v); }} />),
    })}>
    {tag && <span class="tag">{tag}</span>}<span class="nm">{value === null ? 'Various' : list.find((c) => c.v === value)?.name ?? value}</span><Icon name="down" small />
  </button>;
}
