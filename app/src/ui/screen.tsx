import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { AsideHTMLAttributes } from 'preact';
import type { App } from '../app-types';
import { ProjectCorner, TopDock, ViewDock, bands } from './docks';
import { Icon } from './icons';
import { listen } from './keys';
import { aiUi, context, homeUi, library, masterUi, navigator as nav, reportNewVersion, scheduleUi, settings, sheet, staleVersion, twoVersionsUi } from './later';
import { ElementPanel, panelShown } from './panel';
import { Palette } from './palette';
import { SelectBox, Stage, Tracker, swallowNext } from './stage';
import { useLeave } from './motion';
import { aiNow, aiOpen, app, atHome, closeLibrary, fold, gear, inLibrary, isOpen, live, menu, nextAct, onMaster, onSchedule, onSheet, say, setting, size, start, type Menu } from './state';

const Side = (p: AsideHTMLAttributes<HTMLElement>) => <aside {...p} ref={useLeave<HTMLElement>()} id="panel" class="surface g2 pop" />;
/** The one panel: settings of the app, the library, or of what I draw or selected. */
function Panel() {
  const side = setting('workspace.panelSide'), [, h] = size.value, top = bands.value.top;
  const lib = inLibrary.value && library.value, own = gear.value && !inLibrary.value && settings.value;
  if (!isOpen('props') && !lib && !own) {
    return <button id="props-strip" class={`strip surface g2 ${side === 'right' ? 'flip' : ''}`} aria-label="Show properties" data-tip="Show properties"
      style={{ [side]: '8px', top: `${top}px` }} onClick={() => fold('props')}><Icon name="chev" small /></button>;
  }
  // A part that is still being fetched leaves what was there, never an empty panel.
  const Body = lib ? lib.LibraryPanel : own ? own.SettingsPanel : onMaster.value ? masterUi.value?.MasterPanel : onSheet.value ? sheet.value?.SheetPanel : panelShown.value ? ElementPanel : null;
  if (!Body) return null;
  return <Side aria-label={lib ? 'Library' : own ? 'Settings' : 'Element settings'} style={{ [side]: '16px', top: `${top}px`, maxHeight: `${h - top - bands.value.bottom}px` }}>
    <Body />
  </Side>;
}

function OpenMenu({ m }: { m: Menu }) {
  const ref = useRef<HTMLDivElement>(null), by = m.by.getBoundingClientRect(), [w, h] = size.value, wide = m.width ?? (m.place === 'field' ? Math.max(by.width, 160) : 248);
  const { top, bottom } = bands.value, left = Math.max(8, Math.min(m.place === 'field' ? by.right - wide : by.left - 6, w - wide - 8));
  let at: Record<string, string>;
  if (m.place === 'down') { const y = m.by.closest('.dock, .quiet')!.getBoundingClientRect().bottom + 6; at = { left: `${left}px`, top: `${y}px`, maxHeight: `${h - y - bottom}px` }; }
  else if (m.place === 'up') { const y = m.by.closest('.dock')!.getBoundingClientRect().top - 6; at = { left: `${left}px`, bottom: `${h - y}px`, maxHeight: `${y - top}px` }; }
  else if (m.place === 'side') {
    const p = document.getElementById('panel')!.getBoundingClientRect(), right = p.left + p.width / 2 > w / 2;
    const y = Math.max(top, Math.min(by.top - 40, h - bottom - 560));
    at = { [right ? 'right' : 'left']: `${right ? w - p.left + 8 : p.right + 8}px`, top: `${y}px`, maxHeight: `${h - y - bottom}px` };
  } else {
    const under = h - by.bottom - 12, down = under > 220 || under > by.top;
    at = { left: `${left}px`, maxHeight: `${Math.min(360, (down ? under : by.top - 12))}px`, ...(down ? { top: `${by.bottom + 4}px` } : { bottom: `${h - by.top + 4}px` }) };
  }
  // The current row is in view at once.
  useLayoutEffect(() => { const on = ref.current!.querySelector<HTMLElement>('.on'); if (on) ref.current!.scrollTop = on.offsetTop - 80; }, []);
  return <div ref={ref} class="menu surface g2 pop" role="menu" style={{ ...at, width: `${wide}px` }}><m.body /></div>;
}
const Menus = () => (menu.value ? <OpenMenu key={menu.value.id} m={menu.value} /> : null);
const Say = () => {
  const msg = say.value, act = nextAct.value;
  if (!msg && !act) return null;
  return <div id="say" class="surface g2" role="status">
    {msg && <span>{msg}</span>}
    {act && <button class="act main g2" onClick={act.run}>{act.label}</button>}
  </div>;
};
const Gear = () => { const on = gear.value && !inLibrary.value; return <button id="gear" class={on ? 'q g2 on' : 'q g2'} aria-label="Settings" aria-pressed={on} data-tip="Settings" data-key="Ctrl+,"
  onClick={() => { menu.value = null; if (inLibrary.value) closeLibrary(); else gear.value = !gear.value; }}><Icon name="gearicon" /></button>; };

