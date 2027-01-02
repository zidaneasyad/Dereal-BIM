/** Railing and fence: straight or curved, level or sloped, hosting gates. */
import type { ArgValue, Ask, CommandCall, Json, LayerRecord, Loop, ModuleSpec, PartRef, PathShape, Piece, Placed, PlanItem, Pt, ResolvedElement, SchemePart, SettingDef, Solid, StoryRecord, ToolInput, ToolStep } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { type Ledge, ledgeOf } from '../../abilities/ledges';
import { checkSet, model } from '../../core/command/list';
import { elementsOf, gap, no, piecesOf, valueOf } from '../../core/edit/transform';
import { band } from '../../core/geo/band';
import { boxOf } from '../../core/geo/region';
import { ensureDefaults } from '../../library/start';
import { type Ed, type Line, type Next, type R, bar, edge, lineOf, ln, postsAt, runsOf, tube } from './parts';

/** The drawn line of a railing, how far beside it the railing stands, with its height at both ends, and how high it is: what another one goes on with. */
declare module '../../contracts' { interface AbilityMap { rail: { readonly pieces: readonly Piece[]; readonly side: number; readonly z: R; readonly up: number } } }

const K = 'railing', BY = 'by style', M = 'm-hollow';
type Infill = 'balusters' | 'glass' | 'bars' | 'slats' | 'solid' | 'none';
type PS = 'square' | 'round';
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
  ['railJoin', 'choice', BY, 'build-up', [BY, 'over posts', 'between posts']],
  ['handrail', 'yes-no', false, 'build-up'], ['handHeight', 'mm', 900, 'build-up', 100, 2000], ['handSide', 'side', 'left', 'build-up'], ['handSize', 'mm', 42, 'build-up', 10, 200], ['handGap', 'mm', 50, 'build-up', 0, 500],
  ['showPosts', 'yes-no', true, 'look'], ['posts', 'object', null, 'build-up', 0, 0, 0, '', 1],
] as const).map(([key, type, initial, group, a, b, rises, zero, quiet]): SettingDef => ({
  key, type, initial, group, ...(Array.isArray(a) ? { choices: a } : b ? { min: a, max: b } : {}),
  ...(rises && { rises: true as const }), ...(zero && { zero }), ...(quiet && { quiet: true as const }),
})));

const nz = (v: unknown, f: number) => (typeof v === 'number' && v > 0 ? v : f);
const pk = <T>(v: unknown, f: T): T => (!v || v === BY ? f : v as T);
const cfgOf = (el: ResolvedElement) => {
  const s = el.set, [h, ps, pz0, sp, rw0, rh0, inf, bg, im] = ST[s.style as string] ?? ST.balcony!;
  const mat = (s.material as string) || M, infill = pk<Infill>(s.infill, inf), rw = nz(s.railWidth, rw0), pz = nz(s.postSize, pz0), round = s.railProfile === 'round', join = pk(s.railJoin, pz > rw ? 'between posts' : 'over posts');
  const r = Number(s.handSize) / 2, t = Math.max(pz, rw) / 2 + Number(s.handGap) + r;
  return {
    h: nz(s.height, h), ps: pk<PS>(s.postShape, ps), pz, sp: nz(s.postSpacing, sp), rw, rh: round ? rw : nz(s.railHeight, rh0), round, infill, bg: typeof s.bottomGap === 'number' ? s.bottomGap : bg, mat,
    iMat: mat !== M ? mat : im, show: s.showPosts as boolean, over: join === 'over posts',
    hand: s.handrail ? { up: Number(s.handHeight) - r, r, t: s.handSide === 'right' ? -t : t } : null,
  };
};
type Config = ReturnType<typeof cfgOf>;
const boxL = (c: Pt, d: readonly [number, number], u: number, t: number): Loop => piecesOf({ pts: [[-u, -t], [u, -t], [u, t], [-u, t]].map(([x, y]) => [c[0] + d[0] * x! - d[1] * y!, c[1] + d[1] * x! + d[0] * y!] as Pt) }, true);
const postL = (c: Pt, d: readonly [number, number], sz: number, sh: PS): Loop => sh === 'round' ? piecesOf({ pts: Array.from({ length: 12 }, (_, i) => [c[0] + Math.cos(i * Math.PI / 6) * sz / 2, c[1] + Math.sin(i * Math.PI / 6) * sz / 2] as Pt) }, true) : boxL(c, d, sz / 2, sz / 2);
/** Gates count along the line on its own; where it goes on into another railing it can start a little earlier. */
const holesIn = (ask: Ask, g: Line, alone: Piece): R[] => { const d = band.st(g.pieces[0]!, alone.a)[0]; return ask.holes().flatMap(h => (h.fits && h.s ? [[h.s[0] + d, h.s[1] + d] as const] : [])); };

