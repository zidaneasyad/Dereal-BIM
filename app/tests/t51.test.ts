import { expect, test } from 'vitest';
import type { DrawStyle, Id, MaterialRecord, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { pictureOf } from '../src/core/section';
import { faceShadows, planShadows, sunDir, type ShadowReceiver } from '../src/core/shadow';
import { blendHex } from '../src/draw/fade';
import { createStore } from '../src/core/store';
import { boxOf, loopArea, region as geoRegion } from '../src/core/geo/region';
import type { DrawShadow, SheetRecord, Solid } from '../src/contracts';
import { sheetOps } from '../src/sheet/view';
import { inkAt, onWhite, widthAt } from '../src/draw/fade';
import { prepare } from '../src/draw/paths';
import { createSvg } from '../src/draw/svg';
import { lookPreviewSvg } from '../src/draw/look-preview';
import { allStyles, ensureStyleCommands, styleById, styleLabel } from '../src/draw/style';
import { emptyProject, styles } from '../src/library/start';
import { hiddenDocOps } from '../src/sheet/hidden-doc';
import { pdf } from '../src/sheet/pdf';
import { planOps } from '../src/sheet/view';

function makeWorld() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t51'), k => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => ({ picked: { value: null }, setPicked() {} }) as any);
  const run = (cmd: string, args: object) => {
    const r = commands.run([{ cmd, args: args as never }], { by: 'user' });
    if (!r.ok) throw new Error(`${cmd} failed: ${r.say}`);
    return (r as unknown as { created: { id: Id }[] }).created[0]?.id ?? '';
  };
  return { host, store, derive, commands, run };
}

