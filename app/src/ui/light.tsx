/** The pixel light beside the project name: what happens in the app, in dots. It says only what is true. */
import { effect, untracked } from '@preact/signals';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ViewName } from '../contracts';
import { mode, worn } from '../themes/now';
import { PICTURES } from './light-pictures';
import { quietly } from './motion';
import { type Dots, H, type Ink, type Light as Engine, makeLight, rows, sweep, text, W } from './pixels';
import { app, live, news, publishing, rev, selected, session, toolId, viewName } from './state';
import { itemOf } from './tools';

const SUN = rows(17, '#..#..#', '.#...#.', '..###..', '#.###.#', '..###..', '.#...#.', '#..#..#'), MOON = rows(17, '..###..', '.##....', '##.....', '##.....', '##.....', '.##....', '..###..');
const VIEWS: { readonly [name in ViewName]?: Dots } = {
  plan: rows(16, '', '#########', '#...#...#', '#...#...#', '#...#...#', '#########'),
  '3d': rows(16, '...#######', '..#.....##', '.#.....#.#', '#######..#', '#.....#.#.', '#.....##..', '#######...'),
  iso: rows(16, '....#....', '..##.##..', '##..#..##', '#.##.##.#', '#...#...#', '..##.##..', '....#....'),
};
const RULER: Dots = (x, y, t) => (x > 4 && x < 36 && x < 5 + t * 46 && (y === 6 || (x % 5 === 0 ? y > 2 : x % 2 === 1 && y > 4)) ? 1 : 0);
const OPENS: Dots = (x, _, t) => (Math.abs(x - 20) <= t * 24 && Math.abs(x - 20) > t * 24 - 6 ? 1 : 0);
/** Without a number there is only a moving light. */
const BAR: Dots = (x, y, t, chance) => {
  const part = publishing.peek();
  if (typeof part !== 'number') return sweep(x, y, t, chance);
  return x >= 15 ? text(`${Math.round(part * 100)}`.padStart(3) + '%', 17)(x, y, t, chance) : x < part * 15 - 3 ? 0.85 : x < part * 15 ? 1 - chance * 0.5 : 0;
};
const DONE: Dots = (x, y, t, chance) => (t < chance * 0.25 ? 0 : text('PDF ✓', 6)(x, y, t, chance));
const TROUBLE: Dots = (x, y, t, chance) => (Math.floor(t * 6) % 2 ? 0 : text('!')(x, y, t, chance) || (x < 12 || x > 28 ? 0.55 : 0));

const PITCH = 3.4, NAMES: { readonly [i in Ink]: string } = { ink: '--ink', accent: '--accent', amber: '--d-ref', red: '--warn' };
function painter(c: HTMLCanvasElement) {
  const css = getComputedStyle(document.documentElement), own = getComputedStyle(c), dot = (g: CanvasRenderingContext2D, i: number, r: number) => { const x = (i % W + 0.5) * PITCH, y = (Math.floor(i / W) + 0.5) * PITCH; g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); };
  return (v: Float32Array, ink: Ink) => {
    const g = c.getContext('2d')!, d = devicePixelRatio || 1;
    c.width = W * PITCH * d;
    c.height = H * PITCH * d;
    // The plate is painted too: as a CSS background the browser kept the one of the theme before.
    g.fillStyle = own.getPropertyValue('--plate');
    g.fillRect(0, 0, c.width, c.height);
    g.scale(d, d);
    g.fillStyle = css.getPropertyValue(NAMES.ink);
    g.globalAlpha = 0.09;
    g.beginPath();
    v.forEach((_, i) => dot(g, i, 1.1));
    g.fill();
    g.fillStyle = css.getPropertyValue(NAMES[ink]);
    v.forEach((a, i) => { if (a > 0.01) { g.globalAlpha = Math.min(1, a); g.beginPath(); dot(g, i, 1.55); g.fill(); } });
  };
}

