import type { Ask, Built, ModuleSpec, Mm, PlanItem, Region, ResolvedElement, Settings, StudySpec, Issue, DataRecord, MaterialRecord, HatchRecord, Placed, Solid } from '../../contracts';
import type {} from '../abilities/ports'; import type {} from '../abilities/section'; import type {} from '../abilities/rod'; import type {} from '../abilities/room';
const none: Built = { offers: {}, parts: [], handles: [], quantities: [], issues: [] };
const flat = { box: [0, 0, 1, 1], z: [0, 1], offers: {} } as const satisfies Placed;
const base = { version: 1, api: 1, settings: [], commands: [], tools: [], shapeRule: {}, labelPrefix: 'X', defaultLayer: 'l-x', idPrefix: 'x', offers: [] } as const;
const nm = (v: unknown, d: number): number => (typeof v === 'number' ? v : d);

// 11 slope: straight, arc, circling. Heights per point; arcs per segment; several turns = several segments.
export const slope: ModuleSpec = { ...base, kind: 'slope', base: 'path', shapeRule: { segments: 'many', curved: true }, offers: ['axis', 'volume'],
  place(el) { if (el.shape.base !== 'path') return flat; const p = el.shape, h = p.heights ?? p.pts.map(() => 0);
    return { ...flat, z: [Math.min(...h), Math.max(...h)], offers: { axis: { pieces: p.pts.slice(1).map((b, i) => ({ a: p.pts[i] ?? b, b, turn: p.turns?.[i] ?? 0 })), z: h } } }; },
  build: () => none, plan: () => [] };

// 3 mezzanine cut-out: an area that only says where to cut
export const cutArea: ModuleSpec = { ...base, kind: 'cut-area', base: 'area', offers: ['planCut'],
  place: (el) => ({ ...flat, offers: { planCut: { z: nm(el.set['cut'], 4100), area: [] } } }), build: () => none, plan: () => [] };

// 8 cladding or paint on part of a wall, own outline, stops at doors
export const cladding: ModuleSpec = { ...base, kind: 'cladding', base: 'area', offers: ['volume'],
  place: () => flat, plan: () => [],
  build(el, _p, _j, ask) { if (el.shape.base !== 'area' || !el.shape.on) return none; const on = el.shape.on;
    const face = ask.of(on.el, 'faces')?.find((f) => f.part === on.part); const m = el.set['mat'];
    const size = typeof m === 'string' ? ask.material(m).product?.module : undefined;
    return { ...none, quantities: [{ key: 'pieces', unit: 'count', value: face && size ? 1 : 0 }] }; } };

// 9 plinth: follows faces round a room and stops at every gap
export const plinth: ModuleSpec = { ...base, kind: 'plinth', base: 'path', links: [{ name: 'room', needs: 'room', whenGone: 'delete' }], place: () => flat, plan: () => [],
  build(_el, p, _j, ask) { const gaps = ask.around(p.box, 'faces').flatMap((x) => x.value.flatMap((f) => (f.gaps ?? []).filter((g) => g.z[0] <= 100)));
    return { ...none, quantities: [{ key: 'length', unit: 'mm', value: gaps.length }] }; } };

// 1 steel plate between members, 2 rebar over the same meeting point, without a volume
export const plate: ModuleSpec = { ...base, kind: 'plate', base: 'point', links: [{ name: 'member', many: true, needs: 'section', whenGone: 'delete' }], offers: ['volume'], place: () => flat, plan: () => [],
  build(el, _p, _j, ask) { const m = Object.values(el.links).map((l) => ({ a: ask.of(l.el, 'axis'), s: ask.of(l.el, 'section') })); const bolts: Solid = { solid: 'rod', line: [], diameter: 16, mat: 'm-baja' };
    return { ...none, offers: { volume: m.length > 1 ? [bolts] : [] } }; } };
export const rebar2d: ModuleSpec = { ...base, kind: 'rebar', base: 'point', links: [{ name: 'host', needs: 'section', whenGone: 'delete' }], place: () => flat,
  build(el, p, _j, ask) { const meets = ask.around(p.box, 'section').filter((x) => x.id !== el.links['host']?.el); return { ...none, quantities: [{ key: 'steel', unit: 'kg', value: meets.length }] }; },
  plan: (): readonly PlanItem[] => [{ t: 'text', at: [0, 0], text: '4 D16', size: 2.5, angle: 0, align: 'left' }] };

