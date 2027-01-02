/** Another surface on the outside of an element. What is cut, its material and the lists don't know about it. */
import type { Id, ModuleSpec, Paint, Piece, Placed, ResolvedElement, SettingDef, Shape, Solid } from '../contracts';
import { band } from './geo/band';

const def = (key: string): SettingDef => ({ key, type: 'material', initial: '', group: 'look', quiet: true });
const FACED = ['paintOut', 'paintIn', 'paintEdge'].map(def), OTHER = ['paintTop', 'paintEdge', 'paintBottom'].map(def);
/** The sides of this kind that can have their own surface. What fills an opening asks before its offers are known, and has a body. */
export const paintsOf = (spec: Omit<ModuleSpec, 'offers'> & Partial<Pick<ModuleSpec, 'offers'>>): readonly SettingDef[] => (spec.offers?.includes('volume') === false ? [] : spec.faced ? FACED : OTHER);
export const withPaint = (spec: ModuleSpec): ModuleSpec => { const more = paintsOf(spec); return more.length ? { ...spec, settings: [...spec.settings, ...more] } : spec; };

const linesOf = (s: Shape): readonly Piece[] => (s.base === 'path' ? s.pts.slice(1).map((b, i) => ({ a: s.pts[i]!, b, turn: s.turns?.[i] ?? 0 })) : []);
/** Glass stays glass. */
const CLEAR = 'm-kaca';
/** Gives the bodies of an element their surfaces. Without any they are returned as they are. */
export function painted(solids: readonly Solid[], el: ResolvedElement, placed: Placed): readonly Solid[] {
  const get = (key: string) => (el.set[key] as Id) || undefined, edge = get('paintEdge'), out = get('paintOut'), into = get('paintIn'), top = get('paintTop'), bottom = get('paintBottom');
  if (!edge && !out && !into && !top && !bottom) return solids;
  const common = { ...(edge && { edge }), ...(top && { top }), ...(bottom && { bottom }) }, { strip } = placed;
  // The outside is the side whose finish goes first round a free end.
  const [left, right] = strip?.wrapFrom === 'right' ? [into, out] : [out, into];
  const paint: Paint = 'paintOut' in el.set ? { ...common, lines: strip ? [strip.axis] : linesOf(el.shape), ...(left && { left }), ...(right && { right }) } : common;
  return solids.map((s) => (s.mat === CLEAR ? s : { ...s, paint }));
}

/** The surface of a face with this outward normal and these corners. */
export function surfaceAt(s: Solid, nx: number, ny: number, nz: number, corners: readonly { readonly p: readonly [number, number, number] }[]): Id {
  const p = s.paint;
  if (!p) return s.mat;
  let x = 0, y = 0;
  for (const c of corners) { x += c.p[0] / corners.length; y += c.p[1] / corners.length; }
  const up = nz / (Math.hypot(nx, ny, nz) || 1);
  if (!p.lines) return (up > 0.02 ? p.top : up < -0.02 ? p.bottom : p.edge) || s.mat;
  if (Math.abs(up) > 0.7) return p.edge || s.mat;
  // Beside the nearest piece of its line: along it, or round its end.
  let best = Infinity, side = 0;
  for (const l of p.lines) {
    const long = band.length(l), [along, off] = band.st(l, [x, y]), far = Math.hypot(off, Math.max(0, -along, along - long));
    if (far >= best) continue;
    const d = band.directionAt(l, Math.max(0, Math.min(long, along)));
    best = far;
    side = (d[0] * ny - d[1] * nx) / (Math.hypot(nx, ny) || 1);
  }
  return (Math.abs(side) < 0.5 ? p.edge : side > 0 ? p.left : p.right) || s.mat;
}
