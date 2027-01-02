/** What was dropped, sorted: which files belong together, and what each of them will become. */
export interface In { readonly path: string; readonly bytes: Uint8Array }
export const baseOf = (path: string) => path.split(/[\\/]/).at(-1)!;
export const extOf = (path: string) => /\.([^.\\/]+)$/.exec(path)?.[1]!.toLowerCase() ?? '';
export const nameOf = (path: string) => baseOf(path).replace(/\.[^.]+$/, '');

/** Opens .zip files, in which most free libraries come. */
export async function unzipAll(files: readonly In[]): Promise<{ readonly files: In[]; readonly bad: { readonly path: string; readonly why: string }[] }> {
  const out: In[] = [], bad: { path: string; why: string }[] = [];
  for (const f of files) {
    if (extOf(f.path) !== 'zip') { out.push(f); continue; }
    try { out.push(...await unzip(f)); } catch { bad.push({ path: f.path, why: 'This .zip can\'t be opened. Unpack it first and drop the folder.' }); }
  }
  return { files: out.filter((f) => !/(^|[\\/])(__MACOSX|\.)/.test(f.path) && f.bytes.length), bad };
}
async function unzip({ path, bytes }: In): Promise<In[]> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = new TextDecoder(), out: In[] = [];
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('no end');
  for (let n = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('no entry');
    const way = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), long = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), name = text.decode(bytes.subarray(at + 46, at + 46 + long));
    at += 46 + long + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (name.endsWith('/')) continue;
    const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), part = bytes.slice(start, start + size);
    if (way && way !== 8) throw new Error('packed another way');
    out.push({ path: `${nameOf(path)}/${name}`, bytes: way ? new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : part });
  }
  return out;
}

export const PICTURES = ['jpg', 'jpeg', 'png', 'webp'], MODELS = ['glb', 'gltf', 'obj', 'fbx'];
/** Files we can't read, with what to do instead. */
const CLOSED: Record<string, string> = {
  gsm: 'GSM is a closed format. Export the object from Archicad as OBJ or FBX.', rfa: 'RFA is a closed format. Export the family from Revit as FBX or OBJ.', rvt: 'RVT is a closed format. Export from Revit as FBX or OBJ.',
  skp: 'SKP is a closed format. Export from SketchUp as GLB or OBJ.', '3dm': 'Export from Rhino as GLB or OBJ.', blend: 'Export from Blender as GLB.', max: 'Export from 3ds Max as FBX.', dwg: 'Save the DWG as DXF.',
  '3ds': 'Save it as OBJ, FBX or GLB.', dae: 'Save it as OBJ, FBX or GLB.', step: 'Save it as OBJ or GLB.', stp: 'Save it as OBJ or GLB.', ifc: 'IFC comes later. Export as GLB or OBJ.', rar: 'Unpack it first and drop the folder.', '7z': 'Unpack it first and drop the folder.',
  tif: 'Save the picture as JPG or PNG.', tiff: 'Save the picture as JPG or PNG.', exr: 'Save the picture as JPG or PNG.', tga: 'Save the picture as JPG or PNG.', hdr: 'Save the picture as JPG or PNG.',
};
const MAPS = ['colour', 'normal', 'roughness', 'other'] as const;
type MapKind = typeof MAPS[number];
/** From the file name: what it is a picture of, and the name of its set. "Oak_Planks_2K-JPG_NormalGL.jpg" is the normal of "Oak Planks". */
export function mapOf(path: string): { readonly map: MapKind | null; readonly set: string } {
  const words = nameOf(path).split(/[_\-. ]+/).filter(Boolean), keep: string[] = [];
  let map: MapKind | null = null;
  words.forEach((word, i) => {
    const w = word.toLowerCase(), k: MapKind | null = /^(base)?colou?r$|^col$|^albedo$|^diff(use)?$|^basecol$/.test(w) ? 'colour' : /^(normal|nor|nrm|norm)(gl|dx|opengl|directx)?$/.test(w) ? 'normal' : /^rough(ness)?$|^rgh$/.test(w) ? 'roughness'
      : /^(ao|ambientocclusion|occlusion|disp(lacement)?|height|bump|metal(lic|ness|ic)?|spec(ular)?|gloss(iness)?|opacity|alpha|mask|arm|orm|emission|emissive|preview|thumb(nail)?)$/.test(w) ? 'other' : null;
    // DirectX normals have their green turned round; the other ones are kept when both are there.
    if (k && i) map = map && map !== 'colour' ? map : k;
    else if (!/^(\d+k|\d{3,4}(x\d+)?|jpe?g|png|webp|gl|dx|base)$/.test(w) || !i) keep.push(word);
  });
  return { map, set: keep.join(' ') };
}

