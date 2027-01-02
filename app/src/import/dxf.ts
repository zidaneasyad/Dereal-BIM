/** A DXF file as flat drawings: one per block when the sheet itself is empty, else one of everything in it. */
import type { Pt } from '../contracts';
import type { DxfEntity, DxfPoint } from '../borrowed/cad/dxf-model';
import type { Raw } from './shape';

/** $INSUNITS: mm per unit. 0 says nothing. */
const UNIT: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100 };
const LEFT = new Set(['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF', 'HATCH', 'POINT', 'VIEWPORT', 'WIPEOUT', 'LEADER', 'MULTILEADER', 'RAY', 'XLINE', 'TOLERANCE']);

export async function readDxf(text: string): Promise<{ readonly name: string; readonly raw: Raw }[]> {
  if (/^AutoCAD Binary DXF/.test(text)) throw new Error('This is a binary DXF. Save it as an ASCII (text) DXF.');
  const { readDxfModel } = await import('../borrowed/cad/dxf-model.js'), model = readDxfModel(text), unit = UNIT[Number(model.header.$INSUNITS ?? model.header.INSUNITS)];
  const byName = new Map(model.blocks.map((b) => [b.name.toUpperCase(), b]));
  const draw = (entities: readonly DxfEntity[]) => {
    const lines: Pt[][] = [], left = new Map<string, number>();
    const walk = (list: readonly DxfEntity[], at: (p: DxfPoint) => Pt, depth: number): void => {
      const arc = (c: DxfPoint, rx: number, ry: number, tilt: number, a: number, b: number) => {
        while (b <= a + 1e-9) b += 2 * Math.PI;
        const n = Math.max(2, Math.ceil((b - a) / (Math.PI / 16)));
        lines.push(Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n, x = rx * Math.cos(t), y = ry * Math.sin(t); return at({ x: c.x + x * Math.cos(tilt) - y * Math.sin(tilt), y: c.y + x * Math.sin(tilt) + y * Math.cos(tilt) }); }));
      };
      for (const e of list) {
        if (e.invisible) continue;
        // Drawn from below, as mirrored blocks sometimes are.
        const under = (e.extrusion?.z ?? 1) < 0, own = at;
        if (under) at = (p) => own({ x: -p.x, y: p.y });
        switch (e.type) {
          case 'LINE': lines.push([own(e.start), own(e.end)]); break;
          case 'CIRCLE': arc(e.center, e.radius, e.radius, 0, 0, 2 * Math.PI); break;
          case 'ARC': arc(e.center, e.radius, e.radius, 0, e.startAngle, e.endAngle); break;
          case 'ELLIPSE': { at = own; const r = Math.hypot(e.majorAxis.x, e.majorAxis.y); arc(e.center, r, r * e.ratio * (under ? -1 : 1), Math.atan2(e.majorAxis.y, e.majorAxis.x), e.startParam, e.endParam); break; }
          case 'LWPOLYLINE': case 'POLYLINE_2D': case 'POLYLINE_3D': {
            const v = e.vertices as (DxfPoint & { readonly bulge?: number })[], pts: Pt[] = v.length ? [at(v[0]!)] : [];
            for (let i = 0; i < v.length - (e.closed ? 0 : 1); i++) {
              const a = v[i]!, b = v[(i + 1) % v.length]!, k = a.bulge ?? 0;
              if (Math.abs(k) > 1e-6) {
                // A bulge is the tangent of a quarter of the angle the arc turns through.
                const turn = 4 * Math.atan(k), dx = b.x - a.x, dy = b.y - a.y, h = 1 / (2 * Math.tan(turn / 2)), cx = (a.x + b.x) / 2 - dy * h, cy = (a.y + b.y) / 2 + dx * h;
                const n = Math.max(2, Math.ceil(Math.abs(turn) / (Math.PI / 16)));
                for (let j = 1; j < n; j++) { const t = turn * j / n, x = a.x - cx, y = a.y - cy; pts.push(at({ x: cx + x * Math.cos(t) - y * Math.sin(t), y: cy + x * Math.sin(t) + y * Math.cos(t) })); }
              }
              pts.push(at(b));
            }
            if (pts.length > 1) lines.push(pts);
            break;
          }
          case 'SPLINE': { const pts = curve(e); if (pts.length > 1) lines.push(pts.map(own)); break; }
          case 'SOLID': case 'TRACE': case '3DFACE': { const [a, b, c, d] = e.points as DxfPoint[], f = e.type === '3DFACE' ? own : at; lines.push((e.type === '3DFACE' ? [a, b, c, d, a] : [a, b, d, c, a]).map((p) => f(p!))); break; }
          case 'INSERT': case 'MINSERT': {
            const b = byName.get(String(e.block).toUpperCase());
            if (!b || depth > 8) { left.set('INSERT', (left.get('INSERT') ?? 0) + 1); break; }
            const c = Math.cos(e.rotation), s = Math.sin(e.rotation), put = at;
            for (let i = 0; i < (e.cols ?? 1); i++) for (let j = 0; j < (e.rows ?? 1); j++) walk(b.entities, (p) => {
              const x = (p.x - (b.base?.x ?? 0)) * e.scale.x + i * (e.colSpacing ?? 0), y = (p.y - (b.base?.y ?? 0)) * e.scale.y + j * (e.rowSpacing ?? 0);
              return put({ x: e.insert.x + x * c - y * s, y: e.insert.y + x * s + y * c });
            }, depth + 1);
            break;
          }
          default: left.set(e.type, (left.get(e.type) ?? 0) + 1);
        }
        at = own;
      }
    };
    walk(entities, (p) => [p.x, p.y], 0);
    const odd = [...left].filter(([t]) => !LEFT.has(t)).reduce((n, [, k]) => n + k, 0), texts = [...left].reduce((n, [t, k]) => n + (LEFT.has(t) ? k : 0), 0);
    const notes = [...(texts ? [`${texts} text${texts > 1 ? 's' : ''} and fills left out`] : []), ...(odd ? [`${odd} thing${odd > 1 ? 's' : ''} in it can't be read`] : [])];
    return { parts: [], lines: lines.filter((l) => l.every((p) => p.every(Number.isFinite))), notes, ...(unit && { unit }) } satisfies Raw;
  };
  const sheet = model.blocks.find((b) => b.name.toUpperCase() === '*MODEL_SPACE'), whole = draw(sheet?.entities ?? []);
  if (whole.lines.length) return [{ name: '', raw: whole }];
  const each = model.blocks.filter((b) => !b.name.startsWith('*')).map((b) => ({ name: b.name, raw: draw(b.entities) })).filter((b) => b.raw.lines!.length);
  if (!each.length) throw new Error('There are no lines in this DXF.');
  return each;
}

/** A spline by its control points (De Boor), or straight through the points it was fitted to. */
function curve(e: DxfEntity): DxfPoint[] {
  const c = e.control as DxfPoint[], k = e.knots as number[], p = e.degree as number, w = (e.weights ?? c.map(() => 1)) as number[];
  if (c.length <= p || k.length < c.length + p + 1) return e.fit as DxfPoint[];
  const n = Math.min(200, c.length * 6), from = k[p]!, to = k[c.length]!;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = from + (to - from) * i / n;
    let s = p;
    while (s < c.length - 1 && t >= k[s + 1]!) s++;
    const d = Array.from({ length: p + 1 }, (_, j) => { const q = c[s - p + j]!, g = w[s - p + j]!; return [q.x * g, q.y * g, g] as [number, number, number]; });
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const lo = k[j + s - p]!, hi = k[j + 1 + s - r]!, a = hi > lo ? (t - lo) / (hi - lo) : 0;
      d[j] = [0, 1, 2].map((x) => d[j - 1]![x]! * (1 - a) + d[j]![x]! * a) as [number, number, number];
    }
    const [x, y, g] = d[p]!;
    return { x: x / g, y: y / g };
  });
}
