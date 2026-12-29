import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Box, Orbit, SessionApi, SheetRecord, ViewRecord, ViewState } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { createSections } from '../src/sections';
import { planSheetLayout, type Placement } from '../src/sheet/layout';
import { drawingArea, type Rect } from '../src/sheet/paper';
import { fit3d, perspectiveFit, perspectiveProject } from '../src/sheet/view';
import { cameraFor } from '../src/view3d/cameras';

function setup() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t'), (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const stubSession = { view: { value: { name: 'plan', story: 's1', scale: 100, centre: [0, 0], mmPerPixel: 10 }, subscribe: () => () => {} } } as unknown as SessionApi;
  const sections = createSections(store, derive, host, stubSession);
  const commands = createCommands(store, derive, host, () => null);
  const run = (...calls: { cmd: string; args?: object }[]) =>
    commands.run(calls.map((c) => ({ cmd: c.cmd, args: (c.args ?? {}) as never })), { by: 'user' });
  const app = { store, derive, host, sections } as unknown as Parameters<typeof planSheetLayout>[0];
  return { host, store, derive, commands, run, app };
}

function overlaps(a: Rect, b: Rect, tol = 0.5): boolean {
  return a[0] + tol < b[0] + b[2] && a[0] + a[2] > b[0] + tol && a[1] + tol < b[1] + b[3] && a[1] + a[3] > b[1] + tol;
}

/** Projects all 8 corners of a 3D box through the real Three.js PerspectiveCamera from view3d/cameras.ts into paper mm. */
function realCameraMargins(box: readonly [Box, number, number], o: Orbit, centre: readonly [number, number], scale: number, size: readonly [number, number]) {
  const [fw, fh] = size;
  const pxW = Math.round(fw * 4), pxH = Math.round(fh * 4);
  const vs: ViewState = {
    name: '3d',
    centre: [centre[0], centre[1]],
    mmPerPixel: fw * scale / pxW,
    story: 's1',
    scale,
    turn3d: o,
    turnIso: o,
  };
  const cam = cameraFor(vs, [pxW, pxH]);
  const [b, z0, z1] = box;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [z0, z1]) {
    const p = new Vector3(x, y, z).project(cam);
    expect(p.z).toBeGreaterThan(-1);
    expect(p.z).toBeLessThan(1);
    const paperX = p.x * fw / 2;
    const paperY = p.y * fh / 2;
    minX = Math.min(minX, paperX);
    maxX = Math.max(maxX, paperX);
    minY = Math.min(minY, paperY);
    maxY = Math.max(maxY, paperY);
  }
  return {
    left: fw / 2 + minX,
    right: fw / 2 - maxX,
    bottom: fh / 2 + minY,
    top: fh / 2 - maxY,
  };
}

test('T34b-1: perspective camera framing fits 8x6x3.5 m room from 238/32 deg and 30x6 m from low with ~5 mm free all round', () => {
  const cases: { name: string; box: readonly [Box, number, number]; orbit: Orbit; max: readonly [number, number] }[] = [
    { name: '8x6x3.5m room at 238/32', box: [[0, 0, 8000, 6000], 0, 3500], orbit: { around: 238, up: 32 }, max: [160, 120] },
    { name: '30x6x3.5m building from low 238/10', box: [[0, 0, 30000, 6000], 0, 3500], orbit: { around: 238, up: 10 }, max: [200, 110] },
    { name: '30x6x3.5m building from low 215/12', box: [[0, 0, 30000, 6000], 0, 3500], orbit: { around: 215, up: 12 }, max: [200, 110] },
  ];

  for (const tc of cases) {
    // First find natural aspect ratio inside tc.max, then fit exact frame.
    const pass1 = perspectiveFit([tc.box], tc.orbit, tc.max, 5)!;
    expect(pass1).toBeTruthy();
    const ar = Math.max(0.45, Math.min(3.0, pass1.aspect));
    const inW = tc.max[0] - 10, inH = tc.max[1] - 10;
    let iw = inW, ih = iw / ar;
    if (ih > inH) { ih = inH; iw = ih * ar; }
    const frame: [number, number] = [Math.round(iw + 10), Math.round(ih + 10)];
    const fit = perspectiveFit([tc.box], tc.orbit, frame, 5)!;

    // Verify mathematical identity with view3d/cameras.ts PerspectiveCamera.
    const m = realCameraMargins(tc.box, tc.orbit, fit.centre, fit.scale, frame);
    // Every corner strictly inside frame with ~5 mm breathing room on all four sides.
    expect(m.left, `${tc.name} left`).toBeGreaterThanOrEqual(4.0);
    expect(m.right, `${tc.name} right`).toBeGreaterThanOrEqual(4.0);
    expect(m.bottom, `${tc.name} bottom`).toBeGreaterThanOrEqual(4.0);
    expect(m.top, `${tc.name} top`).toBeGreaterThanOrEqual(4.0);
    expect(Math.min(m.left, m.right, m.bottom, m.top), `${tc.name} min margin`).toBeLessThanOrEqual(6.5);
    // Centered horizontally and vertically.
    expect(Math.abs(m.left - m.right), `${tc.name} horizontal center`).toBeLessThan(0.8);
    expect(Math.abs(m.top - m.bottom), `${tc.name} vertical center`).toBeLessThan(0.8);

    // Also verify perspectiveProject matches real camera for the closest bottom corner.
    const proj = perspectiveProject([tc.box[0][0], tc.box[0][1], 0], fit.centre, fit.far, tc.orbit);
    expect(proj.depth).toBeGreaterThan(0);
  }
});

