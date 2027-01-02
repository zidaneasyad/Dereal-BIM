import { describe, expect, test } from 'vitest';
import type { ArgValue, Id, PathShape } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { resolve } from '../src/core/resolve';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function open() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), k => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }], { by: 'user' }); if (!r.ok) throw new Error(`${cmd}: ${r.say}`); return r; };
  const q = (id: Id, key: string) => derive.of(id)!.built.quantities.find(x => x.key === key)?.value ?? 0;
  return { host, store, derive, run, q, shape: (id: Id) => store.element(id)!.shape as PathShape };
}

describe('T62.5: curtain wall', () => {
  test('a clicked size changes only itself, or all of them; the rest stays', () => {
    const m = open(), id = m.run('curtainwall.draw', { path: [[0, 0], [6000, 0]], set: { height: 3000 } }).created[0]!.id, scheme = m.host.modules.get('curtainwall')!.scheme!;
    const cols = () => scheme.sizes!(resolve(m.store, m.host, m.store.element(id)!), { z: [0, 3000], holes: [] }).filter(z => z.way === 'along'), wide = () => cols().map(z => Math.round(z.to - z.from));
    expect(wide()).toEqual([1200, 1200, 1200, 1200, 1200]);
    m.run('edit.settings', { els: [id], set: cols()[1]!.one(1500) as ArgValue });
    expect(wide()).toEqual([1200, 1500, 1200, 1200, 900]);
    // The last one takes from its neighbour.
    m.run('edit.settings', { els: [id], set: cols()[4]!.one(1000) as ArgValue });
    expect(wide()).toEqual([1200, 1500, 1200, 1100, 1000]);
    m.run('edit.settings', { els: [id], set: cols()[0]!.all(1000) as ArgValue });
    expect(wide()).toEqual([1000, 1000, 1000, 1000, 1000, 1000]);
    expect(m.q(id, 'length')).toBe(6000);
  });
});