/** Only on this computer: an online page can't reach an AI here. */
const nearby = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
function AiButton() {
  const { at, name } = aiNow.value, on = aiOpen.value, tip = at === 'on' ? `${name} ${name.includes(' and ') ? 'are' : 'is'} connected` : at === 'ask' ? `${name} wants to come in` : at === 'waiting' ? 'Waiting for your AI' : at === 'lost' ? `${name} is gone` : 'Connect an AI';
  return <button id="ai" class={on ? 'q g2 on' : 'q g2'} aria-label={`AI. ${tip}`} aria-pressed={on} data-tip={tip} onClick={() => { void aiUi.fetch(); aiOpen.value = !on; }}>AI<i class={at} /></button>;
}
const opened = signal(false);
export function Screen() {
  const home = atHome.value;
  if (!home && !opened.peek()) opened.value = true;
  const twoOn = opened.value && live(app.files.state).value.at === 'two-versions';
  const TV = twoOn ? twoVersionsUi.value?.TwoVersions : null;
  const HomeView = home ? homeUi.value?.Home : null;
  return <>
    {opened.value && <><Stage /><SelectBox />{onSheet.value && sheet.value && <sheet.value.EmptySheet />}{onSchedule.value && scheduleUi.value && <scheduleUi.value.ScheduleView />}<ProjectCorner /><TopDock /><ViewDock /><Panel />{nav.value && <nav.value.Navigator />}<Gear />{nearby && <AiButton />}{nearby && (aiOpen.value || aiNow.value.at !== 'off') && aiUi.value && <aiUi.value.Ai />}<Palette /><Tracker />{TV && <TV />}<Menus />{context.value && <context.value.ContextMenu />}</>}
    {HomeView && <HomeView />}
    <Say />
  </>;
}

/** A name beside a control after a short rest. Plain DOM, so resting the mouse renders nothing. */
function tips() {
  const tip = document.createElement('div');
  tip.className = 'tip g2';
  tip.hidden = true;
  document.body.append(tip);
  let wait: ReturnType<typeof setTimeout> | undefined, on: Element | null = null;
  const hide = () => { clearTimeout(wait); tip.hidden = true; };
  document.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest('[data-tip]');
    if (b === on) return;
    on = b;
    hide();
    if (!b) return;
    wait = setTimeout(() => {
      if (!b.isConnected || b.getAttribute('aria-expanded') === 'true' && b.getAttribute('aria-haspopup')) return;
      const { tip: name, key } = (b as HTMLElement).dataset, r = b.getBoundingClientRect(), k = document.createElement('kbd');
      k.textContent = key ?? '';
      tip.replaceChildren(name!, ...(key ? [k] : []));
      tip.hidden = false;
      const w = tip.offsetWidth, below = r.bottom + 34 < innerHeight && !b.closest('#bot');
      tip.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))}px`;
      tip.style.top = `${below ? r.bottom + 7 : r.top - 30}px`;
    }, 350);
  });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
}

export function begin(app: App) {
  start(app);
  say.value = app.notice;
  // An AI I allowed before comes back by itself.
  if (nearby && localStorage.getItem('bim-studio.ai')) setTimeout(() => { void aiUi.fetch(); }, 1500);
  listen();
  tips();
  addEventListener('resize', () => { size.value = [innerWidth, innerHeight]; });
  // Files dropped anywhere are imported; without this the browser would leave the app to show them.
  addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  addEventListener('drop', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    const entries = [...e.dataTransfer.items].flatMap((i) => i.webkitGetAsEntry() ?? []);
    if (entries.length && !atHome.value) library.call((l) => l.dropped(entries));
  });
  // The browser's own page zoom would blur the drawing.
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  // Never show the browser's own context menu outside text fields.
  document.addEventListener('contextmenu', (e) => {
    if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault();
  });
  addEventListener('vite:preloadError', (e) => { e.preventDefault(); void reportNewVersion(); });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Element, m = menu.value;
    if (!t.closest('#say') && !staleVersion.value) { say.value = ''; nextAct.value = null; }
    // A field keeps what was typed when I click anywhere else.
    if (document.activeElement instanceof HTMLInputElement && t !== document.activeElement) document.activeElement.blur();
    if (context.value?.isOpenContext() && !t.closest('.ctx-menu')) {
      context.value.closeContext();
      if (e.button === 0 && t.closest('#stage')) swallowNext();
    }
    if (m && !t.closest('.menu') && !m.by.contains(t)) {
      menu.value = null;
      if (m.keys && t.closest('#stage')) swallowNext();
    }
  }, true);
  addEventListener('keydown', (e) => {
    if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
    if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element | null)?.closest?.('#say')) return;
    if (!staleVersion.value && (say.value || nextAct.value)) { say.value = ''; nextAct.value = null; }
  }, true);
  // Buttons don't take the focus from a mouse click, so Enter and Space stay with the drawing.
  document.addEventListener('mousedown', (e) => { if (e.button === 1 || (e.target as Element).closest('button')) e.preventDefault(); });
}
