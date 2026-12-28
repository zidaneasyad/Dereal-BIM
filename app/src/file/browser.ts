import { createStore, del, entries, get, update } from 'idb-keyval';
import type { ProjectStore, Stamp, WriteResult } from '../contracts';

export async function sha256(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

interface Entry { bytes: Uint8Array; stamp: Stamp }

export function browserStore(): ProjectStore {
  const ok = typeof indexedDB !== 'undefined';
  const db = ok ? createStore('bim-studio', 'files') : undefined;
  return {
    name: 'browser',
    state: ok ? 'ready' : 'unavailable',
    connect: async () => ok,
    list: async () => (await entries<string, Entry>(db)).map(([path, e]) => ({ path, stamp: e.stamp })),
    drop: path => del(path, db),
    async read(path) {
      const e = await get<Entry>(path, db);
      if (!e) throw new Error(`No file ${path}`);
      return e;
    },
    async write(path, bytes, expected) {
      const stamp: Stamp = { modified: Date.now(), size: bytes.length, hash: await sha256(bytes) };
      let result: WriteResult = { ok: true, stamp };
      try {
        // Compare and write in one transaction, so two tabs can't both win.
        await update<Entry>(path, old => {
          const theirs = old?.stamp;
          if (theirs && theirs.hash !== stamp.hash && theirs.hash !== expected?.hash) {
            result = { ok: false, why: 'changed', now: theirs };
            return old;
          }
          return { bytes, stamp };
        }, db);
      } catch (e) {
        return { ok: false, why: 'failed', detail: String(e) };
      }
      return result;
    },
  };
}
