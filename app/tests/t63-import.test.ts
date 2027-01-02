import { describe, expect, it } from 'vitest';
import type { CommandCall, DataRecord, Id, Json, MaterialRecord } from '../src/contracts';
import { computeHidden } from '../src/core/hidden';
import { bodiesOf } from '../src/core/body';
import { readDxf } from '../src/import/dxf';
import { baseOf, jobsOf, mapOf, unzipAll, type In } from '../src/import/files';
import { itemOf } from '../src/import/own';
import { guess, make } from '../src/import/shape';
import { readTable } from '../src/import/table';
import { take, type Read } from '../src/import/take';
import { createCommands } from '../src/core/command/run';
import { createDerive } from '../src/core/derive';
import { findModules } from '../src/core/module/find';
import { createHost } from '../src/core/module/host';
import { createStore } from '../src/core/store';
import { emptyProject } from '../src/library/start';

function bench() {
  const host = createHost(findModules()), store = createStore(emptyProject('t'), (k) => host.modules.get(k)), derive = createDerive(store, host), commands = createCommands(store, derive, host, () => null);
  const run = (c: CommandCall) => commands.run([c], { by: 'user' });
  return { store, derive, run, ok: (c: CommandCall) => { const r = run(c); if (!r.ok) throw new Error(`${c.cmd}: ${r.say}`); return r; } };
}

const file = (path: string, text: string): In => ({ path, bytes: new TextEncoder().encode(text) });
/** A chair in metres with y up, as OBJ: a seat of 0.5 x 0.45 and a back along z = 0. */
const box = (n: number, [x0, y0, z0, x1, y1, z1]: number[]) => [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map((p) => `v ${p.join(' ')}`).join('\n')
  + '\n' + [[4, 3, 2, 1], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]].map((f) => `f ${f.map((i) => i + n * 8).join(' ')}`).join('\n');
const CHAIR = `o seat\n${box(0, [0, 0, 0, 0.5, 0.45, 0.6])}\no back\n${box(1, [0, 0.45, 0, 0.5, 0.9, 0.05])}\n`;
const DXF = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '800', '21', '0', '0', 'LINE', '8', '0', '10', '800', '20', '0', '11', '800', '21', '400',
  '0', 'LINE', '8', '0', '10', '800', '20', '400', '11', '0', '21', '400', '0', 'LINE', '8', '0', '10', '0', '20', '400', '11', '0', '21', '0', '0', 'CIRCLE', '8', '0', '10', '200', '20', '200', '40', '50', '0', 'ENDSEC', '0', 'EOF'].join('\n');
const readAll = async (files: In[]) => { const out: Read[] = [], r = await take(files, (x) => out.push(x), () => {}); return { out, ...r }; };

