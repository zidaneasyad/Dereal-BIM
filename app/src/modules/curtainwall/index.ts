/** Curtain wall: bars and panels in a grid. To everything around it, it is a wall: it joins, closes rooms and takes doors and windows. */
import type { ArgValue, Ask, CommandCall, Joined, Json, LayerRecord, Mesh, ModuleSpec, PartRef, PathShape, Piece, PlanItem, Pt, Region, ResolvedElement, SchemeAct, SchemePart, SchemeSize, SettingDef, Solid, ToolInput, ToolStep, ZRange } from '../../contracts';
import '../../abilities/ledges';
import { circleTool } from '../../abilities/circle';
import { checkSet, model } from '../../core/command/list';
import { gap, no, piecesOf, valueOf } from '../../core/edit/transform';
import { type Track, at, band, loc, locate, track } from '../../core/geo/band';
import { boxOf as boxAround, clipRegion } from '../../core/geo/region';
import { storyAbove } from '../../core/stories';
import { ensureDefaults } from '../../library/start';
import { type Bar, type Fill, type Grid, type Own, type Poly, areaOf, boxOf, gridOf, inside, isRect, middle, rule } from './grid';

const K = 'curtainwall', FAR = 1e6, GLASS = 24, FILLS = ['glass', 'solid', 'louvre', 'open'] as const;
const RULES = ['equal', 'number', 'fixed', 'sizes', 'wave'];
const grid = (key: string, size: number, more: Partial<SettingDef>): SettingDef[] => ([
  ['Rule', 'choice', 'equal', RULES], ['Size', 'mm', size, 100, 20000], ['Count', 'count', 4, 1, 200], ['Small', 'mm', 600, 100, 20000], ['Sizes', 'text', '1200 600'], ['From', 'choice', 'start', ['start', 'centre', 'end']],
] as const).map(([k, type, initial, a, b]): SettingDef => ({ key: key + k, type, initial, group: 'shape', ...(Array.isArray(a) ? { choices: a } : typeof a === 'number' ? { min: a, max: b as number } : {}), ...(k === 'Rule' && more), ...(k === 'Sizes' && key === 'row' && { initial: '2100 700' }) }));
const settings: readonly SettingDef[] = [
  { key: 'refLine', type: 'choice', initial: 'centre', choices: ['outside', 'centre', 'inside'], group: 'position' },
  { key: 'refOffset', type: 'mm', initial: 0, min: -5000, max: 5000, group: 'position' },
  { key: 'baseOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
  { key: 'linkTop', type: 'yes-no', initial: false, group: 'position' },
  { key: 'topOffset', type: 'mm', initial: 0, min: -20000, max: 20000, group: 'position', rises: true },
  { key: 'height', type: 'mm', initial: 3500, min: 300, max: 60000, group: 'shape', rises: true },
  ...grid('col', 1200, {}), ...grid('row', 1200, { initial: 'sizes' }),
  { key: 'through', type: 'choice', initial: 'columns', choices: ['columns', 'rows'], group: 'build-up' },
  { key: 'stagger', type: 'yes-no', initial: false, group: 'build-up', quiet: true },
  { key: 'diagonal', type: 'yes-no', initial: false, group: 'build-up', quiet: true },
  { key: 'frameWidth', type: 'mm', initial: 50, min: 10, max: 1000, group: 'build-up' },
  { key: 'edgeWidth', type: 'mm', initial: 0, zero: 'Same', min: 0, max: 1000, group: 'build-up' },
  { key: 'frameDepth', type: 'mm', initial: 100, min: 20, max: 2000, group: 'build-up' },
  { key: 'material', type: 'material', initial: 'm-aluminium', group: 'build-up' },
  { key: 'panelFill', type: 'choice', initial: 'glass', choices: FILLS, group: 'build-up' },
  { key: 'panelMaterial', type: 'material', initial: 'm-aluminium', group: 'build-up' },
  { key: 'joint', type: 'text', initial: 'auto', per: 'end', group: 'build-up', quiet: true },
  { key: 'own', type: 'object', initial: null, group: 'build-up', quiet: true },
];

const axisOf = (el: ResolvedElement): Piece => { const s = el.shape as PathShape; return { a: s.pts[0]!, b: s.pts[1]!, turn: s.turns?.[0] ?? 0 }; };
function across(el: ResolvedElement): readonly [number, number] {
  const d = el.set.frameDepth as number, o = (el.set.refOffset as number) + (el.set.refLine === 'outside' ? -d / 2 : el.set.refLine === 'inside' ? d / 2 : 0);
  return [o - d / 2, o + d / 2];
}
const heights = (el: ResolvedElement, ask: Ask): ZRange => {
  const low = ask.story.level + (el.set.baseOffset as number);
  return [low, el.set.linkTop ? Math.max(low + 100, (ask.storyAbove?.level ?? ask.story.level + ask.story.height) + (el.set.topOffset as number)) : low + (el.set.height as number)];
};
/** From where to where it is free between what it meets, on both faces. */
function clearOf(joined: Joined | null, T: Track, [t0, t1]: readonly [number, number]): readonly [number, number] {
  let from = -Infinity, to = Infinity;
  for (const slice of joined?.slices ?? []) for (const t of [t0, t1]) {
    let a = Infinity, b = -Infinity;
    for (const { piece: p } of slice.lines) {
      const m = band.at(p, band.length(p) / 2, 0);
      locate(T, m[0], m[1]);
      if (Math.abs(loc.t - t) > 0.1) continue;
      for (const q of [p.a, p.b]) { locate(T, q[0], q[1]); a = Math.min(a, loc.s); b = Math.max(b, loc.s); }
    }
    if (a < b) { from = Math.max(from, a); to = Math.min(to, b); }
  }
  return to - from > 200 && Number.isFinite(to - from) ? [from, to] : [0, T.L];
}
function made(el: ResolvedElement, z: ZRange, joined: Joined | null, ask: Ask): { readonly T: Track; readonly grid: Grid; readonly clear: readonly [number, number] } {
  const T = track(axisOf(el)), clear = clearOf(joined, T, across(el));
  return { T, clear, grid: gridOf(el.set, T.L, z[1] - z[0], clear, ask.holes().flatMap(h => (h.fits && h.s ? [{ s: h.s, z: [h.z[0] - z[0], h.z[1] - z[0]] as const }] : []))) };
}

const stretch = (T: Track, turn: number, [a, b]: readonly [number, number], [t0, t1]: readonly [number, number]): Piece[] => {
  const k = turn * (b - a) / (T.L || 1), r = { a: at(T, a, t0), b: at(T, b, t0), turn: k }, l = { a: at(T, b, t1), b: at(T, a, t1), turn: -k };
  return [r, { a: r.b, b: l.a, turn: 0 }, l, { a: l.b, b: r.a, turn: 0 }];
};
function body(T: Track, turn: number, p: Poly, t: readonly [number, number], foot: number, mat: string): Solid {
  if (isRect(p)) { const [a, b, c, d] = boxOf(p); return { solid: 'prism', region: [stretch(T, turn, [a, c], t)], z: [foot + b, foot + d], mat }; }
  return merge(T, [{ p, t }], foot, mat);
}
/** Flat pieces standing in the wall, as one body. */
function merge(T: Track, list: readonly { readonly p: Poly; readonly t: readonly [number, number] }[], foot: number, mat: string): Solid & Mesh {
  const pts: number[] = [], faces: number[][] = [];
  for (const { p, t } of list) {
    const o = pts.length / 3, n = p.length;
    for (const x of t) for (const [s, z] of p) { const q = at(T, s, x); pts.push(q[0], q[1], foot + z); }
    faces.push(p.map((_, i) => o + i), p.map((_, i) => o + 2 * n - 1 - i), ...p.map((_, i) => { const j = (i + 1) % n; return [o + i, o + n + i, o + n + j, o + j]; }));
  }
  return { solid: 'mesh', mat, at: pts, faces, built: true };
}
const reach = (p: Poly, z: number): readonly [number, number] | null => {
  const s = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]!; return (a[1] <= z) === (b[1] <= z) ? [] : [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])]; });
  return s.length > 1 ? [Math.min(...s), Math.max(...s)] : null;
};
const sliceAt = (j: Joined | null, z: number) => j?.slices.find(x => x.z[0] <= z && x.z[1] > z);

