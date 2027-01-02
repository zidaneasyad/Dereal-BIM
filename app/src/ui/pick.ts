/** The pictures of the type window: a type or part built by its own command in a scratch drawing, then drawn small in plan and in 3D. */
import type { AnyRecord, ArgValue, CommandCall, HatchRecord, Id, Json, Kind, MaterialRecord, Mesh, ModuleHost, Pictured, PlanItem, Pt, Settings, Solid } from '../contracts';
import { createCommands } from '../core/command/run';
import { createDerive } from '../core/derive';
import { computeHidden } from '../core/hidden';
import { createStore } from '../core/store';
import { createSvg } from '../draw/svg';
import { emptyProject, styles } from '../library/start';
import { axes } from '../view3d/orbit';

export interface Pictures { readonly plan: string; readonly view: string }

const url = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
type P3 = readonly [number, number, number];

/** The element on its own, or in a short corner of two walls when it needs something to sit in. */
function build(host: ModuleHost, kind: Kind, set: Settings, extra: readonly AnyRecord[]) {
  const empty = emptyProject('picture'), project = extra.length ? { ...empty, records: new Map([...empty.records, ...extra.map((r) => [r.id, r] as const)]) } : empty;
  const spec = host.modules.get(kind)!, store = createStore(project, (k) => host.modules.get(k)), derive = createDerive(store, host);
  const commands = createCommands(store, derive, host, () => null);
  const run = (cmd: string, args: { readonly [k: string]: ArgValue }) => { const r = commands.run([{ cmd, args }] as CommandCall[], { by: 'user' }); return r.ok ? r.created.map((c) => c.id) : []; };
  const walls: Id[] = spec.base === 'hole' ? [[[0, 5000], [0, 0]], [[0, 0], [8000, 0]]].flatMap((path) => run('wall.draw', { path: path as unknown as ArgValue })) : [];
  const [id] = run(`${kind}.place`, walls.length ? { host: walls[1]!, at: [4000, 0], set: set as ArgValue } : { at: [[0, 0]], set: set as ArgValue });
  return id ? { store, derive, id, walls } : null;
}

/** Faces painted from far to near. Enough for leaves and crowns, where hidden lines would take a second each. */
function painted(meshes: readonly Mesh[], { r, up, back }: ReturnType<typeof axes>): string {
  const faces = meshes.flatMap((m) => m.faces.map((f) => {
    const pts = f.map((i): P3 => [m.at[i * 3]!, m.at[i * 3 + 1]!, m.at[i * 3 + 2]!]), on = (a: P3) => pts.map((p) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2]);
    const x = on(r), y = on(up);
    return { depth: on(back).reduce((a, b) => a + b, 0) / pts.length, x, y };
  })).sort((a, b) => a.depth - b.depth);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const d = faces.map((f) => f.x.map((x, i) => {
    const y = -f.y[i]!;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    return `${i ? 'L' : 'M'}${Math.round(x)} ${Math.round(y)}`;
  }).join('') + 'Z');
  return frame([x0, y0, x1, y1], d.map((p) => `<path d="${p}"/>`).join(''), 'fill="#ffffff" stroke="#454547" stroke-width=".5"');
}
function frame([x0, y0, x1, y1]: readonly [number, number, number, number], inside: string, paint: string): string {
  const pad = Math.max(x1 - x0, y1 - y0) * 0.06 || 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}"><g ${paint} stroke-linejoin="round" stroke-linecap="round">${inside.replaceAll('<path ', '<path vector-effect="non-scaling-stroke" ')}</g></svg>`;
}

