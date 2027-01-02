import { signal } from '@preact/signals';
import { isVersionError } from '../file/sync';
import { app, nextAct, say } from './state';

/** True when a newer app version (or expired login) prevented a lazy part from loading. */
export const staleVersion = signal(false);

/** Saves current work first, then prompts once to reload without ever reloading by itself. */
export async function reportNewVersion(): Promise<void> {
  if (staleVersion.value) return;
  staleVersion.value = true;
  try { await app.files.saveNow(); } catch { /* work remains safe in browser/Drive */ }
  say.value = 'A new version is ready.';
  nextAct.value = { label: 'Reload', run: () => location.reload() };
}

export { isVersionError };

/** A part that is fetched when it is first needed, or soon after the plan has painted. Reading value asks for it; it is null until it is there. */
function later<T>(load: () => Promise<T>) {
  const part = signal<T | null>(null);
  let loading: Promise<void> | null = null;
  const fetch = () => loading ??= load().then((p) => { part.value = p; }, (e) => {
    loading = null;
    console.error(e);
    if (isVersionError(e)) void reportNewVersion();
    else say.value = 'This part could not be loaded. Check the connection and try again.';
  });
  const call = (fn: (p: T) => void) => (part.peek() ? fn(part.peek()!) : void fetch().then(() => { if (part.peek()) fn(part.peek()!); }));
  return { fetch, call, get value() { if (!part.peek()) fetch(); return part.value; } };
}
export const navigator = later(() => import('./navigator'));
export const library = later(() => import('./library'));
export const sheet = later(() => import('./sheet'));
export const settings = later(() => import('./settings'));
export const navSettings = later(() => import('./nav-settings'));
export const toLayout = later(() => import('./to-layout'));
export const context = later(() => import('./context'));
export const masterUi = later(() => import('./master'));
export const compositeUi = later(() => import('./composite'));
export const twoVersionsUi = later(() => import('./two-versions'));
export const projectMenuUi = later(() => import('./project-menu'));
export const homeUi = later(() => import('./home'));
export const measureUi = later(() => import('./measure'));
export const scheduleUi = later(() => import('./schedule'));
export const aiUi = later(() => import('./ai'));
export const lightUi = later(() => import('./light'));
export const suggestUi = later(() => import('./suggest'));
export const pictureUi = later(() => import('./picture'));