const ownOf = (el: ResolvedElement) => (el.set.own ?? {}) as Own;
const kept = (o: Own): Json => (Object.values(o).some(l => l?.length) ? o as unknown as Json : null);
const seenGrid = (el: ResolvedElement, seen: { readonly z: ZRange; readonly holes: readonly { readonly s?: readonly [number, number]; readonly z: ZRange }[] }) => {
  const L = band.length(axisOf(el));
  return { L, H: seen.z[1] - seen.z[0], grid: gridOf(el.set, L, seen.z[1] - seen.z[0], [0, L], seen.holes.flatMap(h => (h.s ? [{ s: h.s, z: [h.z[0] - seen.z[0], h.z[1] - seen.z[0]] as const }] : []))) };
};
const nameAt = (what: string, [s, z]: Pt) => `${what}.${s.toFixed(1)}_${z.toFixed(1)}`;
function changeBar(o: Own, b: Bar, more: object | null): Own {
  const old = (o.bars ?? []).findLast(c => inside(b.area, c.at, 3) || gap(c.at, b.home) < 5), rest = (o.bars ?? []).filter(c => c !== old);
  const { at: _, ...was } = (old ?? { at: b.home }) as { at: Pt };
  return { ...o, bars: more ? [...rest, { ...was, ...more, at: old?.at ?? [Math.round(b.home[0]), Math.round(b.home[1])] }] : rest };
}
/** What can be done with a part of the grid, as the value the settings then get. */
function acts(el: ResolvedElement, name: string, seen: Parameters<typeof seenGrid>[1]): SchemeAct[] {
  const { grid: g } = seenGrid(el, seen), o = ownOf(el), key = 'own', p = g.panels.find(x => nameAt('panel', middle(x.area)) === name), b = g.bars.find(x => nameAt('bar', middle(x.area)) === name);
  if (p) {
    const m = middle(p.area), rest = (o.panels ?? []).filter(([s, z]) => !inside(p.area, [s, z])), merged = (o.bars ?? []).filter(c => c.merge && inside(p.area, c.at));
    return [
      ...FILLS.map(f => ({ name: f, key, on: p.fill === f, value: kept({ ...o, panels: f === el.set.panelFill ? rest : [...rest, [Math.round(m[0]), Math.round(m[1]), f]] }) })),
      ...(merged.length ? [{ name: 'Divide again', key, value: kept({ ...o, bars: o.bars!.filter(c => !merged.includes(c)) }) }] : []),
    ];
  }
  if (!b || b.dir === 'edge') return [];
  const [x0, z0, x1, z1] = boxOf(b.area), line = b.dir === 'free' ? (o.lines ?? []).find(([p0, p1]) => { const L = gap(p0, p1); return [b.home].every(q => Math.abs((p1[0] - p0[0]) * (q[1] - p0[1]) - (p1[1] - p0[1]) * (q[0] - p0[0])) / (L || 1) < 2); }) : undefined;
  return [
    ...(b.dir === 'free' ? [] : [{ name: b.dir === 'up' ? 'From start' : 'From floor', key, mm: b.pos, with: (mm: number) => kept(changeBar(o, b, { to: mm })) }]),
    { name: 'Width', key, mm: b.off ? 0 : b.dir === 'up' ? x1 - x0 : b.dir === 'across' ? z1 - z0 : el.set.frameWidth as number, with: (mm: number) => kept(changeBar(o, b, mm > 1 ? { wide: mm, off: undefined } : { off: true })) },
    { name: 'Glass to glass', key, on: !!b.off, value: kept(changeBar(o, b, b.off ? { off: undefined } : { off: true })) },
    { name: 'Remove line', key, value: kept(line ? { ...o, lines: o.lines!.filter(l => l !== line) } : changeBar(o, b, { merge: true })) },
  ];
}

