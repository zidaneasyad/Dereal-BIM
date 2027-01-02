/** A full circle as a way of drawing: click the centre, then a point on it, or type the radius. */
import type { CommandCall, Deg, Mm, Pt, ToolInput, ToolSpec } from '../contracts';
import { gap } from '../core/edit/transform';

/** A path goes round in two halves and ends where it began; an outline in four quarters. */
export function circle(c: Pt, r: Mm, kind: 'path' | 'area', from = 0, clockwise = false): { readonly path: Pt[]; readonly turns: Deg[] } {
  const n = kind === 'path' ? 2 : 4, way = clockwise ? -1 : 1;
  const path = Array.from({ length: n }, (_, i): Pt => { const a = from + way * i * 2 * Math.PI / n; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; });
  return { path: kind === 'path' ? [...path, path[0]!] : path, turns: path.map(() => way * 360 / n) };
}
/** atPointer: it begins where the pointer is, for what has a beginning, such as a stair. */
export const circleTool = (command: string, kind: 'path' | 'area', call: (k: ToolInput, ring: { readonly path: Pt[]; readonly turns: Deg[] }) => readonly CommandCall[] | null, o: { readonly least?: Mm; readonly atPointer?: true; readonly clockwise?: (k: ToolInput) => boolean; readonly gives?: ToolSpec['gives'] } = {}): ToolSpec => ({
  id: `${command.replace(/\.draw$/, '')}.circle`, command, mode: 'circle', then: 'again', ...(o.gives && { gives: o.gives }),
  steps: [{ key: 'centre', ask: 'point', prompt: 'Centre of the circle' }, { key: 'through', ask: 'point', from: 'centre', fields: ['radius'], prompt: 'A point on the circle, or type the radius' }],
  calls(k, cursor) {
    const c = k.points.centre, on = k.points.through ?? cursor;
    if (!c || !on) return null;
    const r = k.numbers.radius || gap(c, on);
    return r < (o.least ?? 10) ? null : call(k, circle(c, r, kind, o.atPointer ? Math.atan2(on[1] - c[1], on[0] - c[0]) : 0, o.clockwise?.(k)));
  },
});
