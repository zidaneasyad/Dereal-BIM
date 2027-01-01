/** Window: a frame with glass in a hole of a wall. "side" is the outside. */
import type { ModuleSpec, Piece, PlanItem, Prism, ResolvedElement, SettingDef, Solid } from '../../contracts';
import { type Frame, barsIn, barsSetting, buildIn, drawIn, frameIn, frameSettings, frameSolids, gapItem, handleSetting, handleSolids, ledgeSetting, markSetting, panes, openingCommands, openingMenu, openingTools, placeIn, positionSettings, sizeSettings, spotIn, typeMark } from '../../core/edit/openings';

const KIND = 'window', GLASS = 'm-kaca', OVER = 40;
const settings: readonly SettingDef[] = [
  ...positionSettings, ...sizeSettings(1200, 1200, 900),
  { key: 'panels', type: 'count', initial: 2, min: 1, max: 20, group: 'shape' },
  { key: 'panelType', type: 'choice', choices: ['fixed', 'casement', 'sliding', 'top-hung'], initial: 'casement', group: 'shape', pictured: {} },
  ...frameSettings('centre'),
  ledgeSetting,
  barsSetting,
  handleSetting(['none', 'lever'], [0.5, 300, 600], true),
  markSetting,
];

/** On the inside, away from the hinge; a panel that opens at the top has it at the bottom. */
function handles(el: ResolvedElement, f: Frame, [z0, z1]: readonly [number, number]): Prism[] {
  const kind = String(el.set.handle), type = el.set.panelType, { w, to, t, local: l } = f, mid = (t[0] + t[1]) / 2;
  if (kind === 'none' || type === 'fixed') return [];
  return panes(l.w, w, el.set.panels as number).flatMap((p, i) => {
    const low = (i % 2 === 0) === (el.set.hinge === 'start'), top = type === 'top-hung', c = mid + (type === 'sliding' ? (i % 2 ? 12 : -12) : 0);
    return handleSolids(l, kind, top ? (p.from + p.to) / 2 : low ? p.to - 35 : p.from + 35, top ? 1 : low ? -1 : 1, c - to * 4, -to, top ? z0 + w + 60 : (z0 + z1) / 2);
  });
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
    const f = frameIn(el, s), { w, t: [t0, t1], mat, to, local: l } = f, [z0, z1] = s.z, mid = (t0 + t1) / 2, all = panes(l.w, w, el.set.panels as number), solids: Solid[] = frameSolids(f, s.z, true), slides = el.set.panelType === 'sliding';
    all.forEach((p, i) => {
      const c = mid + (slides ? (i % 2 ? 12 : -12) : 0);
      solids.push({ solid: 'prism', region: [l.box(p.from, p.to, c - 4, c + 4)], z: [z0 + w, z1 - w], mat: GLASS });
      if (i) solids.push({ solid: 'prism', region: [l.box(p.from - w, p.from, t0, t1)], z: [z0 + w, z1 - w], mat });
      for (const [u0, u1, b0, b1] of barsIn(String(el.set.bars), [p.from, p.to, z0 + w, z1 - w])) solids.push({ solid: 'prism', region: [l.box(u0, u1, c - 12, c + 12)], z: [b0, b1], mat });
    });
    for (const x of handles(el, f, s.z)) solids.push({ solid: 'prism', ...x });
    const ledge = el.set.ledge as number, face = to > 0 ? s.t[1] : s.t[0];
    if (ledge) solids.push({ solid: 'prism', region: [l.strip(Math.min(face, face + to * ledge), Math.max(face, face + to * ledge), OVER)], z: [Math.max(s.hostZ[0], z0 - 40), z0], mat: 'm-plester' });
    return buildIn(el, s, solids);
  },
  plan(el, placed, _joined, cut, ask) {
    const s = spotIn(el, ask, placed);
    return drawIn(el, s, placed.hole!.fits, cut.z, () => {
      const f = frameIn(el, s), { w, t: [t0, t1], mat, to, front, local: l } = f, mid = (t0 + t1) / 2, all = panes(l.w, w, el.set.panels as number), type = el.set.panelType, ledge = el.set.ledge as number, face = to > 0 ? s.t[1] : s.t[0];
      const line = (u0: number, u1: number, t: number): Piece => ({ a: l.p(u0, t), b: l.p(u1, t), turn: 0 }), out: PlanItem[] = [gapItem(s, mat)];
      for (const u of [0, ...all.map(p => p.to)]) { const box = l.box(u, u + w, t0, t1); out.push({ t: 'fill', region: [box], fill: 'white', mat, when: 'fine' }, { t: 'line', pieces: box, pen: 'edge', when: 'fine' }); }
      out.push({ t: 'line', pieces: all.flatMap((p, i) => { const c = mid + (type === 'sliding' ? (i % 2 ? 12 : -12) : 0); return [line(p.from, p.to, c - 9), line(p.from, p.to, c + 9)]; }), pen: 'edge', when: 'fine' });
      for (const p of all) for (const [u0, u1, b0, b1] of barsIn(String(el.set.bars), [p.from, p.to, s.z[0] + w, s.z[1] - w])) if (u1 - u0 < 40 && b0 < cut.z && b1 > cut.z) out.push({ t: 'line', pieces: l.box(u0, u1, mid - 12, mid + 12), pen: 'edge', when: 'fine' });
      for (const x of handles(el, f, s.z)) if (x.z[0] < cut.z) out.push({ t: 'line', pieces: x.region[0]!, pen: 'below', when: 'fine' });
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
