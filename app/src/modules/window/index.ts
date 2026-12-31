/** Window: a frame with glass in a hole of a wall. "side" is the outside. */
import type { ModuleSpec, Piece, PlanItem, SettingDef, Solid } from '../../contracts';
import { type Frame, buildIn, drawIn, frameIn, frameSettings, frameSolids, gapItem, markSetting, openingCommands, openingMenu, openingTools, placeIn, positionSettings, sizeSettings, spotIn, typeMark } from '../../core/edit/openings';

const KIND = 'window', GLASS = 'm-kaca', OVER = 40;
const settings: readonly SettingDef[] = [
  ...positionSettings, ...sizeSettings(1200, 1200, 900),
  { key: 'panels', type: 'count', initial: 2, min: 1, max: 20, group: 'shape' },
  { key: 'panelType', type: 'choice', choices: ['fixed', 'casement', 'sliding', 'top-hung'], initial: 'casement', group: 'shape' },
  ...frameSettings('centre'),
  // How far the sill sticks out on the outside. 0 = none.
  { key: 'ledge', type: 'mm', initial: 45, min: 0, max: 1000, group: 'build-up' },
  markSetting,
];

/** From where to where each pane runs between the frame and the posts. */
function panes(f: Frame, n: number): { readonly from: number; readonly to: number }[] {
  const each = Math.max(1, (f.local.w - (n + 1) * f.w) / n);
  return Array.from({ length: n }, (_, i) => { const from = f.w + i * (each + f.w); return { from, to: from + each }; });
}

const base = { kind: KIND, name: 'Window', idPrefix: 'o', labelPrefix: 'W', defaultLayer: 'l-pintu', settings };
const spec: ModuleSpec = {
  ...base, version: 1, api: 1, base: 'hole', shapeRule: {}, offers: ['volume'], typeMark: typeMark(KIND, settings, base.labelPrefix),
  picture: {
    views: ['front', 'plan'],
    dims: [
      { key: 'width', view: 'front', axis: 'x', side: 'top' },
      { key: 'height', view: 'front', axis: 'y', side: 'right' },
      { key: 'sill', view: 'front', axis: 'y', side: 'left', fromFloor: true },
      { key: 'frameWidth', view: 'front', axis: 'x', side: 'bottom' },
    ],
    hotspots: [
      { id: 'pane', view: 'front', key: 'panelType', kind: 'cycle', choices: ['fixed', 'casement', 'sliding', 'top-hung'], tip: 'Click pane: Fixed, Casement, Sliding, Awning' },
    ],
    hides: ['panelType'],
  },
  place(el, ask) {
    const s = spotIn(el, ask), f = frameIn(el, s), out = f.to > 0 ? s.t[1] : s.t[0], swing = f.front + f.to * f.local.w / (el.set.panels as number);
    const far = [out + f.to * (el.set.ledge as number), ...(el.set.panelType === 'casement' ? [swing] : [])];
    return placeIn(el, s, far.flatMap(t => [f.local.p(-OVER, t), f.local.p(f.local.w + OVER, t)]));
  },
  build(el, placed, _joined, ask) {
    const s = spotIn(el, ask, placed);
    if (!placed.hole!.fits) return buildIn(el, s, []);
    const f = frameIn(el, s), { w, t: [t0, t1], mat, to, local: l } = f, [z0, z1] = s.z, mid = (t0 + t1) / 2, all = panes(f, el.set.panels as number), solids: Solid[] = frameSolids(f, s.z, true), slides = el.set.panelType === 'sliding';
    all.forEach((p, i) => {
      const c = mid + (slides ? (i % 2 ? 12 : -12) : 0);
      solids.push({ solid: 'prism', region: [l.box(p.from, p.to, c - 4, c + 4)], z: [z0 + w, z1 - w], mat: GLASS });
      if (i) solids.push({ solid: 'prism', region: [l.box(p.from - w, p.from, t0, t1)], z: [z0 + w, z1 - w], mat });
    });
    const ledge = el.set.ledge as number, face = to > 0 ? s.t[1] : s.t[0];
    if (ledge) solids.push({ solid: 'prism', region: [l.strip(Math.min(face, face + to * ledge), Math.max(face, face + to * ledge), OVER)], z: [Math.max(s.hostZ[0], z0 - 40), z0], mat: 'm-plester' });
    return buildIn(el, s, solids);
  },
  plan(el, placed, _joined, cut, ask) {
    const s = spotIn(el, ask, placed);
    return drawIn(el, s, placed.hole!.fits, cut.z, () => {
      const f = frameIn(el, s), { w, t: [t0, t1], mat, to, front, local: l } = f, mid = (t0 + t1) / 2, all = panes(f, el.set.panels as number), type = el.set.panelType, ledge = el.set.ledge as number, face = to > 0 ? s.t[1] : s.t[0];
      const line = (u0: number, u1: number, t: number): Piece => ({ a: l.p(u0, t), b: l.p(u1, t), turn: 0 }), out: PlanItem[] = [gapItem(s, mat)];
      for (const u of [0, ...all.map(p => p.to)]) { const box = l.box(u, u + w, t0, t1); out.push({ t: 'fill', region: [box], fill: 'white', mat, when: 'fine' }, { t: 'line', pieces: box, pen: 'edge', when: 'fine' }); }
      out.push({ t: 'line', pieces: all.flatMap((p, i) => { const c = mid + (type === 'sliding' ? (i % 2 ? 12 : -12) : 0); return [line(p.from, p.to, c - 9), line(p.from, p.to, c + 9)]; }), pen: 'edge', when: 'fine' });
      out.push({ t: 'line', pieces: [line(0, l.w, mid)], pen: 'edge', when: 'merged' });
      // The wall draws the line at its own face.
      if (ledge) out.push({ t: 'line', pieces: l.strip(face, face + to * ledge, OVER).slice(1), pen: 'below', when: 'fine' });
      // A side-hung panel stands half open; neighbours hang on opposite sides, the first one on the hinge side.
      if (type === 'casement') out.push({ t: 'line', pen: 'below', when: 'fine', pieces: all.flatMap((p, i): Piece[] => {
        const low = (i % 2 === 0) === (el.set.hinge === 'start'), u = low ? p.from : p.to, dir = low ? 1 : -1, r = p.to - p.from, k = r * Math.SQRT1_2, tip = l.p(u + dir * k, front + to * k);
        return [{ a: l.p(u, front), b: tip, turn: 0 }, { a: l.p(u + dir * r, front), b: tip, turn: dir * to * 45 }];
      }) });
      return out;
    });
  },
  commands: openingCommands(base), tools: openingTools(KIND, true),
  ...openingMenu(KIND, 'panelType'),
};
export default spec;
