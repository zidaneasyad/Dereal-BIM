import { expect, test } from 'vitest';
import { Box3, Vector3 } from 'three';
import type { Piece, Prism, Pt, ViewState } from '../src/contracts';
import { cameraFor } from '../src/view3d/cameras';
import { groundAt, nextCorner, reach, zoomAt } from '../src/view3d/orbit';
import { meetPlane, meetUpright, nearest, project, rayAt, type Lens, type P3 } from '../src/view3d/pointer';
import { edgesOf } from '../src/view3d/scene';
import { build } from '../src/view3d/solids/prism';

const loop = (...pts: Pt[]): Piece[] => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]!, turn: 0 }));
const rect = (x0: number, y0: number, x1: number, y1: number) => loop([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
const holed: Prism = { region: [rect(0, 0, 4000, 3000), loop([1000, 1000], [1000, 2000], [2000, 2000], [2000, 1000])], z: [0, 2800], mat: 'm' };

/** Volume by the divergence theorem, and every triangle winds the way its normal points. */
function volume(p: Prism) {
  const { pos, nor } = build(p);
  let v = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => new Vector3().fromArray(pos, i + k)) as [Vector3, Vector3, Vector3];
    v += a.dot(new Vector3().crossVectors(b, c)) / 6;
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    if (face.length() > 1) expect(face.dot(new Vector3().fromArray(nor, i))).toBeGreaterThan(0);
  }
  return v;
}

test('volume with a hole, a slope and an arc; normals point outward', () => {
  expect(volume(holed)).toBeCloseTo((12e6 - 1e6) * 2800, -2);
  // Top rises 0.5 per mm of x: its height in the middle of the area gives the volume.
  const slope: Prism = { ...holed, region: [rect(0, 0, 4000, 3000)], top: { at: [0, 0], z: 1000, rise: [0.5, 0] } };
  expect(volume(slope)).toBeCloseTo(12e6 * 2000, -2);
  // Loops given the wrong way round are put right.
  expect(volume({ ...holed, region: [rect(0, 0, 1000, 1000).reverse().map((q) => ({ a: q.b, b: q.a, turn: 0 }))] })).toBeCloseTo(1e6 * 2800, -2);
  const circle: Prism = { region: [[{ a: [1000, 0], b: [-1000, 0], turn: 180 }, { a: [-1000, 0], b: [1000, 0], turn: 180 }]], z: [0, 1000], mat: 'm' };
  const off = Math.PI * 1e6 * 1000 - volume(circle);
  expect(off).toBeGreaterThan(0);
  expect(off).toBeLessThan(2 * Math.PI * 1000 * 2 * 1000); // never more than 2 mm inside the arc
});