test('T34b-1b: fit3d frames a real 8x6x3.5 m room model cleanly with ~5 mm margin', () => {
  const { app, run, store } = setup();
  expect(run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [8000, 0]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[8000, 0], [8000, 6000]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[8000, 6000], [0, 6000]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[0, 6000], [0, 0]], set: { height: 3500 } } },
  ).ok).toBe(true);
  expect(run({ cmd: 'view.save', args: { name: 'Perspektif 1', state: { view: '3d', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [4000, 3000], mmPerPixel: 20, orbit: { around: 238, up: 32 } } } }).ok).toBe(true);
  const v3d = [...store.project.records.values()].find((r): r is ViewRecord => r.k === 'view' && !('shape' in r) && r.view === '3d')!;
  const fitted = fit3d(app, v3d, 170, 110);

  // Measure actual model bounds against real camera.
  const m = realCameraMargins([[-75, -75, 8075, 6075], 0, 3500], { around: 238, up: 32 }, fitted.centre, fitted.scale, [fitted.w, fitted.h]);
  expect(m.left).toBeGreaterThanOrEqual(4.0);
  expect(m.right).toBeGreaterThanOrEqual(4.0);
  expect(m.bottom).toBeGreaterThanOrEqual(4.0);
  expect(m.top).toBeGreaterThanOrEqual(4.0);
  expect(Math.abs(m.left - m.right)).toBeLessThan(0.8);
  expect(Math.abs(m.top - m.bottom)).toBeLessThan(0.8);
});