export type Job = { readonly name: string; readonly path: string } & (
  | { readonly do: 'model'; readonly file: In; readonly plan?: In }
  | { readonly do: 'drawing' | 'hatches' | 'table'; readonly file: In }
  | { readonly do: 'surface'; readonly maps: Partial<Record<'colour' | 'normal' | 'roughness', In>> }
  | { readonly do: 'nothing'; readonly why: string });

/** used: pictures that belong to a model among them, by lower-case name. */
export function jobsOf(files: readonly In[], used: ReadonlySet<string>): { readonly jobs: Job[]; readonly left: number; readonly licence?: string } {
  const jobs: Job[] = [], sets = new Map<string, Partial<Record<MapKind, In>> & { path: string }>(), folder = (p: string) => p.slice(0, p.length - baseOf(p).length);
  const same = (f: In) => `${folder(f.path)}${nameOf(f.path)}`.toLowerCase(), plans = new Map(files.filter((f) => extOf(f.path) === 'dxf').map((f) => [same(f), f])), modelled = new Set(files.filter((f) => MODELS.includes(extOf(f.path))).map((f) => folder(f.path)));
  let left = 0, licence: string | undefined;
  for (const f of files) {
    const ext = extOf(f.path), at = { name: nameOf(f.path), path: f.path };
    if (MODELS.includes(ext)) { const plan = plans.get(same(f)); if (plan) plans.delete(same(f)); jobs.push({ ...at, do: 'model', file: f, ...(plan && { plan }) }); }
    else if (ext === 'pat') jobs.push({ ...at, do: 'hatches', file: f });
    else if (ext === 'csv' || (ext === 'json' && baseOf(f.path) !== 'package.json')) jobs.push({ ...at, do: 'table', file: f });
    else if (PICTURES.includes(ext)) {
      const { map, set } = mapOf(f.path), key = `${folder(f.path)}${set}`.toLowerCase(), dx = /dx|directx/i.test(nameOf(f.path));
      // Next to a model an ordinary picture is its texture or its portrait.
      if (used.has(baseOf(f.path).toLowerCase()) || (!map && [...modelled].some((m) => f.path.startsWith(m)))) { left++; continue; }
      const s = sets.get(key) ?? { path: f.path };
      if (map === 'other' || (map && s[map] && dx)) left++;
      else s[map ?? 'colour'] = f;
      sets.set(key, s);
    } else if (CLOSED[ext] && !(['tif', 'tiff', 'exr', 'tga', 'hdr'].includes(ext) && mapOf(f.path).map !== 'colour')) jobs.push({ ...at, do: 'nothing', why: CLOSED[ext]! });
    else {
      if (/licen[cs]e|readme|credit/i.test(at.name) && f.bytes.length < 1e5) licence ??= /CC0|CC[- ]BY(?:[- ](?:NC|SA|ND))*(?: ?\d\.\d)?|Public Domain|MIT Licen[cs]e/i.exec(new TextDecoder().decode(f.bytes))?.[0];
      if (!['bin', 'mtl', 'dxf'].includes(ext)) left++;
    }
  }
  for (const f of plans.values()) jobs.push({ name: nameOf(f.path), path: f.path, do: 'drawing', file: f });
  for (const { path, other: _, ...maps } of sets.values()) {
    const name = mapOf(path).set || nameOf(path);
    if (maps.colour) jobs.push({ name, path, do: 'surface', maps });
    else if (maps.normal || maps.roughness) jobs.push({ name, path, do: 'nothing', why: 'The picture with the colour is missing.' });
  }
  return { jobs, left, ...(licence && { licence }) };
}
