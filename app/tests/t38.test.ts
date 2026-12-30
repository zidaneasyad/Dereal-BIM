import { expect, test } from 'vitest';
import type { Loop, Pt, Solid } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { computeHidden, type HiddenCamera, type HiddenSolid } from '../src/core/hidden';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

const rect = (x0: number, y0: number, x1: number, y1: number): Loop => [
  { a: [x0, y0], b: [x1, y0], turn: 0 },
  { a: [x1, y0], b: [x1, y1], turn: 0 },
  { a: [x1, y1], b: [x0, y1], turn: 0 },
  { a: [x0, y1], b: [x0, y0], turn: 0 },
];

const boxSolid = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat = 'm-beton'): Solid => ({
  solid: 'prism', region: [rect(x0, y0, x1, y1)], z: [z0, z1], mat,
});

const ISO: HiddenCamera = {
  mode: 'iso',
  orbit: { around: 225, up: Math.atan(1 / Math.SQRT2) * 180 / Math.PI },
  centre: [500, 500],
  centreZ: 500,
  scale: 100,
  size: [200, 150],
};

test('T38 A: cube of 1000 in isometric has 9 visible equal-length edges and 3 visible faces', () => {
  const cube: HiddenSolid = { id: 'c1', solids: [boxSolid(0, 0, 1000, 1000, 0, 1000)] };
  const d = computeHidden([cube], ISO);
  expect(d.lines).toHaveLength(9);
  expect(d.faces).toHaveLength(3);
  const expected = 1000 * Math.sqrt(2 / 3) / 100; // ~8.165 mm
  for (const l of d.lines) {
    const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    expect(Math.abs(len - expected)).toBeLessThan(0.02);
  }
  const sil = d.lines.filter(l => l.kind === 'silhouette');
  const inner = d.lines.filter(l => l.kind === 'edge');
  expect(sil).toHaveLength(6);
  expect(inner).toHaveLength(3);
  const tones = new Set(d.faces.map(f => f.tone));
  expect(tones.size).toBeGreaterThanOrEqual(2);
});

test('T38 A: cube behind another cube stops cleanly at the front silhouette', () => {
  const front: HiddenSolid = { id: 'f', solids: [boxSolid(0, 0, 1000, 1000, 0, 1000)] };
  const back: HiddenSolid = { id: 'b', solids: [boxSolid(1000, 1000, 2000, 2000, -600, 400)] };
  const d = computeHidden([front, back], ISO);
  // Front cube has all 9 edges visible; back cube is partially occluded (no edge leaks inside front).
  const frontLines = d.lines.filter(l => l.el === 'f');
  const backLines = d.lines.filter(l => l.el === 'b');
  expect(frontLines).toHaveLength(9);
  expect(backLines.length).toBeGreaterThan(0);
  // No visible line midpoint of the back cube lands strictly inside any front-cube face.
  const frontOnly = computeHidden([front], ISO);
  const inFace = (rings: readonly (readonly Pt[])[], x: number, y: number) => {
    let ins = false;
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) ins = !ins;
    }
    return ins;
  };
  for (const l of backLines) {
    const mx = (l.a[0] + l.b[0]) / 2, my = (l.a[1] + l.b[1]) / 2;
    const insideAny = frontOnly.faces.some(f => inFace(f.rings, mx, my));
    expect(insideAny).toBe(false);
  }
});

test('T38 A: 4000 mm axis length in 1:100 isometric matches sqrt(2/3) * 4000 / 100', () => {
  const bar: HiddenSolid = { id: 'w1', solids: [boxSolid(0, 0, 4000, 150, 0, 3000)] };
  const d = computeHidden([bar], { ...ISO, centre: [2000, 75], centreZ: 1500 });
  const alongX = d.lines.filter(l => Math.abs(Math.abs(l.b3[0] - l.a3[0]) - 4000) < 1);
  expect(alongX.length).toBeGreaterThanOrEqual(2);
  const want = 4000 * Math.sqrt(2 / 3) / 100; // 32.66 mm
  for (const l of alongX) {
    const got = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    expect(Math.abs(got - want)).toBeLessThan(0.05);
  }
});

