/** Railing and fence: straight or curved, level or sloped, hosting gates. */
import type { ArgValue, CommandCall, LayerRecord, Loop, ModuleSpec, PartRef, PathShape, Piece, PlanItem, Pt, ResolvedElement, SettingDef, Solid, ToolInput, ToolStep } from '../../contracts';
import { checkSet, model } from '../../core/command/list';
import { pushEdges } from '../../core/edit/stretch';
import { gap, no, piecesOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';

const K = 'railing', BY = 'by style', M = 'm-hollow';
type Infill = 'balusters' | 'glass' | 'bars' | 'slats' | 'solid' | 'none';
type PS = 'square' | 'round';
type Ed = { readonly add?: readonly number[]; readonly move?: readonly (readonly [number, number])[]; readonly drop?: readonly number[] };
type R = readonly [number, number];
// height, postShape, postSize, postSpacing, railW, railH, infill, bottomGap, infillMat
const ST: Record<string, readonly [number, PS, number, number, number, number, Infill, number, string]> = {
  balcony: [1000, 'square', 40, 1000, 50, 50, 'balusters', 80, M], glass: [1050, 'square', 50, 1200, 50, 40, 'glass', 60, 'm-kaca'],
  bars: [1000, 'round', 40, 1200, 50, 40, 'bars', 100, M], fence: [1500, 'square', 60, 1800, 40, 40, 'slats', 50, 'm-kayu'],
  panel: [1800, 'square', 80, 2000, 50, 40, 'solid', 50, 'm-beton'],
};
const settings: readonly SettingDef[] = (([
  ['baseOffset', 'mm', 0, 'position', -10000, 30000, 1], ['sideOffset', 'mm', 0, 'position', -500, 500],
  ['style', 'choice', 'balcony', 'shape', Object.keys(ST)], ['height', 'mm', 0, 'shape', 0, 5000, 1, 'By style'],
  ['infill', 'choice', BY, 'build-up', [BY, 'balusters', 'glass', 'bars', 'slats', 'solid', 'none']],
  ['postShape', 'choice', BY, 'build-up', [BY, 'square', 'round']],
  ['postSize', 'mm', 0, 'build-up', 0, 300, 0, 'By style'], ['postSpacing', 'mm', 0, 'build-up', 0, 5000, 0, 'By style'],
  ['railProfile', 'choice', 'rectangle', 'build-up', ['rectangle', 'round']],
  ['railWidth', 'mm', 0, 'build-up', 0, 200, 0, 'By style'], ['railHeight', 'mm', 0, 'build-up', 0, 200, 0, 'By style'],
  ['bottomGap', 'mm', 60, 'build-up', 0, 1000], ['material', 'material', M, 'build-up'],
  ['showPosts', 'yes-no', true, 'look'], ['posts', 'object', null, 'build-up', 0, 0, 0, '', 1],
] as const).map(([key, type, initial, group, a, b, rises, zero, quiet]): SettingDef => ({
  key, type, initial, group, ...(Array.isArray(a) ? { choices: a } : b ? { min: a, max: b } : {}),
  ...(rises && { rises: true as const }), ...(zero && { zero }), ...(quiet && { quiet: true as const }),
})));

const nz = (v: unknown, f: number) => (typeof v === 'number' && v > 0 ? v : f);
const pk = <T>(v: unknown, f: T): T => (!v || v === BY ? f : v as T);
const cfgOf = (el: ResolvedElement) => {
  const s = el.set, [h, ps, pz, sp, rw, rh, inf, bg, im] = ST[s.style as string] ?? ST.balcony!;
  const mat = (s.material as string) || M, infill = pk<Infill>(s.infill, inf), railW = nz(s.railWidth, rw);
  return { h: nz(s.height, h), ps: pk<PS>(s.postShape, ps), pz: nz(s.postSize, pz), sp: nz(s.postSpacing, sp), rw: railW, rh: s.railProfile === 'round' ? railW : nz(s.railHeight, rh), infill, bg: typeof s.bottomGap === 'number' ? s.bottomGap : bg, mat, iMat: infill === 'glass' ? 'm-kaca' : mat !== M ? mat : im, show: s.showPosts !== false };
};
function shapeOf(el: ResolvedElement, lvl: number) {
  const s = el.shape as PathShape, base = typeof el.set.baseOffset === 'number' ? el.set.baseOffset : 0, side = typeof el.set.sideOffset === 'number' ? el.set.sideOffset : 0, raw = piecesOf(s, false);
  const sh = side ? pushEdges({ pts: s.pts, ...(s.turns && { turns: s.turns }) }, false, raw.map(() => side)) : null, pieces = sh ? piecesOf(sh, false) : raw;
  const lens = pieces.map(band.length), starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0)), total = lens.reduce((a, b) => a + b, 0);
  const zPts = s.pts.map((_, i) => lvl + (s.heights?.[i] ?? base));
  return { s, pieces, lens, starts, total, zPts, atS: (d: number) => {
    const c = Math.max(0, Math.min(total, d)), k = Math.max(0, lens.findIndex((L, i) => i === lens.length - 1 || c < starts[i]! + L)), u = c - starts[k]!;
    return { p: band.at(pieces[k]!, u, 0), dir: band.directionAt(pieces[k]!, u), z: zPts[k]! + (zPts[k + 1]! - zPts[k]!) * u / (lens[k]! || 1) };
  } };
}

