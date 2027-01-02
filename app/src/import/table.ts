/** Our own table of materials, as .csv or .json: name, hatch, surface, colour, priority, source, author, licence. Only the name is needed. */
import type { Credit } from '../contracts';

export interface TableRow { readonly name: string; readonly hatch?: string; readonly surface?: string; readonly colour?: string; readonly priority?: number; readonly credit?: Credit }
const ALSO: Record<string, string> = { color: 'colour', cut: 'hatch', 'cut hatch': 'hatch', license: 'licence', material: 'name' };

function cells(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0]!, by = [';', '\t', ','].reduce((a, c) => (first.split(c).length > first.split(a).length ? c : a), ','), rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted && c !== undefined) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === by || c === '\n' || c === undefined) { rows.at(-1)!.push(cell.trim()); cell = ''; if (c === '\n') rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  return rows.filter((r) => r.some(Boolean));
}
export function readTable(text: string, json: boolean): { readonly rows: TableRow[]; readonly notes: string[] } {
  let raw: Record<string, unknown>[];
  if (json) {
    let data: unknown;
    try { data = JSON.parse(text); } catch { throw new Error('This .json is damaged.'); }
    const list = Array.isArray(data) ? data : (data as { materials?: unknown } | null)?.materials;
    if (!Array.isArray(list)) throw new Error('This .json holds no list of materials.');
    raw = list.filter((r) => r && typeof r === 'object');
  } else {
    const [head, ...rows] = cells(text.replace(/^\uFEFF/, ''));
    raw = rows.map((r) => Object.fromEntries(r.map((v, i) => [head![i] ?? '', v])));
  }
  const notes: string[] = [], rows = raw.flatMap((r, i): TableRow[] => {
    const at = new Map(Object.entries(r).map(([k, v]) => { const key = k.trim().toLowerCase(); return [ALSO[key] ?? key, v === null || v === undefined ? '' : String(v).trim()]; }));
    const name = at.get('name'), hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(at.get('colour') ?? '')?.[1], priority = Number(at.get('priority') || NaN);
    if (!name) { notes.push(`Row ${i + 1} has no name`); return []; }
    if (at.get('colour') && !hex) notes.push(`${name}: the colour must look like #c98a6b`);
    const credit = Object.fromEntries((['source', 'author', 'licence'] as const).flatMap((k) => (at.get(k) ? [[k, at.get(k)!]] : [])));
    return [{ name, ...(at.get('hatch') && { hatch: at.get('hatch')! }), ...(at.get('surface') && { surface: at.get('surface')! }), ...(hex && { colour: `#${(hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex).toLowerCase()}` }),
      ...(priority >= 1 && priority <= 999 && { priority: Math.round(priority) }), ...(Object.keys(credit).length && { credit }) }];
  });
  if (!rows.length) throw new Error('There is no column "name" with materials under it.');
  return { rows, notes };
}