export function picture(host: ModuleHost, kind: Kind, set: Settings, { closeUp, behind }: Pictured = {}, extra: readonly AnyRecord[] = []): Pictures | null {
  const made = build(host, kind, set, extra);
  if (!made) return null;
  const { store, derive, id, walls } = made, d = derive.of(id)!;
  const [bx0, by0, bx1, by1] = d.placed.box, pad = Math.max(bx1 - bx0, by1 - by0) * 0.08 + 100;

  const hatchOf = (mat: Id) => {
    const hatch = (store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
    return { id: hatch, record: hatch.startsWith('h-') ? store.get(hatch) as HatchRecord | undefined : undefined };
  };
  const items = new Map<Id, readonly PlanItem[]>([...walls, id].map((e) => [e, derive.of(e)!.plans.flatMap((p) => p.items).filter((i) => i.t !== 'text')]));
  const plan = url(createSvg(hatchOf).picture(items, [bx0 - pad, by0 - pad, bx1 + pad, by1 + pad], styles[0]!, { scale: 50, ids: false, widthPx: 160 }));

  const solids = (d.built.offers.volume ?? []) as readonly Solid[];
  const meshes = solids.filter((s): s is Solid & Mesh => s.solid === 'mesh');
  // Openings are seen from the side they open to; a corner window from outside its corner; what stands alone from the front right.
  const around = d.placed.also ? 225 : walls.length ? ((set.side ?? d.placed.box[3] > 60) === 'right' ? 300 : 60) : 300;
  const orbit = { around: behind ? around + 180 : around, up: walls.length ? 20 : 32 }, ax = axes(orbit);
  if (!extra.length && meshes.length && meshes.length === solids.length) return { plan, view: url(painted(meshes, ax)) };
  const z = d.placed.z, centre: Pt = [(bx0 + bx1) / 2, (by0 + by1) / 2], centreZ = (z[0] + z[1]) / 2;
  const drawn = computeHidden([{ id, solids }], { mode: 'iso', orbit, centre, centreZ, scale: 1, size: [1e6, 1e6] });
  let box: [number, number, number, number] = [drawn.box[0], -drawn.box[3], drawn.box[2], -drawn.box[1]];
  if (closeUp) {
    const [along, up, span] = closeUp, span0 = d.placed.hole!.s!, wall = derive.of(walls[1]!)!.placed.offers.hosting!, a = d.placed.also ? 0 : span0[0] + (span0[1] - span0[0]) * (set.hinge === 'end' ? 1 - along : along);
    const p: P3 = [a - centre[0], (wall.across[0] + wall.across[1]) / 2 - centre[1], z[0] + up + span / 2 - centreZ], on = (v: P3) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    box = [on(ax.r) - span / 2, -on(ax.up) - span / 2, on(ax.r) + span / 2, -on(ax.up) + span / 2];
  }
  const lines = drawn.lines.map((l) => `M${Math.round(l.a[0])} ${Math.round(-l.a[1])}L${Math.round(l.b[0])} ${Math.round(-l.b[1])}`).join('');
  return { plan, view: url(frame(box, `<path d="${lines}"/>`, 'fill="none" stroke="#161617" stroke-width=".8"')) };
}

// ───────────── made when first seen, then kept

const kept = new Map<string, Pictures | null>();
/** extra: records it can't do without, such as a body read from a file. */
export const keyOf = (kind: Kind, set: Settings, extra: readonly AnyRecord[] = []) => `${extra.map((r) => (r as { set?: Settings }).set?.hash ?? r.id)}${kind}|${JSON.stringify(Object.entries(set as { readonly [k: string]: Json }).sort())}`;
export const known = (key: string) => kept.get(key);
const waiting: (() => void)[] = [];
const idle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 200 }) : requestAnimationFrame(fn));
/** One picture each time the browser has a moment, so scrolling stays smooth. Nothing runs when the line is empty. */
function next() {
  waiting.shift()?.();
  if (waiting.length) idle(next);
}
/** done is called once, with the pictures. The answer takes it out of the line again. */
export function want(host: ModuleHost, kind: Kind, set: Settings, how: Pictured | undefined, done: () => void, extra: readonly AnyRecord[] = []): () => void {
  const key = keyOf(kind, set, extra);
  const job = () => {
    if (!kept.has(key)) {
      if (kept.size > 300) kept.delete(kept.keys().next().value!);
      try { kept.set(key, picture(host, kind, set, how, extra)); } catch (e) { console.error(e); kept.set(key, null); }
    }
    done();
  };
  waiting.push(job);
  if (waiting.length === 1) idle(next);
  return () => { const i = waiting.indexOf(job); if (i >= 0) waiting.splice(i, 1); };
}