test('T38 A: perspective clips near plane cleanly without NaN or infinite coords', () => {
  const long: HiddenSolid = { id: 'room', solids: [boxSolid(-5000, -5000, 5000, 5000, 0, 3000)] };
  const cam: HiddenCamera = {
    mode: '3d',
    orbit: { around: 225, up: 10 },
    centre: [0, 0],
    centreZ: 1500,
    scale: 100,
    size: [140, 100],
  };
  const d = computeHidden([long], cam);
  expect(d.lines.length).toBeGreaterThan(0);
  for (const l of d.lines) {
    expect(Number.isFinite(l.a[0]) && Number.isFinite(l.a[1]) && Number.isFinite(l.b[0]) && Number.isFinite(l.b[1])).toBe(true);
  }
});

test('T38 A: curved prism shows silhouettes without internal facet lines', () => {
  const cyl: Loop = [
    { a: [0, 500], b: [0, -500], turn: 180 },
    { a: [0, -500], b: [0, 500], turn: 180 },
  ];
  const d = computeHidden([{ id: 'col', solids: [{ solid: 'prism', region: [cyl], z: [0, 3000], mat: 'm-beton' }] }], { ...ISO, centre: [0, 0], centreZ: 1500 });
  expect(d.lines.some(l => l.kind === 'silhouette')).toBe(true);
  // No vertical interior 'edge' lines across the curved surface
  const verticalInner = d.lines.filter(l => l.kind === 'edge' && Math.abs(l.b3[2] - l.a3[2]) > 2000);
  expect(verticalInner).toHaveLength(0);
});

test('T38 A: coplanar same-material touching solids suppress flush seam', () => {
  const a: HiddenSolid = { id: 'a', solids: [boxSolid(0, 0, 2000, 150, 0, 3000, 'm-bata')] };
  const b: HiddenSolid = { id: 'b', solids: [boxSolid(2000, 0, 4000, 150, 0, 3000, 'm-bata')] };
  const d = computeHidden([a, b], { ...ISO, centre: [2000, 75], centreZ: 1500 });
  const seam = d.lines.filter(l => Math.abs(l.a3[0] - 2000) < 1 && Math.abs(l.b3[0] - 2000) < 1);
  // Only the vertical outer corners might be absent; check there is no coplanar vertical seam line on the front face (y=0)
  const frontSeam = seam.filter(l => Math.abs(l.a3[1]) < 1 && Math.abs(l.b3[1]) < 1 && Math.abs(l.b3[2] - l.a3[2]) > 2000);
  expect(frontSeam).toHaveLength(0);
});

test('T38 A: horizontal cut at z=1200 produces cut cap face and cut lines', () => {
  const tall: HiddenSolid = { id: 't1', solids: [boxSolid(0, 0, 2000, 150, 0, 3000, 'm-beton')] };
  const d = computeHidden([tall], { ...ISO, centre: [1000, 75], centreZ: 600 }, { cut: { kind: 'z', z: 1200 } });
  const caps = d.faces.filter(f => f.cut);
  expect(caps.length).toBeGreaterThanOrEqual(1);
  expect(d.lines.some(l => l.kind === 'cut')).toBe(true);
  for (const l of d.lines) expect(Math.max(l.a3[2], l.b3[2])).toBeLessThanOrEqual(1200.5);
});

