import type { Built, ModuleSpec, Placed, Solid, Piece } from '../../contracts';
const none = (box: Placed['box']): Placed => ({ box, z: [0, 0], offers: {} });
const empty: Built = { offers: {}, parts: [], handles: [], quantities: [], issues: [] };
const base = { api: 1, plan: () => [], version: 1, commands: [], tools: [], settings: [] } as const;
export const rebar: ModuleSpec = { ...base, kind: 'rebar', base: 'point', shapeRule: {}, idPrefix: 'r', labelPrefix: 'TUL', defaultLayer: 'l-rebar', offers: [],
  settings: [{ key: 'cover', type: 'mm', initial: 25, min: 10, max: 100, group: 'position' }],
  links: [{ name: 'host', needs: 'section', whenGone: 'delete' }],
  place(el, ask) { const h = el.links['host']; const a = h && ask.of(h.el, 'axis'); return none(a?.pieces[0] ? [...a.pieces[0].a, ...a.pieces[0].b] : [0, 0, 0, 0]); },
  build(el, _p, _j, ask) { const h = el.links['host']; if (!h) return empty; const s = ask.of(h.el, 'section'), a = ask.of(h.el, 'axis');
    if (!s || !a) return { ...empty, issues: [{ code: 'reference-lost', level: 'error', els: [el.id], say: 'This rebar has lost its host.' }] };
    return empty; }, plan(el, _p, _j, _c, ask) { const h = el.links['host']; const a = h && ask.of(h.el, 'axis'); return a ? [{ t: 'line', pieces: a.pieces, pen: 'below' }] : []; } };
export const footing: ModuleSpec = { ...base, kind: 'footing', base: 'point', shapeRule: {}, idPrefix: 'f', labelPrefix: 'P', defaultLayer: 'l-pondasi', offers: ['volume'],
  links: [{ name: 'under', needs: 'footprint', whenGone: 'let-go' }], place: () => none([0, 0, 0, 0]),
  build(el, _p, _j, ask) { const u = el.links['under']; const f = u && ask.of(u.el, 'footprint'); if (!f) return empty; const v: Solid = { solid: 'prism', region: f.region, z: [f.z - 800, f.z], mat: 'm-beton' }; return { ...empty, offers: { volume: [v] } }; } };
export const ceiling: ModuleSpec = { ...base, kind: 'ceiling', base: 'area', shapeRule: { segments: 'many' }, idPrefix: 'p', labelPrefix: 'PL', defaultLayer: 'l-plafon', offers: ['volume', 'underside'],
  links: [{ name: 'room', needs: 'room', whenGone: 'let-go' }], place: () => none([0, 0, 0, 0]),
  build(el, _p, _j, ask) { const l = el.links['room']; const r = l && ask.of(l.el, 'room'); return r ? { ...empty } : empty; } };
export const wall: ModuleSpec = { ...base, kind: 'wall', base: 'path', joins: true, shapeRule: { segments: 'one', curved: true }, idPrefix: 'w', labelPrefix: 'W', defaultLayer: 'l-dinding', offers: ['axis', 'hosting', 'footprint', 'faces', 'volume'],
  typeFrom: { library: 'composite', first: 'c-ringan-100' },
  place(el, ask) { if (el.shape.base !== 'path') return none([0, 0, 0, 0]); const [a, b] = el.shape.pts; if (!a || !b) return none([0, 0, 0, 0]); const axis: Piece = { a, b, turn: el.shape.turns?.[0] ?? 0 };
    const c = ask.composite(el.type ?? ''); let t = 0; const layers = (c?.skins ?? []).map(k => { const m = ask.material(k.mat); const l = { t0: t - k.t, t1: t, mat: k.mat, priority: m.priority, core: k.role === 'core' }; t -= k.t; return l; }).reverse();
    return { box: [0, 0, 1, 1], z: [0, 3500], offers: { axis: { pieces: [axis], z: [0, 0] } }, strip: { id: el.id, axis, layers, z: [0, 3500], ends: [{ finish: 'wrap' }, { finish: 'wrap', apart: true }], wrapFrom: 'left' } }; },
  build(_el, _p, j) { const plan = (j?.slices[0]?.skins ?? []).map(k => ({ t: 'fill' as const, region: k.region, fill: 'cut' as const, mat: k.mat })); return { ...empty, plan }; },
  commands: [{ name: 'wall.reverse', args: [{ name: 'els', type: 'elements' }], scope: 'model', ai: 'yes', on: ['path'], run(tx, args) { const e = args['els']; if (!Array.isArray(e)) return { refused: 'bad-argument', say: 'Name at least one wall.' }; tx.following(() => {}); return; } }] };
