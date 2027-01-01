/** Door: a frame and a leaf in a hole of a wall. */
import type { ModuleSpec, Piece, PlanItem, Pt, ResolvedElement, SettingDef, Solid } from '../../contracts';
import { type Frame, barsIn, buildIn, drawIn, frameIn, frameSettings, frameSolids, gapItem, handleSetting, handleSolids, markSetting, openingCommands, openingMenu, openingTools, placeIn, positionSettings, sizeSettings, spotIn, typeMark } from '../../core/edit/openings';
import { piecesOf } from '../../core/edit/transform';

const KIND = 'door', LEAF = 'm-kusen-kayu';
const settings: readonly SettingDef[] = [
  ...positionSettings.map(d => d.key === 'side' ? { ...d, initial: 'right' } : d), ...sizeSettings(900, 2100, 0),
  { key: 'leaf', type: 'choice', choices: ['single', 'double', 'sliding', 'folding', 'none'], initial: 'single', group: 'shape', pictured: {} },
  // A solid leaf, or glass with glazing bars in it.
  { key: 'glazing', type: 'choice', choices: ['solid', 'glass', 'cross', 'grid'], initial: 'solid', group: 'shape', pictured: {} },
  ...frameSettings('opening side'),
  { key: 'thickness', type: 'mm', initial: 40, min: 5, max: 200, group: 'build-up' },
  { key: 'angle', type: 'deg', initial: 90, min: 0, max: 180, group: 'look' },
  { key: 'threshold', type: 'yes-no', initial: true, group: 'look', pictured: { values: [[true, 'Threshold'], [false, 'No threshold']], closeUp: [0.5, -250, 800] } },
  handleSetting(['none', 'lever', 'knob', 'bar'], [0.82, 700, 700]),
  markSetting,
];

/** One flat panel: from a point of the frame, at an angle from the closed position. thin: the side it was closed against. */
interface Panel { readonly outline: Piece[]; readonly face: Piece; readonly arc?: Piece; readonly tip: Pt }
function panel(f: Frame, u: number, dir: 1 | -1, len: number, thick: number, angle: number): Panel {
  const r = angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), at = (x: number, y: number) => f.local.p(u + dir * (x * c + y * s), f.front + f.to * (x * s - y * c));
  const pts = [at(0, 0), at(len, 0), at(len, thick), at(0, thick)], closed = f.local.p(u + dir * len, f.front);
  // Material on the left, also when the panel is a mirror image.
  return { outline: piecesOf({ pts: dir * f.to > 0 ? [...pts].reverse() : pts }, true), face: { a: pts[0]!, b: pts[1]!, turn: 0 }, tip: pts[1]!, ...(angle > 0.5 && { arc: { a: closed, b: pts[1]!, turn: dir * f.to * angle } }) };
}
/** The leaves as they stand in plan. */
function leaves(el: ResolvedElement, f: Frame): { readonly panels: Panel[]; readonly track: Piece[] } {
  const { w } = f, W = f.local.w, clear = W - 2 * w, t = Math.min(el.set.thickness as number, clear / 2), angle = el.set.angle as number, start = el.set.hinge === 'start', dir = start ? 1 : -1, u = start ? w : W - w;
  switch (el.set.leaf) {
    case 'single': return { panels: [panel(f, u, dir, clear, t, angle)], track: [] };
    case 'double': return { panels: [panel(f, w, 1, clear / 2, t, angle), panel(f, W - w, -1, clear / 2, t, angle)], track: [] };
    case 'sliding': {
      // Closed on the open side of the wall; dashed where it goes, toward the hinge end.
      const n = f.front + f.to * (t + 10), shut = { ...panel(f, u, dir, clear, t, 0), outline: f.local.box(w, W - w, Math.min(n - f.to * t, n), Math.max(n - f.to * t, n)) };
      const at = (x: number, y: number) => f.local.p(u - dir * x, n + f.to * y), far = clear * 0.6;
      return { panels: [{ outline: shut.outline, face: { a: f.local.p(w, n), b: f.local.p(W - w, n), turn: 0 }, tip: shut.tip }], track: [
        { a: at(0, 0), b: at(clear, 0), turn: 0 }, { a: at(clear, 0), b: at(clear, -t), turn: 0 },
        { a: at(0, 60), b: at(far, 60), turn: 0 }, { a: at(far, 60), b: at(far - 60, 90), turn: 0 }, { a: at(far, 60), b: at(far - 60, 30), turn: 0 },
      ] };
    }
    case 'folding': {
      // Pairs of narrow panels, each pair folded like a V.
      const pairs = Math.max(1, Math.round(clear / 1400)), len = clear / pairs / 2, a = Math.min(angle, 85), c = Math.cos(a * Math.PI / 180) * len, h = Math.sin(a * Math.PI / 180) * len;
      const out: Panel[] = [];
      for (let i = 0; i < pairs; i++) {
        const from = u + dir * 2 * i * c, tip = f.local.p(from + dir * c, f.front + f.to * h), end = f.local.p(from + dir * 2 * c, f.front), { arc: _, ...one } = panel(f, from, dir, len, t, a);
        const d = [(end[0] - tip[0]) / len, (end[1] - tip[1]) / len] as const, k = dir * f.to * t, q = (p: Pt): Pt => [p[0] - d[1] * k, p[1] + d[0] * k];
        const pts = [tip, end, q(end), q(tip)];
        out.push(one, { outline: piecesOf({ pts: k > 0 ? pts : [...pts].reverse() }, true), face: { a: tip, b: end, turn: 0 }, tip: end });
      }
      return { panels: out, track: [] };
    }
    default: return { panels: [], track: [] };
  }
}