const fits = (hs: readonly { readonly s?: R; readonly fits: boolean }[]): R[] => hs.flatMap(h => (h.fits && h.s ? [h.s] : []));
const part = (p: Piece, f0: number, f1: number): Piece => ({ a: f0 ? band.at(p, band.length(p) * f0, 0) : p.a, b: f1 < 1 ? band.at(p, band.length(p) * f1, 0) : p.b, turn: p.turn * (f1 - f0) });
const ln = (a: Pt, b: Pt): Piece => ({ a, b, turn: 0 });
const boxL = (c: Pt, d: readonly [number, number], u: number, t: number): Loop => piecesOf({ pts: [[-u, -t], [u, -t], [u, t], [-u, t]].map(([x, y]) => [c[0] + d[0] * x! - d[1] * y!, c[1] + d[1] * x! + d[0] * y!] as Pt) }, true);
const postL = (c: Pt, d: readonly [number, number], sz: number, sh: PS): Loop => sh === 'round' ? piecesOf({ pts: Array.from({ length: 8 }, (_, i) => [c[0] + Math.cos(i * Math.PI / 4) * sz / 2, c[1] + Math.sin(i * Math.PI / 4) * sz / 2] as Pt) }, true) : boxL(c, d, sz / 2, sz / 2);
const spans = (g: ReturnType<typeof shapeOf>, hs: readonly R[]) => g.lens.flatMap((L, k) => {
  const s0 = g.starts[k]!;
  let r: R[] = [[s0, s0 + L]];
  for (const [h0, h1] of hs) r = r.flatMap(([a, b]): R[] => h1 <= a || h0 >= b ? [[a, b]] : [...(h0 > a ? [[a, h0] as R] : []), ...(h1 < b ? [[h1, b] as R] : [])]);
  return r.filter(([a, b]) => b - a > 1).map(([a, b]) => ({ k, a, b, f0: (a - s0) / L, f1: (b - s0) / L, p: g.pieces[k]! }));
});
function strip(p: Piece, f0: number, f1: number, z0: number, z1: number, hw: number, lo: number, hi: number, mat: string): Solid[] {
  const seg = part(p, f0, f1), sl = Math.abs(z1 - z0) > 0.1, n = seg.turn ? Math.max(1, Math.ceil(Math.abs(seg.turn) / (sl ? 12 : 20))) : 1;
  return Array.from({ length: n }, (_, i): Solid => {
    const aF = i / n, bF = (i + 1) / n, m = part(seg, aF, bF), rp = band.parallel(m, -hw) ?? m, lp = band.parallel(m, hw) ?? m;
    const ra = sl ? ln(rp.a, rp.b) : rp, la = sl ? ln(lp.a, lp.b) : lp, b0 = z0 + (z1 - z0) * aF, b1 = z0 + (z1 - z0) * bF;
    const region: Loop[] = [[ra, ln(ra.b, la.b), band.reverse(la), ln(la.a, ra.a)]];
    if (!sl) return { solid: 'prism', region, z: [b0 + lo, b0 + hi], mat };
    const run = gap(m.a, m.b) || 1, u = [(m.b[0] - m.a[0]) / run, (m.b[1] - m.a[1]) / run] as const;
    const pl = (x: number, y: number) => ({ at: m.a, z: x, rise: [u[0] * (y - x) / run, u[1] * (y - x) / run] as const });
    return { solid: 'prism', region, z: [Math.min(b0, b1) + lo, Math.max(b0, b1) + hi], mat, top: pl(b0 + hi, b1 + hi), bottom: pl(b0 + lo, b1 + lo) };
  });
}
function postsAt(g: ReturnType<typeof shapeOf>, sp: number, sz: number, ed: Ed | null, hs: readonly R[]) {
  const cl = (s: number) => Math.max(0, Math.min(g.total, s)), tol = Math.max(sz * 0.6, 5), drop = ed?.drop ?? [];
  const all: { s: number; p: number }[] = [{ s: g.total, p: 1 }, ...(ed?.add ?? []).filter(s => s >= 0 && s <= g.total).map(s => ({ s, p: 1 }))];
  g.lens.forEach((L, k) => {
    const a = g.starts[k]!, n = Math.max(1, Math.ceil(L / sp));
    all.push({ s: a, p: 1 });
    for (let i = 1; i < n; i++) { const s = a + L * i / n; if (!drop.some(d => Math.abs(d - s) <= tol)) all.push({ s, p: 0 }); }
  });
  for (const [f, t] of ed?.move ?? []) { const i = all.findIndex(x => Math.abs(x.s - f) <= Math.max(sz * 2, sp * 0.4)); if (i >= 0) all[i] = { s: cl(t), p: 1 }; }
  return [...all.filter(x => !hs.some(([a, b]) => x.s > a + tol && x.s < b - tol)), ...hs.flatMap(([a, b]) => [{ s: cl(a), p: 1 }, { s: cl(b), p: 1 }])]
    .sort((a, b) => a.s - b.s || b.p - a.p).reduce<typeof all>((o, x) => { const q = o.at(-1); if (!q || Math.abs(x.s - q.s) > tol) o.push(x); else if (x.p > q.p) o[o.length - 1] = x; return o; }, []).map(x => x.s);
}

