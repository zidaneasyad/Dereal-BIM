/** Reads 3D files with the loaders of three. Loaded when the first one is imported. */
import { Color, ColorManagement, InstancedMesh, LoadingManager, Matrix4, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Texture, Vector3 } from 'three';
import type { In } from '../import/files';
import type { Raw, RawPart } from '../import/shape';

const last = (url: string) => { const t = url.split(/[?#]/)[0]!.split(/[\\/]/).at(-1)!; try { return decodeURIComponent(t).toLowerCase(); } catch { return t.toLowerCase(); } };
const EMPTY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const MOST = 12;

/** used: names of the files it took, in lower case. */
export async function readModel(file: In, all: readonly In[]): Promise<Raw & { readonly used: string[] }> {
  const ext = file.path.split('.').at(-1)!.toLowerCase(), used = new Set<string>(), missing = new Set<string>(), urls: string[] = [], manager = new LoadingManager();
  // The nearest file with that name: in its own folder before any other.
  const folder = file.path.slice(0, file.path.length - file.path.split(/[\\/]/).at(-1)!.length);
  const find = (url: string) => { const name = last(url), list = all.filter((f) => last(f.path) === name); return list.find((f) => f.path.startsWith(folder)) ?? list[0]; };
  manager.setURLModifier((url) => {
    if (/^(data|blob):/.test(url)) return url;
    const f = find(url);
    if (!f) { missing.add(last(url)); return EMPTY; }
    used.add(last(f.path));
    const u = URL.createObjectURL(new Blob([f.bytes as Uint8Array<ArrayBuffer>]));
    urls.push(u);
    return u;
  });
  let waiting = false, done = () => {};
  manager.onStart = () => { waiting = true; };
  manager.onLoad = () => { waiting = false; done(); };
  const bytes = file.bytes.slice(), text = () => new TextDecoder().decode(bytes);
  let root: Object3D, unit: number | undefined, up: 'y' | 'z' | undefined = 'y';
  if (ext === 'obj') {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'), obj = text(), loader = new OBJLoader(manager), lib = /^mtllib\s+(.+)$/m.exec(obj)?.[1]!.trim(), mtl = lib && find(lib);
    if (mtl) {
      const { MTLLoader } = await import('three/examples/jsm/loaders/MTLLoader.js'), made = new MTLLoader(manager).parse(new TextDecoder().decode(mtl.bytes), '');
      made.preload();
      loader.setMaterials(made);
    } else if (lib) missing.add(last(lib));
    root = loader.parse(obj);
    up = undefined;
  } else if (ext === 'fbx') {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    root = new FBXLoader(manager).parse(bytes.buffer, '');
    // FBX counts in centimetres unless it says otherwise.
    unit = (root.userData.unitScaleFactor ?? 1) * 10;
  } else {
    const head = ext === 'gltf' ? text() : new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer).getUint32(12, true)));
    let json: { buffers?: { uri?: string }[]; extensionsRequired?: string[] };
    try { json = JSON.parse(head); } catch { throw new Error('This file is damaged, or not a glTF 2.0 model.'); }
    const lost = (json.buffers ?? []).map((b) => b.uri).find((u) => u && !u.startsWith('data:') && !find(u));
    if (lost) throw new Error(`It needs ${last(lost)}, which isn't among the files. Drop the whole folder.`);
    const packed = (json.extensionsRequired ?? []).find((e) => /draco|meshopt|basisu/i.test(e));
    if (packed) throw new Error(`It is packed with ${/draco/i.test(packed) ? 'Draco' : /meshopt/i.test(packed) ? 'Meshopt' : 'Basis pictures'}, which can't be opened here. Export it again without compression.`);
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    root = (await new GLTFLoader(manager).parseAsync(ext === 'gltf' ? head : bytes.buffer, '')).scene;
    unit = 1000;
  }
  if (waiting) await new Promise<void>((ok) => { done = ok; });
  urls.forEach((u) => URL.revokeObjectURL(u));

  const linear = ext === 'glb' || ext === 'gltf' || ColorManagement.enabled, looks = new Map<Material, Pick<RawPart, 'name' | 'colour' | 'glass'>>();
  const lookOf = (m: Material) => {
    let l = looks.get(m);
    if (!l) {
      const std = m as MeshStandardMaterial, c = std.color?.clone() ?? new Color(0.8, 0.8, 0.8);
      if (linear) c.convertLinearToSRGB();
      const t = std.map && average(std.map), [r, g, b] = [c.r, c.g, c.b].map((v, i) => Math.round(Math.max(0, Math.min(1, v * (t ? t[i]! : 1))) * 255)) as [number, number, number];
      const glass = m.opacity < 0.6 || (m as { transmission?: number }).transmission! > 0.5;
      looks.set(m, l = { name: m.name || 'Part', colour: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`, ...(glass && { glass }) });
    }
    return l;
  };
  const parts = new Map<string, RawPart>(), v = new Vector3(), one = new Matrix4();
  let other = 0;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) { if ((o as { isLine?: boolean }).isLine || (o as { isPoints?: boolean }).isPoints) other++; return; }
    const g = mesh.geometry, pos = g.getAttribute('position'), index = g.index, n = index ? index.count : pos.count;
    const spots = mesh instanceof InstancedMesh ? Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, one); return mesh.matrixWorld.clone().multiply(one); }) : [mesh.matrixWorld];
    const mats = [mesh.material].flat(), groups = mats.length > 1 && g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
    for (const m of spots) for (const s of groups) {
      const look = lookOf(mats[s.materialIndex ?? 0] ?? mats[0]!), key = `${look.name}|${look.colour}|${look.glass ?? ''}`, part = parts.get(key) ?? { ...look, at: [], faces: [] }, first = new Map<number, number>(), flip = m.determinant() < 0;
      parts.set(key, part);
      const end = Math.min(n, s.start + s.count);
      for (let i = s.start; i + 2 < end; i += 3) for (const k of flip ? [2, 1, 0] : [0, 1, 2]) {
        const p = index ? index.getX(i + k) : i + k;
        let q = first.get(p);
        if (q === undefined) { v.fromBufferAttribute(pos, p).applyMatrix4(m); first.set(p, q = part.at.length / 3); part.at.push(v.x, v.y, v.z); }
        part.faces.push(q);
      }
    }
  });
  // So many materials are enough: the smallest parts go to the one that looks most like them.
  const list = [...parts.values()].filter((p) => p.faces.length && p.at.every(Number.isFinite)).sort((a, b) => b.faces.length - a.faces.length), rgb = (p: RawPart) => [1, 3, 5].map((i) => parseInt(p.colour.slice(i, i + 2), 16));
  for (const p of list.splice(MOST)) {
    const c = rgb(p), off = (q: RawPart) => rgb(q).reduce((n, x, i) => n + (x - c[i]!) ** 2, p.glass === q.glass ? 0 : 1e6), to = list.reduce((a, b) => (off(b) < off(a) ? b : a)), from = to.at.length / 3;
    for (const x of p.at) to.at.push(x);
    for (const i of p.faces) to.faces.push(i + from);
  }
  if (!list.length) throw new Error('There is no body in this file.');
  const notes = [...(missing.size ? [`${[...missing].slice(0, 3).join(', ')}${missing.size > 3 ? ` and ${missing.size - 3} more` : ''} missing: colours may differ`] : []), ...(other ? [`${other} loose line${other > 1 ? 's' : ''} left out`] : [])];
  return { parts: list, notes, used: [...used], ...(unit && { unit }), ...(up && { up }) };
}

/** The middle colour of a picture, 0 to 1. Nothing where pictures can't be drawn. */
function average(t: Texture): readonly number[] | null {
  const image = t.image as ImageBitmap | undefined;
  // One pixel stands for a picture that is missing.
  if (!image || image.width < 2 || typeof OffscreenCanvas === 'undefined') return null;
  try {
    const ctx = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data, sum = [0, 0, 0];
    for (let i = 0; i < d.length; i++) if (i % 4 < 3) sum[i % 4]! += d[i]! / 255 / 64;
    return sum;
  } catch { return null; }
}