/** What happens in the app, told to the light. */
function follow(light: Engine): (() => void)[] {
  const files = app.files.state, all: (() => void)[] = [];
  /** Runs when it changes, not at the start. */
  const on = <T,>(read: () => T, tell: (now: T, was: T) => void) => { let was = untracked(read); all.push(effect(() => { const now = read(); if (now !== was) { const before = was; was = now; untracked(() => quietly(() => tell(now, before))); } })); };
  on(() => toolId.value, (id) => { const it = itemOf(id), use = id === 'measure' ? RULER : it?.draws ? PICTURES[it.kind]?.use : undefined; if (use) light.react(use, 1100); });
  on(() => live(session.view).value, (v, was) => {
    if (v.name !== was.name) { const f = VIEWS[v.name]; if (f) light.react(f); } else if (v.mmPerPixel !== was.mmPerPixel) {
      const at = 4 + Math.round(33 * Math.max(0, Math.min(1, 1 - Math.log(v.mmPerPixel) / 6)));
      light.react((x, y) => ((y === 3 && x > 3 && x < at) || (y > 1 && y < 5 && x === at) ? 1 : 0), 450);
    }
  });
  all.push(effect(() => { worn.value; viewName.value; light.fresh(); }));
  on(() => (worn.value, mode()), (m) => light.react(m === 'light' ? SUN : MOON, 1100));
  /** One element tells its length when I pick it; one or several tell their height when it changes to the same. */
  let was = '', high = 0;
  all.push(effect(() => quietly(() => {
    rev.value;
    const els = selected.value.slice(0, 50).flatMap((e) => app.derive.of(e.id) ?? []), now = els.map((d) => d.id).join(), before = high, same = now === was;
    const highs = els.map((d) => Math.round(d.placed.z[1] - d.placed.z[0]));
    was = now;
    high = highs.every((h) => h === highs[0]) ? highs[0] ?? 0 : 0;
    const long = els.length === 1 && !same ? els[0]!.built.quantities.find((q) => q.key === 'length') : undefined;
    if (long) light.react(text(`${(long.value / 1000).toFixed(1)}M`), 1100);
    else if (same && high && high !== before) light.react(text(high >= 6000 ? 'TALL' : `${high}`), 1000, 'accent');
  })));
  all.push(app.store.onCommit((c) => quietly(() => {
    for (const x of c.changes.values()) {
      const made = !x.before && x.after && 'shape' in x.after ? x.after.k : undefined, f = made && PICTURES[made];
      if (!f) continue;
      let n = 0;
      if (f.eighth) for (const r of app.store.project.records.values()) if (r.k === made) n++;
      if (f.eighth && n % 8 === 0) light.react(f.eighth, 2600, 'amber'); else light.react(f.use, 600);
      return;
    }
  })));
  const trouble = () => light.show({ f: TROUBLE, ms: 1300, ink: 'red' });
  on(() => news.value, (n) => {
    if (n?.k === 'trouble') trouble();
    if (n?.k === 'ai') light.show({ f: text('AI'), ms: 1600, ink: 'accent' });
    // The light moves while it is being saved, and only then says how it went.
    if (n?.k === 'save') { let bad = false; const busy = () => { const s = files.value; bad = s.at === 'two-versions' || (s.at === 'browser-only' && !!s.failed); return s.at === 'saving' || s.at === 'waiting'; };
      light.show({ f: sweep, ms: 520 }, { f: sweep, ms: 520, until: () => !busy() }, { f: (x, y, t, c) => (bad ? TROUBLE : text('✓'))(x, y, t, c), ms: 700, ink: 'accent' }); }
  });
  on(() => publishing.value !== false, (busy) => { if (busy) light.show({ f: OPENS, ms: 420, ink: 'amber' }, { f: BAR, ms: 900, ink: 'amber', until: () => publishing.peek() === false }, { f: DONE, ms: 1200 }); });
  on(() => !!(live(files).value as { failed?: true }).failed, (bad) => { if (bad) trouble(); });
  return all;
}

export function Light({ alive }: { alive: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), engine = useRef<Engine | null>(null), [open, set] = useState(alive);
  useLayoutEffect(() => {
    const light = engine.current = makeLight({ paint: painter(canvas.current!), open: set, alive, late: () => { const h = new Date().getHours(); return h >= 23 || h < 5; } });
    const stops = follow(light), look = (e: PointerEvent) => light.look(Math.max(-1, Math.min(1, (e.clientX - 180) / (innerWidth - 180) * 2 - 1)), Math.max(-1, Math.min(1, e.clientY / innerHeight * 2 - 0.7)));
    if (alive) { addEventListener('pointermove', look, { passive: true }); addEventListener('keydown', light.here); }
    return () => { light.stop(); stops.forEach((f) => f()); removeEventListener('pointermove', look); removeEventListener('keydown', light.here); };
  }, [alive]);
  return <canvas id="light" ref={canvas} class={open ? 'open' : ''} aria-hidden="true" onClick={() => engine.current?.tap()} />;
}
