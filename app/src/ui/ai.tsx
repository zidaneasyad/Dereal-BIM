/** Seeing an AI: connecting it, and what it does. Every line here comes from a call that was really made; what it thinks the app can't know. */
import { effect, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { createLink, type Call } from '../ai/link';
import { createAiTools } from '../ai/tools';
import { byMeaning } from '../ai/where';
import type { DeriveApi, Id, Pt, RunResult } from '../contracts';
import { band } from '../core/geo/band';
import { pointingBy } from '../core/where';
import { mode } from '../themes/now';
import { makeGlow } from './glow';
import { Icon } from './icons';
import { moves, quietly } from './motion';
import { aiNow, aiOpen, app, call, isOpen, live, news, rev, run, selected, session, setting, size } from './state';

const tools = createAiTools({
  store: app.store, derive: app.derive, host: app.host, commands: app.commands, session: app.session, style: () => app.style.value,
  editing: () => (app.tools.state.value.preview ? selected.peek().map((e) => e.id) : []),
});

// ---- what it does
interface Line { readonly n: number; readonly text: string; readonly bad: boolean }
interface Marks { readonly from: DeriveApi; readonly ids: readonly Id[]; readonly bad: ReadonlySet<Id>; readonly ghost: boolean }
const title = signal(''), lines = signal<readonly Line[]>([]), card = signal(false), marks = signal<Marks | null>(null), mine = signal(-1);
/** Lines wait here, so each can be read. The work itself never waits. */
const queue: Line[] = [];
let n = 0, showing: ReturnType<typeof setTimeout> | undefined, still: ReturnType<typeof setTimeout> | undefined, away: ReturnType<typeof setTimeout> | undefined, unmark: ReturnType<typeof setTimeout> | undefined;
function next() {
  const l = queue.shift();
  showing = l && setTimeout(next, 600);
  if (l) lines.value = [...lines.value, l].slice(-5);
}
function tell(text: string, bad = false) { queue.push({ n: ++n, text, bad }); if (!showing) next(); }
function mark(m: Marks, ms: number) { if (!m.ids.length || m.ids.length > 300) return; clearTimeout(unmark); marks.value = m; unmark = setTimeout(() => { marks.value = null; }, ms); }

const some = (count: number, kind: string) => `${count} ${(app.host.modules.get(kind)?.name ?? kind).toLowerCase()}${count > 1 ? 's' : ''}`;
/** "4 walls, 1 door", with the real numbers. */
const counted = (kinds: readonly string[]) => [...new Set(kinds)].map((k) => some(kinds.filter((x) => x === k).length, k)).join(', ');
const kindsOf = (ids: readonly Id[], from: { element(id: Id): { readonly k: string } | undefined } = app.store) => ids.flatMap((id) => from.element(id)?.k ?? []);
function happened(r: Extract<RunResult, { ok: true }>): string {
  const changed = kindsOf([...r.changed, ...r.followed].map((c) => c.id)), made = counted(r.created.map((c) => c.kind)), part = [made, changed.length && `${made ? 'changed ' : ''}${counted(changed)}`, r.removed.length && `took away ${r.removed.length}`].filter(Boolean).join(', ');
  return part || (r.changed.length ? 'the library' : 'nothing');
}

/** The same refusal in the user's words; what the AI has to know stays with the AI. */
function refusal(out: { readonly refused?: string; readonly say: string }): string {
  if (out.refused === 'ambiguous') return 'several elements fit, it has to choose one.';
  if (out.refused === 'only-by-user') return link.stopped.value ? 'you stopped it.' : 'only you can do that.';
  if (out.refused === 'changed-meanwhile') return 'the drawing changed meanwhile, it has to read again.';
  return out.say.split(/(?<=\.)\s/)[0]!.replace(/\{.*\}/, 'that').slice(0, 140);
}

function rest() { clearTimeout(still); clearTimeout(away); away = undefined; aiNow.value = { ...aiNow.peek(), working: false, calm: false }; card.value = link.stopped.value; }

/** Called after every answer. It only shows; the AI already has what it asked for. */
function seen({ tool, input }: Call, out: any) {
  if (!card.peek() || (!aiNow.peek().working && !aiNow.peek().calm)) { lines.value = []; queue.length = 0; title.value = ''; mine.value = -1; }
  clearTimeout(away);
  clearTimeout(still);
  away = undefined;
  card.value = true;
  aiNow.value = { ...aiNow.peek(), working: true, calm: false };
  // Between two steps it may be thinking, waiting or finished: the app can't know which. So the light stays, calmer, for a minute and a half.
  still = setTimeout(() => {
    aiNow.value = { ...aiNow.peek(), working: false, calm: !link.stopped.value && aiNow.peek().at === 'on' };
    away = setTimeout(rest, aiNow.peek().calm ? 90_000 : 7000);
  }, 2000);
  if (typeof input.say === 'string') title.value = input.say.slice(0, 120);
  if (out?.ok === false) return tell(`Not done: ${refusal(out)}`, true);
  if (tool === 'find') {
    tell(`Read ${counted(out.items.map((i: { kind: string }) => i.kind)) || 'nothing'}${out.total > out.items.length ? ` of ${out.total}` : ''}`);
    mark({ from: app.derive, ids: out.items.map((i: { id: Id }) => i.id), bad: new Set(), ghost: false }, 1600);
  } else if (tool === 'look') tell('Read the plan');
  else if (tool === 'describe') tell('Read the guide');
  else if (tool === 'check') {
    const bad = new Set<Id>(out.issues.flatMap((i: { els: Id[] }) => i.els));
    tell(`Checked ${out.checked}, ${out.issues.length ? `${out.issues.length} problem${out.issues.length > 1 ? 's' : ''}` : 'no problems'}`, !!out.issues.length);
    mark({ from: app.derive, ids: [...bad], bad, ghost: false }, 2500);
  } else if (tool === 'undo') { tell(out.note); mine.value = -1; }
  else if (input.dry) {
    const bad = out.newIssues.length;
    tell(`Tried: ${happened(out)}${bad ? `, ${bad} problem${bad > 1 ? 's' : ''}` : ''}`, !!bad);
    const { derive } = pointingBy(byMeaning, () => app.commands.preview(input.calls));
    mark({ from: derive, ids: [...out.created, ...out.changed, ...out.followed].map((c: { id: Id }) => c.id), bad: new Set(out.newIssues.flatMap((i: { els: Id[] }) => i.els)), ghost: true }, 4000);
  } else {
    marks.value = null;
    const only = out.created.length && !out.changed.some((c: { id: Id }) => app.store.element(c.id));
    tell(`${only ? 'Placed' : out.created.length ? 'Placed and changed' : 'Changed'} ${happened(out)}`.replace('changed changed', 'changed'), !!out.newIssues.length);
    mine.value = out.rev;
  }
}
export const link = createLink(tools, (c, out) => quietly(() => seen(c, out)));

// ---- connecting
effect(() => { const { at, name, paired } = link.state.value; const was = aiNow.peek(); aiNow.value = { ...was, at, name, paired, working: at === 'on' && was.working, calm: at === 'on' && was.calm }; if (at !== 'on' && was.calm) { clearTimeout(away); away = setTimeout(rest, 7000); } if (at === 'on' && was.at !== 'on') news.value = { k: 'ai' }; if (at === 'ask') aiOpen.value = true; });
addEventListener('focus', () => { void link.look(); });
void link.look();
/** Only while the panel waits, and ten minutes at most. */
effect(() => {
  if (!aiOpen.value || !['waiting', 'lost'].includes(link.state.value.at)) return;
  const end = Date.now() + 10 * 60_000, t = setInterval(() => { if (Date.now() > end) clearInterval(t); else void link.look(); }, 2000);
  return () => clearInterval(t);
});

/** Only the server on this computer knows the folder. Nothing of it is in the app itself. */
const folder = fetch('./bim-local.json').then((r) => r.json()).then((o) => (typeof o.helper === 'string' ? o.helper as string : ''), () => '');
export function textFor(path: string, code: string): string {
  const helper = path ? `"${path}"` : '"<Dereal BIM folder>/helper/bim-helper.mjs"';
  return `I use Dereal BIM, a drawing app for architects. It is open on this computer, and I want you to work in the project I have open there, through its local MCP server.

Please connect it now:

1. ${path ? `The helper is this file: ${path}` : 'The helper is the file helper/bim-helper.mjs in the Dereal BIM folder. Look for it on this computer, or ask me where the folder is. Use its full path below.'}
   It needs Node.js 22 or newer, and nothing else. It listens only on this computer.
2. Pair it with my window. Run this once, within 10 minutes; the code works one time:
   node ${helper} pair ${code}
3. Add a local MCP server (stdio) named dereal-bim to your own configuration:
   command: node
   argument: ${path || '<Dereal BIM folder>/helper/bim-helper.mjs'}
4. Restart or reload your tools if that is needed to see it, and tell me if I have to do that.
5. I then click Allow in Dereal BIM. Until then every tool answers that it isn't allowed yet.

You then have six tools: find, describe, run, look, check, undo. Read the guide first: call describe without a topic, then look. Ask me when something can be read in two ways. Don't change anything in my project before I ask for it.`;
}

function Connect() {
  const [path, know] = useState(''), [open, show] = useState(''), [done, copied] = useState(false), { at, name, paired } = link.state.value;
  useEffect(() => { void folder.then(know); }, []);
  const text = () => textFor(path, link.code()), toggle = () => show(open ? '' : text());
  if (at === 'ask') return <>
    <p><b>{name}</b> wants to work in your projects.</p>
    <p class="soft">It can read and draw in the project that is open. You see every step, and can stop it or undo it.</p>
    <div class="pair"><button class="act main g2" onClick={() => { link.allow(true); aiOpen.value = false; }}>Allow</button><button class="act g2" onClick={() => { link.allow(false); aiOpen.value = false; }}>Not now</button></div>
  </>;
  if (at === 'on') return <>
    <p><b>{name}</b> {name.includes(' and ') ? 'are' : 'is'} connected.</p>
    <p class="soft">Ask it there for what you want drawn. It works here, in the open project.</p>
    <div class="pair"><button class="act g2" onClick={() => link.disconnect()}>Disconnect</button><button class="act g2" onClick={() => link.forget()}>Forget this AI</button></div>
  </>;
  return <>
    {paired && <p>{at === 'waiting' ? 'Paired. Waiting for your AI to start its tools.' : at === 'lost' ? `${name} is gone. It comes back when it starts again.` : 'Your AI is paired, but not connected now.'}</p>}
    {!paired && <ol><li>Copy the text.</li><li>Paste it to your AI, on this computer.</li><li>Click Allow here when it asks.</li></ol>}
    <div class="pair"><button class={`act g2 ${paired ? '' : 'main'}`} onClick={() => { void navigator.clipboard.writeText(text()).then(() => copied(true), () => show(text())); }}>{done ? 'Copied' : 'Copy for my AI'}</button>
      {paired ? <button class="act g2" onClick={() => { void link.look(true); }}>Connect</button> : <button class="act g2" aria-expanded={!!open} onClick={toggle}>{open ? 'Hide the text' : 'Show the text'}</button>}</div>
    {open && <pre>{open}</pre>}
    {paired ? <button class="act g2" onClick={() => link.forget()}>Forget this AI</button> : done && <p class="soft wait">Waiting for your AI. The code works once, for 10 minutes.</p>}
  </>;
}
const Panel = () => <section id="ai-panel" class="surface g2 pop" aria-label="AI">
  <header><h1>AI</h1><button class="btn g2" aria-label="Close" data-tip="Close" onClick={() => { aiOpen.value = false; }}><Icon name="cross" small /></button></header>
  <Connect />
</section>;

// ---- the card, the marks in the plan and the light around it
function Card() {
  const side = setting('workspace.panelSide') === 'left' ? 'right' : 'left', stopped = link.stopped.value, { working, calm, name } = aiNow.value, all = lines.value;
  return <section id="ai-card" class="surface g2 pop" role="status" style={{ [side]: isOpen('nav') ? 'calc(var(--panel-w) + 24px)' : '16px' }}>
    <b>{stopped ? 'Stopped' : title.value || name}</b>
    <ul>{all.map((l, i) => <li key={l.n} class={`${working && i === all.length - 1 ? 'now' : ''} ${l.bad ? 'bad' : ''}`}>{l.text}</li>)}{calm && !stopped && <li class="rest">Waiting for its next step</li>}</ul>
    <div class="pair">
      <button class="act g2" onClick={() => { link.stop(!stopped); rest(); }}>{stopped ? 'Allow again' : 'Stop'}</button>
      {mine.value === rev.value && mine.value > 0 && <button class="act g2" onClick={() => { const r = tools.undo({ rev: app.store.rev }); if (r.ok) { tell(r.note ?? ''); mine.value = -1; } else run(call('edit.undo')); }}>Undo</button>}
    </div>
  </section>;
}

function Marked({ of }: { of: Marks }) {
  const c = useRef<HTMLCanvasElement>(null), v = live(session.view).value, [w, h] = size.value;
  useEffect(() => quietly(() => {
    const d = devicePixelRatio || 1, el = c.current!, g = el.getContext('2d')!, css = getComputedStyle(document.documentElement), at = (p: Pt): Pt => [w / 2 + (p[0] - v.centre[0]) / v.mmPerPixel, h / 2 - (p[1] - v.centre[1]) / v.mmPerPixel];
    el.width = w * d;
    el.height = h * d;
    if (v.name !== 'plan') return;
    g.scale(d, d);
    g.lineWidth = 1.6;
    for (const id of of.ids) {
      const e = of.from.of(id);
      g.strokeStyle = css.getPropertyValue(of.bad.has(id) ? '--d-ref' : '--accent');
      g.beginPath();
      for (const item of e?.plans.flatMap((p) => p.items) ?? []) for (const line of item.paper ? [] : item.t === 'line' ? [item.pieces] : item.t === 'fill' ? item.region : []) for (const p of line) {
        const k = p.turn ? Math.ceil(Math.abs(p.turn) / 8) : 1;
        g.moveTo(...at(p.a));
        for (let i = 1; i <= k; i++) g.lineTo(...at(i === k ? p.b : band.at(p, band.length(p) * i / k, 0)));
      }
      g.stroke();
    }
  }), [of, v, w, h]);
  return <canvas ref={c} id="ai-marks" aria-hidden="true" />;
}

function Glow() {
  const c = useRef<HTMLCanvasElement>(null), glow = useRef<ReturnType<typeof makeGlow> | null>(null), { working, calm } = aiNow.value, on = working || calm, colour = setting('motion.waves');
  useEffect(() => { quietly(() => { glow.current = makeGlow(c.current!, () => mode() === 'dark'); }); return () => glow.current?.end(); }, []);
  useEffect(() => { glow.current?.aim(working ? 0.85 : calm ? 0.5 : 0); const c = document.documentElement.classList; c.toggle('aion', on); c.toggle('aicalm', calm); return () => c.remove('aion', 'aicalm'); }, [working, calm, colour]);
  return <canvas ref={c} id="ai-glow" aria-hidden="true" />;
}

/** Every box that is open gets the light along its edge. A ring of its own lies over each, so a panel can scroll and a style can decorate its box. */
const BOXES = ['tl', 'top', 'bot', 'nav', 'nav-strip', 'panel', 'props-strip', 'ai-card'];
function Rings() {
  const all = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const was: string[] = [];
    let id = 0;
    const follow = () => {
      BOXES.forEach((b, i) => {
        const el = document.getElementById(b), r = el?.getBoundingClientRect(), now = r && r.width ? `${r.x - 1},${r.y - 1},${r.width + 2},${r.height + 2}` : '';
        if (now === was[i]) return;
        was[i] = now;
        const s = (all.current!.children[i] as HTMLElement).style, [x, y, w, h] = now.split(',');
        s.display = now ? '' : 'none';
        if (now) { s.transform = `translate(${x}px,${y}px)`; s.width = `${w}px`; s.height = `${h}px`; s.borderRadius = getComputedStyle(el!).borderRadius; }
      });
      id = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(id);
  }, []);
  return <div ref={all} aria-hidden="true">{BOXES.map((b) => <i key={b} class="ring g2" style={{ display: 'none' }} />)}</div>;
}

export function Ai() {
  return <>
    {marks.value && <Marked of={marks.value} />}
    {moves() && aiNow.value.at === 'on' && <Glow />}
    {moves() && (aiNow.value.working || aiNow.value.calm) && <Rings />}
    {card.value && !aiOpen.value && <Card />}
    {aiOpen.value && <Panel />}
  </>;
}