const spec: ModuleSpec = {
  kind: K, name: 'Railing', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true, heights: true },
  idPrefix: 'rl', labelPrefix: 'RL', defaultLayer: 'l-railing', offers: ['axis', 'hosting', 'volume'], settings,
  place(el, ask) {
    const g = shapeOf(el, ask.story.level), c = cfgOf(el), hw = Math.max(c.pz, c.rw) / 2, [x0, y0, x1, y1] = boxOf(g.pieces), z: R = [Math.min(...g.zPts), Math.max(...g.zPts) + c.h];
    return { box: [x0 - hw, y0 - hw, x1 + hw, y1 + hw], z, offers: { axis: { pieces: g.pieces, z: g.zPts }, hosting: { axis: g.pieces, across: [-hw, hw], z } } };
  },
  build(el, placed, _j, ask) {
    const g = shapeOf(el, ask.story.level), c = cfgOf(el), hs = fits(ask.holes()), ps = postsAt(g, c.sp, c.pz, (el.set.posts as Ed | null) ?? null, hs);
    const out: Solid[] = ps.map(s => { const a = g.atS(s); return { solid: 'prism', region: [postL(a.p, a.dir, c.pz, c.ps)], z: [a.z, a.z + c.h], mat: c.mat }; });
    const rLo = Math.max(0, c.h - c.rh), iLo = c.bg, iHi = Math.max(iLo + 20, rLo), bTop = Math.min(rLo, iLo + 24);
    let len = 0, area = 0;
    for (const { k, a, b, f0, f1, p } of spans(g, hs)) {
      len += b - a;
      const za = g.zPts[k]!, dz = g.zPts[k + 1]! - za, z0 = za + dz * f0, z1 = za + dz * f1;
      out.push(...strip(p, f0, f1, z0, z1, c.rw / 2, rLo, c.h, c.mat));
      if (c.infill === 'none') continue;
      if (c.infill !== 'solid') out.push(...strip(p, f0, f1, z0, z1, 14, iLo, bTop, c.mat));
      if (c.infill === 'glass' || c.infill === 'solid') { out.push(...strip(p, f0, f1, z0, z1, c.infill === 'glass' ? 6 : 15, iLo, iHi, c.iMat)); area += (b - a) * (iHi - iLo) / 1e6; }
      else if (c.infill === 'bars') { for (let i = 1; i <= 4; i++) { const h = iLo + (iHi - iLo) * i / 5; out.push(...strip(p, f0, f1, z0, z1, 8, h - 8, h + 8, c.mat)); } area += (b - a) * (iHi - iLo) / 1e6; }
      else {
        const sl = c.infill === 'slats', sp = ps.filter(s => s >= a - 1 && s <= b + 1), mk = sp.length > 1 ? sp : [a, b];
        for (let i = 0; i < mk.length - 1; i++) {
          const u0 = mk[i]! + c.pz / 2, bay = mk[i + 1]! - c.pz / 2 - u0;
          if (bay < 40) continue;
          const cnt = Math.max(1, Math.floor(bay / (sl ? 115 : 110)));
          for (let j = 1; j <= cnt; j++) { const at = g.atS(u0 + bay * j / (cnt + 1)); out.push({ solid: 'prism', region: [boxL(at.p, at.dir, sl ? 45 : 8, sl ? 9 : 8)], z: [at.z + iLo, at.z + iHi], mat: c.iMat }); }
          area += bay * (iHi - iLo) / 1e6;
        }
      }
    }
    const n = g.pieces.length;
    return {
      offers: { ...placed.offers, volume: out }, issues: [],
      parts: [...g.pieces.map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at })), { name: 'top', at: g.pieces[0]! }, { name: 'bottom', at: g.pieces[0]! }],
      handles: [...g.s.pts.map((at, k) => ({ name: !k ? 'end.start' : k === n ? 'end.end' : `corner.${k}`, at, kind: !k || k === n ? 'end' as const : 'corner' as const })), ...g.pieces.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const }))],
      quantities: [{ key: 'length', unit: 'mm', value: Math.round(len) }, { key: 'posts', unit: 'count', value: ps.length }, { key: 'infillArea', unit: 'm2', value: Math.round(area * 100) / 100 }],
    };
  },
  plan(el, placed, _j, cut, ask) {
    const g = shapeOf(el, ask.story.level), c = cfgOf(el), hs = fits(ask.holes()), out: PlanItem[] = [], r = c.rw / 2, hi = placed.z[0] > cut.z;
    for (const { f0, f1, p } of spans(g, hs)) {
      const sub = part(p, f0, f1), ls = band.parallel(sub, r) ?? sub, rs = band.parallel(sub, -r) ?? sub;
      out.push(...(hi ? [{ t: 'line', pieces: [sub], pen: 'above' } as PlanItem] : [{ t: 'line', pieces: [sub], pen: 'edge', when: 'merged' } as PlanItem, { t: 'line', pieces: [ls, rs, ln(ls.a, rs.a), ln(ls.b, rs.b)], pen: 'edge', when: 'fine' } as PlanItem]));
    }
    if (!hi && c.show) for (const s of postsAt(g, c.sp, c.pz, (el.set.posts as Ed | null) ?? null, hs)) {
      const at = g.atS(s), lp = postL(at.p, at.dir, c.pz, c.ps);
      out.push({ t: 'fill', region: [lp], fill: 'cut', over: true, mat: c.mat }, { t: 'line', pieces: lp, pen: 'edge' });
    }
    return out;
  },
  commands: [
    model('railing.draw', 'path:points turns?:object heights?:object layer?:layer story?:story set?:settings', (tx, a, look) => {
      let set = (a.set ?? {}) as Record<string, string | number>, hs = a.heights as number[] | undefined;
      const bad = checkSet(spec, set), ly = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined, pts = (a.path ?? []) as Pt[], turns = (a.turns ?? []) as number[];
      if (bad) return bad;
      if (ly?.hidden || ly?.locked) return no('locked', `The layer ${ly.name} is hidden or locked.`);
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return no('zero-size', 'A railing needs two different points.');
      if (!Array.isArray(turns) || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per piece, from -340 to 340.');
      if (hs && (!Array.isArray(hs) || hs.length !== pts.length || !hs.every(z => Number.isFinite(z) && Math.abs(z) <= 30000))) return no('bad-argument', `heights needs ${pts.length} numbers.`);
      if (hs?.every(z => z === hs![0])) { set = { ...set, baseOffset: hs[0]! }; hs = undefined; }
      ensureDefaults(tx, spec);
      tx.add({ k: K, id: tx.newId(spec.idPrefix), story: a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id, ...(a.layer && { layer: a.layer }), shape: { base: 'path', pts, ...(turns.some(t => t) && { turns }), ...(hs && { heights: hs }) }, set });
    }),
    model('railing.post', 'el:element do:choice=add|move|remove at:mm to?:mm', (tx, a) => {
      const el = tx.element((a.el as PartRef).el)!;
      if (el.k !== K) return no('not-for-this-element', `${el.label ?? el.id} isn't a railing.`);
      const L = piecesOf(el.shape as PathShape, false).reduce((n, p) => n + band.length(p), 0), at = a.at as number, to = a.to as number | undefined;
      if (at < 0 || at > L) return no('out-of-range', `at must be 0 to ${Math.round(L)}.`);
      const old = (el.set?.posts as Ed | null) ?? {}, add = [...(old.add ?? [])], move = [...(old.move ?? [])], drop = [...(old.drop ?? [])], i = add.findIndex(x => Math.abs(x - at) < 100);
      if (a.do === 'add') { if (!add.some(x => Math.abs(x - at) < 10)) add.push(Math.round(at)); }
      else if (a.do === 'move') { if (to === undefined || to < 0 || to > L) return no('out-of-range', `to must be 0 to ${Math.round(L)}.`); if (i >= 0) add[i] = Math.round(to); else move.push([Math.round(at), Math.round(to)]); }
      else if (i >= 0) add.splice(i, 1); else drop.push(Math.round(at));
      const next = { ...(add.length && { add }), ...(move.length && { move }), ...(drop.length && { drop }) };
      tx.patchSettings(el.id, { posts: Object.keys(next).length ? next : null });
    }),
  ],
  tools: (() => {
    const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the railing or fence' }, end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the railing or fence' };
    const draw = (k: ToolInput, more: Record<string, ArgValue>): CommandCall[] => [{ cmd: 'railing.draw', args: { story: k.story, set: k.settings.set, ...(k.settings.layer && { layer: k.settings.layer }), ...more } }];
    const seg = (k: ToolInput, c: Pt | null) => k.points.start && (k.points.end ?? c) ? draw(k, { path: [k.points.start, (k.points.end ?? c)!] }) : null;
    return [
      { id: 'railing.chain', command: 'railing.draw', mode: 'chain', then: 'chain', steps: [start, { ...end, prompt: 'Next corner. Enter or the first point finishes' }], calls: seg },
      { id: 'railing.single', command: 'railing.draw', mode: 'single', then: 'again', steps: [start, end], calls: seg },
      { id: 'railing.curved', command: 'railing.draw', mode: 'curved', then: 'again', steps: [start, end, { key: 'through', ask: 'point', from: 'end', fields: ['radius'], prompt: 'A point on the curve, or type the radius' }],
        calls(k, c) { const a = k.points.start, b = k.points.end ?? c, on = k.points.end && (k.points.through ?? c); if (!a || !b) return null; if (!on) return draw(k, { path: [a, b] }); const sd = band.st({ a, b, turn: 0 }, on)[1] >= 0 ? 'left' : 'right'; return draw(k, { path: [a, b], turns: [k.numbers.radius ? band.turnForRadius(a, b, k.numbers.radius, sd) ?? (sd === 'left' ? -180 : 180) : band.turnThrough(a, b, on)] }); } },
    ];
  })(),
};
export default spec;