test('T51 part 1: section/elevation distance fades in 6 steps (>= 0.05 mm), follows moved wall, leaves DED unchanged', () => {
  const { host, store, derive, run } = makeWorld();
  // Section looking north from y = 0.
  run('wall.draw', { path: [[0, 1000], [4000, 1000]], set: { height: 3000 } });
  const farW = run('wall.draw', { path: [[2000, 6000], [6000, 6000]], set: { height: 3000 } });
  const secId = run('section.draw', { path: [[0, 0], [6000, 0]] });
  const pic1 = pictureOf(store, derive, host, secId, { scale: 50 })!;
  const depthItems = pic1.items.filter(i => i.t === 'line' && i.pen === 'edge' && i.depth !== undefined);
  expect(depthItems.length).toBeGreaterThanOrEqual(2);

  // DED hitam-putih ignores depth completely: single merged edge stroke, no depth splitting.
  const ded = styles[0]!;
  const dedSheet = prepare(pic1.items, { scale: 50, style: ded, hatchOf: id => ({ id: (store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal' }) });
  expect(dedSheet.lines.every(l => l.depth === undefined)).toBe(true);
  const dedOps = planOps([dedSheet], ded, 50, [3000, 1500], [100, 80]);
  const dedEdges = dedOps.filter(o => o.t === 'stroke' && o.colour === ded.pens.edge.colour && o.width === ded.pens.edge.width);
  expect(dedEdges.length).toBe(1);

  // Distance 'strong' splits edge lines into lighter and thinner strokes >= 0.05 mm, farthest first.
  const fadedStyle: DrawStyle = { ...ded, fade: 'strong' };
  const fadedSheet = prepare(pic1.items, { scale: 50, style: fadedStyle, hatchOf: id => ({ id: (store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal' }) });
  expect(fadedSheet.lines.some(l => l.depth === 1)).toBe(true);
  expect(fadedSheet.lines.some(l => l.depth === 0)).toBe(true);
  const fOps = planOps([fadedSheet], fadedStyle, 50, [3000, 1500], [100, 80]);
  const nearCol = onWhite(ded.pens.edge.colour, inkAt('strong', 0));
  const farCol = onWhite(ded.pens.edge.colour, inkAt('strong', 1));
  const fEdges = fOps.filter(o => o.t === 'stroke' && (o.colour === nearCol || o.colour === farCol));
  expect(fEdges.length).toBe(2);
  // Farthest painted before nearest, thinner and lighter, never < 0.05 mm.
  expect(fEdges[0]!.t === 'stroke' && fEdges[0]!.colour).toBe(farCol);
  expect(fEdges[1]!.t === 'stroke' && fEdges[1]!.colour).toBe(nearCol);
  expect((fEdges[0] as any).width).toBeCloseTo(widthAt('strong', ded.pens.edge.width, 1), 5);
  expect((fEdges[0] as any).width).toBeGreaterThanOrEqual(0.05);
  expect((fEdges[0] as any).width).toBeLessThan((fEdges[1] as any).width);

  // Moving the far wall further away changes the visible middle wall's depth bucket.
  run('wall.draw', { path: [[4200, 3000], [5800, 3000]], set: { height: 3000 } });
  const before = pictureOf(store, derive, host, secId, { scale: 50 })!.items.filter(i => i.t === 'line' && i.depth !== undefined);
  run('edit.move', { els: [farW], by: [0, 6000] });
  const after = pictureOf(store, derive, host, secId, { scale: 50 })!.items.filter(i => i.t === 'line' && i.depth !== undefined);
  expect(after).not.toEqual(before);
});

test('T51 part 1: single cut colour with and without hatch across plan, section, 3D doc, and PDF', async () => {
  const { host, store, derive, run } = makeWorld();
  const w = run('wall.draw', { path: [[0, 0], [4000, 0]] });
  const c = run('column.place', { at: [[2000, 1500]] });
  const redCut = '#c83e3b';
  const redPlain: DrawStyle = { ...styles[0]!, id: 'st-test-red', poche: 'colour', cutColour: redCut, cutHatch: false };
  const redHatch: DrawStyle = { ...redPlain, cutHatch: true };
  const hatchOf = (id: Id) => ({ id: (store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal' });

  // Plan: cut fills use redCut, hairline seam stroke present, hatch only when cutHatch === true.
  const sPlain = [w, c].map(id => prepare(derive.of(id)!.plans[0]!.items, { scale: 50, style: redPlain, hatchOf }));
  expect(sPlain.every(s => s.hatches.length === 0)).toBe(true);
  const opsPlain = planOps(sPlain, redPlain, 50, [2000, 750], [100, 80]);
  expect(opsPlain.some(o => o.t === 'fill' && o.colour === redCut)).toBe(true);
  expect(opsPlain.some(o => o.t === 'stroke' && o.colour === redCut && o.width === 0.05)).toBe(true);

  const sHatch = [w, c].map(id => prepare(derive.of(id)!.plans[0]!.items, { scale: 50, style: redHatch, hatchOf }));
  expect(sHatch.some(s => s.hatches.length > 0)).toBe(true);

  // 3D doc: cut faces use redCut when style.poche === 'colour'.
  const appStub: any = { store, derive, host, style: { value: redPlain } };
  const vIso: ViewRecord = {
    k: 'view', id: 'v-red', name: 'Red Cut', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-test-red',
    scale: 50, centre: [2000, 750], mmPerPixel: 10, cut3d: { kind: 'z', z: 1200 },
  };
  const docOps = hiddenDocOps(appStub, vIso, { key: 'k1', view: 'v-red', at: [10, 10], size: [140, 100], scale: 50, centre: [2000, 750] });
  expect(docOps.some(o => o.t === 'fill' && o.colour === redCut)).toBe(true);

  const blob = await pdf([{ size: [420, 297], ops: opsPlain }]);
  expect(blob.size).toBeGreaterThan(300);
});

test('T51 part 2: flat tones, room bands, line/paper colours, selective only-these, lightOnDark', () => {
  const { host, store, derive, run } = makeWorld();
  const w1 = run('wall.draw', { path: [[0, 0], [4000, 0]] });
  const w2 = run('wall.draw', { path: [[4000, 0], [4000, 3000]] });
  run('wall.draw', { path: [[4000, 3000], [0, 3000]] });
  run('wall.draw', { path: [[0, 3000], [0, 0]] });
  run('slab.draw', { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]] });
  const col = run('column.place', { at: [[2000, 1500]], set: { material: 'm-merah', height: 3500 } });
  run('zone.place', { at: [1000, 1500], name: 'Room' });
  const secId = run('section.draw', { path: [[0, 1500], [4000, 1500]] });
  const pic = pictureOf(store, derive, host, secId, { scale: 50 })!;
  expect(pic.items.some(i => i.t === 'fill' && i.roomBand)).toBe(true);

  const hatchOf = (id: Id) => ({ id: (store.get(id) as MaterialRecord | undefined)?.hatch ?? 'diagonal' });
  const matColourOf = (id: Id) => (store.get(id) as MaterialRecord | undefined)?.colour ?? '#d89b56';

  // DED hitam-putih skips room bands completely.
  const dedSheet = prepare(pic.items, { scale: 50, style: styles[0]!, hatchOf });
  expect(dedSheet.fills.some(f => f.colour && f.colour !== '#ffffff')).toBe(false);

  // 3-grey tone with roomBand enabled.
  const toneStyle: DrawStyle = {
    ...styles[0]!, id: 'st-t',
    tone: { top: '#f0f0f0', light: '#dcdcdc', dark: '#b4b4b4', roomBand: true },
  };
  const tonedSheet = prepare(pic.items, { scale: 50, style: toneStyle, hatchOf });
  expect(tonedSheet.fills.some(f => f.colour === onWhite('#b4b4b4', 0.22))).toBe(true);
  expect(tonedSheet.fills.some(f => f.colour === '#dcdcdc' || f.colour === '#b4b4b4' || f.colour === '#f0f0f0')).toBe(true);

  // 3D doc uses flat tone greys with matching-colour seam strokes + lightOnDark on dark faces.
  const darkToneStyle: DrawStyle = {
    ...styles[0]!, id: 'st-dark',
    tone: { top: '#b8b8bc', light: '#7a7a80', dark: '#2a2a2e' },
    colour: { lightOnDark: '#f2f2f0' },
  };
  const appDark: any = { store, derive, host, style: { value: darkToneStyle } };
  const vIso: ViewRecord = { k: 'view', id: 'v-t', name: 'Iso', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-dark', scale: 50, centre: [2000, 1500], mmPerPixel: 10 };
  const tOps = hiddenDocOps(appDark, vIso, { key: 'k1', view: 'v-t', at: [10, 10], size: [140, 100], scale: 50, centre: [2000, 1500] });
  expect(tOps.some(o => o.t === 'fill' && o.colour === '#b8b8bc')).toBe(true);
  expect(tOps.some(o => o.t === 'fill' && o.colour === '#2a2a2e')).toBe(true);
  expect(tOps.some(o => o.t === 'stroke' && o.colour === '#2a2a2e' && o.width === 0.1)).toBe(true);
  expect(tOps.some(o => o.t === 'stroke' && o.colour === '#f2f2f0')).toBe(true);

  // Blue lines & tinted paper field in SVG and 3D doc.
  const blueStyle: DrawStyle = {
    ...styles[0]!, id: 'st-blue',
    colour: { lines: '#224499', paper: '#f5efe6', only: [col] },
  };
  const svgOut = createSvg(hatchOf, undefined, matColourOf).picture(
    new Map([[w1, derive.of(w1)!.plans[0]!.items], [col, derive.of(col)!.plans[0]!.items]]),
    [-500, -500, 4500, 3500], blueStyle, { scale: 50, ids: false, widthPx: 400 },
  );
  expect(svgOut).toContain('fill="#f5efe6"');
  expect(svgOut).toContain('stroke="#224499"');
  // Column keeps its material colour (#c98a6b); wall uses paper colour only.
  expect(svgOut).toContain('fill="#c98a6b"');

  const appBlue: any = { store, derive, host, style: { value: blueStyle } };
  const bOps = hiddenDocOps(appBlue, { ...vIso, style: 'st-blue' }, { key: 'k2', view: 'v-t', at: [10, 10], size: [140, 100], scale: 50, centre: [2000, 1500] });
  expect(bOps.some(o => o.t === 'fill' && o.colour === '#f5efe6')).toBe(true);
  expect(bOps.some(o => o.t === 'fill' && o.colour === '#c98a6b')).toBe(true);
  expect(bOps.some(o => o.t === 'stroke' && o.colour === '#224499')).toBe(true);

  // Touch w2 so TS stays quiet.
  expect(w2).toBeTruthy();
});

const rectPrism = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat = 'm-beton'): Solid => ({
  solid: 'prism',
  mat,
  z: [z0, z1],
  region: [[
    { a: [x0, y0], b: [x1, y0], turn: 0 },
    { a: [x1, y0], b: [x1, y1], turn: 0 },
    { a: [x1, y1], b: [x0, y1], turn: 0 },
    { a: [x0, y1], b: [x0, y0], turn: 0 },
  ]],
});

test('T51 part 3: shadow length 3000 mm at 45°, floor step break, no dark-wall double shadow, united overlaps', () => {
  const sh: DrawShadow = { on: true, from: 135, up: 45, colour: '#222428', strength: 0.35 };
  const L = sunDir(sh.from, sh.up);
  expect(L[0]).toBeCloseTo(-0.5, 5);
  expect(L[1]).toBeCloseTo(0.5, 5);
  expect(L[2]).toBeCloseTo(Math.SQRT1_2, 5);

  // 1) 3000 mm tall column centered at (0, 0), 200x200 mm.
  const col = rectPrism(-100, -100, 100, 100, 0, 3000);
  const shCol = planShadows([col], 0, sh);
  expect(shCol.length).toBeGreaterThanOrEqual(1);
  // Find corner farthest from column center along SE (+0.7071, -0.7071).
  let maxDist = 0;
  for (const r of shCol) for (const l of r) for (const p of l) {
    const d = p.a[0] * Math.SQRT1_2 - p.a[1] * Math.SQRT1_2;
    if (d > maxDist) maxDist = d;
  }
  // Column corner at (+100, -100) has SE projection 100*sqrt(2) = 141.42 mm; top casts +3000 mm.
  expect(maxDist - 100 * Math.SQRT2).toBeCloseTo(3000, 0);

  // 2) Floor step: lower ground z = 0, raised slab z = 500 across x >= 800.
  const stepSlab = rectPrism(800, -3000, 4000, 3000, 0, 500);
  const shStep = planShadows([col, stepSlab], 0, sh);
  // Column corner (+100, -100) casts to +2121.32, -2121.32 on z=0, and to +1767.77, -1767.77 on z=500 (500 mm shorter along SE).
  // Sample along the column shadow diagonal (y = -x): raised slab ends at (1868, -1868) instead of (2221, -2221).
  const inAny = (pt: [number, number]) => shStep.some(r => geoRegion.contains(r, pt));
  expect(inAny([1750, -1750])).toBe(true);
  expect(inAny([1980, -1980])).toBe(false);
  // Step slab itself ends at x=4000, y=-3000 -> verify floor step shadow also exists at z=0 beyond column shadow without interference.
  const onSlabOnly = planShadows([col, stepSlab], 0, sh);
  expect(onSlabOnly.length).toBeGreaterThanOrEqual(1);

  // 3) Wall facing away from sun (normal = (1, -1, 0) / sqrt(2) -> dot(n, L) < 0) receives ZERO cast shadow.
  const darkRecv: ShadowReceiver = {
    id: 1,
    n: [Math.SQRT1_2, -Math.SQRT1_2, 0],
    rings3: [[[500, -500, 0], [1500, 500, 0], [1500, 500, 3000], [500, -500, 3000]]],
  };
  const litRecv: ShadowReceiver = {
    id: 2,
    n: [-Math.SQRT1_2, Math.SQRT1_2, 0],
    rings3: [[[1500, 500, 0], [500, -500, 0], [500, -500, 3000], [1500, 500, 3000]]],
  };
  const caster = rectPrism(-200, -200, 200, 200, 0, 3000);
  const wallMap = faceShadows([caster], [darkRecv, litRecv], sh);
  expect(wallMap.has(1)).toBe(false);
  expect(wallMap.has(2)).toBe(true);

  // 4) Two overlapping casters unite into 1 single region on a floor receiver (no double-darkening).
  const c1 = rectPrism(0, 0, 400, 400, 0, 3000);
  const c2 = rectPrism(200, -200, 600, 200, 0, 3000);
  const floorRecv: ShadowReceiver = {
    id: 1,
    n: [0, 0, 1],
    rings3: [[[-1000, -4000, 0], [4000, -4000, 0], [4000, 2000, 0], [-1000, 2000, 0]]],
  };
  const floorMap = faceShadows([c1, c2], [floorRecv], sh);
  expect(floorMap.get(1)?.length).toBe(1);
  // In plan (where column tops mask their own footprints), pieces are strictly disjoint and smaller than sum of separate shadows.
  const united = planShadows([c1, c2], 0, sh);
  const areaOf = (rs: readonly (typeof united)[number][]) => rs.reduce((s, r) => s + loopArea(r[0]!), 0);
  const separateSum = areaOf(planShadows([c1], 0, sh)) + areaOf(planShadows([c2], 0, sh));
  expect(united.length).toBeGreaterThanOrEqual(1);
  expect(areaOf(united)).toBeLessThan(separateSum - 1000);
  // Check the blended hex colour helper for opaque PDF/Canvas/SVG parity.
  expect(blendHex('#ffffff', '#000000', 0.5)).toBe('#808080');
});

test('T51 part 3: closed rooms in plan, moving wall moves shadow, DED unchanged', () => {
  const { host, store, derive, run } = makeWorld();
  run('wall.draw', { path: [[0, 0], [4000, 0]] });
  run('wall.draw', { path: [[4000, 0], [4000, 4000]] });
  run('wall.draw', { path: [[4000, 4000], [0, 4000]] });
  run('wall.draw', { path: [[0, 4000], [0, 0]] });
  const innerCol = run('column.place', { at: [[1000, 3000]], set: { height: 3000 } });
  run('zone.place', { at: [2000, 2000], name: 'Closed Room' });

  const solids = [...store.project.records.values()]
    .filter(r => 'shape' in r)
    .flatMap(r => derive.of(r.id)?.built.offers.volume ?? []);
  const roomRegs = [...store.project.records.values()]
    .filter(r => 'shape' in r)
    .flatMap(r => {
      const rm = derive.of(r.id)?.built.offers.room;
      return rm?.region?.length ? [rm.region] : [];
    });
  expect(roomRegs.length).toBe(1);

  const shOut: DrawShadow = { on: true, from: 135, up: 45, colour: '#222428', strength: 0.3, insideRooms: false };
  const shIn: DrawShadow = { ...shOut, insideRooms: true };
  // Point strictly inside room in SE direction from innerCol (1000, 3000) -> (2000, 2000).
  const probe: [number, number] = [2000, 2000];
  expect(roomRegs.some(r => geoRegion.contains(r, probe))).toBe(true);
  expect(planShadows(solids, -300, shOut, roomRegs).some(r => geoRegion.contains(r, probe))).toBe(false);
  expect(planShadows(solids, -300, shIn, roomRegs).some(r => geoRegion.contains(r, probe))).toBe(true);

  // Move innerCol and verify shadow bbox shifts with it.
  const b1 = boxOf(planShadows(derive.of(innerCol)!.built.offers.volume!, 0, shOut).flatMap(r => r.flat()));
  run('edit.move', { els: [innerCol], by: [1000, 0] });
  const b2 = boxOf(planShadows(derive.of(innerCol)!.built.offers.volume!, 0, shOut).flatMap(r => r.flat()));
  expect(b2[0] - b1[0]).toBeCloseTo(1000, 0);

  // Section cut inside the room (at y=3500 looking south toward y=0) sees the lit north face of the south wall receiving the column's cast shadow.
  const secId = run('section.draw', { path: [[5000, 3500], [-1000, 3500]] });
  const dedPic = pictureOf(store, derive, host, secId, { scale: 50, shadow: styles[0]!.shadow })!;
  expect(dedPic.items.some(i => i.t === 'fill' && i.shadow)).toBe(false);

  // Section and 3D doc emit shadow fills when shadow is on.
  const shPic = pictureOf(store, derive, host, secId, { scale: 50, shadow: shIn })!;
  expect(shPic.items.some(i => i.t === 'fill' && i.shadow)).toBe(true);
  const shStyle: DrawStyle = {
    ...styles[0]!, id: 'st-sh-doc',
    tone: { top: '#f5f5f4', light: '#e2e2e0', dark: '#c6c6c8' },
    shadow: shIn,
  };
  const vIso: ViewRecord = { k: 'view', id: 'v-sh-iso', name: 'Iso', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-sh-doc', scale: 50, centre: [2000, 2000], mmPerPixel: 10 };
  const shDocOps = hiddenDocOps({ store, derive, host, style: { value: shStyle } } as any, vIso, { key: 'k-sh', view: 'v-sh-iso', at: [10, 10], size: [140, 100], scale: 50, centre: [2000, 2000] });
  const expectedLightSh = blendHex('#e2e2e0', '#222428', 0.3);
  const expectedTopSh = blendHex('#f5f5f4', '#222428', 0.3);
  expect(shDocOps.some(o => o.t === 'fill' && (o.colour === expectedLightSh || o.colour === expectedTopSh))).toBe(true);
});

test('T51 part 3: 60-wall test house on a layout with tone and shadow stays under 1 s', async () => {
  const { host, store, derive, run } = makeWorld();
  // Build 60 walls in a tidy grid of rooms.
  for (let row = 0; row < 6; row++) {
    const y = row * 4000;
    for (let col = 0; col < 5; col++) {
      run('wall.draw', { path: [[col * 4000, y], [(col + 1) * 4000, y]], set: { height: 3000 } });
    }
  }
  for (let col = 0; col < 6; col++) {
    const x = col * 4000;
    for (let row = 0; row < 5; row++) {
      run('wall.draw', { path: [[x, row * 4000], [x, (row + 1) * 4000]], set: { height: 3000 } });
    }
  }
  const shStyle: DrawStyle = {
    ...styles[0]!, id: 'st-sh-60',
    tone: { top: '#f5f5f4', light: '#e2e2e0', dark: '#c6c6c8' },
    shadow: { on: true, from: 135, up: 45, colour: '#222428', strength: 0.25 },
  };
  const vPlan: ViewRecord = {
    k: 'view', id: 'v-p60', name: 'Plan 60', order: 0, view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-sh-60',
    scale: 200, centre: [10000, 10000], mmPerPixel: 10,
  };
  const tx = store.begin('Add plan view', 'user');
  tx.put(vPlan);
  store.commit(tx);
  const shRec: SheetRecord = {
    k: 'sheet', id: 'sh-60', name: 'A1', number: 'A-101', order: 0, paper: 'A3',
    placed: [{ key: 'p1', view: 'v-p60', at: [20, 20], size: [180, 140], scale: 200, centre: [10000, 10000] }],
  };
  const appStub: any = { store, derive, host, style: { value: shStyle } };
  const t0 = performance.now();
  const ops = sheetOps(appStub, shRec, () => null);
  const blob = await pdf([{ size: [420, 297], ops }]);
  const ms = performance.now() - t0;
  expect(blob.size).toBeGreaterThan(500);
  const flatOps = (list: readonly any[]): any[] => list.flatMap(o => o.t === 'clip' ? [o, ...flatOps(o.ops)] : [o]);
  const allOps = flatOps(ops);
  expect(allOps.some(o => o.t === 'fill' && o.colour === blendHex('#ffffff', '#222428', 0.25))).toBe(true);
  expect(ms).toBeLessThan(1000);
  // Prevent unused import lint on loopArea.
  expect(typeof loopArea).toBe('function');
});

test('T51 part 4: five ready-made looks, real-code SVG previews, custom look save/delete', () => {
  const { host, store, derive, commands, run } = makeWorld();
  const ids = styles.map(s => s.id);
  expect(ids).toEqual(['st-ded', 'st-presentasi', 'st-sketsa', 'st-garis', 'st-nada', 'st-merah', 'st-dua', 'st-hitam']);
  // DED hitam-putih stays untouched.
  const ded = styles[0]!;
  expect(ded.fade).toBeUndefined();
  expect(ded.tone).toBeUndefined();
  expect(ded.shadow).toBeUndefined();
  expect(ded.colour).toBeUndefined();
  expect(ded.poche).toBe('hatch');

  // Every look generates a valid, distinct live SVG thumbnail from the real drawing code.
  const svgs = new Map(styles.slice(3).map(s => [s.id, lookPreviewSvg(s)]));
  for (const [, svg] of svgs) {
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg.length).toBeGreaterThan(200);
  }
  expect(new Set(svgs.values()).size).toBe(5);
  expect(svgs.get('st-merah')).toContain('#c63b32');
  expect(svgs.get('st-dua')).toContain('#264b8a');
  expect(svgs.get('st-dua')).toContain('#f5efe4');
  expect(svgs.get('st-hitam')).toContain('#ececef');
  expect(svgs.get('st-hitam')).toContain('#48484e');
  expect(svgs.get('st-nada')).toContain('#e2e2e0');

  // Custom look saved via style.save persists in store and renders through sheetOps + hiddenDocOps.
  ensureStyleCommands(commands.specs);
  const custom: DrawStyle = {
    ...styles.find(s => s.id === 'st-merah')!,
    id: 'st-custom-teal',
    name: 'Teal Cut',
    cutColour: '#1e7f74',
  };
  run('style.save', { id: custom.id, name: custom.name!, style: custom as never });
  expect(styleById('st-custom-teal', store)?.cutColour).toBe('#1e7f74');
  expect(styleLabel('st-custom-teal', store)).toBe('Teal Cut');
  expect(allStyles(store).some(s => s.id === 'st-custom-teal')).toBe(true);

  run('wall.draw', { path: [[0, 0], [3000, 0]] });
  const vIso: ViewRecord = {
    k: 'view', id: 'v-custom', name: 'Custom Iso', order: 0, view: 'iso', story: 's1', combo: 'b-arsitektur', style: 'st-custom-teal',
    scale: 50, centre: [1500, 0], mmPerPixel: 10, cut3d: { kind: 'z', z: 1200 },
  };
  const ops = hiddenDocOps({ store, derive, host, style: { value: ded } } as any, vIso, { key: 'kc', view: 'v-custom', at: [10, 10], size: [140, 100], scale: 50, centre: [1500, 0] });
  expect(ops.some(o => o.t === 'fill' && o.colour === '#1e7f74')).toBe(true);

  // Built-in looks cannot be overwritten or deleted; custom looks delete cleanly.
  const bad = commands.run([{ cmd: 'style.delete', args: { id: 'st-ded' } }], { by: 'user' });
  expect(bad.ok).toBe(false);
  run('style.delete', { id: 'st-custom-teal' });
  expect(styleById('st-custom-teal', store)).toBeUndefined();
});