describe('T63 import', () => {
  it('reads a chair: unit, back, size, a symbol in plan, and it stands like any block', async () => {
    const { out } = await readAll([file('chairs/easy_chair.obj', CHAIR)]), r = out[0]!, d = r.draft!;
    expect([r.name, r.why, d.kind]).toEqual(['Easy chair', undefined, 'object']);
    if (d.kind !== 'object') return;
    expect([d.how.unit, d.how.up, d.how.turn, ...d.made.size]).toEqual([1000, 'y', 0, 500, 600, 900]);
    expect(d.made.white).toHaveLength(1);
    expect(d.made.outline.length + d.made.lines.length).toBeGreaterThan(0);
    // The same chair turned in the file: its back is found again.
    const turned = { ...d.raw, parts: d.raw.parts.map((p) => ({ ...p, at: p.at.map((_, i) => [p.at[i - i % 3 + 2]! * -1, p.at[i - i % 3 + 1]!, p.at[i - i % 3]!][i % 3]!) })) };
    expect(make(turned, guess(turned)).size).toEqual([500, 600, 900]);

    const b = bench(), item = await itemOf(r.name, {}, d), one = b.ok({ cmd: 'library.model', args: { do: 'add', item: r.name, for: 'object', values: item.values as Json } });
    const data = [...b.store.project.records.values()].find((x) => x.k === 'data') as DataRecord;
    expect(one.ok && (b.store.get((data.set.bodies as { mat: Id }[])[0]!.mat) as MaterialRecord).name).toMatch(/^Easy chair: /);
    const el = b.ok({ cmd: 'object.place', args: { at: [[1000, 2000]], set: { block: data.id } } }).created[0]!.id, look = () => b.derive.of(el)!;
    // It faces down, with its back up: 600 deep, 500 wide.
    expect(look().placed.box.map(Math.round)).toEqual([750, 1700, 1250, 2300]);
    const high = (flat: boolean) => { const v = look().built.offers.volume![0]!; if (v.solid !== 'mesh') throw new Error(); const ys: number[] = []; for (let i = 0; i < v.at.length; i += 3) if (v.at[i + 2]! > 800) ys.push(v.at[i + 1]!); return flat ? Math.min(...ys) : 0; };
    expect(high(true)).toBeCloseTo(2250);
    // Seen from outside its faces turn left round, also mirrored.
    const volume = () => { let sum = 0; for (const v of look().built.offers.volume!) if (v.solid === 'mesh') for (const f of v.faces) { const [p, q, r] = f.map((i: number) => [v.at[i * 3]! - 1000, v.at[i * 3 + 1]! - 2000, v.at[i * 3 + 2]!]) as [number[], number[], number[]]; sum += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) + p[1]! * (q[2]! * r[0]! - q[0]! * r[2]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6; } return sum / 1e9; };
    expect(volume()).toBeCloseTo(0.5 * 0.45 * 0.6 + 0.5 * 0.45 * 0.05, 3);
    b.ok({ cmd: 'edit.settings', args: { els: [el], set: { flip: true, width: 1000 } } });
    expect(volume()).toBeCloseTo(2 * (0.5 * 0.45 * 0.6 + 0.5 * 0.45 * 0.05), 3);
    expect(b.run({ cmd: 'library.model', args: { do: 'delete', item: data.id } }).ok).toBe(false);
  });

  it('reads GLB, also flipped and with parts inside parts, and FBX in centimetres', async () => {
    const at = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]), idx = new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
    const json = new TextEncoder().encode(JSON.stringify({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ scale: [-2, 1, 1], children: [1] }, { translation: [5, 0, 0], mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
      materials: [{ name: 'Blue', pbrMetallicRoughness: { baseColorFactor: [0, 0, 0.2158605, 1] } }], accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 96 }, { buffer: 0, byteOffset: 96, byteLength: 72 }], buffers: [{ byteLength: 168 }],
    })), long = Math.ceil(json.length / 4) * 4, glb = new Uint8Array(28 + long + 168).fill(32), v = new DataView(glb.buffer);
    [0x46546c67, 2, glb.length, long, 0x4e4f534a].forEach((n, i) => v.setUint32(i * 4, n, true)); glb.set(json, 20);
    v.setUint32(20 + long, 168, true); v.setUint32(24 + long, 0x004e4942, true); glb.set(new Uint8Array(at.buffer), 28 + long); glb.set(new Uint8Array(idx.buffer), 124 + long);
    const fbx = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXVersion: 7400
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",2
		P: "UnitScaleFactor", "double", "Number", "",1
	}
}
Objects:  {
	Geometry: 11, "Geometry::Box", "Mesh" {
		Vertices: *24 {
			a: ${[...at].map((n, i) => n * [60, 40, 80][i % 3]!).join(',')}
		}
		PolygonVertexIndex: *24 {
			a: 0,3,2,-2,4,5,6,-8,0,1,5,-5,1,2,6,-6,2,3,7,-7,3,0,4,-8
		}
		GeometryVersion: 124
	}
	Model: 12, "Model::Box", "Mesh" {
		Version: 232
	}
}
Connections:  {
	C: "OO",12,0
	C: "OO",11,12
}
`;
    const { out } = await readAll([{ path: 'cube.glb', bytes: glb }, file('box.fbx', fbx)]), [a, b] = out.map((r) => { expect(r.why).toBeUndefined(); return r.draft as typeof r.draft & { kind: 'object' }; });
    expect([...a!.made.size, a!.raw.parts[0]!.colour, a!.made.bodies[0]!.sheet]).toEqual([2000, 1000, 1000, '#000080', undefined]);
    expect([...b!.made.size].sort((x, y) => x - y)).toEqual([400, 600, 800]);
    expect(b!.made.size[2]).toBe(800);
  });

  it('makes something heavy lighter and keeps its size', () => {
    const at: number[] = [], faces: number[] = [], n = 150;
    for (let i = 0; i <= n; i++) for (let j = 0; j < n; j++) { const a = Math.PI * i / n, b = 2 * Math.PI * j / n; at.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; faces.push(i * n + j, (i + 1) * n + k, (i + 1) * n + j, i * n + j, i * n + k, (i + 1) * n + k); }
    const raw = { parts: [{ name: 'ball', colour: '#ffffff', at, faces }], unit: 1000, up: 'y' as const, notes: [] }, m = make(raw, guess(raw));
    expect(m.had).toBe(45000);
    expect(m.kept).toBeLessThanOrEqual(6000);
    expect(m.kept).toBeGreaterThan(1500);
    for (const s of m.size) expect(Math.abs(s - 2000)).toBeLessThan(40);
    // A ball from above is its outline, also when a piece of it is missing.
    const open = { ...raw, parts: [{ ...raw.parts[0]!, faces: faces.slice(0, -6000) }] }, holed = make(open, guess(open));
    expect([m.bodies[0]!.sheet, holed.bodies[0]!.sheet]).toEqual([undefined, true]);
    expect(Math.max(m.lines.length, holed.lines.length)).toBeLessThan(10);
    const it = bodiesOf({ ...m, hash: '', bodies: m.bodies.map(({ part: _, ...b }) => ({ ...b, mat: 'm' })) })[0]!;
    const side = (b: typeof it, sheet: boolean) => computeHidden([{ id: 'a', solids: [{ solid: 'mesh', mat: 'm', at: b.at, faces: b.back, built: true, smooth: true, ...(sheet && { sheet: true as const }) }] }], { mode: 'iso', orbit: { around: 270, up: 0 }, centre: [0, 0], centreZ: 0, scale: 1, size: [1e6, 1e6] }).lines;
    const hb = bodiesOf({ ...holed, hash: '', bodies: holed.bodies.map(({ part: _, ...b }) => ({ ...b, mat: 'm' })) })[0]!;
    for (const l of [side(it, false), side(hb, true)]) expect(l.length).toBeLessThan(400);
    expect(bodiesOf({ ...m, hash: '', bodies: m.bodies.map(({ part: _, ...b }) => ({ ...b, mat: 'm' })) })[0]!.faces).toHaveLength(m.kept);
  });

  it('a DXF is a block of its own, or the symbol of the model with its name', async () => {
    const [d] = await readDxf(DXF), m = make(d!.raw, guess(d!.raw));
    expect([d!.raw.unit, ...m.size]).toEqual([1, 800, 400, 750]);
    expect(m.outline).toHaveLength(5);
    const { out } = await readAll([file('a/chair.obj', CHAIR), file('a/chair.dxf', DXF)]);
    expect(out).toHaveLength(1);
    const made = out[0]!.draft!;
    expect(made.kind === 'object' && [made.made.outline.length, Math.max(...made.made.outline.flat())]).toEqual([5, 600]);
  });

  it('sorts a whole folder, names what it can\'t read, and goes on', async () => {
    const { out } = await readAll([file('x/broken.glb', 'nonsense nonsense nonsense nonsense'), file('x/door.gsm', 'x'), file('x/hatch.pat', '*Tiles, tiles\n0, 0,0, 0,300\n90, 0,0, 0,300'), file('x/mats.csv', 'Name;Hatch;Color\nOak;Wood;#B98D5F\n"Brick; red";brick;red'), file('x/licence.txt', 'CC0 1.0')]);
    const by = (name: string) => out.find((r) => baseOf(r.file) === name)!;
    expect(by('broken.glb').why).toMatch(/damaged/);
    expect(by('door.gsm').why).toMatch(/closed format/);
    expect(by('hatch.pat').draft).toMatchObject({ kind: 'hatch' });
    expect(out.filter((r) => r.draft?.kind === 'material').map((r) => r.name)).toEqual(['Oak', 'Brick; red']);
    expect(by('hatch.pat').credit).toEqual({ licence: 'CC0' });
    expect(readTable('[{"name":"A","colour":"#abc","cut":"wood"}]', true).rows).toEqual([{ name: 'A', colour: '#aabbcc', hatch: 'wood' }]);
  });

  it('puts the pictures of one surface together', async () => {
    expect(['Oak_Planks_2K-JPG_NormalGL.jpg', 'Oak_Planks_2K-JPG_Color.jpg', 'brick wall.png'].map(mapOf)).toEqual([{ map: 'normal', set: 'Oak Planks' }, { map: 'colour', set: 'Oak Planks' }, { map: null, set: 'brick wall' }]);
    const list = ['Oak_2K_Color.jpg', 'Oak_2K_NormalGL.jpg', 'Oak_2K_NormalDX.jpg', 'Oak_2K_Roughness.jpg', 'Oak_2K_AmbientOcclusion.jpg', 'plaster.png'].map((p) => file(p, 'x')), { jobs, left } = jobsOf(list, new Set());
    expect(jobs.map((j) => [j.name, j.do === 'surface' && Object.keys(j.maps).sort()])).toEqual([['Oak', ['colour', 'normal', 'roughness']], ['plaster', ['colour']]]);
    expect(left).toBe(2);
    expect((await unzipAll([file('a.zip', 'not a zip')])).bad).toHaveLength(1);
    // One material with its picture; a second one with the same picture doesn't store it again.
    const b = bench(), add = (item: string) => b.ok({ cmd: 'library.material', args: { do: 'add', item, values: { colour: '#aabbcc', picture: { hash: 'h', name: item, size: [1000, 1000] }, pictureData: 'data:x' } } });
    add('Oak'); add('Oak 2');
    expect([...b.store.project.records.values()].filter((r) => r.k === 'data')).toHaveLength(1);
  });
});