/** Where my ends meet another railing of the same height: it goes on there, and one of the two stands the post. */
function meets(el: ResolvedElement, placed: Placed, ask: Ask): { readonly next: readonly [Next | null, Next | null]; readonly shared: readonly [boolean, boolean] } {
  const me = placed.offers.rail!, others = ask.around(placed.box, 'rail').filter(o => o.id !== el.id), next: [Next | null, Next | null] = [null, null], shared: [boolean, boolean] = [false, false];
  for (const end of [0, 1] as const) {
    const p = end ? me.pieces.at(-1)!.b : me.pieces[0]!.a, z = me.z[end];
    for (const { id, value: o } of others) for (const far of [0, 1] as const) {
      const q = far ? o.pieces.at(-1)! : o.pieces[0]!;
      if (next[end] || gap(far ? q.b : q.a, p) > 30 || Math.abs(o.z[far] - z) > 5 || Math.abs(o.up - me.up) > 5) continue;
      // Before my start it comes towards me, after my end it goes away.
      const on = !!far === !end ? q : band.reverse(q), my = end ? me.pieces.at(-1)! : me.pieces[0]!, u = band.directionAt(my, end ? band.length(my) : 0), v = band.directionAt(on, end ? 0 : band.length(on));
      if (u[0] * v[0] + u[1] * v[1] < -0.9) continue;
      next[end] = { line: end ? { ...on, a: p } : { ...on, b: p }, side: on === q ? o.side : -o.side };
      shared[end] = id < el.id;
    }
  }
  return { next, shared };
}

interface Bay { readonly k: number; /** From post to post. */ readonly from: number; readonly to: number; /** Between their faces. */ readonly a: number; readonly b: number; readonly infill: Infill }
function partsOf(g: Line, c: Config, ed: Ed | null, hs: readonly R[]) {
  const posts = postsAt(g, c.sp, c.pz, ed, hs), runs = runsOf(g.total, hs), half = c.pz / 2;
  const bays = posts.slice(1).flatMap((q, i): Bay[] => {
    const from = posts[i]!.s, to = q.s, m = (from + to) / 2;
    if (!runs.some(([a, b]) => m > a && m < b)) return [];
    return [{ k: g.pieceAt(m), from, to, a: from + half, b: to - half, infill: ((ed?.bays ?? []).findLast(([s]) => s > from && s < to)?.[1] as Infill | undefined) ?? c.infill }];
  });
  return { posts, runs, bays };
}
const BARS = 4;
/** Places of the upright bars in a bay, with an equal gap of at most 110. */
const uprights = (b: Bay): number[] => {
  const w = b.b - b.a, n = w < 40 ? 0 : Math.max(1, Math.floor(w / (b.infill === 'slats' ? 115 : 110)));
  return Array.from({ length: n }, (_, j) => b.a + w * (j + 1) / (n + 1));
};

const near = (l: readonly number[] | undefined, s: number) => (l ?? []).findIndex(x => Math.abs(x - s) < 100);
/** A post that was added or moved before is found by where it stands now. */
function movePost(ed: Ed, at: number, to: number): Ed {
  const i = near(ed.add, at), m = near(ed.move?.map(x => x[1]), at);
  if (i >= 0) return { ...ed, add: ed.add!.map((x, j) => (j === i ? Math.round(to) : x)) };
  return { ...ed, move: m >= 0 ? ed.move!.map((x, j): R => (j === m ? [x[0], Math.round(to)] : x)) : [...(ed.move ?? []), [Math.round(at), Math.round(to)]] };
}
function dropPost(ed: Ed, at: number): Ed {
  const i = near(ed.add, at), m = near(ed.move?.map(x => x[1]), at);
  if (i >= 0) return { ...ed, add: ed.add!.filter((_, j) => j !== i) };
  return { ...ed, ...(m >= 0 && { move: ed.move!.filter((_, j) => j !== m) }), drop: [...(ed.drop ?? []), m >= 0 ? ed.move![m]![0] : Math.round(at)] };
}
/** The path of a railing on an edge, with heights above its storey. */
function pathOn(l: Ledge, level: number) {
  const pts = [l.pieces[0]!.a, ...l.pieces.map(p => p.b)];
  return { pts, turns: l.pieces.map(p => p.turn), heights: l.z.map(z => z - level) };
}