const spec: ModuleSpec = {
  kind: K, name: 'Curtain wall', version: 1, api: 1, base: 'path', shapeRule: { segments: 'one', curved: true }, joins: true, level: true, faced: true,
  idPrefix: 'cw', labelPrefix: 'CU', defaultLayer: 'l-curtain', offers: ['axis', 'hosting', 'footprint', 'faces', 'volume', 'ledges'], settings,
  place(el, ask) {
    const axis = axisOf(el), T = track(axis), t = across(el), z = heights(el, ask), outline = stretch(T, axis.turn, [0, T.L], t), joint = el.set.joint as readonly string[], mat = el.set.material as string;
    const end = (i: 0 | 1) => ({ finish: 'flush' as const, ...(joint[i] === 'apart' ? { apart: true as const } : joint[i] !== 'auto' && { through: joint[i]! }) });
    const cells = gridOf(el.set, T.L, z[1] - z[0], [0, T.L]).panels.filter(p => isRect(p.area)).map(p => { const [a, b, c, d] = boxOf(p.area); return { s: [a, c] as const, z: [z[0] + b, z[0] + d] as const }; });
    return {
      box: boxAround(outline), z, strip: { id: el.id, axis, layers: [{ t0: t[0], t1: t[1], mat, priority: ask.material(mat).priority, core: true }], z, ends: [end(0), end(1)], wrapFrom: 'left' },
      offers: {
        axis: { pieces: [axis], z: [z[0], z[0]] }, hosting: { axis: [axis], across: t, z, cells }, footprint: { region: [outline], z: z[0] },
        ledges: [{ part: 'top', pieces: [{ a: at(T, 0, (t[0] + t[1]) / 2), b: at(T, T.L, (t[0] + t[1]) / 2), turn: axis.turn }], z: [z[1], z[1]], half: (t[1] - t[0]) / 2 }],
      },
    };
  },
  build(el, placed, joined, ask) {
    const z = placed.z, axis = axisOf(el), { T, grid: g, clear } = made(el, z, joined, ask), t = across(el), mid = (t[0] + t[1]) / 2, mat = el.set.material as string, panelMat = el.set.panelMaterial as string, solids: Solid[] = [], area = new Map<Fill, number>();
    let frame = 0;
    for (const b of g.bars) {
      if (b.off) continue;
      const [s0, z0, s1, z1] = boxOf(b.area), first = s0 <= clear[0] + 1, last = s1 >= clear[1] - 1;
      frame += Math.max(s1 - s0, z1 - z0);
      if (b.dir === 'edge' && first !== last && joined?.slices.length) {
        // The outer posts follow the joint with what they meet.
        for (const slice of joined.slices) {
          const lo = Math.max(slice.z[0], z[0] + z0), hi = Math.min(slice.z[1], z[0] + z1);
          if (hi - lo > 0.5) for (const skin of slice.skins) for (const region of clipRegion(skin.region, T, first ? -FAR : s0, first ? s1 : FAR, 'inside').regions) solids.push({ solid: 'prism', region, z: [lo, hi], mat });
        }
      } else solids.push(body(T, axis.turn, b.area, t, z[0], mat));
    }
    for (const p of g.panels) {
      area.set(p.fill, (area.get(p.fill) ?? 0) + areaOf(p.area) / 1e6);
      if (p.fill === 'glass') solids.push(body(T, axis.turn, p.area, [mid - GLASS / 2, mid + GLASS / 2], z[0], 'm-kaca'));
      else if (p.fill === 'solid') { const h = Math.min(30, (t[1] - t[0]) / 2); solids.push(body(T, axis.turn, p.area, [mid - h, mid + h], z[0], panelMat)); }
      else if (p.fill === 'louvre') {
        const [, z0, , z1] = boxOf(p.area), h = Math.min(40, (t[1] - t[0]) / 2), blades = [];
        for (let k = z0 + 40; k < z1 - 20; k += 80) { const r = reach(p.area, k); if (r && r[1] - r[0] > 20) blades.push({ p: [[r[0], k], [r[1], k], [r[1], k + 12], [r[0], k + 12]] as Poly, t: [mid - h, mid + h] as const }); }
        if (blades.length) solids.push(merge(T, blades, z[0], panelMat));
      }
    }
    const faces = ([['face.out', t[1], 'left'], ['face.in', t[0], 'right']] as const).flatMap(([part, x, open]) => T.arc && !band.parallel(axis, x) ? [] : [{ part, line: { a: at(T, clear[0], x), b: at(T, clear[1], x), turn: axis.turn * (clear[1] - clear[0]) / T.L }, z, open }]);
    const m = at(T, T.L / 2, 0);
    return {
      offers: { faces, volume: solids }, issues: [],
      parts: [{ name: 'ref', at: axis }, ...faces.map(f => ({ name: f.part, at: f.line })), { name: 'top', at: axis }, { name: 'bottom', at: axis }, { name: 'end.start', at: axis.a }, { name: 'end.end', at: axis.b }, { name: 'middle', at: m },
        ...g.bars.filter(b => b.dir === 'up').map((b, i) => ({ name: `bar.${i}`, at: at(T, b.pos, mid) as Pt }))],
      handles: [{ name: 'end.start', at: axis.a, kind: 'end' }, { name: 'end.end', at: axis.b, kind: 'end' }, { name: 'middle', at: m, kind: 'middle' }],
      quantities: [{ key: 'length', unit: 'mm', value: T.L }, { key: 'area', unit: 'm2', value: T.L * (z[1] - z[0]) / 1e6 }, { key: 'panels', unit: 'count', value: g.panels.length }, { key: 'frameLength', unit: 'mm', value: frame }, ...[...area].map(([f, value]) => ({ key: `${f}Area`, unit: 'm2' as const, value }))],
    };
  },
  plan(el, placed, joined, cut, ask) {
    const z = placed.z, axis = axisOf(el), t = across(el), mid = (t[0] + t[1]) / 2, slice = sliceAt(joined, Math.min(z[1] - 1, Math.max(z[0], cut.z))), T = track(axis), mat = el.set.material as string;
    const sides = slice?.lines.filter(l => l.open).map(l => l.piece) ?? stretch(T, axis.turn, [0, T.L], t);
    if (cut.mode === 'top') return [{ t: 'line', pieces: sides, pen: 'below' }];
    if (z[0] > cut.z) return [{ t: 'line', pieces: sides, pen: 'above' }];
    if (z[1] <= cut.z) return [{ t: 'line', pieces: sides, pen: 'edge' }];
    const { grid: g, clear } = made(el, z, joined, ask), h = cut.z - z[0], out: PlanItem[] = [], holes = ask.holes().filter(x => x.fits && x.s && x.z[0] <= cut.z && x.z[1] > cut.z);
    const line = (a: number, b: number, x: number): Piece => stretch(T, axis.turn, [a, b], [x, x])[0]!;
    // The bottom rail is seen below the cut, except where a door stands.
    let from = clear[0];
    for (const [a, b] of [...holes.map(x => x.s!), [clear[1], clear[1]] as const].sort((p, q) => p[0] - q[0])) { if (a - from > 1) out.push({ t: 'line', pieces: [line(from, a, t[0]), line(from, a, t[1])], pen: 'edge', when: 'fine' }); from = Math.max(from, b); }
    for (const p of g.panels) {
      const r = reach(p.area, h);
      if (!r || p.fill === 'open') continue;
      const w = p.fill === 'glass' ? GLASS / 2 : Math.min(30, (t[1] - t[0]) / 2);
      if (p.fill === 'solid') out.push({ t: 'fill', region: [stretch(T, axis.turn, r, [mid - w, mid + w])], fill: 'cut', mat: el.set.panelMaterial as string });
      out.push({ t: 'line', pieces: [line(...r, mid - w), line(...r, mid + w)], pen: p.fill === 'solid' ? 'cut' : 'edge', when: 'fine' }, { t: 'line', pieces: [line(...r, mid)], pen: 'edge', when: 'merged' });
    }
    for (const b of g.bars) {
      const r = b.off ? null : reach(b.area, h);
      if (!r) continue;
      const first = r[0] <= clear[0] + 1, last = r[1] >= clear[1] - 1;
      const regions: readonly Region[] = b.dir === 'edge' && first !== last && slice ? slice.skins.flatMap(k => clipRegion(k.region, T, first ? -FAR : r[0], first ? r[1] : FAR, 'inside').regions) : [[stretch(T, axis.turn, r, t)]];
      for (const region of regions) out.push({ t: 'fill', region, fill: 'cut', mat }, { t: 'line', pieces: region.flat(), pen: 'cut' });
    }
    return out;
  },
  scheme: {
    keys: [
      ['Columns', ['colRule', 'colSize', 'colCount', 'colSmall', 'colSizes', 'colFrom']], ['Rows', ['rowRule', 'rowSize', 'rowCount', 'rowSmall', 'rowSizes', 'rowFrom']],
      ['Bars', ['frameWidth', 'edgeWidth', 'frameDepth', 'material']], ['Panels', ['panelFill', 'panelMaterial']], ['Pattern', ['through', 'stagger', 'diagonal']],
    ],
    sizes(el, seen) {
      const L = band.length(axisOf(el)), o = ownOf(el);
      return (['col', 'row'] as const).flatMap(key => {
        const up = key === 'row', whole = up ? seen.z[1] - seen.z[0] : L, k = up ? 1 : 0;
        // A line I moved by hand counts where it is now.
        const mine = (x: number) => (o.bars ?? []).findLast(b => b.to !== undefined && Math.abs(b.at[k] - x) < 3);
        const at = [0, ...rule(el.set, key, whole).map(x => mine(x)?.to ?? x).sort((a, b) => a - b), whole], sizes = at.slice(1).map((x, i) => x - at[i]!);
        const free = () => kept({ ...o, bars: (o.bars ?? []).filter(b => b.to === undefined || !rule(el.set, key, whole).some(x => Math.abs(b.at[k] - x) < 3)) });
        return sizes.map((size, i): SchemeSize => ({
          name: up ? 'Height' : 'Width', way: up ? 'up' : 'along', from: at[i]!, to: at[i + 1]!,
          one(mm) {
            // The last one takes what is left, so there its neighbour gives way.
            const last = i > 0 && i === sizes.length - 1, next = sizes.map((x, j) => (j === i ? mm : last && j === i - 1 ? Math.max(50, x + size - mm) : x));
            return { [`${key}Rule`]: 'sizes', [`${key}From`]: 'start', [`${key}Sizes`]: next.map(x => Math.round(x * 10) / 10).join(' '), own: free() };
          },
          all: mm => ({ [`${key}Rule`]: 'fixed', [`${key}Size`]: mm, [`${key}From`]: el.set[`${key}From`]!, own: free() }),
        }));
      });
    },
    view(el, seen) {
      const { grid: g } = seenGrid(el, seen);
      return [
        ...g.panels.map((p): SchemePart => {
          const [, z0, , z1] = boxOf(p.area), n = p.fill === 'louvre' ? Math.floor((z1 - z0 - 60) / 80) + 1 : 0;
          return { name: nameAt('panel', middle(p.area)), what: 'Panel', area: p.area, look: p.fill === 'glass' ? 'glass' : p.fill === 'solid' ? 'solid' : 'none', lines: Array.from({ length: Math.max(0, n) }, (_, i) => { const z = z0 + 40 + 80 * i, r = reach(p.area, z); return r ? [[r[0], z], [r[1], z], [r[1], z + 12], [r[0], z + 12]] as const : []; }) };
        }),
        ...g.bars.map((b): SchemePart => ({ name: nameAt(b.dir === 'edge' ? 'edge' : 'bar', middle(b.area)), what: b.dir === 'edge' ? 'Edge' : 'Bar', area: b.area, look: b.off ? 'none' : 'frame' })),
      ];
    },
    acts, own: 'own',
    hides(set) {
      const uses: Record<string, readonly string[]> = { equal: ['Size'], number: ['Count'], fixed: ['Size', 'From'], sizes: ['Sizes', 'From'], wave: ['Size', 'Small', 'Count'] };
      return [...['col', 'row'].flatMap(k => ['Size', 'Count', 'Small', 'Sizes', 'From'].filter(x => !uses[String(set[`${k}Rule`])]?.includes(x)).map(x => k + x)), ...(set.stagger ? ['through'] : [])];
    },
    draw: (el, a, b) => { const o = ownOf(el), r = (p: Pt): Pt => [Math.round(p[0]), Math.round(p[1])]; return { key: 'own', value: kept({ ...o, lines: [...(o.lines ?? []), [r(a), r(b)]] }) }; },
  },
  commands: [
    model('curtainwall.draw', 'path:points turns?:object close?:yes-no layer?:layer story?:story set?:settings', (tx, a, look) => {
      const path = a.path as Pt[], pts = a.close && gap(path[0] ?? [0, 0], path.at(-1) ?? [0, 0]) >= 1 ? [...path, path[0]!] : path, turns = (a.turns ?? []) as number[], set = (a.set ?? {}) as Record<string, Json>, bad = checkSet(spec, set);
      if (bad) return bad;
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return no('zero-size', 'A curtain wall needs two different points.');
      if (!Array.isArray(turns) || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per wall, from -340 to 340. 0 is straight.');
      const layer = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined;
      if (layer?.hidden || layer?.locked) return no('locked', `The layer ${layer.name} is hidden or locked.`);
      ensureDefaults(tx, spec);
      const story = a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id, top = set.linkTop === undefined && set.height === undefined && !!story && !!storyAbove(look.store, story);
      for (const p of piecesOf({ pts, turns }, false)) tx.add({ k: K, id: tx.newId(spec.idPrefix), story, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts: [p.a, p.b], ...(p.turn && { turns: [p.turn] }) }, set: { ...set, ...(top && { linkTop: true }) } });
    }),
    /** butt: glass to glass, without a bar. divide: brings removed lines back. along and up: a place in the panel or on the bar, from its start and from its foot. mm: the new place or width of a bar. */
    model('curtainwall.part', 'el:element along:mm up:mm do:choice=glass|solid|louvre|open|move|width|butt|remove|divide mm?:mm', (tx, a, look) => {
      const id = (a.el as PartRef).el, rec = tx.element(id)!, d = look.derive.of(id);
      if (rec.k !== K || !d) return no('not-for-this-element', `${rec.label ?? rec.id} isn't a curtain wall.`);
      const el: ResolvedElement = { id, kind: K, shape: rec.shape, links: {}, edges: {}, set: Object.fromEntries(settings.map(s => [s.key, valueOf(tx, rec, s)])) }, seen = { z: d.placed.z, holes: [] }, { grid: g } = seenGrid(el, seen), q: Pt = [a.along as number, a.up as number];
      const bar = g.bars.find(b => inside(b.area, q, 10)), panel = g.panels.find(p => inside(p.area, q)), fill = ([...FILLS, 'divide'] as string[]).includes(a.do as string), found = fill ? panel : bar;
      const word = ({ move: ['From start', 'From floor'], width: ['Width'], butt: ['Glass to glass'], remove: ['Remove line'], divide: ['Divide again'] } as Record<string, string[]>)[a.do as string] ?? [a.do as string];
      const act = found && acts(el, nameAt(fill ? 'panel' : 'bar', middle(found.area)), seen).find(x => word.includes(x.name));
      if (!act) return no('not-found', `There is no ${fill ? 'panel' : 'bar'} at ${Math.round(q[0])} along and ${Math.round(q[1])} up where that can be done.`);
      if (act.with && a.mm === undefined) return no('bad-argument', 'mm is missing: the new place or width.');
      tx.patchSettings(id, { own: act.with ? act.with(a.mm as number) : act.value! });
    }),
    model('curtainwall.jointOverride', 'el:element end:end do:text', (tx, a) => {
      const el = tx.element((a.el as PartRef).el)!;
      if (el.k !== K) return no('not-for-this-element', `${el.label ?? el.id} isn't a curtain wall.`);
      const pair = [...valueOf(tx, el, settings.find(s => s.key === 'joint')!) as Json[]];
      pair[a.end === 'start' ? 0 : 1] = a.do;
      tx.patchSettings(el.id, { joint: pair });
    }),
  ],
  tools: (() => {
    const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the curtain wall' }, end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the curtain wall' };
    const draw = (k: ToolInput, path: readonly Pt[], more: { readonly [a: string]: ArgValue } = {}): CommandCall[] => [{ cmd: 'curtainwall.draw', args: { path, story: k.story, set: k.settings.set, ...(k.settings.layer && { layer: k.settings.layer }), ...more } }];
    const seg = (k: ToolInput, c: Pt | null) => { const a = k.points.start, b = k.points.end ?? c; return a && b ? draw(k, [a, b]) : null; };
    return [
      { id: 'curtainwall.chain', command: 'curtainwall.draw', mode: 'chain', then: 'chain', steps: [start, { ...end, prompt: 'Next corner. Enter or the first point finishes' }], calls: seg },
      { id: 'curtainwall.single', command: 'curtainwall.draw', mode: 'single', then: 'again', steps: [start, end], calls: seg },
      { id: 'curtainwall.rectangle', command: 'curtainwall.draw', mode: 'rectangle', then: 'again', steps: [{ ...start, prompt: 'First corner' }, { key: 'end', ask: 'point', from: 'start', fields: ['width', 'height'], prompt: 'Opposite corner' }],
        calls(k, c) { const a = k.points.start, b = k.points.end ?? c; return a && b ? draw(k, [[Math.min(a[0], b[0]), Math.min(a[1], b[1])], [Math.min(a[0], b[0]), Math.max(a[1], b[1])], [Math.max(a[0], b[0]), Math.max(a[1], b[1])], [Math.max(a[0], b[0]), Math.min(a[1], b[1])]], { close: true }) : null; } },
      circleTool('curtainwall.draw', 'path', (k, { path, turns }) => draw(k, path, { turns }), { least: 200, clockwise: () => true }),
      { id: 'curtainwall.curved', command: 'curtainwall.draw', mode: 'curved', then: 'again', steps: [start, end, { key: 'through', ask: 'point', from: 'end', fields: ['radius'], prompt: 'A point on the curve, or type the radius' }],
        calls(k, c) {
          const a = k.points.start, b = k.points.end ?? c, on = k.points.end && (k.points.through ?? c);
          if (!a || !b) return null;
          if (!on) return draw(k, [a, b]);
          const side = band.st({ a, b, turn: 0 }, on)[1] >= 0 ? 'left' : 'right';
          return draw(k, [a, b], { turns: [k.numbers.radius ? band.turnForRadius(a, b, k.numbers.radius, side) ?? (side === 'left' ? -180 : 180) : band.turnThrough(a, b, on)] });
        } },
    ];
  })(),
};
export default spec;
