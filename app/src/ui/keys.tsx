import { look, lookBelow, newProject, openFile, openLayers, saveFile } from './docks';
import { context, measureUi, navigator as nav } from './later';
import { masterHooks } from '../draw/hooks';
import { cutChosen, app, atHome, fold, gear, goBack, has, leave, live, menu, selected, session, setting, step, toolId, transferMode } from './state';
import { actual, wear, worn } from '../themes/now';
import { nextAction } from './palette';
import { cut3d, dropBox, fit, mouse, nextUnder, pan } from './stage';
import { allItems, drawWithPicked, flip, nextMethod, regroup, remove, turn, use } from './tools';

interface Key { readonly key: string; readonly does: string; readonly run: () => void }

/** Every shortcut of the app. A tool's key comes with the tool. */
function table(): Key[] {
  const k = (key: string, does: string, run: () => void, when = true): Key[] => (when ? [{ key, does, run }] : []);
  return [
    ...allItems().flatMap((i) => (i.key ? [
      ...k(i.key, i.name, () => use(i)),
      ...k(i.key.replace('Ctrl+', 'Ctrl+Shift+'), `${i.name}, keep original`, () => use(i, undefined, undefined, true), ['edit.move', 'edit.rotate', 'edit.mirror'].includes(i.id)),
    ] : [])),
    ...k('Ctrl+R', 'Turn a quarter', () => turn(90)),
    ...k('Ctrl+Shift+R', 'Turn a quarter back', () => turn(-90)),
    ...k('Ctrl+Z', 'Undo', () => step(true)),
    ...k('Ctrl+Y', 'Redo', () => step(false)),
    ...k('Ctrl+Shift+Z', 'Redo', () => step(false)),
    ...k('Ctrl+C', 'Copy', () => context.call((m) => m.copySelection())),
    ...k('Ctrl+V', 'Paste', () => context.call((m) => m.pasteAt())),
    ...k('Ctrl+A', 'Select all', () => context.call((m) => m.selectAllVisible())),
    ...k('Shift+F10', 'Menu', openContextAtKey),
    ...k('ContextMenu', 'Menu', openContextAtKey),
    ...k('M', 'Measure', () => measureUi.call((m) => m.startMeasure())),
    ...k('Delete', 'Delete', () => { if (cutChosen.value !== null) cut3d()?.removeCut(cutChosen.value); else remove(); }),
    ...k('Ctrl+G', 'Group', () => regroup('group.make')),
    ...k('Ctrl+Shift+G', 'Ungroup', () => regroup('group.release')),
    ...k('Alt+G', 'Suspend groups', () => session.suspendGroups(!live(session.suspended).value)),
    ...k('Ctrl+T', 'Settings of the selection', focusPanel),
    ...k('F2', '2D plan', () => look('plan')),
    ...k('Alt+F2', 'Trace other storey', () => nav.call((n) => n.toggleTrace())),
    ...k('F3', '3D', () => look('3d')),
    ...k('Shift+F3', '3D from below', lookBelow),
    ...k('F4', 'Isometric, next corner', () => look('iso')),
    ...k('Shift+F4', 'Isometric from below', () => look('iso', true)),
    ...k('P', 'Zoom to the selection, or to all', () => { leave(); fit(); }),
    ...k('Home', 'Zoom to the selection, or to all', () => { leave(); fit(); }),
    ...k('Shift+Home', 'Zoom to all', () => { leave(); fit(true); }),
    ...k('Ctrl+PageUp', 'Storey above', () => nav.call((n) => n.stepStory(1))),
    ...k('Ctrl+PageDown', 'Storey below', () => nav.call((n) => n.stepStory(-1))),
    ...k('PageDown', 'Next in navigator', () => nav.call((n) => n.walkNav(1))),
    ...k('PageUp', 'Previous in navigator', () => nav.call((n) => n.walkNav(-1))),
    ...k('ArrowLeft', 'Pan', () => pan(80, 0)),
    ...k('ArrowRight', 'Pan', () => pan(-80, 0)),
    ...k('ArrowUp', 'Pan', () => pan(0, 80)),
    ...k('ArrowDown', 'Pan', () => pan(0, -80)),
    ...k('Q', 'Snap', () => session.setSnap(!live(session.snapOn).value)),
    ...k('Ctrl+L', 'Layers', () => { if (session.settings.get('workspace.docks').bottom === 'closed') fold('bottom'); requestAnimationFrame(() => { const e = document.getElementById('opt-layers'); if (e) openLayers(e); }); }),
    ...k('Ctrl+,', 'Settings', () => { menu.value = null; gear.value = !gear.value; }),
    ...k('Ctrl+ArrowUp', 'Collapse or show the tools', () => fold('top')),
    ...k('Ctrl+ArrowDown', 'Collapse or show the view bar', () => fold('bottom')),
    ...k('Ctrl+N', 'New project', newProject, has('file.new')),
    ...k('Ctrl+O', 'Open file', openFile, has('file.open')),
    ...k('Ctrl+S', 'Save file', saveFile, has('file.save')),
  ];
}
function focusPanel() {
  gear.value = false;
  requestAnimationFrame(() => document.querySelector<HTMLElement>('#panel input, #panel .body button')?.focus());
}
function openContextAtKey() {
  context.call((m) => m.openStageContext(mouse.over ? mouse.x : Math.round(innerWidth / 2), mouse.over ? mouse.y : Math.round(innerHeight / 2)));
}

