/** The page's side of the link: looks for helpers on this computer, proves who we are, and passes their calls to the tools. Loaded only after a click on AI, or when an AI was allowed before. */
import { signal } from '@preact/signals';
import type { AiTools, Watchable } from '../contracts';

const FIRST = 47811, PORTS = 10, KEEP = 'bim-studio.ai', MINUTES = 10, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** What the browser keeps: the secret of the pairing, and the names I allowed. */
interface Kept { readonly id: string; readonly secret: string; readonly allowed: readonly string[] }
const read = (): Kept | null => { try { return JSON.parse(localStorage.getItem(KEEP) ?? 'null'); } catch { return null; } };
const write = (k: Kept | null) => { if (k) localStorage.setItem(KEEP, JSON.stringify(k)); else localStorage.removeItem(KEEP); };

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const fresh = () => hex(crypto.getRandomValues(new Uint8Array(16)));
async function mac(secret: string, text: string): Promise<string> {
  const bytes = (s: string) => new TextEncoder().encode(s), key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, bytes(text)));
}

export interface LinkState {
  /** off: nothing going on. waiting: the text was copied, or paired and waiting for the AI to start. ask: may it come in? on: it can work. lost: it was here and is gone. */
  readonly at: 'off' | 'waiting' | 'ask' | 'on' | 'lost';
  /** Who, as the AI program calls itself. Only ever shown as text. */
  readonly name: string;
  readonly paired: boolean;
}
export interface Call { readonly tool: keyof AiTools; readonly input: Record<string, any> }
export interface AiLink {
  readonly state: Watchable<LinkState>;
  /** I pressed Stop: reading goes on, changing doesn't. */
  readonly stopped: Watchable<boolean>;
  /** A code for the text to copy. It works once, for ten minutes. */
  code(): string;
  /** Looks once for an AI that is running. again: also when I ended the connection myself. */
  look(again?: boolean): Promise<void>;
  allow(yes: boolean): void;
  stop(on: boolean): void;
  disconnect(): void;
  forget(): void;
}
interface Peer { readonly port: number; readonly name: string; readonly token: string; readonly stream: EventSource }

export function createLink(tools: AiTools, seen: (call: Call, output: any) => void): AiLink {
  const state = signal<LinkState>({ at: 'off', name: '', paired: !!read() }), stopped = signal(false), peers = new Map<number, Peer>();
  let code = '', until = 0, looking: Promise<void> | null = null, turn: Promise<unknown> = Promise.resolve(), quiet = false;
  const post = async (port: number, path: string, body: object) => (await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: path.startsWith('/bye') })).json();
  const allowed = (p: Peer) => !!read()?.allowed.includes(p.name);

  function tell(gone = '') {
    const all = [...peers.values()], asks = all.find((p) => !allowed(p)), inside = all.filter(allowed), live = code && Date.now() < until;
    state.value = { paired: !!read(), ...(asks ? { at: 'ask', name: asks.name } : inside.length ? { at: 'on', name: [...new Set(inside.map((p) => p.name))].join(' and ') } : gone ? { at: 'lost', name: gone } : { at: live || (read() && state.peek().at === 'waiting') ? 'waiting' : 'off', name: '' }) };
  }

  async function answer(p: Peer, call: Call): Promise<unknown> {
    const no = (refused: string, say: string) => ({ ok: false, refused, say });
    if (!allowed(p)) return no('only-by-user', 'The user has not allowed this yet. Ask them to click Allow in Dereal BIM, then try again.');
    if (stopped.peek() && (call.tool === 'undo' || (call.tool === 'run' && !call.input.dry))) return no('only-by-user', 'The user stopped this. Ask them what they want; they can allow it again in Dereal BIM.');
    const f = tools[call.tool] as ((q: unknown) => unknown) | undefined;
    if (!f) return no('unknown-command', 'There is no such tool.');
    let out: any;
    try { out = await f(call.input); } catch (e) { out = no('failed', `That didn't work: ${e instanceof Error ? e.message : e}. Nothing was changed.`); }
    // What is shown of it never stands in the way of the answer.
    try { seen(call, out); } catch (e) { console.error(e); }
    return out;
  }

  /** One port: is it a helper, and do we know the same secret? */
  async function knock(port: number): Promise<void> {
    if (peers.has(port)) return;
    const kept = read(), nonce = fresh(), pairing = !!code && Date.now() < until;
    for (const way of [...(pairing ? ['code'] : []), ...(kept ? ['kept'] : [])]) {
      const secret = way === 'code' ? code.replace(/-/g, '') : kept!.secret;
      const h = await post(port, '/hello', { nonce, ...(way === 'code' ? { code: true } : { id: kept!.id }) });
      if (h.bim !== 1 || !h.known) continue;
      const both = `${nonce}:${h.nonce}`, r = await post(port, '/proof', { sid: h.sid, mac: await mac(secret, `page:${both}`) });
      if (r.mac !== await mac(secret, `helper:${both}`)) continue;
      if (way === 'code') {
        code = '';
        write({ id: r.id, secret: await mac(secret, `keep:${both}`), allowed: [] });
        state.value = { at: 'waiting', name: '', paired: true };
        return;
      }
      const stream = new EventSource(`http://127.0.0.1:${port}/events?token=${r.token}`), p: Peer = { port, name: String(r.name).slice(0, 40), token: r.token, stream };
      peers.set(port, p);
      stream.onmessage = (e) => {
        const { id, tool, input } = JSON.parse(e.data);
        // One after another, also from two AIs at once.
        turn = turn.then(() => answer(p, { tool, input: input ?? {} })).then((output) => post(port, `/reply?token=${p.token}`, { id, output })).catch(() => {});
      };
      stream.onerror = () => { stream.close(); if (peers.get(port) === p) { peers.delete(port); tell(p.name); } };
      return;
    }
  }

  const end = () => { for (const p of peers.values()) { p.stream.close(); void post(p.port, `/bye?token=${p.token}`, {}).catch(() => {}); } peers.clear(); };
  addEventListener('pagehide', end);

  return {
    state, stopped,
    code() {
      if (!code || Date.now() > until - 60_000) {
        const c = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => LETTERS[b % 32]).join('');
        code = `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
        until = Date.now() + MINUTES * 60_000;
      }
      quiet = false;
      if (!['on', 'ask', 'waiting'].includes(state.peek().at)) state.value = { ...state.peek(), at: 'waiting' };
      return code;
    },
    look(again) {
      if (again) quiet = false;
      if (quiet || (!read() && !code)) return Promise.resolve();
      return looking ??= Promise.allSettled(Array.from({ length: PORTS }, (_, i) => knock(FIRST + i))).then(() => { looking = null; if (peers.size || state.peek().at === 'waiting') tell(); });
    },
    allow(yes) {
      const k = read(), name = state.peek().name;
      if (yes && k) write({ ...k, allowed: [...new Set([...k.allowed, name])] });
      else { quiet = true; end(); }
      tell();
    },
    stop(on) { stopped.value = on; },
    disconnect() { quiet = true; end(); state.value = { at: 'off', name: '', paired: !!read() }; },
    forget() { end(); write(null); code = ''; stopped.value = false; state.value = { at: 'off', name: '', paired: false }; },
  };
}