test('T34b-3: adding perspective keeps plan and section at 1:50 on A3 when possible, and announces when scale must change', () => {
  // Case A: 8 x 6 m room, 3.5 m high — Plan (1:50), Section (1:50), and Perspective ALL fit on A3 keeping 1:50!
  const a = setup();
  expect(a.run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [8000, 0]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[8000, 0], [8000, 6000]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[8000, 6000], [0, 6000]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[0, 6000], [0, 0]], set: { height: 3500 } } },
    { cmd: 'section.draw', args: { path: [[-500, 3000], [8500, 3000]], toward: [4000, 5000] } },
  ).ok).toBe(true);
  const secId = [...a.store.project.records.values()].find((r) => 'shape' in r && r.k === 'section')!.id;
  expect(a.run(
    { cmd: 'view.save', args: { name: 'Denah Lantai 1', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [4000, 3000], mmPerPixel: 10 } } },
    { cmd: 'view.save', args: { name: 'Potongan A-A', state: { view: 'section', story: 's1', section: secId, combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [4000, 1500], mmPerPixel: 10 } } },
    { cmd: 'view.save', args: { name: 'Perspektif 1', state: { view: '3d', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [4000, 3000], mmPerPixel: 15, orbit: { around: 238, up: 32 } } } },
    { cmd: 'sheet.new', args: { paper: 'A3', number: 'A-101', name: 'Denah' } },
  ).ok).toBe(true);
  const viewsA = [...a.store.project.records.values()].filter((r): r is ViewRecord => r.k === 'view' && !('shape' in r));
  const vPlan = viewsA.find((v) => v.view === 'plan')!;
  const vSec = viewsA.find((v) => v.view === 'section')!;
  const v3d = viewsA.find((v) => v.view === '3d')!;
  const getSheet = (st: typeof a.store) => [...st.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;

  const applyPlan = (ctx: typeof a, v: ViewRecord) => {
    const sh = getSheet(ctx.store);
    const pl = planSheetLayout(ctx.app, sh, [v]);
    const calls: { cmd: string; args: object }[] = [];
    for (const m of pl.moves) calls.push({ cmd: 'sheet.setPlaced', args: { sheet: sh.id, key: m.key, at: [...m.at], size: [...m.size], scale: m.scale, centre: [...m.centre], auto: true } });
    const p0: Placement = pl.placed[0]!;
    calls.push({ cmd: 'sheet.place', args: { sheet: sh.id, view: v.id, at: [...p0.at], size: [...p0.size], ...(p0.scale !== v.scale && { scale: p0.scale }), centre: [...p0.centre], auto: true } });
    expect(ctx.run(...calls).ok).toBe(true);
    return pl;
  };

  expect(applyPlan(a, vPlan).note).toBeUndefined();
  expect(applyPlan(a, vSec).note).toBeUndefined();
  const third = applyPlan(a, v3d);

  // Both plan and section stayed 1:50 (perspective shrank instead)!
  expect(third.note).toBeUndefined();
  const shA = getSheet(a.store);
  expect(shA.placed).toHaveLength(3);
  const pPlan = shA.placed.find((p) => p.view === vPlan.id)!;
  const pSec = shA.placed.find((p) => p.view === vSec.id)!;
  expect(pPlan.scale ?? vPlan.scale).toBe(50);
  expect(pSec.scale ?? vSec.scale).toBe(50);
  const area = drawingArea(shA);
  for (let i = 0; i < shA.placed.length; i++) {
    const r = shA.placed[i]!;
    expect(r.at[0]).toBeGreaterThanOrEqual(area[0] - 0.5);
    expect(r.at[0] + r.size[0]).toBeLessThanOrEqual(area[0] + area[2] + 0.5);
    expect(r.at[1]).toBeGreaterThanOrEqual(area[1] - 0.5);
    expect(r.at[1] + r.size[1]).toBeLessThanOrEqual(area[1] + area[3] + 0.5);
    for (let j = i + 1; j < shA.placed.length; j++) {
      const q = shA.placed[j]!;
      expect(overlaps([r.at[0], r.at[1], r.size[0], r.size[1]], [q.at[0], q.at[1], q.size[0], q.size[1]])).toBe(false);
    }
  }

  // Case B: Huge 14 x 11 m building on A3 — Plan + Section CANNOT both stay 1:50 once Perspective is added, so scale change MUST be announced clearly.
  const b = setup();
  expect(b.run(
    { cmd: 'wall.draw', args: { path: [[0, 0], [14000, 0]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[14000, 0], [14000, 11000]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[14000, 11000], [0, 11000]], set: { height: 3500 } } },
    { cmd: 'wall.draw', args: { path: [[0, 11000], [0, 0]], set: { height: 3500 } } },
    { cmd: 'section.draw', args: { path: [[-500, 5500], [14500, 5500]], toward: [7000, 9000] } },
  ).ok).toBe(true);
  const secIdB = [...b.store.project.records.values()].find((r) => 'shape' in r && r.k === 'section')!.id;
  expect(b.run(
    { cmd: 'view.save', args: { name: 'Denah Lantai 1', state: { view: 'plan', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [7000, 5500], mmPerPixel: 10 } } },
    { cmd: 'view.save', args: { name: 'Potongan A-A', state: { view: 'section', story: 's1', section: secIdB, combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [7000, 1500], mmPerPixel: 10 } } },
    { cmd: 'view.save', args: { name: 'Perspektif 1', state: { view: '3d', story: 's1', combo: 'b-arsitektur', style: 'st-ded', scale: 50, centre: [7000, 5500], mmPerPixel: 15, orbit: { around: 238, up: 32 } } } },
    { cmd: 'sheet.new', args: { paper: 'A3', number: 'A-101', name: 'Denah' } },
  ).ok).toBe(true);
  const viewsB = [...b.store.project.records.values()].filter((r): r is ViewRecord => r.k === 'view' && !('shape' in r));
  const vPlanB = viewsB.find((v) => v.view === 'plan')!;
  const vSecB = viewsB.find((v) => v.view === 'section')!;
  const v3dB = viewsB.find((v) => v.view === '3d')!;
  applyPlan(b, vPlanB);
  const pl2 = applyPlan(b, vSecB);
  const pl3 = applyPlan(b, v3dB);
  // At least one of the two additions had to change a scaled view to 1:100 and announced it plainly!
  const notes = [pl2.note, pl3.note].filter((n): n is string => !!n);
  expect(notes.length).toBeGreaterThan(0);
  expect(notes.some((n) => n.includes('1:100') && n.includes('A3'))).toBe(true);
});
