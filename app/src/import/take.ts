/** The import engine: files in, things for the library out. A file that can't be read is named with its reason and doesn't stop the rest. Loaded with the first file. */
import { readPat, type Loaded } from '../draw/pat';
import { readDxf } from './dxf';
import { baseOf, extOf, jobsOf, unzipAll, type In, type Job } from './files';
import { guess, make, type How, type Made, type Raw } from './shape';
import { readTable, type TableRow } from './table';
import type { Credit } from '../contracts';

export type Draft =
  | { readonly kind: 'object'; readonly raw: Raw; readonly how: How; readonly plan?: { readonly raw: Raw; readonly turn: number }; readonly made: Made }
  | { readonly kind: 'surface'; readonly colour: string; readonly picture: string; readonly size: readonly [number, number]; readonly maps: { readonly normal?: string; readonly roughness?: string } }
  | { readonly kind: 'hatch'; readonly hatch: Loaded }
  | { readonly kind: 'material'; readonly row: TableRow };
export interface Read { readonly file: string; readonly name: string; readonly notes: readonly string[]; readonly credit: Credit; /** Why it can't be used. */ readonly why?: string; readonly draft?: Draft }

const pause = () => new Promise<void>((ok) => setTimeout(ok));
/** Names come from files: "sofa_two-seat.glb" is "sofa two-seat". */
const tidy = (name: string) => { const t = name.replace(/[_\s]+/g, ' ').trim(); return t ? t[0]!.toUpperCase() + t.slice(1) : 'Untitled'; };
export const objectFrom = (raw: Raw, how = guess(raw), plan?: { readonly raw: Raw; readonly turn: number }): Draft & { kind: 'object' } => ({ kind: 'object', raw, how, ...(plan && { plan }), made: make(raw, how, plan) });
const text = (f: In) => new TextDecoder().decode(f.bytes);

export async function planFrom(f: In): Promise<Raw> { return (await readDxf(text(f)))[0]!.raw; }

/** tell gets every thing as soon as it is there; step says what is being read. */
export async function take(given: readonly In[], tell: (r: Read) => void, step: (done: number, of: number, name: string) => void): Promise<{ readonly left: number }> {
  const { files, bad } = await unzipAll(given), used = new Set<string>(), first = jobsOf(files, used), models = first.jobs.filter((j) => j.do === 'model');
  const credit: Credit = first.licence ? { licence: first.licence } : {};
  for (const b of bad) tell({ file: b.path, name: baseOf(b.path), notes: [], credit, why: b.why });
  let done = 0, all = first.jobs.length;
  const each = async (j: Job) => {
    step(++done, all, j.name);
    await pause();
    const at = { file: j.path, credit, name: tidy(j.name), notes: [] as readonly string[] };
    try {
      if (j.do === 'nothing') tell({ ...at, why: j.why });
      else if (j.do === 'model') {
        const { readModel } = await import('../view3d/read-model'), { used: took, ...raw } = await readModel(j.file, files);
        took.forEach((n) => used.add(n));
        const plan = j.plan && { raw: await planFrom(j.plan), turn: 0 };
        tell({ ...at, notes: raw.notes, draft: objectFrom(raw, guess(raw), plan) });
      } else if (j.do === 'drawing') {
        const list = await readDxf(text(j.file));
        for (const { name, raw } of list) tell({ ...at, ...(name && { name: tidy(name) }), notes: raw.notes, draft: objectFrom(raw) });
      } else if (j.do === 'hatches') {
        const list = readPat(text(j.file));
        if (!list.length) throw new Error('It has no hatch pattern in it. A .pat file from AutoCAD, Revit or Rhino works.');
        for (const hatch of list) tell({ ...at, name: tidy(hatch.name), draft: { kind: 'hatch', hatch } });
      } else if (j.do === 'table') {
        const { rows, notes } = readTable(text(j.file), extOf(j.path) === 'json');
        rows.forEach((row, i) => tell({ ...at, name: row.name, notes: i ? [] : notes, credit: { ...credit, ...row.credit }, draft: { kind: 'material', row } }));
      } else if (j.do === 'surface') {
        const { colour, normal, roughness } = j.maps, main = await picture(colour!, 512);
        tell({ ...at, draft: { kind: 'surface', colour: main.average, picture: main.data, size: [1000, Math.round(1000 * main.ratio)], maps: { ...(normal && { normal: (await picture(normal, 1024)).data }), ...(roughness && { roughness: (await picture(roughness, 1024)).data }) } } });
      }
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      // What a loader throws by itself is for programmers.
      tell({ ...at, why: e instanceof Error && e.constructor === Error && /^[A-Z].*\.$/.test(why) && !why.startsWith('THREE') ? why : `This file is damaged, or of a kind that can't be read. (${why.slice(0, 90)})` });
    }
  };
  for (const j of models) await each(j);
  const rest = jobsOf(files, used);
  all = models.length + rest.jobs.filter((j) => j.do !== 'model').length;
  for (const j of rest.jobs) if (j.do !== 'model') await each(j);
  return { left: rest.left };
}

/** Smaller, as JPG, with its middle colour. ratio: height for a width of 1. */
async function picture(f: In, most: number): Promise<{ data: string; average: string; ratio: number }> {
  let image: ImageBitmap;
  try { image = await createImageBitmap(new Blob([f.bytes as Uint8Array<ArrayBuffer>])); } catch { throw new Error('This picture can\'t be opened.'); }
  const k = Math.min(1, most / Math.max(image.width, image.height)), w = Math.max(1, Math.round(image.width * k)), h = Math.max(1, Math.round(image.height * k));
  const draw = (w: number, h: number) => { const c = new OffscreenCanvas(w, h), ctx = c.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(image, 0, 0, w, h); return { c, ctx }; };
  const small = draw(8, 8).ctx.getImageData(0, 0, 8, 8).data, sum = [0, 0, 0];
  for (let i = 0; i < small.length; i++) if (i % 4 < 3) sum[i % 4]! += small[i]! / 64;
  const bytes = new Uint8Array(await (await draw(w, h).c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { data: `data:image/jpeg;base64,${btoa(raw)}`, average: `#${sum.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`, ratio: image.height / image.width };
}
