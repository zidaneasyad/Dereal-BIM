import { useLayoutEffect, useRef } from 'preact/hooks';
import type { App } from '../app-types';
import { ProjectCorner, TopDock, TwoVersions, ViewDock, bands, sizes, topWidth } from './docks';
import { Option } from './fields';
import { Icon } from './icons';
import { listen } from './keys';
import { library, settings, sheet } from './later';
import { ElementPanel, panelShown } from './panel';
import { Palette } from './palette';
import { SelectBox, Stage, Tracker, swallowNext } from './stage';
import { closeLibrary, gear, has, inLibrary, menu, onSheet, openLibrary, say, setting, size, start, type Menu } from './state';

/** The one panel: settings of the app, the library, or of what I draw or selected. */
function Panel() {
  // A part that is still being fetched leaves what was there, never an empty panel.
  const lib = inLibrary.value && library.value, own = gear.value && !inLibrary.value && settings.value;
  const Body = lib ? lib.LibraryPanel : own ? own.SettingsPanel : onSheet.value ? sheet.value?.SheetPanel : panelShown.value ? ElementPanel : null;
  if (!Body) return null;
  const [w, h] = size.value, side = setting('workspace.panelSide'), p = sizes.value.panel;
  // It starts at the top. Only when it would meet the top dock or the project name does it start under the dock.
  const top = side === 'left' || w / 2 + topWidth.value / 2 + 8 > w - p - 16 ? bands.value.top : 16;
  return <aside id="panel" class="surface g2 pop" aria-label={lib ? 'Library' : own ? 'Settings' : 'Element settings'} style={{ [side]: '16px', top: `${top}px`, maxHeight: `${h - top - bands.value.bottom}px` }}>
    <Body />
  </aside>;
}

function OpenMenu({ m }: { m: Menu }) {
  const ref = useRef<HTMLDivElement>(null), by = m.by.getBoundingClientRect(), [w, h] = size.value, wide = m.width ?? (m.place === 'field' ? Math.max(by.width, 160) : 248);
  const { top, bottom } = bands.value, left = Math.max(8, Math.min(m.place === 'field' ? by.right - wide : by.left - 6, w - wide - 8));
  let at: Record<string, string>;
  if (m.place === 'down') { const y = m.by.closest('.dock, .quiet')!.getBoundingClientRect().bottom + 6; at = { left: `${left}px`, top: `${y}px`, maxHeight: `${h - y - bottom}px` }; }
  else if (m.place === 'up') { const y = m.by.closest('.dock')!.getBoundingClientRect().top - 6; at = { left: `${left}px`, bottom: `${h - y}px`, maxHeight: `${y - top}px` }; }
  else if (m.place === 'side') {
    const p = document.getElementById('panel')!.getBoundingClientRect(), right = setting('workspace.panelSide') === 'right';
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
const Say = () => (say.value ? <div id="say" class="surface g2" role="status">{say.value}</div> : null);
const Gear = () => { const on = gear.value && !inLibrary.value; return <button id="gear" class={on ? 'q g2 on' : 'q g2'} aria-label="Settings" aria-pressed={on} data-tip="Settings" data-key="Ctrl+,"
  onClick={() => { menu.value = null; if (inLibrary.value) closeLibrary(); else gear.value = !gear.value; }}><Icon name="gearicon" /></button>; };

export const Screen = () => <><Stage /><SelectBox /><ProjectCorner /><TopDock /><ViewDock /><Panel /><Gear /><Palette /><Tracker /><TwoVersions /><Say /><Menus /></>;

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
  listen();
  tips();
  addEventListener('resize', () => { size.value = [innerWidth, innerHeight]; });
  // The browser's own page zoom would blur the drawing.
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Element, m = menu.value;
    say.value = '';
    // A field keeps what was typed when I click anywhere else.
    if (document.activeElement instanceof HTMLInputElement && t !== document.activeElement) document.activeElement.blur();
    if (m && !t.closest('.menu') && !m.by.contains(t)) {
      menu.value = null;
      if (m.keys && t.closest('#stage')) swallowNext();
    }
  }, true);
  // Buttons don't take the focus from a mouse click, so Enter and Space stay with the drawing.
  document.addEventListener('mousedown', (e) => { if (e.button === 1 || (e.target as Element).closest('button')) e.preventDefault(); });
}