// 4 gutter: sits on an eave, falls towards a pipe, checks its size against the roof area
export const gutter: ModuleSpec = { ...base, kind: 'gutter', base: 'path', shapeRule: { segments: 'many' }, offers: ['ports', 'volume'], links: [{ name: 'eave', needs: 'eaves', whenGone: 'let-go' }, { name: 'to', needs: 'ports', whenGone: 'let-go' }],
  place: () => ({ ...flat, offers: { ports: [{ part: 'end.end', at: [0, 0], z: 3000, carries: 'rain', flow: 'out' }] } }), plan: () => [],
  build(el, _p, _j, ask) { const e = el.links['eave'], area = e ? ask.of(e.el, 'eaves')?.[0]?.roofArea ?? 0 : 0; const small: Issue = { code: 'gutter:too-small', level: 'warning', els: [el.id], say: 'x' };
    return { ...none, issues: area > 60e6 ? [small] : [] }; } };

// 5 electrical: the lamp's note follows its switch, the wire is drawn by the switch
export const lamp: ModuleSpec = { ...base, kind: 'lamp', base: 'point', offers: ['ports'], links: [{ name: 'circuit', whenGone: 'let-go' }],
  place: () => ({ ...flat, offers: { ports: [{ part: 'power', at: [0, 0], z: 2800, carries: 'power', flow: 'in' }] } }), build: () => none,
  plan: (el, _p, _j, _c, ask) => [{ t: 'text', at: [0, 0], text: ask.linkedBy(el.id, 'controls').map((x) => x.id).join(), size: 2, angle: 0, align: 'left' }] };
export const sw: ModuleSpec = { ...base, kind: 'switch', base: 'point', links: [{ name: 'controls', many: true, needs: 'ports', whenGone: 'let-go' }], place: () => flat, build: () => none,
  plan: (el, _p, _j, _c, ask) => Object.values(el.links).flatMap((l) => (ask.of(l.el, 'ports') ?? []).map((p): PlanItem => ({ t: 'line', pen: 'edge', pieces: [{ a: [0, 0], b: p.at, turn: 40 }] }))) };

// 7 wall of an unusual shape: its own kind of solid and its own plan at any height
interface Mesh { readonly points: readonly number[]; readonly faces: readonly number[]; readonly mat: string }
declare module '../../contracts' { interface SolidMap { mesh: Mesh } }
export const wavy: ModuleSpec = { ...base, kind: 'wavy', base: 'path', offers: ['volume', 'hosting'], shapeRule: { curved: true }, place: () => flat, build: () => ({ ...none, offers: { volume: [{ solid: 'mesh', points: [], faces: [], mat: 'm' }] } }),
  plan: (_e, _p, _j, cut) => [{ t: 'fill', region: [], fill: 'cut', mat: 'm', when: cut.z > 0 ? 'fine' : 'merged' }] };

// 10 fence with a gate: several segments, following the ground, carrying a hole
export const fence: ModuleSpec = { ...base, kind: 'railing', base: 'path', shapeRule: { segments: 'many' }, offers: ['hosting', 'axis'], build: () => none, plan: () => [],
  place(el) { const pts = el.shape.base === 'path' ? el.shape.pts : []; const axis = pts.slice(1).map((b, i) => ({ a: pts[i] ?? b, b, turn: 0 })); return { ...flat, offers: { hosting: { axis, across: [-25, 25], z: [0, 1500] }, axis: { pieces: axis, z: pts.map(() => 0) } } }; } };

// 13 clash, 14 sun, 15 cost: studies
export const clash: StudySpec = { name: 'clash', version: 1, api: 1, settings: [], commands: [], run: (look) => { const hit: Issue[] = []; for (const [id] of look.store.project.records) { const v = look.derive.of(id)?.built.offers.volume; if (v?.length) hit.push({ code: 'clash:hard', level: 'warning', els: [id], say: '' }); } return { issues: hit, tables: [], overlay: [] }; } };
export const cost: StudySpec = { name: 'cost', version: 1, api: 1, settings: [], commands: [], run(look) { const prices = [...look.store.project.records.values()].filter((r): r is DataRecord => r.k === 'data' && 'for' in r && r.for === 'cost');
  return { issues: [], overlay: [], tables: [{ name: 'RAB', columns: [{ key: 'total', title: 'Jumlah', unit: 'money' }], rows: prices.map((p) => ({ cells: p.set, els: [] })) }] }; } };

// 6 a marble tile from a website: material, product, picture and hatch in one go
export const tile: readonly [MaterialRecord, HatchRecord] = [
  { k: 'material', id: 'm-marmer-x', name: 'Marmer X 600x600', priority: 120, hatch: 'h-600', colour: '#e9e6e0', picture: { hash: 'ab12', name: 'marmer-x.webp', size: [600, 600] }, product: { brand: 'X', module: [600, 600, 9], price: { amount: 385000, currency: 'IDR', per: 'm2', source: 'https://example.com', date: '2026-12-28' } } },
  { k: 'hatch', id: 'h-600', name: 'Ubin 600', size: 'real', lines: [{ angle: 0, from: [0, 0], spacing: 600 }, { angle: 90, from: [0, 0], spacing: 600 }] }];
