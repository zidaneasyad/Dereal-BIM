import type { AiLinkState } from '../app-types';
import type { AiTools } from '../contracts';
import { createAiTools, type AiDeps } from './tools';
import { createSemanticWhere } from './where';

const URL_BASE = 'http://127.0.0.1:47811';
const PAIR_KEY = 'bim-studio.ai-pair';
const enc = new TextEncoder();

interface StoredPair { readonly key: string; readonly code: string }
const loadPair = (): StoredPair | null => {
  try { const p = JSON.parse(localStorage.getItem(PAIR_KEY) ?? 'null'); return p?.key && p?.code ? p : null; } catch { return null; }
};
const savePair = (p: StoredPair) => { try { localStorage.setItem(PAIR_KEY, JSON.stringify(p)); } catch {} };
const cleanCode = (c: string) => c.replace(/[^A-Z0-9]/gi, '').toUpperCase();
const randHex = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export interface AiLink {
  connect(code?: string): Promise<void>;
  disconnect(): void;
}

export function createAiLink(deps: AiDeps, onState: (s: AiLinkState) => void): AiLink {
  const semanticWhere = createSemanticWhere(deps.core);
  deps.core.setWhere(semanticWhere);
  const ai: AiTools = createAiTools({ ...deps, core: { ...deps.core, where: semanticWhere } });
  let es: EventSource | null = null;
  let token: string | null = null;

  const stop = (next: AiLinkState = { at: 'off' }) => {
    es?.close();
    es = null;
    if (token) {
      fetch(`${URL_BASE}/bye?token=${token}`, { method: 'POST', keepalive: true }).catch(() => {});
      token = null;
    }
    onState(next);
  };

  if (typeof addEventListener === 'function') addEventListener('pagehide', () => stop());

  async function connect(rawCode?: string) {
    stop({ at: 'connecting' });
    const stored = loadPair();
    const clientNonce = randHex();
    let hello: { m: string; sid?: string; nonce?: string; needCode?: boolean; why?: string };
    try {
      const r = await fetch(`${URL_BASE}/hello`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ m: 'hello', v: 1, key: stored?.key ?? null, nonce: clientNonce }),
      });
      hello = await r.json();
      if (!r.ok || hello.m !== 'pair' || !hello.sid || !hello.nonce) {
        return onState({ at: 'error', say: hello.why || 'The AI helper rejected the connection.' });
      }
    } catch {
      return onState({ at: 'error', say: 'AI helper is not running on this computer (port 47811). Start it from your AI client first.' });
    }

    const code = rawCode ? cleanCode(rawCode) : !hello.needCode && stored ? cleanCode(stored.code) : '';
    if (!code) return onState({ at: 'pair' });
    if (code.length !== 12) return onState({ at: 'pair', error: 'Enter the 12-character code shown by the helper.' });

    const clientMac = await hmacHex(code, `client:${clientNonce}:${hello.nonce}`);
    let proof: { m: string; mac?: string; key?: string; token?: string; why?: string };
    try {
      const r = await fetch(`${URL_BASE}/proof`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ m: 'proof', sid: hello.sid, nonce: clientNonce, mac: clientMac }),
      });
      proof = await r.json();
      if (!r.ok || proof.m !== 'ready' || !proof.token || !proof.key || !proof.mac) {
        return onState({ at: 'pair', error: proof.why || 'Wrong pairing code.' });
      }
    } catch {
      return onState({ at: 'error', say: 'Lost contact with the AI helper during pairing.' });
    }

    const wantServer = await hmacHex(code, `server:${clientNonce}:${hello.nonce}`);
    if (proof.mac !== wantServer) return onState({ at: 'error', say: 'Helper verification failed. Refused connection.' });
    savePair({ key: proof.key, code });
    token = proof.token;

    const stream = new EventSource(`${URL_BASE}/events?token=${token}`);
    es = stream;
    stream.addEventListener('call', async (ev) => {
      let msg: { id: number; tool: keyof AiTools; input: unknown };
      try { msg = JSON.parse((ev as MessageEvent).data); } catch { return; }
      let output: unknown;
      try {
        const fn = ai[msg.tool] as (input: unknown) => unknown;
        if (typeof fn !== 'function') throw new Error(`Unknown tool: ${String(msg.tool)}`);
        output = await fn(msg.input ?? {});
      } catch (e) {
        output = { ok: false, refused: 'failed', say: e instanceof Error ? e.message : String(e) };
      }
      if (!token) return;
      fetch(`${URL_BASE}/reply?token=${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ m: 'reply', id: msg.id, output }),
      }).catch(() => {});
    });
    stream.onerror = () => {
      if (es === stream) stop({ at: 'error', say: 'AI helper disconnected.' });
    };
    onState({ at: 'on' });
  }

  return { connect, disconnect: () => stop({ at: 'off' }) };
}
