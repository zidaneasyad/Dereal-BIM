import type { NumApi, Pt } from '../contracts';
export const mm = (v: number): number => Math.round(v * 10) / 10 + 0;
export const deg = (v: number): number => (Math.round(v * 10000) / 10000) % 360 + 0;
export const pt = (p: Pt): Pt => [mm(p[0]), mm(p[1])];
/** Reads "3000/2", "1200+150", "3000". Null when it isn't a sum. */
export function sum(text: string): number | null {
  const t = text.replace(/\s+/g, '').replace(/,/g, '.');
  if (!/^[-+]?\d*\.?\d+([-+*/][-+]?\d*\.?\d+)*$/.test(t)) return null;
  const parts = t.match(/(?:^|[-+*/])[-+]?\d*\.?\d+/g) ?? [];
  const terms: number[] = [];
  for (const [i, part] of parts.entries()) {
    const op = i === 0 ? '+' : part[0], n = Number(i === 0 ? part : part.slice(1));
    if (op === '*' || op === '/') terms.push(op === '*' ? terms.pop()! * n : terms.pop()! / n);
    else terms.push(op === '-' ? -n : n);
  }
  const r = terms.reduce((a, b) => a + b, 0);
  return Number.isFinite(r) ? r : null;
}
export const num: NumApi = { mm, deg, pt, sum };
