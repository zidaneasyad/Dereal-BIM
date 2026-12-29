/** Gate: an opening inside a railing or fence. */
import type { ModuleSpec, Piece, PlanItem, Pt, ResolvedElement, SettingDef, Solid } from '../../contracts';
import { type Spot, buildIn, drawIn, gapItem, markSetting, openingCommands, openingTools, placeIn, spotIn, typeMark } from '../../core/edit/openings';
import { localOf } from '../../core/edit/holes';
import { piecesOf } from '../../core/edit/transform';

const K = 'gate', M = 'm-hollow';
const settings: readonly SettingDef[] = [
  { key: 'side', type: 'side', initial: 'right', group: 'position' }, { key: 'hinge', type: 'end', initial: 'start', group: 'position' },
  { key: 'width', type: 'mm', initial: 1000, min: 400, max: 6000, group: 'shape' },
  { key: 'height', type: 'mm', initial: 0, zero: 'Same as railing', min: 0, max: 5000, group: 'shape', rises: true },
  { key: 'leaf', type: 'choice', choices: ['single', 'double', 'sliding'], initial: 'single', group: 'shape' },
  { key: 'thickness', type: 'mm', initial: 40, min: 15, max: 150, group: 'build-up' },
  { key: 'angle', type: 'deg', initial: 90, min: 0, max: 180, group: 'look' },
  { key: 'material', type: 'material', initial: M, group: 'build-up' }, markSetting,
];
function leaves(el: ResolvedElement, s: Spot) {
  const to: 1 | -1 = el.set.side === 'left' ? 1 : -1, front = to > 0 ? s.t[1] : s.t[0], l = localOf(s.line, s.span, (s.t[0] + s.t[1]) / 2);
  const pad = Math.min(25, l.w * 0.05), cw = Math.max(100, l.w - 2 * pad), t = Math.min(el.set.thickness as number, cw / 2), ang = el.set.angle as number, st = el.set.hinge === 'start', d: 1 | -1 = st ? 1 : -1, u = st ? pad : l.w - pad;
  const sw = (u0: number, dir: 1 | -1, len: number) => {
    const r = ang * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r), p = (x: number, y: number): Pt => l.p(u0 + dir * (x * c + y * sn), front + to * (x * sn - y * c)), pts = [p(0, 0), p(len, 0), p(len, t), p(0, t)];
    return { outline: piecesOf({ pts: dir * to > 0 ? [...pts].reverse() : pts }, true), face: { a: pts[0]!, b: pts[1]!, turn: 0 }, ...(ang > 0.5 && { arc: { a: l.p(u0 + dir * len, front), b: pts[1]!, turn: dir * to * ang } }) };
  };
  let panels = [sw(u, d, cw)], track: Piece[] = [];
  if (el.set.leaf === 'double') panels = [sw(pad, 1, cw / 2 - 3), sw(l.w - pad, -1, cw / 2 - 3)];
  else if (el.set.leaf === 'sliding') {
    const n = front + to * (t + 15), q = (x: number, y: number): Pt => l.p(u - d * x, n + to * y), f = cw * 0.6;
    panels = [{ outline: l.box(pad, l.w - pad, Math.min(n - to * t, n), Math.max(n - to * t, n)), face: { a: l.p(pad, n), b: l.p(l.w - pad, n), turn: 0 } }];
    track = [{ a: q(0, 0), b: q(cw, 0), turn: 0 }, { a: q(0, 50), b: q(f, 50), turn: 0 }, { a: q(f, 50), b: q(f - 50, 75), turn: 0 }, { a: q(f, 50), b: q(f - 50, 25), turn: 0 }];
  }
  return { panels, track, l, pad, front, to, t };
}
const base = { kind: K, name: 'Gate', idPrefix: 'gt', labelPrefix: 'G', defaultLayer: 'l-railing', settings }, opts = { host: 'open' as const, hostPrompt: 'Choose a railing or fence.', atPrompt: 'Point at a railing or fence. Type the distance to the end' };
const spec: ModuleSpec = {
  ...base, version: 1, api: 1, base: 'hole', shapeRule: {}, offers: ['volume'], typeMark: typeMark(K, settings, base.labelPrefix),
  place(el, ask) { const s = spotIn(el, ask, undefined, true), { panels, track } = leaves(el, s); return placeIn(el, s, [...panels.flatMap(p => [...p.outline, ...(p.arc ? [p.arc] : [])]), ...track].flatMap(p => [p.a, p.b])); },
  build(el, placed, _j, ask) {
    const s = spotIn(el, ask, placed, true);
    if (!placed.hole!.fits) return buildIn(el, s, []);
    const { l, pad, front, to, t } = leaves(el, s), mat = (el.set.material as string) || M, [z0, z1] = placed.z, b = el.set.leaf === 'sliding' ? front + to * (t + 15) : front;
    const bx = (u0: number, u1: number): Solid => ({ solid: 'prism', region: [l.box(u0, u1, Math.min(b, b - to * t), Math.max(b, b - to * t))], z: [z1 - z0 > 80 ? z0 + 40 : z0, z1], mat });
    return buildIn(el, s, el.set.leaf === 'double' ? [bx(pad, l.w / 2 - 3), bx(l.w / 2 + 3, l.w - pad)] : [bx(pad, l.w - pad)]);
  },
  plan(el, placed, _j, cut, ask) {
    const s = spotIn(el, ask, placed, true);
    return drawIn(el, s, placed.hole!.fits, cut.z, () => {
      const mat = (el.set.material as string) || M, { panels, track } = leaves(el, s), out: PlanItem[] = [gapItem(s, mat)];
      for (const p of panels) out.push({ t: 'fill', region: [p.outline], fill: 'white', mat, when: 'fine' }, { t: 'line', pieces: p.outline, pen: 'edge', when: 'fine' }, { t: 'line', pieces: [p.face], pen: 'edge', when: 'merged' }, ...(p.arc ? [{ t: 'line', pieces: [p.arc], pen: 'below' } as PlanItem] : []));
      return [...out, ...(track.length ? [{ t: 'line', pieces: track.slice(0, 1), pen: 'above' } as PlanItem, { t: 'line', pieces: track.slice(1), pen: 'below', when: 'fine' } as PlanItem] : [])];
    });
  },
  commands: openingCommands(base, opts), tools: openingTools(K, true, opts),
};
export default spec;