const spec: ModuleSpec = {
  kind: K, name: 'Railing', version: 1, api: 1, base: 'path', shapeRule: { segments: 'many', curved: true, heights: true },
  idPrefix: 'rl', labelPrefix: 'RL', defaultLayer: 'l-railing', cuts: true, offers: ['axis', 'hosting', 'volume', 'rail'], settings,
  links: [{ name: 'on', needs: 'ledges', whenGone: 'let-go', label: 'Stands on' }],
  place(el, ask) {
    const g = lineOf(el, ask.story.level), c = cfgOf(el), hand = c.hand ? Math.abs(c.hand.t) + c.hand.r : 0, hw = Math.max(c.pz / 2, c.rw / 2, hand), [x0, y0, x1, y1] = boxOf(g.pieces), z: R = [Math.min(...g.z), Math.max(...g.z) + c.h];
    return { box: [x0 - hw, y0 - hw, x1 + hw, y1 + hw], z, offers: {
      axis: { pieces: g.pieces, z: g.z }, hosting: { axis: g.pieces, across: [-Math.max(c.pz, c.rw) / 2, Math.max(c.pz, c.rw) / 2], z }, rail: { pieces: g.raw, side: g.side, z: [g.z[0]!, g.z.at(-1)!], up: c.h },
    } };
  },
  build(el, placed, _j, ask) {
    const { next, shared } = meets(el, placed, ask), g = lineOf(el, ask.story.level, next), c = cfgOf(el), hs = holesIn(ask, g, placed.offers.axis!.pieces[0]!), { posts, runs, bays } = partsOf(g, c, el.set.posts as Ed | null, hs), out: Solid[] = [];
    const under = c.h - c.rh, stand = posts.filter(({ s }) => !(s < 1 && (shared[0] || false)) && !(s > g.total - 1 && (shared[1] || g.closed)));
    for (const { s } of stand) { const a = g.at(s); out.push({ solid: 'prism', region: [postL(a.p, a.dir, c.pz, c.ps)], z: [a.z, a.z + (c.over ? c.round ? c.h - c.rh / 2 : under : c.h)], mat: c.mat }); }
    const rail = (a: number, b: number) => {
      if (c.round) { out.push(tube(g, a, b, 0, c.h - c.rh / 2, c.rh / 2, c.mat)); return; }
      g.pieces.forEach((_, k) => out.push(...bar(g, k, Math.max(a, g.starts[k]!), Math.min(b, g.starts[k]! + g.lens[k]!), [-c.rw / 2, c.rw / 2], under, c.h, c.mat)));
    };
    if (c.over) runs.forEach(([a, b]) => rail(a, b)); else bays.forEach(b => rail(b.a, b.b));
    if (c.hand) for (const [a, b] of runs) {
      const { t, up, r } = c.hand;
      out.push(tube(g, a, b, t, up, r, c.mat));
      // Held by the posts.
      for (const { s } of stand) if (s >= a - 1 && s <= b + 1) { const q = g.at(s), at = (x: number): Pt => [q.p[0] - q.dir[1] * x, q.p[1] + q.dir[0] * x]; out.push({ solid: 'prism', region: [boxL(at(t / 2), q.dir, 6, Math.abs(t) / 2)], z: [q.z + up - r - 12, q.z + up - r], mat: c.mat }); }
    }
    const lo = c.bg, hi = Math.max(lo + 20, under), low = Math.min(under, lo + 24);
    let len = 0, area = 0;
    for (const [a, b] of runs) len += b - a;
    for (const b of bays) {
      const w = b.b - b.a, mat = b.infill === 'glass' ? 'm-kaca' : c.iMat;
      if (b.infill === 'none' || w < 1) continue;
      area += w * (hi - lo) / 1e6;
      const flat = (t: number, z0: number, z1: number, m: string) => out.push(...bar(g, b.k, b.a, b.b, [-t, t], z0, z1, m));
      if (b.infill === 'solid') { flat(15, lo, hi, mat); continue; }
      flat(14, lo, low, c.mat);
      if (b.infill === 'glass') flat(6, low, hi, mat);
      else if (b.infill === 'bars') for (let i = 1; i <= BARS; i++) out.push(tube(g, b.a, b.b, 0, low + (hi - low) * i / (BARS + 1), 8, c.mat));
      else for (const s of uprights(b)) { const q = g.at(s), slats = b.infill === 'slats'; out.push({ solid: 'prism', region: [boxL(q.p, q.dir, slats ? 45 : 8, slats ? 9 : 8)], z: [q.z + low, q.z + hi], mat }); }
    }
    const pts = (el.shape as PathShape).pts, n = g.pieces.length;
    return {
      offers: { ...placed.offers, volume: out }, issues: [],
      parts: [...g.pieces.map((at, k) => ({ name: n > 1 ? `edge.${k}` : 'ref', at })), { name: 'top', at: g.pieces[0]! }, { name: 'bottom', at: g.pieces[0]! }, ...posts.map(({ s }, i) => ({ name: `post.${i}`, at: g.at(s).p }))],
      handles: [...pts.map((at, k) => ({ name: !k ? 'end.start' : k === n ? 'end.end' : `corner.${k}`, at, kind: !k || k === n ? 'end' as const : 'corner' as const })), ...g.pieces.map((p, k) => ({ name: `edge.${k}`, at: band.at(p, band.length(p) / 2, 0), kind: 'edge' as const }))],
      quantities: [{ key: 'length', unit: 'mm', value: Math.round(len) }, { key: 'posts', unit: 'count', value: stand.length }, { key: 'infillArea', unit: 'm2', value: Math.round(area * 100) / 100 }],
    };
  },
  plan(el, placed, _j, cut, ask) {
    const { next, shared } = meets(el, placed, ask), g = lineOf(el, ask.story.level, next), c = cfgOf(el), { posts, runs } = partsOf(g, c, el.set.posts as Ed | null, holesIn(ask, g, placed.offers.axis!.pieces[0]!)), out: PlanItem[] = [], r = c.rw / 2, hi = placed.z[0] > cut.z;
    for (const [a, b] of runs) g.pieces.forEach((_, k) => {
      const s0 = Math.max(a, g.starts[k]!), s1 = Math.min(b, g.starts[k]! + g.lens[k]!);
      if (s1 - s0 < 1) return;
      const mid = edge(g, k, s0, s1, 0), ls = edge(g, k, s0, s1, r), rs = edge(g, k, s0, s1, -r);
      if (hi) { out.push({ t: 'line', pieces: [mid], pen: 'above' }); return; }
      const ends = [...(s0 === a && !(a < 1 && g.before) ? [ln(ls.a, rs.a)] : []), ...(s1 === b && !(b > g.total - 1 && g.after) ? [ln(ls.b, rs.b)] : [])];
      out.push({ t: 'line', pieces: [mid], pen: 'edge', when: 'merged' }, { t: 'line', pieces: [ls, rs, ...ends], pen: 'edge', when: 'fine' });
      if (c.hand) out.push({ t: 'line', pieces: [edge(g, k, s0, s1, c.hand.t - c.hand.r), edge(g, k, s0, s1, c.hand.t + c.hand.r)], pen: 'skin', when: 'fine' });
    });
    if (!hi && c.show) for (const { s } of posts) {
      if ((s < 1 && shared[0]) || (s > g.total - 1 && (shared[1] || g.closed))) continue;
      const at = g.at(s), lp = postL(at.p, at.dir, c.pz, c.ps);
      out.push({ t: 'fill', region: [lp], fill: 'cut', over: true, mat: c.mat }, { t: 'line', pieces: lp, pen: 'edge' });
    }
    return out;
  },
  /** One that stands on an edge goes along with it. Pulled away by hand, it lets go. */
  follow(tx, look, changed) {
    const hosts = [...changed.keys()];
    for (const el of elementsOf(look.store)) {
      const on = el.k === K ? el.links?.on : undefined;
      if (!on || !hosts.some(id => id === on.el || id === el.id)) continue;
      const l = ledgeOf(look, on.el, on.part), was = changed.get(el.id), level = (look.store.get(el.story) as StoryRecord).level, now = el.shape as PathShape;
      if (!l) continue;
      const { pts, turns, heights } = pathOn(l, level), base = valueOf(look.store, el, spec.settings[0]!) as number, same = pts.length === now.pts.length && pts.every((p, i) => gap(p, now.pts[i]!) < 0.5 && Math.abs((now.turns?.[i] ?? 0) - (turns[i] ?? 0)) < 0.01 && Math.abs((now.heights?.[i] ?? base) - heights[i]!) < 0.5);
      if (same) continue;
      if (was?.before && !was.followed && !changed.has(on.el)) { const { on: _, ...rest } = el.links!; tx.patch(el.id, { links: (Object.keys(rest).length ? rest : null) as Record<string, PartRef> }); continue; }
      const level1 = heights.every(z => z === heights[0]);
      tx.following(() => {
        tx.patchShape(el.id, { pts, turns: turns.some(t => t) ? turns : null, heights: level1 ? null : heights } as unknown as Partial<PathShape>);
        if (level1 && base !== heights[0]) tx.patchSettings(el.id, { baseOffset: heights[0]! });
      });
    }
  },
  scheme: {
    keys: [
      ['Rail', ['height', 'railJoin', 'railProfile', 'railWidth', 'railHeight']], ['Posts', ['postShape', 'postSize', 'postSpacing']],
      ['Infill', ['infill', 'bottomGap', 'material']], ['Handrail', ['handrail', 'handHeight', 'handSide', 'handSize', 'handGap']],
    ],
    own: 'posts', hides: set => (set.handrail ? [] : ['handHeight', 'handSide', 'handSize', 'handGap']),
    view(el, seen) {
      const g = lineOf(el, 0), c = cfgOf(el), hs = seen.holes.flatMap(h => (h.s ? [h.s] : [])), { posts, runs, bays } = partsOf(g, c, el.set.posts as Ed | null, hs), under = c.h - c.rh, lo = c.bg, hi = Math.max(lo + 20, under), low = Math.min(under, lo + 24);
      const box = (s0: number, s1: number, a: number, b: number): Pt[] => { const z = (s: number) => g.at(s).z - g.z[0]!; return [[s0, z(s0) + a], [s1, z(s1) + a], [s1, z(s1) + b], [s0, z(s0) + b]]; };
      return [
        ...bays.map((b): SchemePart => ({
          name: `bay.${(b.from + b.to) / 2}`, what: 'Bay', area: box(b.a, b.b, lo, hi), look: b.infill === 'glass' ? 'glass' : b.infill === 'solid' ? 'solid' : 'none',
          lines: b.infill === 'none' ? [] : [box(b.a, b.b, lo, low), ...(b.infill === 'bars' ? Array.from({ length: BARS }, (_, i) => { const z = low + (hi - low) * (i + 1) / (BARS + 1); return box(b.a, b.b, z - 8, z + 8); }) : b.infill === 'balusters' || b.infill === 'slats' ? uprights(b).map(s => { const w = b.infill === 'slats' ? 45 : 8; return box(s - w, s + w, low, hi); }) : [])],
        })),
        ...(c.over ? runs : bays.map(b => [b.a, b.b] as const)).flatMap(([a, b]) => g.pieces.flatMap((_, k): SchemePart[] => { const s0 = Math.max(a, g.starts[k]!), s1 = Math.min(b, g.starts[k]! + g.lens[k]!); return s1 - s0 > 1 ? [{ name: 'rail', what: 'Rail', area: box(s0, s1 - 0.01, under, c.h), look: 'frame' }] : []; })),
        ...posts.map((p): SchemePart => ({ name: `post.${p.s}`, what: 'Post', area: box(p.s - c.pz / 2, p.s + c.pz / 2, 0, c.over ? under : c.h), look: 'frame' })),
      ];
    },
    acts(el, name) {
      const [what, at] = name.split('.', 2), s = Number(name.slice(what!.length + 1)), ed = (el.set.posts as Ed | null) ?? {}, g = lineOf(el, 0), c = cfgOf(el), put = (next: Ed): Json => (Object.values(next).some(l => l?.length) ? next as Json : null);
      if (!at) return [];
      if (what === 'post') {
        const p = postsAt(g, c.sp, c.pz, ed, []).find(p => Math.abs(p.s - s) < 1);
        return !p || p.firm ? [] : [{ name: 'From start', key: 'posts', mm: p.s, with: mm => put(movePost(ed, p.s, Math.max(0, Math.min(g.total, mm)))) }, { name: 'Remove post', key: 'posts', value: put(dropPost(ed, p.s)) }];
      }
      const b = partsOf(g, c, ed, []).bays.find(b => s > b.from && s < b.to);
      if (!b) return [];
      const rest = (ed.bays ?? []).filter(([x]) => x < b.from || x > b.to), m = (b.from + b.to) / 2;
      return [
        ...(['balusters', 'bars', 'slats', 'glass', 'solid', 'none'] as const).map(i => ({ name: i, key: 'posts', on: b.infill === i, value: put({ ...ed, bays: i === c.infill ? rest : [...rest, [m, i]] }) })),
        { name: 'Add post', key: 'posts', value: put({ ...ed, add: [...(ed.add ?? []), Math.round(m)] }) },
      ];
    },
  },
  commands: [
    model('railing.draw', 'path:points turns?:object heights?:object on?:part layer?:layer story?:story set?:settings', (tx, a, look) => {
      let set = (a.set ?? {}) as Record<string, string | number>, hs = a.heights as number[] | undefined;
      const bad = checkSet(spec, set), ly = look.store.get(a.layer ?? spec.defaultLayer) as LayerRecord | undefined, pts = (a.path ?? []) as Pt[], turns = (a.turns ?? []) as number[];
      if (bad) return bad;
      if (ly?.hidden || ly?.locked) return no('locked', `The layer ${ly.name} is hidden or locked.`);
      if (pts.length < 2 || pts.some((p, i) => i > 0 && gap(p, pts[i - 1]!) < 1)) return no('zero-size', 'A railing needs two different points.');
      if (!Array.isArray(turns) || turns.some(t => typeof t !== 'number' || !(Math.abs(t) <= 340))) return no('bad-argument', 'turns is one number per piece, from -340 to 340.');
      if (hs && (!Array.isArray(hs) || hs.length !== pts.length || !hs.every(z => Number.isFinite(z) && Math.abs(z) <= 30000))) return no('bad-argument', `heights needs ${pts.length} numbers.`);
      if (hs?.every(z => z === hs![0])) { set = { ...set, baseOffset: hs[0]! }; hs = undefined; }
      ensureDefaults(tx, spec);
      tx.add({ k: K, id: tx.newId(spec.idPrefix), story: a.story ?? [...look.store.project.records.values()].find(r => r.k === 'story')?.id, ...(a.layer && { layer: a.layer }), ...(a.on && { links: { on: a.on as PartRef } }), shape: { base: 'path', pts, ...(turns.some(t => t) && { turns }), ...(hs && { heights: hs }) }, set });
    }),
    model('railing.post', 'el:element do:choice=add|move|remove at:mm to?:mm', (tx, a) => {
      const el = tx.element((a.el as PartRef).el)!;
      if (el.k !== K) return no('not-for-this-element', `${el.label ?? el.id} isn't a railing.`);
      const L = piecesOf(el.shape as PathShape, false).reduce((n, p) => n + band.length(p), 0), at = a.at as number, to = a.to as number | undefined;
      if (at < 0 || at > L) return no('out-of-range', `at must be 0 to ${Math.round(L)}.`);
      const ed = (el.set?.posts as Ed | null) ?? {};
      if (a.do === 'move' && (to === undefined || to < 0 || to > L)) return no('out-of-range', `to must be 0 to ${Math.round(L)}.`);
      const next = a.do === 'add' ? ((ed.add ?? []).some(x => Math.abs(x - at) < 10) ? ed : { ...ed, add: [...(ed.add ?? []), Math.round(at)] }) : a.do === 'move' ? movePost(ed, at, to!) : dropPost(ed, at);
      tx.patchSettings(el.id, { posts: Object.values(next).some(l => l?.length) ? next as Json : null });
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
      circleTool('railing.draw', 'path', draw, { least: 100 }),
    ];
  })(),
};
export default spec;
