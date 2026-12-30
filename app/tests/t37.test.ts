import { expect, test } from 'vitest';
import type { ProjectStore, Stamp, StoredFile, WriteResult } from '../src/contracts';
import { createStore } from '../src/core/store';
import { sha256 } from '../src/file/browser';
import { format } from '../src/file/format';
import { createSync, isVersionError, type BaseHashStore } from '../src/file/sync';
import { emptyProject } from '../src/library/start';

function memStore(id: string, shared?: Map<string, { bytes: Uint8Array; stamp: Stamp }>): ProjectStore & { readonly id: string } {
  const files = shared ?? new Map<string, { bytes: Uint8Array; stamp: Stamp }>();
  let clock = 1_700_000_000_000;
  return {
    id,
    name: 'memory',
    state: 'ready',
    async drop() {},
    async connect() { return true; },
    async list(): Promise<readonly StoredFile[]> {
      return [...files.entries()].map(([path, f]) => ({ path, stamp: f.stamp }));
    },
    async read(path) {
      const f = files.get(path);
      if (!f) throw Object.assign(new Error(`No file ${path}`), { name: 'NotFoundError' });
      return { bytes: f.bytes.slice(), stamp: f.stamp };
    },
    async write(path, bytes, expected): Promise<WriteResult> {
      const cur = files.get(path);
      if (expected && cur && expected.hash !== cur.stamp.hash) return { ok: false, why: 'changed', now: cur.stamp };
      const stamp: Stamp = { hash: await sha256(bytes), size: bytes.length, modified: ++clock };
      files.set(path, { bytes: bytes.slice(), stamp });
      return { ok: true, stamp };
    },
  };
}

function memBase(): BaseHashStore {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, remove: (k) => { m.delete(k); } };
}

test('two addresses sharing one Drive folder never silently overwrite the newer version', async () => {
  const drive = new Map<string, { bytes: Uint8Array; stamp: Stamp }>();
  const sharedFolder = memStore('drive', drive);
  const path = 'House.dbim';

  // Initial project synced at both addresses
  const initBytes = await format.zip(format.write(emptyProject('House')));
  const initStamp: Stamp = { hash: await sha256(initBytes), size: initBytes.length, modified: 1_700_000_000_001 };
  drive.set(path, { bytes: initBytes, stamp: initStamp });

  const localA = memStore('addr-a');
  const localB = memStore('addr-b');
  await localA.write(path, initBytes, null);
  await localB.write(path, initBytes, null);
  const baseA = memBase();
  const baseB = memBase();
  baseA.set(`drive:${path}`, initStamp.hash!);
  baseB.set(`drive:${path}`, initStamp.hash!);

  const storeA = createStore(emptyProject('House'), () => undefined);
  const storeB = createStore(emptyProject('House'), () => undefined);

  const syncA = createSync(storeA, localA, path, { base: baseA });
  const syncB = createSync(storeB, localB, path, { base: baseB });
  syncA.attachFolder(sharedFolder);
  syncB.attachFolder(sharedFolder);
  await syncA.reconcile();
  await syncB.reconcile();

  // Address B edits and saves a newer version to Drive
  const txB = storeB.begin('Edit B', 'user');
  txB.put({ k: 'story', id: 's-b', name: 'Lantai 2', level: 3500, height: 3500 });
  storeB.commit(txB);
  await syncB.saveNow();

  // Address A edits independently and tries to save: must enter two-versions instead of overwriting B
  const txA = storeA.begin('Edit A', 'user');
  txA.put({ k: 'story', id: 's-a', name: 'Mezzanine', level: 2400, height: 2400 });
  storeA.commit(txA);
  await syncA.saveNow();

  expect(syncA.state.value.at).toBe('two-versions');
  const savedDrive = await sharedFolder.read(path);
  const decoded = format.read(await format.unzip(savedDrive.bytes), new Map());
  expect(decoded.ok).toBe(true);
  if (decoded.ok) {
    expect(decoded.project.records.has('s-b')).toBe(true);
    expect(decoded.project.records.has('s-a')).toBe(false);
  }
});

test('isVersionError matches missing hashed chunks and HTML login redirects', () => {
  expect(isVersionError(new TypeError('Failed to fetch dynamically imported module: https://example/assets/master-123.js'))).toBe(true);
  expect(isVersionError(new SyntaxError("Unexpected token '<'"))).toBe(true);
  expect(isVersionError(new Error('Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".'))).toBe(true);
  expect(isVersionError(new Error('Regular logic error'))).toBe(false);
});