test('edge lines: none inside flush pieces, none along a smooth curve', () => {
  const box = (id: string, x0: number, x1: number, z0 = 0, z1 = 2800, mat = 'm') => ({ id, body: build({ region: [rect(x0, 0, x1, 150)], z: [z0, z1], mat }) });
  const total = (e: number[][]) => e.reduce((s, a) => s + Math.hypot(a[3]! - a[0]!, a[4]! - a[1]!, a[5]! - a[2]!), 0);
  const whole = total(edgesOf([box('a', 0, 3000)]));
  expect(whole).toBeCloseTo(4 * 3000 + 4 * 150 + 8 * 2800, 0); // the edges of a box; a corner comes from both its faces
  expect(total(edgesOf([box('a', 0, 1000), box('b', 1000, 3000)]))).toBeCloseTo(whole, 0); // joined, flush
  // Pier, sill piece, lintel and pier of one wall: only the box and the opening.
  const wall = [box('w', 0, 1000), box('w', 1000, 2000, 0, 900), box('w', 1000, 2000, 2100, 2800), box('w', 2000, 3000)];
  for (const [x0, , z0, x1, , z1] of edgesOf(wall)) if (x0 === x1 && (x0 === 1000 || x0 === 2000)) expect(Math.min(z0!, z1!) >= 900 && Math.max(z0!, z1!) <= 2100 || z0 === z1).toBe(true);
  // A wall on a slab of another material keeps the line between them.
  expect(edgesOf([box('a', 0, 1000), box('s', 0, 1000, -120, 0, 'c')]).filter((e) => e[2] === 0 && e[5] === 0).length).toBeGreaterThan(0);
  // A ramp from nothing to 500: also a line along the edge where the top meets the bottom.
  const ramp = build({ region: [rect(0, 0, 1000, 150)], z: [0, 0], top: { at: [0, 0], z: 0, rise: [0.5, 0] }, mat: 'm' });
  expect(edgesOf([{ id: 'r', body: ramp }]).some((e) => e[0] === 0 && e[3] === 0 && Math.abs(e[4]! - e[1]!) === 150)).toBe(true);
  // Turned walls with a face on a half millimetre stay flush.
  const c = Math.cos(0.3), t = Math.sin(0.3), at = (x: number, y: number): Pt => [1000 + c * x - t * y, 2000 + t * x + c * y];
  const turned = (id: string, x0: number, x1: number) => ({ id, body: build({ region: [loop(at(x0, -57.5), at(x1, -57.5), at(x1, 57.5), at(x0, 57.5))], z: [0, 2800], mat: 'm' }) });
  expect(total(edgesOf([turned('a', 0, 1000), turned('b', 1000, 3000)]))).toBeCloseTo(total(edgesOf([turned('a', 0, 3000)])), 0);
  const round = build({ region: [[{ a: [1000, 0], b: [-1000, 0], turn: 180 }, { a: [-1000, 0], b: [1000, 0], turn: 180 }]], z: [0, 1000], mat: 'm' });
  expect(edgesOf([{ id: 'r', body: round }]).every((e) => e[2] === e[5])).toBe(true);
});

test('plan, 3D and isometric show the same centre and size; zoom stays on the pointer', () => {
  const size = [1200, 800] as const;
  const v: ViewState = { name: 'plan', centre: [5000, 3000], mmPerPixel: 10, story: 's', scale: 100, turn3d: { around: 238, up: 32 }, turnIso: { around: 225, up: 35.264 } };
  const pixel = (view: ViewState, x: number, y: number, z: number) => {
    const p = new Vector3(x, y, z).project(cameraFor(view, size));
    return [(p.x + 1) / 2 * size[0], (1 - p.y) / 2 * size[1]] as const;
  };
  for (const name of ['3d', 'iso'] as const) {
    const view = { ...v, name }, a = (name === '3d' ? 238 : 225) * Math.PI / 180;
    const centre = pixel(view, 5000, 3000, 1200), side = pixel(view, 5000 - 1000 * Math.sin(a), 3000 + 1000 * Math.cos(a), 1200);
    expect(centre[0]).toBeCloseTo(600, 6); expect(centre[1]).toBeCloseTo(400, 6);
    expect(side[0]).toBeCloseTo(700, 6); expect(side[1]).toBeCloseTo(400, 6);
    const under = groundAt(view, 900, 500, size)!, zoomed = zoomAt(view, 900, 500, 0.5, size), after = pixel(zoomed, under[0], under[1], 1200);
    expect(after[0]).toBeCloseTo(900, 4); expect(after[1]).toBeCloseTo(500, 4);
  }
  expect(nextCorner({ ...v, name: 'iso' }).turnIso.around).toBe(315);
});

test('reach: the picture stays, and the way back to a far model takes a few steps', () => {
  const size = [1200, 800] as const, mid: P3 = [0, 0, 1500], view: ViewState = { name: '3d', centre: [90000, 150000], centreZ: 60000, mmPerPixel: 0.67, story: 's', scale: 100, turn3d: { around: 59, up: 20 }, turnIso: { around: 225, up: 35.264 } };
  const shot = (v: ViewState) => project({ camera: cameraFor(v, [1200, 800]), at: { left: 0, top: 0, width: 1200, height: 800 } }, [5000, 3000, 0])!;
  const near = reach(view, mid, size), a = shot(view), b = shot(near);
  expect(b[0]).toBeCloseTo(a[0], 3); expect(b[1]).toBeCloseTo(a[1], 3);
  expect(near.mmPerPixel).toBeGreaterThan(50);
  expect(reach(near, mid, size)).toBe(near);
});

