import { signal } from '@preact/signals';
import { say } from './state';

/** A part that is fetched when it is first needed, or soon after the plan has painted. Reading value asks for it; it is null until it is there. */
function later<T>(load: () => Promise<T>) {
  const part = signal<T | null>(null);
  let loading: Promise<void> | null = null;
  const fetch = () => loading ??= load().then((p) => { part.value = p; }, (e) => {
    loading = null;
    console.error(e);
    say.value = 'This part could not be loaded. Check the connection and try again.';
  });
  const call = (fn: (p: T) => void) => (part.peek() ? fn(part.peek()!) : void fetch().then(() => { if (part.peek()) fn(part.peek()!); }));
  return { fetch, call, get value() { if (!part.peek()) fetch(); return part.value; } };
}
export const library = later(() => import('./library'));
export const sheet = later(() => import('./sheet'));
export const settings = later(() => import('./settings'));
export const navSettings = later(() => import('./nav-settings'));
export const toLayout = later(() => import('./to-layout'));
export const context = later(() => import('./context'));
export const masterUi = later(() => import('./master'));
