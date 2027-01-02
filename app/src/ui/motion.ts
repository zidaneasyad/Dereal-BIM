/** The motion of the interface. What I do happens at once, only the look follows. All times are tokens in app.css, and none without the class `mv`. */
import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { setting } from './state';

const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), still = signal(!!calm?.matches);
calm?.addEventListener('change', () => { still.value = calm.matches; });
export const moves = (): boolean => setting('motion.on') && !still.value;
const moving = () => document.documentElement.classList.contains('mv');
/** A fault in something that only looks nice never reaches what I am doing. */
export const quietly = (f: () => void): void => { try { f(); } catch (e) { console.error(e); } };
const OUT = 'cubic-bezier(.2,.7,.2,1)';

/** The mark of what is chosen slides to its new place: a copy of it travels, its front edge faster than its back. */
export function useMark<T extends HTMLElement>(chosen: string) {
  const box = useRef<T>(null), was = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => quietly(() => {
    const on = box.current?.querySelector<HTMLElement>(chosen) ?? null, old = was.current;
    was.current = on;
    if (!on || !old || on === old || !old.isConnected || !moving()) return;
    const room = box.current!, edges = (b: HTMLElement) => [b.offsetLeft, room.clientWidth - b.offsetLeft - b.offsetWidth] as const, from = edges(old), to = edges(on), m = document.createElement('i');
    room.querySelector('.mark')?.remove();
    delete old.dataset.to;
    m.className = `${on.className} mark`;
    m.style.cssText = `top:${on.offsetTop}px;height:${on.offsetHeight}px;left:${to[0]}px;right:${to[1]}px;border-radius:${getComputedStyle(on).borderRadius}`;
    room.append(m);
    on.dataset.to = '';
    (['left', 'right'] as const).forEach((side, i) => m.animate({ [side]: [`${from[i]}px`, `${to[i]}px`] }, { duration: (to[0] > from[0]) === (side === 'right') ? 120 : 210, easing: OUT }));
    // Its own colour comes back under the copy, so nothing flickers.
    m.animate({}, 210).onfinish = () => { delete on.dataset.to; m.animate({}, 130).onfinish = () => m.remove(); };
  }));
  return box;
}

/** A part that opens or closes goes from its old height to the new one. Call the answer just before it changes. */
export function useFold<T extends HTMLElement>(open: boolean) {
  const box = useRef<T>(null), was = useRef(0);
  useLayoutEffect(() => quietly(() => {
    const b = box.current!;
    if (was.current && moving()) b.animate({ height: [`${was.current}px`, `${b.offsetHeight}px`], overflow: ['hidden', 'hidden'] }, { duration: 200, easing: OUT });
    was.current = 0;
  }), [open]);
  return [box, () => { was.current = box.current!.offsetHeight; }] as const;
}

/** A panel that is gone already fades for a moment where it was. */
export function useLeave<T extends HTMLElement>() {
  const box = useRef<T>(null);
  useLayoutEffect(() => {
    const b = box.current;
    return () => queueMicrotask(() => {
      if (!b || b.isConnected || !moving() || document.getElementById(b.id)) return;
      b.inert = true;
      b.classList.remove('pop');
      document.body.append(b);
      b.animate({ opacity: [1, 0], translate: ['0', '-10px'] }, { duration: 200, easing: OUT }).onfinish = () => b.remove();
    });
  }, []);
  return box;
}

const last = new WeakMap<Element, number>();
/** Digits roll to a number that came from elsewhere, never while I type or pull. */
export function roll(field: HTMLInputElement, was: string, now: string): void {
  const t = performance.now(), busy = t - (last.get(field) ?? 0) < 300;
  last.set(field, t);
  if (was === now || !moving() || document.activeElement === field || !/^[\d.,-]{1,10}\|[\d.,-]{1,10}$/.test(`${was}|${now}`)) return;
  field.parentElement!.querySelector('.roll')?.remove();
  field.style.color = '';
  if (busy) return;
  const o = document.createElement('span');
  o.className = 'roll';
  [...now].forEach((c, i) => {
    const b = o.appendChild(document.createElement('b')), a = was[was.length - now.length + i] ?? c, up = +c > +a;
    if (!/\d/.test(c) || !/\d/.test(a) || a === c) { b.textContent = c; return; }
    const low = Math.min(+a, +c), row = Array.from({ length: Math.abs(+c - +a) + 1 }, (_, n) => low + n), far = `calc(var(--field-h) * ${1 - row.length})`;
    b.textContent = row.join('\n');
    b.animate({ translate: up ? ['0 0', `0 ${far}`] : [`0 ${far}`, '0 0'] }, { duration: 220, easing: OUT, fill: 'both' });
  });
  field.parentElement!.append(o);
  field.style.color = 'transparent';
  o.animate({}, 220).onfinish = () => { o.remove(); field.style.color = ''; };
}

/** The whole window changes its look from the left to the right. */
export function wipe(change: () => Promise<void>): void {
  if (moving() && document.startViewTransition) document.startViewTransition(change);
  else void change();
}