/** Esc: exactly one step back. */
function back() {
  if (context.value?.isOpenContext()) context.value.closeContext();
  else if (menu.value) menu.value = null;
  else if (dropBox()) return;
  else if (worn.value.id !== actual(setting('theme'))) void wear(setting('theme'));
  else if (gear.value) gear.value = false;
  else if (transferMode.value === 'apply') transferMode.value = 'pick';
  else if (transferMode.value === 'pick') transferMode.value = null;
  else if (toolId.value) { if (toolId.value === 'measure') measureUi.value?.clearZ(); app.tools.key('Escape'); }
  else session.select([], 'replace');
}

/** Keys that belong to typing, or to the browser, while a field has the focus. */
const TYPING = /^(Ctrl\+[ACVX]|.)$/;

export function listen() {
  const keys = table(), byKey = new Map(keys.map((k) => [k.key, k]));
  if (import.meta.env.DEV && byKey.size < keys.length) console.warn('Shortcuts used twice:', keys.filter((k) => byKey.get(k.key) !== k).map((k) => `${k.key} (${k.does}, ${byKey.get(k.key)!.does})`));

  let ctrlDown: { t: number; x: number; y: number; used: boolean } | null = null;
  const markCtrlUsed = () => { if (ctrlDown) ctrlDown.used = true; };
  addEventListener('pointerdown', markCtrlUsed, true);
  addEventListener('wheel', markCtrlUsed, true);
  addEventListener('keyup', (e) => {
    if (e.key !== 'Control') return;
    const tap = !!ctrlDown && !ctrlDown.used && Date.now() - ctrlDown.t <= 300 && Math.hypot(mouse.x - ctrlDown.x, mouse.y - ctrlDown.y) <= 12;
    ctrlDown = null;
    app.tools.setCtrl?.(false, tap);
  });
  addEventListener('blur', () => { if (ctrlDown) { ctrlDown = null; app.tools.setCtrl?.(false, false); } });

  // Space held with a drawing tool is the magic wand; a short tap without a click turns the preview as before.
  let wand: { t: number; clicked: boolean } | null = null;
  const endWand = (tap: boolean) => {
    if (!wand) return;
    const flips = tap && !wand.clicked && Date.now() - wand.t < 250;
    wand = null;
    app.tools.wand?.(false);
    if (flips) app.tools.key(' ');
  };
  addEventListener('pointerdown', (e) => { if (wand && !e.button) wand.clicked = true; }, true);
  addEventListener('keyup', (e) => { if (e.key === ' ') endWand(true); });
  addEventListener('blur', () => endWand(false));

  addEventListener('keydown', (e) => {
    // Never a reload of the page, wherever this is pressed.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') e.preventDefault();
    if (e.isComposing || atHome.value) return;
    if (e.key === 'Control') {
      if (!e.repeat) { ctrlDown = { t: Date.now(), x: mouse.x, y: mouse.y, used: false }; app.tools.setCtrl?.(true); }
      return;
    }
    markCtrlUsed();
    const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    const name = `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey && (k.length > 1 || e.ctrlKey) ? 'Shift+' : ''}${k}`;
    const no = () => e.preventDefault();
    if ((e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) && (TYPING.test(name) || !/^(Ctrl|F\d|Page)/.test(name))) return;
    if (context.value?.isOpenContext() && context.value.handleContextKey(e)) return no();
    if (masterHooks.key) {
      const st = session.stage.value;
      if (st.at === 'master') {
        const m = app.store.get(st.master) as import('../contracts').MasterRecord | undefined;
        if (m && masterHooks.key(m, e)) { no(); return; }
      }
    }
    if (k === 'Escape') { no(); return back(); }
    const open = menu.value;
    if (open?.keys && listKeys(e, k)) return no();
    // A control reached with Tab keeps Enter and Space for itself.
    const control = document.activeElement?.tagName === 'BUTTON';
    if (toolId.value && !e.ctrlKey && !e.altKey) {
      const typing = app.tools.state.value.tracker.some((f) => f.typing);
      if (k === 'Space' && wand) return no();
      if (k === 'Space' && !control && app.tools.wand?.(true)) { wand = { t: Date.now(), clicked: false }; return no(); }
      if (name === 'G' && nextMethod()) return no();
      if ((name === 'F' || name === 'V') && nextAction(name === 'V')) return no();
      if (/^Arrow(Up|Left|Right)$/.test(name) && app.tools.state.value.axes) { no(); return app.tools.key(name); }
      // While a number is being typed, m and c are units, not tools.
      if (/^[\d.,+\-*/]$/.test(e.key) || (typing && /^[cm]$/i.test(e.key)) || k === 'Tab' || k === 'Backspace' || (!control && (k === 'Enter' || k === 'Space'))) {
        no();
        if (toolId.value === 'measure' && k === 'Enter' && !typing && !app.tools.state.value.tracker.some((f) => f.fixed)) {
          measureUi.call((m) => m.commitMeasureAsDimensions());
          return;
        }
        return app.tools.key(e.key);
      }
    }
    if (!control && k === 'Enter' && transferMode.value && session.picked.value?.kind) { no(); return drawWithPicked(); }
    if (!control && k === 'Enter' && selected.value.length) { no(); return focusPanel(); }
    if (k === 'Space' && cutChosen.value !== null) { no(); return cut3d()?.turnCut(cutChosen.value); }
    if (!control && k === 'Space' && selected.value.length) { no(); return flip(); }
    if (name === 'Tab' && !toolId.value && (!document.activeElement || document.activeElement === document.body)) { if (nextUnder()) no(); return; }
    if (k === 'Backspace' && !selected.value.length) { no(); return goBack(); }
    const hit = byKey.get(name);
    if (!hit) return;
    no();
    hit.run();
  });
}
/** Arrow keys and first letters inside an open list. */
function listKeys(e: KeyboardEvent, k: string): boolean {
  const rows = [...document.querySelectorAll<HTMLElement>('.menu [role=menuitem]:not([disabled])')], at = rows.indexOf(document.activeElement as HTMLElement);
  if (k === 'ArrowDown' || k === 'ArrowUp') { rows[(at + (k === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + rows.length) % rows.length]?.focus(); return true; }
  if (k.length > 1 || e.ctrlKey || e.altKey) return false;
  const after = [...rows.slice(at + 1), ...rows.slice(0, at + 1)].find((r) => r.textContent?.trim().toUpperCase().startsWith(k));
  after?.focus();
  return true;
}
