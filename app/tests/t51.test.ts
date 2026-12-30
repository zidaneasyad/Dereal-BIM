import { expect, test } from 'vitest';
import type { DrawStyle, Id, MaterialRecord, ViewRecord } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { pictureOf } from '../src/core/section';
import { createStore } from '../src/core/store';
import { inkAt, onWhite, widthAt } from '../src/draw/fade';
import { prepare } from '../src/draw/paths';
import { createSvg } from '../src/draw/svg';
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