/** The shut leaf from u0 to u1: solid, or a glass pane in stiles and rails. */
function leafSolids(el: ResolvedElement, f: Frame, u0: number, u1: number, [t0, t1]: readonly [number, number], z0: number, z1: number): Solid[] {
  const l = f.local, glazing = String(el.set.glazing), mid = (t0 + t1) / 2;
  const box = (a: number, b: number, low: number, high: number, mat = LEAF, from = t0, to = t1): Solid => ({ solid: 'prism', region: [l.box(a, b, from, to)], z: [low, high], mat });
  if (glazing === 'solid') return [box(u0, u1, z0, z1)];
  const s = Math.min(100, (u1 - u0) / 4), pane = [u0 + s, u1 - s, z0 + 200, z1 - s] as const;
  return [box(u0, u0 + s, z0, z1), box(u1 - s, u1, z0, z1), box(u0 + s, u1 - s, z0, pane[2]), box(u0 + s, u1 - s, pane[3], z1), box(pane[0], pane[1], pane[2], pane[3], 'm-kaca', mid - 4, mid + 4),
    ...barsIn(glazing, pane).map(([a, b, low, high]) => box(a, b, low, high, LEAF, mid - 10, mid + 10))];
}
/** The shut leaves, handle included. In 3D the door is shut. */
function shut(el: ResolvedElement, f: Frame, z0: number, z1: number): Solid[] {
  const { w, front, to, local: l } = f, t = el.set.thickness as number, type = el.set.leaf, handle = String(el.set.handle);
  if (type === 'none') return [];
  const back = type === 'sliding' ? front + to * (t + 10) : front, band = [Math.min(back, back - to * t), Math.max(back, back - to * t)] as const;
  const start = el.set.hinge === 'start', mid = l.w / 2;
  // A double door: two leaves, each with its handle in the middle.
  const leaves: readonly (readonly [number, number, number])[] = type === 'double' ? [[w, mid - 1, mid - 61], [mid + 1, l.w - w, mid + 61]] : [[w, l.w - w, start ? l.w - w - 60 : w + 60]];
  return leaves.flatMap(([u0, u1, u]) => {
    const dir = u > (u0 + u1) / 2 ? -1 : 1;
    return [...leafSolids(el, f, u0, u1, band, z0, z1), ...[back, back - to * t].flatMap((face, i) => handleSolids(l, handle, u, dir, face, i ? -to : to, z0 + 995).map((x): Solid => ({ solid: 'prism', ...x })))];
  });
}