const base: ViewState = { name: '3d', centre: [2000, 1000], mmPerPixel: 10, story: 's', scale: 100, turn3d: { around: 238, up: 32 }, turnIso: { around: 225, up: 35.264 } };
/** A picture that doesn't start at the corner of the window and has a fractional size, as with display scaling. */
const lens = (name: '3d' | 'iso'): Lens => ({ camera: cameraFor({ ...base, name }, [1200, 800]), at: { left: 40.5, top: 12.25, width: 1200.4, height: 799.8 } });
const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 3));

test('pickAt: a wall, through its door hole, and a sloped top', () => {
  const thing = (id: string, ...solids: Prism[]) => { const bodies = solids.map(build), box = new Box3(); for (const b of bodies) for (let i = 0; i < b.pos.length; i += 3) box.expandByPoint(new Vector3().fromArray(b.pos, i)); return [id, { bodies, box }] as const; };
  const piece = (x0: number, x1: number, z0: number, z1: number): Prism => ({ region: [rect(x0, 0, x1, 150)], z: [z0, z1], mat: 'm' });
  const all = [
    thing('behind', { region: [rect(-9000, 4000, 9000, 4100)], z: [-9000, 9000], mat: 'm' }),
    thing('wall', piece(0, 1000, 0, 2800), piece(1000, 2000, 2100, 2800), piece(2000, 4000, 0, 2800)),
    thing('beam', { region: [rect(0, -3000, 4000, -2800)], z: [0, 0], bottom: { at: [0, 0], z: 300, rise: [0.5, 0] }, top: { at: [0, 0], z: 600, rise: [0.5, 0] }, mat: 'm' }),
  ];
  for (const name of ['3d', 'iso'] as const) {
    const l = lens(name), pick = (p: P3, among = all) => nearest(rayAt(l, ...project(l, p)!), among)!;
    const wall = pick([3000, 0, 1400]); // the middle of the face, exactly on the line between its two triangles
    expect([wall.id, wall.side]).toEqual(['wall', 'upright']);
    near(wall.at, [3000, 0, 1400]); near(wall.normal, [0, -1, 0]);
    expect(pick([1500, 0, 1900]).id).toBe('behind');
    const beam = pick([1000, -2900, 1100]);
    expect([beam.id, beam.side]).toEqual(['beam', 'top']);
    near(beam.at, [1000, -2900, 1100]); near(beam.normal, [-0.5 / Math.hypot(0.5, 1), 0, 1 / Math.hypot(0.5, 1)]);
    expect(pick([3000, 0, 1400], [all[0]!]).id).toBe('behind');
  }
});

test('screen to model and back, in both cameras', () => {
  for (const name of ['3d', 'iso'] as const) {
    const l = lens(name);
    for (const p of [[2500, -700, 0], [5200, 1800, 3150], [-1500, 2500, -300]] as P3[]) {
      const aim = rayAt(l, ...project(l, p)!);
      near(meetPlane(aim, p[2])!, [p[0], p[1]]);
      near([meetUpright(aim, [p[0], p[1]])!], [p[2]]);
    }
  }
  const l = lens('3d'), eye = l.camera.position;
  expect(project(l, [2 * eye.x - 2000, 2 * eye.y - 1000, 2 * eye.z])).toBeNull(); // behind the camera
  expect(meetPlane(rayAt(l, 640, 12.25), eye.z + 5000)).toBeNull(); // the ray goes down
  expect(meetPlane(rayAt(l, 640, -300), 0)).toBeNull(); // the sky
});
