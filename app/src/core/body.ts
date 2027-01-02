/** Bodies read from a file, as a project keeps them: numbers packed as text, unpacked once. */
import type { ModelData } from '../contracts';

export function pack(list: ArrayLike<number>): string {
  const bytes = new Uint8Array(Int32Array.from(list).buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
export function unpack(text: string): Int32Array {
  const raw = atob(text), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Int32Array(bytes.buffer, 0, raw.length >> 2);
}

export interface Body { readonly mat: string; readonly sheet?: true; /** In mm. */ readonly at: readonly number[]; readonly faces: readonly (readonly number[])[]; /** Turned the other way round, for a mirrored one. */ readonly back: readonly (readonly number[])[] }
const open = new WeakMap<object, readonly Body[]>();
export function bodiesOf(m: ModelData): readonly Body[] {
  let out = open.get(m);
  if (!out) {
    out = m.bodies.map((b) => {
      const n = unpack(b.faces), faces: number[][] = [];
      for (let i = 0; i < n.length; i += 3) faces.push([n[i]!, n[i + 1]!, n[i + 2]!]);
      return { mat: b.mat, ...(b.sheet && { sheet: true as const }), at: Array.from(unpack(b.at), (v) => v / 10), faces, back: faces.map(([a, c, d]) => [d!, c!, a!]) };
    });
    open.set(m, out);
  }
  return out;
}
