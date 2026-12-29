import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import type { App } from '../src/app-types';
import type { Box, ElementRecord, SheetRecord, StoryRecord, ViewRecord, ViewState } from '../src/contracts';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';
import { createSettings } from '../src/settings/settings';
import { cameraFor } from '../src/view3d/cameras';
import { axes, EYE, groundAt, nextCorner, orbit, pan, turnTo, zoomAt, type P3 } from '../src/view3d/orbit';
import { groundMode } from '../src/view3d/surroundings';
import { extent, panned, perspectiveFit, PERSPECTIVE_MARGIN } from '../src/sheet/view';

function setup() {
  const host = createHost(findModules());
  const store = createStore(emptyProject('t39'), (k) => host.modules.get(k));
  const derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const settings = createSettings(store);
  const app = { store, derive, host, commands, session: { settings } } as unknown as App;
  return { app, store, derive, commands, settings };
}

const SIZE = [1200, 800] as const;

const pixel = (view: ViewState, p: P3) => {
  const cam = cameraFor(view, SIZE);
  const v = new Vector3(p[0], p[1], p[2]).project(cam);
  return [(v.x + 1) / 2 * SIZE[0], (1 - v.y) / 2 * SIZE[1]] as const;
};

describe('T39: full-sphere 3D orbit, horizon, and below ground', () => {
  test('slow drag from +60° to -60° in 1° steps passes exact 0° smoothly without jump or flip', () => {
    const corners: P3[] = [
      [0, 0, -1500], [4000, 0, -1500], [4000, 3000, 2800], [0, 3000, 2800],
      [2000, 1500, 1000],
    ];
    for (const name of ['3d', 'iso'] as const) {
      let v: ViewState = {
        name,
        centre: [2000, 1500],
        centreZ: 600,
        mmPerPixel: 12,
        story: 's1',
        scale: 100,
        turn3d: { around: 235, up: 60 },
        turnIso: { around: 225, up: 60 },
      };
      const pivot: P3 = [2000, 1500, 600];
      let prev = corners.map((c) => pixel(v, c));
      let sawZero = false;

      // 1° per step: dy = -1 / 0.3 decreases up by exactly 1°.
      for (let step = 0; step < 120; step++) {
        v = orbit(v, 0, -1 / 0.3, pivot);
        const o = name === '3d' ? v.turn3d : v.turnIso;
        if (Math.abs(o.up) < 1e-6) sawZero = true;

        // House stays upright (up.z > 0) and left stays left (right.z === 0).
        const { r, up } = axes(o);
        expect(r[2]).toBe(0);
        expect(up[2]).toBeGreaterThan(0);

        const cam = cameraFor(v, SIZE);
        expect(cam.position.toArray().every(Number.isFinite)).toBe(true);
        const cur = corners.map((c) => pixel(v, c));
        cur.forEach((pt, i) => {
          expect(Number.isFinite(pt[0]) && Number.isFinite(pt[1])).toBe(true);
          const dist = Math.hypot(pt[0] - prev[i]![0], pt[1] - prev[i]![1]);
          expect(dist).toBeLessThan(18);
        });
        prev = cur;
      }
      expect(sawZero).toBe(true);
      expect((name === '3d' ? v.turn3d : v.turnIso).up).toBeCloseTo(-60, 4);
    }
  });

  test('orbiting around a footing at z = -1500 keeps it pinned on screen from +60° through 0° to -60°', () => {
    const footing: P3 = [3200, 1800, -1500];
    for (const name of ['3d', 'iso'] as const) {
      let v: ViewState = {
        name,
        centre: [2000, 1200],
        centreZ: 1200,
        mmPerPixel: 10,
        story: 's1',
        scale: 100,
        turn3d: { around: 238, up: 60 },
        turnIso: { around: 225, up: 60 },
      };
      const startPx = pixel(v, footing);
      for (let i = 0; i < 120; i++) {
        v = orbit(v, 5, -1 / 0.3, footing);
        const now = pixel(v, footing);
        expect(now[0]).toBeCloseTo(startPx[0], 3);
        expect(now[1]).toBeCloseTo(startPx[1], 3);
      }
    }
  });

  test('pan follows the hand 1:1 at +32°, horizon 0°, -32°, and straight below -88°', () => {
    for (const up of [32, 0, -32, -88]) {
      for (const name of ['3d', 'iso'] as const) {
        const v: ViewState = {
          name,
          centre: [2500, 1500],
          centreZ: -500,
          mmPerPixel: 10,
          story: 's1',
          scale: 100,
          turn3d: { around: 235, up },
          turnIso: { around: 225, up },
        };
        const target: P3 = [2500, 1500, -500];
        const before = pixel(v, target);
        const moved = pan(v, 45, -30);
        const after = pixel(moved, target);
        expect(after[0] - before[0]).toBeCloseTo(45, 3);
        expect(after[1] - before[1]).toBeCloseTo(-30, 3);
      }
    }
  });

  test('zoom at pointer works at horizon (0°) and below ground (-32°)', () => {
    const horizon: ViewState = {
      name: '3d',
      centre: [2000, 1500],
      centreZ: 500,
      mmPerPixel: 10,
      story: 's1',
      scale: 100,
      turn3d: { around: 235, up: 0 },
      turnIso: { around: 225, up: 0 },
    };
    expect(groundAt(horizon, 850, 300, SIZE)).toBeNull();
    // Point at turning-point distance under (850, 300) stays at (850, 300) after zoom!
    const { r, up } = axes(horizon.turn3d);
    const dx = (850 - SIZE[0] / 2) * horizon.mmPerPixel;
    const dy = (SIZE[1] / 2 - 300) * horizon.mmPerPixel;
    const atTarget: P3 = [
      horizon.centre[0] + r[0] * dx + up[0] * dy,
      horizon.centre[1] + r[1] * dx + up[1] * dy,
      horizon.centreZ! + r[2] * dx + up[2] * dy,
    ];
    const zoomed = zoomAt(horizon, 850, 300, 0.5, SIZE);
    const after = pixel(zoomed, atTarget);
    expect(after[0]).toBeCloseTo(850, 3);
    expect(after[1]).toBeCloseTo(300, 3);

    // Below ground (-32°): groundAt finds the plane at centreZ and zoom keeps it pinned.
    const below: ViewState = { ...horizon, centreZ: -1500, turn3d: { around: 235, up: -32 } };
    const hit = groundAt(below, 800, 480, SIZE)!;
    expect(hit).not.toBeNull();
    const zBelow = zoomAt(below, 800, 480, 0.5, SIZE);
    const afterBelow = pixel(zBelow, [hit[0], hit[1], -1500]);
    expect(afterBelow[0]).toBeCloseTo(800, 3);
    expect(afterBelow[1]).toBeCloseTo(480, 3);
  });

  test('F4 and Shift+F4 cycle true isometric corners above (+35.264°) and below (-35.264°)', () => {
    const base: ViewState = {
      name: 'iso',
      centre: [1000, 1000],
      centreZ: 0,
      mmPerPixel: 10,
      story: 's1',
      scale: 100,
      turn3d: { around: 238, up: 32 },
      turnIso: { around: 225, up: 35.264 },
    };
    const pivot: P3 = [1200, 800, -1500];
    const above = nextCorner(base, 1, pivot, false);
    expect(above.turnIso.around).toBe(315);
    expect(above.turnIso.up).toBeCloseTo(35.264, 3);

    const below1 = nextCorner(base, 1, pivot, true);
    expect(below1.turnIso.around).toBe(225);
    expect(below1.turnIso.up).toBeCloseTo(-35.264, 3);
    const px1 = pixel(below1, pivot);
    const below2 = nextCorner(below1, 1, pivot, true);
    expect(below2.turnIso.around).toBe(315);
    expect(below2.turnIso.up).toBeCloseTo(-35.264, 3);
    const px2 = pixel(below2, pivot);
    expect(px2[0]).toBeCloseTo(px1[0], 3);
    expect(px2[1]).toBeCloseTo(px1[1], 3);
  });

  test('old saved views without centreZ and boolean scene.ground behave identically', () => {
    const legacy: ViewState = {
      name: '3d',
      centre: [4000, 2000],
      mmPerPixel: 10,
      story: 's1',
      scale: 100,
      turn3d: { around: 238, up: 32 },
      turnIso: { around: 225, up: 35.264 },
    };
    const explicit: ViewState = { ...legacy, centreZ: EYE };
    expect(cameraFor(legacy, SIZE).position.toArray()).toEqual(cameraFor(explicit, SIZE).position.toArray());

    expect(groundMode(true)).toBe('solid');
    expect(groundMode(false)).toBe('off');
    expect(groundMode('see-through')).toBe('see-through');

    const { store, settings } = setup();
    // Simulate legacy boolean saved in project scene record.
    const tx = store.begin('Legacy scene', 'user');
    tx.put({ k: 'scene', id: 'scene', set: { 'scene.ground': false } });
    store.commit(tx);
    expect(settings.get('scene.ground')).toBe('off');

    // Setting see-through is one undo step.
    expect(settings.set('scene.ground', 'see-through')).toBeUndefined();
    expect(settings.get('scene.ground')).toBe('see-through');
    store.undo();
    expect(settings.get('scene.ground')).toBe('off');
  });

  test('layout perspectiveFit, extent, and panned work from below ground and at horizon (0°)', () => {
    const boxes: (readonly [Box, number, number])[] = [
      [[0, 0, 6000, 4000], 0, 3000], // room walls
      [[2500, 1500, 3500, 2500], -1800, -1500], // footing below ground
    ];
    for (const o of [{ around: 235, up: -32 }, { around: 235, up: 0 }, { around: 235, up: -88 }]) {
      const size = [160, 110] as const;
      const fit = perspectiveFit(boxes, o, size, PERSPECTIVE_MARGIN)!;
      expect(fit).not.toBeNull();
      expect(Number.isFinite(fit.centre[0]) && Number.isFinite(fit.centre[1]) && Number.isFinite(fit.centreZ)).toBe(true);
      const pxSize = [1600, 1100] as const;
      const cam = cameraFor({
        name: '3d',
        centre: fit.centre,
        centreZ: fit.centreZ,
        mmPerPixel: size[0] * fit.scale / pxSize[0],
        story: 's1',
        scale: fit.scale,
        turn3d: o,
        turnIso: o,
      }, pxSize);

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [b, z0, z1] of boxes) {
        for (const x of [b[0], b[2]]) for (const y of [b[1], b[3]]) for (const z of [z0, z1]) {
          const p = new Vector3(x, y, z).project(cam);
          const mx = (p.x + 1) / 2 * size[0];
          const my = (p.y + 1) / 2 * size[1];
          minX = Math.min(minX, mx); maxX = Math.max(maxX, mx);
          minY = Math.min(minY, my); maxY = Math.max(maxY, my);
        }
      }
      // Every corner sits inside the paper frame with ~5 mm margin all round.
      expect(minX).toBeGreaterThanOrEqual(4.5);
      expect(size[0] - maxX).toBeGreaterThanOrEqual(4.5);
      expect(minY).toBeGreaterThanOrEqual(4.5);
      expect(size[1] - maxY).toBeGreaterThanOrEqual(4.5);
      expect(Math.abs(minX - (size[0] - maxX))).toBeLessThan(1);
      expect(Math.abs(minY - (size[1] - maxY))).toBeLessThan(1);
    }

    // Round-trip saved view + placed sheet view with centreZ, extent & panned at horizon (0°).
    const { app, store, commands } = setup();
    commands.run([
      { cmd: 'wall.draw', args: { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], closed: true } },
    ], { by: 'user' });
    const story = [...store.project.records.values()].find((r): r is StoryRecord => r.k === 'story')!.id;
    const saved = commands.run([
      { cmd: 'view.save', args: { name: 'Under', state: { view: 'iso', story, scale: 100, centre: [2000, 1500], centreZ: -1200, mmPerPixel: 10, orbit: { around: 225, up: 0 } } } },
      { cmd: 'sheet.new', args: { name: 'Layout', number: 'A-101', paper: 'A3' } },
      { cmd: 'sheet.place', args: { sheet: 'A-101', view: 'Under', centre: [2000, 1500], centreZ: -1200 } },
    ], { by: 'user' });
    expect(saved.ok).toBe(true);
    const vRec = [...store.project.records.values()].find((r): r is ViewRecord => !('shape' in r) && r.k === 'view' && r.name === 'Under')!;
    const sheet = [...store.project.records.values()].find((r): r is SheetRecord => r.k === 'sheet')!;
    expect(vRec.centreZ).toBe(-1200);
    expect(sheet.placed[0]!.centreZ).toBe(-1200);

    const ext = extent(app, vRec, 100);
    expect(Number.isFinite(ext.centre[0]) && Number.isFinite(ext.centre[1]) && Number.isFinite(ext.centreZ!)).toBe(true);
    const moved = panned(app, sheet.placed[0]!, vRec, 10, 15);
    expect(Number.isFinite(moved.centre[0]) && Number.isFinite(moved.centre[1]) && Number.isFinite(moved.centreZ!)).toBe(true);
    // At horizon (up = 0°), dragging up 15 mm at 1:100 shifts centreZ down by 1500 mm.
    expect(moved.centreZ).toBeCloseTo(-2700, 3);
  });

  test('orbit, pan, and zoom stay well under 16 ms with 300 walls on each of 3 storeys', () => {
    const { store, derive, commands } = setup();
    commands.run([
      { cmd: 'story.edit', args: { do: 'addAbove', name: 'Lantai 2', height: 3000 } },
      { cmd: 'story.edit', args: { do: 'addAbove', name: 'Lantai 3', height: 3000 } },
    ], { by: 'user' });
    const stories = [...store.project.records.values()].filter((r): r is StoryRecord => r.k === 'story');
    expect(stories.length).toBeGreaterThanOrEqual(3);
    const tx = store.begin('Seed 900 walls', 'user');
    for (let s = 0; s < 3; s++) {
      for (let i = 0; i < 300; i++) {
        const x = (i % 20) * 1500, y = Math.floor(i / 20) * 1500;
        const wall: ElementRecord = { k: 'wall', id: `w-${s}-${i}`, story: stories[s]!.id, shape: { base: 'path', pts: [[x, y], [x + 1200, y]] }, set: {} };
        tx.add(wall);
      }
    }
    store.commit(tx);
    for (const r of store.project.records.values()) if ('shape' in r) derive.of(r.id);

    let v: ViewState = {
      name: '3d',
      centre: [15000, 10000],
      centreZ: 3000,
      mmPerPixel: 30,
      story: stories[0]!.id,
      scale: 100,
      turn3d: { around: 235, up: 30 },
      turnIso: { around: 225, up: 35.264 },
    };
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) {
      v = orbit(v, 3, -4, [15000, 10000, 0]);
      v = pan(v, 2, -2);
      v = zoomAt(v, 600, 400, 0.99, SIZE);
      cameraFor(v, SIZE);
    }
    const perStep = (performance.now() - t0) / 60;
    expect(perStep).toBeLessThan(16);
    expect(turnTo(v, { around: 235, up: -88 }, [15000, 10000, 0]).turn3d.up).toBe(-88);
  });
});
