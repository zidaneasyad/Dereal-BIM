/** Shared height marks and elevation snapping for 3D and section views. Pure, zero element names. */
import type { CommandCall, ElementRecord, Id, LayerRecord, Mm, ModelView, Pt, SnapMark, StoryRecord } from '../../contracts';
import { heightsOf } from '../edit/height';
import { gap, valueOf } from '../edit/transform';

export interface HeightMark {
  readonly z: Mm;
  readonly at: Pt;
  readonly name: string;
  readonly story?: true;
  readonly mark?: true;
}

export interface Pull {
  readonly field: 'level' | 'height';
  readonly v0: number;
  readonly z0: Mm;
  readonly way: number;
  calls(v: number): readonly CommandCall[];
}

export interface PullApp {
  readonly store: ModelView['store'];
  readonly derive: ModelView['derive'];
  readonly host: { readonly modules: ModelView['modules'] };
  readonly commands: { preview(calls: readonly CommandCall[]): { readonly result: { readonly ok: boolean }; readonly derive: ModelView['derive'] } };
}

const call = (cmd: string, args: Record<string, unknown>): CommandCall => ({ cmd, args: args as CommandCall['args'] });
const storyLevelOf = (look: ModelView, id?: Id) => (look.store.get(id ?? look.story ?? '') as StoryRecord | undefined)?.level ?? 0;

/** Tops, bottoms, sills, heads, endpoint heights, storeys, and remembered mark heights around the model. */
export function marksAround(
  look: ModelView,
  skip: readonly Id[],
  labelOf: (el: ElementRecord) => string,
  extraMarks?: readonly SnapMark[],
): HeightMark[] {
  const out: HeightMark[] = [];
  if (extraMarks?.length) {
    for (const m of extraMarks) {
      if (m.what === 'point' && m.z !== undefined) out.push({ z: m.z, at: m.at, name: 'Marked height', mark: true });
    }
  }
  const skipped = new Set(skip);
  for (const r of look.store.project.records.values()) {
    if (!('shape' in r)) continue;
    const el = r as ElementRecord;
    if (look.store.element(el.story) || skipped.has(el.id)) continue;
    if (el.shape.base === 'hole' && skipped.has(el.shape.host)) continue;
    const mod = look.modules.get(el.k);
    const layer = el.layer ?? mod?.defaultLayer ?? '';
    if (layer && (look.store.get(layer) as LayerRecord | undefined)?.hidden) continue;
    const d = look.derive.of(el.id);
    if (!d || (!d.built.offers.volume && !d.placed.hole)) continue;
    const [x0, y0, x1, y1] = d.placed.box;
    const at: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
    const name = labelOf(el);
    if (d.placed.hole) {
      out.push({ z: d.placed.z[1], at, name: `Head of ${name}` }, { z: d.placed.z[0], at, name: `Sill of ${name}` });
    } else {
      out.push({ z: d.placed.z[1], at, name: `Top of ${name}` }, { z: d.placed.z[0], at, name: `Bottom of ${name}` });
      if (heightsOf(look, el)) {
        for (const h of d.built.handles) {
          if (h.z !== undefined) out.push({ z: h.z, at: h.at, name: `End of ${name}` });
        }
      }
    }
  }
  const stories = [...look.store.project.records.values()].filter((r): r is StoryRecord => r.k === 'story');
  for (const s of stories) {
    out.push({ z: s.level, at: [0, 0], name: s.name, story: true });
    if (!stories.some(o => Math.abs(o.level - s.level - s.height) < 1)) {
      out.push({ z: s.level + s.height, at: [0, 0], name: `Top of ${s.name}`, story: true });
    }
  }
  return out;
}