test('T38 A: 300 walls with openings stay under 2 seconds', () => {
  const host = createHost(findModules());
  const store = createStore(emptyProject('perf38'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const calls: { cmd: string; args: object }[] = [];
  for (let i = 0; i < 300; i++) {
    const col = i % 20, row = Math.floor(i / 20);
    const x = col * 3500, y = row * 3500;
    calls.push({ cmd: 'wall.draw', args: { path: [[x, y], [x + 3000, y]] } });
  }
  const res = commands.run(calls as never, { by: 'user' });
  if (!res.ok) throw new Error(res.say);
  const wIds = res.created.map(c => c.id);
  const openings: { cmd: string; args: object }[] = [];
  for (let i = 0; i < 60; i++) {
    openings.push({ cmd: 'window.place', args: { host: wIds[i * 5]!, dist: 1500 } });
  }
  const ro = commands.run(openings as never, { by: 'user' });
  if (!ro.ok) throw new Error(ro.say);

  const solids: HiddenSolid[] = [];
  for (const id of wIds) {
    const d = derive.of(id);
    if (d?.built.offers.volume?.length) solids.push({ id, solids: d.built.offers.volume });
  }
  const t0 = performance.now();
  const drawing = computeHidden(solids, { ...ISO, centre: [35000, 26000], centreZ: 1500, scale: 500 });
  const dt = performance.now() - t0;
  console.log(`T38 300 walls + 60 windows hidden-line: ${dt.toFixed(1)} ms (${drawing.lines.length} lines, ${drawing.faces.length} faces)`);
  expect(drawing.lines.length).toBeGreaterThan(100);
  expect(dt).toBeLessThan(2000);
});

test('T38 B: room with door/window/stair/roof, PDF has zero images, cache key ignores frame move, linked iso dim updates', async () => {
  const { hiddenDocCacheKey, hiddenDocOps } = await import('../src/sheet/hidden-doc');
  const { publish } = await import('../src/sheet/publish');
  const { sheetOps } = await import('../src/sheet/view');
  const { styles } = await import('../src/library/start');
  const host = createHost(findModules());
  const store = createStore(emptyProject('t38b'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return (r as unknown as { created: { id: string }[] }).created[0]?.id ?? '';
  };

  // Room 4000x3500 with door, window, stair, and roof
  const wSouth = run('wall.draw', { path: [[0, 0], [4000, 0]] });
  run('wall.draw', { path: [[4000, 0], [4000, 3500]] });
  run('wall.draw', { path: [[4000, 3500], [0, 3500]] });
  run('wall.draw', { path: [[0, 3500], [0, 0]] });
  run('door.place', { host: wSouth, dist: 1000 });
  const winId = run('window.place', { host: wSouth, dist: 2800 });
  run('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3500], [0, 3500]] });
  run('stair.draw', { path: [[500, 1200], [3200, 1200]] });
  run('roof.draw', { path: [[-300, -300], [4300, -300], [4300, 3800], [-300, 3800]] });

  const combo = [...store.project.records.values()].find(r => r.k === 'combo')!.id;
  const isoView = run('view.save', { name: 'Iso Luar', state: { view: 'iso', story: 's1', combo, style: 'st-ded', scale: 100, centre: [2000, 1750], centreZ: 1500, mmPerPixel: 10, orbit: { around: 225, up: 35.264 } } });
  const cutView = run('view.save', { name: 'Iso Cut', state: { view: 'iso', story: 's1', combo, style: 'st-ded', scale: 100, centre: [2000, 1750], centreZ: 600, mmPerPixel: 10, orbit: { around: 225, up: 35.264 }, cut3d: { kind: 'z', z: 1200 } } });
  const p3dView = run('view.save', { name: 'Perspective', state: { view: '3d', story: 's1', combo, style: 'st-ded', scale: 100, centre: [2000, 1750], centreZ: 1500, mmPerPixel: 10, orbit: { around: 225, up: 8 }, look3d: 'shaded', pattern3d: true } });
  // Find created view IDs from store since view.save uses tx.put
  const views = [...store.project.records.values()].filter(r => r.k === 'view') as any[];
  const vIso = views.find(v => v.name === 'Iso Luar')!;
  const vCut = views.find(v => v.name === 'Iso Cut')!;
  const v3d = views.find(v => v.name === 'Perspective')!;
  void isoView; void cutView; void p3dView;

  run('sheet.new', { name: '3D Sheet', paper: 'A3' });
  const sheet = [...store.project.records.values()].find(r => r.k === 'sheet' && (r as any).name === '3D Sheet') as any;
  const pIso = { key: 'k1', view: vIso.id, at: [25, 45] as const, size: [120, 90] as const, scale: 100 };
  const pCut = { key: 'k2', view: vCut.id, at: [155, 45] as const, size: [120, 90] as const, scale: 100 };
  const p3d = { key: 'k3', view: v3d.id, at: [285, 45] as const, size: [110, 90] as const, scale: 100 };
  const tx = store.begin('place', 'user');
  tx.put({ ...sheet, placed: [pIso, pCut, p3d] });
  store.commit(tx);

  const appLike: any = {
    store, derive, host,
    style: { value: styles[0]! },
    session: { settings: { get: () => false } },
  };

  // Cache key ignores frame move (at) and changes when window moves
  const kBefore = hiddenDocCacheKey(appLike, vIso, pIso);
  const kMovedFrame = hiddenDocCacheKey(appLike, vIso, { ...pIso, at: [80, 90] });
  expect(kMovedFrame).toBe(kBefore);
  const opsBefore = hiddenDocOps(appLike, vIso, pIso);
  expect(opsBefore.length).toBeGreaterThan(2);
  const opsCut = hiddenDocOps(appLike, vCut, pCut);
  expect(opsCut.some(o => o.t === 'fill' && o.colour === '#161617')).toBe(true);
  const ops3d = hiddenDocOps(appLike, v3d, p3d);
  expect(ops3d.length).toBeGreaterThan(2);

  // Move window -> layout cache key & vector ops change
  run('edit.move', { els: [winId], by: [-500, 0] });
  const kAfter = hiddenDocCacheKey(appLike, vIso, pIso);
  expect(kAfter).not.toBe(kBefore);
  const opsAfter = hiddenDocOps(appLike, vIso, pIso);
  expect(JSON.stringify(opsAfter)).not.toBe(JSON.stringify(opsBefore));

  // Scale bar + "1:100" frame caption present for Iso Luar & Iso Cut only, NOT Perspektif (title block holds the 3rd "1:100" at y <= 35)
  const updatedSheet = store.get(sheet.id) as any;
  const sOps = sheetOps(appLike, updatedSheet, p => (p.key === 'k1' ? opsAfter : p.key === 'k2' ? opsCut : ops3d));
  const frameScales = sOps.filter(o => o.t === 'text' && o.text === '1:100' && o.at[1] > 35);
  expect(frameScales).toHaveLength(2);
  expect(frameScales.some(o => o.t === 'text' && o.at[0] >= 285)).toBe(false);
  const scaleZeros = sOps.filter(o => o.t === 'text' && o.text === '0' && o.at[1] > 35);
  expect(scaleZeros).toHaveLength(2);
  expect(scaleZeros.some(o => o.t === 'text' && o.at[0] >= 285)).toBe(false);

  // Export PDF: zero /Subtype /Image, under 2 MB, real text present
  const blob = await publish(appLike, [sheet.id]);
  expect(blob.size).toBeGreaterThan(500);
  expect(blob.size).toBeLessThan(2 * 1024 * 1024);
  const pdfRaw = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
  expect(pdfRaw).not.toContain('/Subtype /Image');
  expect(pdfRaw).toContain('/Type /Page');

  // Linked true-length dimension in isometric: 4000 mm wall reads 4000, stretches to 5200 -> reads 5200
  const { axes } = await import('../src/view3d/orbit');
  const { r, up } = axes(vIso.orbit);
  const projIso = (p: readonly [number, number, number]): Pt => {
    const dx = p[0] - vIso.centre[0], dy = p[1] - vIso.centre[1], dz = p[2] - vIso.centreZ;
    return [dx * r[0] + dy * r[1] + dz * r[2], dx * up[0] + dy * up[1] + dz * up[2]];
  };

  // Opened from the layout it is a flat picture in the same plane: corners to catch, kept until something changes
  const { documentPicture } = await import('../src/sheet/hidden-doc');
  const flat = documentPicture(appLike, vIso), corner = projIso([4000, 0, 0]);
  expect(Math.min(...flat.points.map(q => Math.hypot(q[0] - corner[0], q[1] - corner[1])))).toBeLessThan(150);
  expect(documentPicture(appLike, vIso)).toBe(flat);
  run('edit.move', { els: [winId], by: [100, 0] });
  expect(documentPicture(appLike, vIso)).not.toBe(flat);
  const dm = run('dimension.draw', { points: [projIso([0, 0, 0]), projIso([4000, 0, 0])], line: projIso([2000, -1000, 0]), along: 'aligned', story: vIso.id });
  const dimText = () => derive.of(dm)!.plans.flatMap(p => p.items).flatMap(i => (i.t === 'text' ? [i.text] : []));
  expect(dimText()).toEqual(['4000']);
  run('edit.stretch', { part: `${wSouth}:end.end`, to: [5200, 0] });
  expect(dimText()).toEqual(['5200']);

  // Static check: no snapshot/shot/greyPicture left in view3d or sheet
  const raws = await Promise.all([
    import('../src/view3d/index.ts?raw'),
    import('../src/view3d/scene.ts?raw'),
    import('../src/sheet/view.ts?raw'),
    import('../src/sheet/publish.ts?raw'),
  ]);
  for (const mod of raws) {
    expect(mod.default).not.toMatch(/\bsnapshot\(|\bshot\(|\bgreyPicture\b/);
  }
});