const base = { kind: KIND, name: 'Door', idPrefix: 'o', labelPrefix: 'D', defaultLayer: 'l-pintu', settings };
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
      { id: 'hinge', view: 'front', key: 'hinge', kind: 'toggle', choices: ['start', 'end'], tip: 'Flip hinge side' },
      { id: 'side', view: 'plan', key: 'side', kind: 'toggle', choices: ['left', 'right'], tip: 'Flip opening side' },
    ],
    hides: ['side', 'hinge'],
  },
  place(el, ask) {
    const s = spotIn(el, ask), { panels, track } = leaves(el, frameIn(el, s));
    return placeIn(el, s, [...panels.flatMap(p => [...p.outline, ...(p.arc ? [p.arc] : [])]), ...track].flatMap(p => [p.a, p.b]));
  },
  build(el, placed, _joined, ask) {
    const s = spotIn(el, ask, placed), f = frameIn(el, s), { w, local: l } = f, [z0, z1] = placed.z;
    if (!placed.hole!.fits) return buildIn(el, s, []);
    const sill: Solid[] = el.set.threshold ? [{ solid: 'prism', region: [l.box(w, l.w - w, f.t[0], f.t[1])], z: [z0, z0 + 5], mat: 'm-aluminium' }] : [];
    return buildIn(el, s, [...frameSolids(f, s.z, false), ...shut(el, f, z0 + 5, z1 - w), ...sill]);
  },
  plan(el, placed, _joined, cut, ask) {
    const s = spotIn(el, ask, placed);
    return drawIn(el, s, placed.hole!.fits, cut.z, () => {
      const f = frameIn(el, s), { w, t: [t0, t1], mat, to, local: l } = f, { panels, track } = leaves(el, f), out: PlanItem[] = [gapItem(s, mat)];
      if (el.set.threshold) out.push({ t: 'line', pieces: [l.along(to > 0 ? s.t[0] : s.t[1])], pen: 'below' });
      for (const box of [l.box(0, w, t0, t1), l.box(l.w - w, l.w, t0, t1)]) out.push({ t: 'fill', region: [box], fill: 'white', mat, when: 'fine' }, { t: 'line', pieces: box, pen: 'edge', when: 'fine' });
      for (const p of panels) {
        out.push({ t: 'fill', region: [p.outline], fill: 'white', mat: LEAF, when: 'fine' }, { t: 'line', pieces: p.outline, pen: 'edge', when: 'fine' }, { t: 'line', pieces: [p.face], pen: 'edge', when: 'merged' });
        if (p.arc) out.push({ t: 'line', pieces: [p.arc], pen: 'below' });
        // A line down the middle of a leaf says it is glass.
        if (el.set.glazing !== 'solid' && p.outline.length === 4) {
          const half = (a: Piece): Pt => [(a.a[0] + a.b[0]) / 2, (a.a[1] + a.b[1]) / 2], ends = [...p.outline].sort((a, b) => Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]) - Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]));
          out.push({ t: 'line', pieces: [{ a: half(ends[0]!), b: half(ends[1]!), turn: 0 }], pen: 'edge', when: 'fine' });
        }
      }
      // Handles as they stand on the open leaves, seen from above.
      if (el.set.handle !== 'none' && el.set.leaf !== 'folding' && placed.z[0] + 1000 < cut.z) for (const p of panels) {
        const u = [(p.face.b[0] - p.face.a[0]), (p.face.b[1] - p.face.a[1])], len = Math.hypot(u[0]!, u[1]!) || 1, n = [-u[1]! / len, u[0]! / len], at = (along: number, off: number): Pt => [p.face.a[0] + u[0]! / len * along + n[0]! * off, p.face.a[1] + u[1]! / len * along + n[1]! * off];
        const far = p.outline.flatMap(x => [(x.a[0] - p.face.a[0]) * n[0]! + (x.a[1] - p.face.a[1]) * n[1]!]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0), thick = far || 40, side = Math.sign(thick);
        for (const [from, to] of [[0, -45 * side], [thick, thick + 45 * side]] as const) out.push({ t: 'line', pen: 'below', when: 'fine', pieces: [{ a: at(len - 60, from), b: at(len - 60, to), turn: 0 }, { a: at(len - 60, to), b: at(len - 170, to), turn: 0 }] });
      }
      if (track.length) out.push({ t: 'line', pieces: track.slice(0, 2), pen: 'above' }, { t: 'line', pieces: track.slice(2), pen: 'below', when: 'fine' });
      return out;
    });
  },
  commands: openingCommands(base), tools: openingTools(KIND, true),
  ...openingMenu(KIND, 'leaf'),
};
export default spec;