/** Snaps a raw height value in priority order: remembered height, other marks, starting height. When snapOn is false, returns rawZ untouched. */
export function snapHeight(
  rawZ: Mm,
  z0: Mm,
  scale: number,
  nearPx: number,
  snapOn: boolean,
  marks: readonly HeightMark[],
  refPt: Pt,
): { readonly z: Mm; readonly caught: string | null; readonly from?: Pt; readonly story?: HeightMark } {
  if (!snapOn) return { z: rawZ, caught: null };
  const within = marks.filter(m => Math.abs(m.z - rawZ) * scale <= nearPx);
  const byDist = (a: HeightMark, b: HeightMark) =>
    Math.round(Math.abs(a.z - rawZ)) - Math.round(Math.abs(b.z - rawZ)) || gap(a.at, refPt) - gap(b.at, refPt);
  const mem = within.filter(m => m.mark).sort(byDist)[0];
  if (mem) return { z: mem.z, caught: mem.name, from: mem.at };
  const hit = within.sort(byDist)[0];
  const same = Math.abs(rawZ - z0) * scale <= 4;
  if (same && (!hit || Math.abs(rawZ - z0) <= Math.abs(hit.z - rawZ))) return { z: z0, caught: null };
  if (hit) return { z: hit.z, caught: hit.name, ...(hit.story ? { story: hit } : { from: hit.at }) };
  return { z: rawZ, caught: null };
}

/** Finds which `rises` settings move this element's top or base by trying a +10 mm preview. */
export function pullOf(app: PullApp, el: ElementRecord, which: 'top' | 'base'): Pull | null {
  const z = app.derive.of(el.id)?.placed.z;
  if (!z) return null;
  const risers = app.host.modules.get(el.k)?.settings.filter(d => d.rises) ?? [];
  const to = (set: { readonly [key: string]: number }) => call('edit.settings', { els: [el.id], set });
  const tried = risers.flatMap(({ key, ...def }) => {
    const own = valueOf(app.store, el, { key, ...def }) as number;
    for (const v of own ? [own] : [0, z[1] - z[0]]) {
      const r = app.commands.preview([to({ [key]: v + 10 })]), now = r.result.ok ? r.derive.of(el.id)?.placed.z : null;
      if (!now) continue;
      const low = Math.round(now[0] - z[0]) / 10, high = Math.round(now[1] - z[1]) / 10;
      if ([low, high].every(n => n === 0 || Math.abs(n) === 1) && (low || high)) return [{ key, v, low, high }];
    }
    return [];
  });
  const one = tried.find(t => (which === 'top' ? t.high && !t.low : t.low && !t.high));
  const all = tried.find(t => t.low && t.high);
  const size = tried.find(t => t.high && !t.low);
  const main = one ?? all;
  if (!main) return null;
  const way = which === 'top' ? main.high : main.low;
  const give = !one && which === 'base' ? size : undefined;
  return {
    field: one ? 'height' : 'level',
    v0: main.v,
    z0: z[which === 'top' ? 1 : 0],
    way,
    calls: v => [to({ [main.key]: v, ...(give && { [give.key]: give.v - (v - main.v) }) })],
  };
}

/** Pulls `leadEl` together with every other selected element whose top (or base) sits at the same height, in one undo step. */
export function pullMany(app: PullApp, leadEl: ElementRecord, selectedIds: readonly Id[], which: 'top' | 'base'): (Pull & { readonly ids: readonly Id[] }) | null {
  const lead = pullOf(app, leadEl, which);
  if (!lead) return null;
  const zIdx = which === 'top' ? 1 : 0;
  const mates: { readonly id: Id; readonly pull: Pull }[] = [];
  for (const id of selectedIds) {
    if (id === leadEl.id) continue;
    const el = app.store.element(id), z = el && app.derive.of(id)?.placed.z;
    if (!el || !z || Math.abs(z[zIdx] - lead.z0) > 1) continue;
    const p = pullOf(app, el, which);
    if (p) mates.push({ id, pull: p });
  }
  const ids = [leadEl.id, ...mates.map(m => m.id)];
  return {
    field: lead.field,
    v0: lead.v0,
    z0: lead.z0,
    way: lead.way,
    ids,
    calls: v => [
      ...lead.calls(v),
      ...mates.flatMap(m => m.pull.calls(m.pull.v0 + (v - lead.v0) * lead.way * m.pull.way)),
    ],
  };
}

export { storyLevelOf };
