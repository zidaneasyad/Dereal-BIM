import type { AiTools, Box, CommandApi, CommandCall, CompositeRecord, DeriveApi, DrawStyle, ElementBrief, ElementRecord, FindResult, HatchId, HatchRecord, Id, Issue, LookResult, MaterialRecord, ModuleHost, PlanItem, RunResult, SessionApi, Settings, Store, Where } from '../contracts';
import type { createLook } from '../core/command/run';
import type { modelBox } from '../core/command/list';
import type { band } from '../core/geo/band';
import type { centroid, region } from '../core/geo/region';
import type { inGroups } from '../core/group';
import type { resolve } from '../core/resolve';
import type { setWhere, where } from '../core/where';
import { createSvg } from '../draw/svg';
import { validateFind } from './where';

export interface AiCore {
  readonly createLook: typeof createLook;
  readonly modelBox: typeof modelBox;
  readonly band: typeof band;
  readonly region: typeof region;
  readonly centroid: typeof centroid;
  readonly inGroups: typeof inGroups;
  readonly resolve: typeof resolve;
  readonly setWhere: typeof setWhere;
  readonly where: typeof where;
  readonly defaultStyle: DrawStyle;
}

export interface AiDeps {
  readonly store: Store;
  readonly derive: DeriveApi;
  readonly host: ModuleHost;
  readonly commands: CommandApi;
  readonly core: AiCore;
  readonly session?: SessionApi | null;
  readonly style?: () => DrawStyle;
  /** Elements the user is actively editing right now (refused immediately with user-is-editing). */
  readonly editingIds?: () => readonly Id[];
  /** True for one-shot CLI runs where each call starts fresh from the file. */
  readonly singleShot?: boolean;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

function thicknessOf(el: ElementRecord, store: Store, host: ModuleHost, derive: DeriveApi, core: AiCore): number | null {
  const strip = derive.of(el.id)?.placed.strip;
  if (strip?.layers.length) return round1(strip.layers.at(-1)!.t1 - strip.layers[0]!.t0);
  const full = core.resolve(store, host, el);
  const c = full.type ? store.get(full.type) as CompositeRecord | undefined : undefined;
  return c?.skins ? round1(c.skins.reduce((n, s) => n + s.t, 0)) : (typeof full.set.thickness === 'number' ? full.set.thickness : null);
}

function briefOf(el: ElementRecord, store: Store, host: ModuleHost, derive: DeriveApi, core: AiCore): ElementBrief {
  const s = el.shape, full = core.resolve(store, host, el), type = full.type ? store.get(full.type) as CompositeRecord | undefined : undefined;
  const parts: string[] = [];
  if (s.base === 'path') {
    parts.push(`${round1(s.pts.slice(1).reduce((n, b, i) => n + core.band.length({ a: s.pts[i]!, b, turn: s.turns?.[i] ?? 0 }), 0))} mm long`);
    if (typeof full.set.height === 'number') parts.push(`h=${round1(full.set.height)} mm`);
    const t = thicknessOf(el, store, host, derive, core);
    if (t !== null) parts.push(`t=${t} mm`);
  } else if (s.base === 'area') parts.push(`${s.outline.pts.length} corners`);
  else if (s.base === 'hole') parts.push(`in ${s.host}`);
  else parts.push(`at ${round1(s.at[0])},${round1(s.at[1])}`);
  if (type?.name) parts.push(type.name);
  const d = derive.of(el.id);
  const extra = d?.built.offers.room ? ` room=${JSON.stringify(d.built.offers.room.name)}` : '';
  return { id: el.id, kind: el.k, label: el.label ?? el.id, short: parts.join(', ') + extra };
}

function fieldValue(el: ElementRecord, field: string, store: Store, host: ModuleHost, derive: DeriveApi, core: AiCore): unknown {
  const full = core.resolve(store, host, el), d = derive.of(el.id);
  if (field === 'id') return el.id;
  if (field === 'kind' || field === 'k') return el.k;
  if (field === 'label') return el.label ?? null;
  if (field === 'note') return el.note ?? null;
  if (field === 'story') return el.story;
  if (field === 'layer') return el.layer ?? host.modules.get(el.k)?.defaultLayer ?? null;
  if (field === 'type') return full.type ?? null;
  if (field === 'typeName') { const t = full.type && store.get(full.type); return t && 'name' in t ? t.name : null; }
  if (field === 'shape') return el.shape;
  if (field === 'set') return full.set;
  if (field === 'thickness') return thicknessOf(el, store, host, derive, core);
  if (field === 'length' && el.shape.base === 'path') {
    const sh = el.shape;
    return round1(sh.pts.slice(1).reduce((n, b, i) => n + core.band.length({ a: sh.pts[i]!, b, turn: sh.turns?.[i] ?? 0 }), 0));
  }
  if (field === 'radius' && el.shape.base === 'path' && el.shape.pts.length >= 2) {
    const r = core.band.radius({ a: el.shape.pts[0]!, b: el.shape.pts[1]!, turn: el.shape.turns?.[0] ?? 0 });
    return r === null ? null : round1(r);
  }
  if (field === 'turn' && el.shape.base === 'path') return el.shape.turns?.[0] ?? 0;
  if (field === 'box') return d?.placed.box ?? null;
  if (field === 'area') return d?.built.quantities.find(q => q.key === 'area')?.value ?? null;
  if (field === 'issues') return d?.built.issues ?? [];
  if (field === 'parts') return d?.built.parts.map(p => p.name) ?? [];
  if (field === 'faces') return d?.built.offers.faces ?? [];
  if (field in full.set) return full.set[field];
  if (field.startsWith('set.')) return full.set[field.slice(4)] ?? null;
  return null;
}

function lineOf(el: ElementRecord, store: Store, host: ModuleHost, derive: DeriveApi, core: AiCore): string {
  const full = core.resolve(store, host, el), d = derive.of(el.id), s = el.shape;
  const tag = `${el.id} ${el.k} ${JSON.stringify(el.label ?? el.id)}`;
  const type = full.type ? ` type=${full.type}` : '';
  const iss = d?.built.issues.length ? ` issues=${d.built.issues.length}` : '';
  if (s.base === 'path') {
    const pts = s.pts.map(p => `[${round1(p[0])},${round1(p[1])}]`).join('->');
    const t = s.turns?.some(Boolean) ? ` turn=${JSON.stringify(s.turns)}` : '';
    const h = full.set.height !== undefined ? ` h=${full.set.height}` : '';
    return `${tag}${type} ${pts}${t}${h}${iss}`;
  }
  if (s.base === 'hole') return `${tag} in=${s.host} hold=${s.hold ?? 'start'} dist=${s.dist ?? 0} w=${full.set.width ?? ''} side=${full.set.side ?? ''} hinge=${full.set.hinge ?? ''}${iss}`;
  if (s.base === 'point') {
    const name = full.set.name ? ` name=${JSON.stringify(full.set.name)}` : '';
    const txt = full.set.text ? ` text=${JSON.stringify(full.set.text)}` : '';
    return `${tag}${type} at=[${round1(s.at[0])},${round1(s.at[1])}]${name}${txt}${iss}`;
  }
  return `${tag}${type} area=${s.outline.pts.length}pts${iss}`;
}

export function createAiTools(deps: AiDeps): AiTools {
  const { store, derive, host, commands, core, session, editingIds } = deps;
  const look = core.createLook(store, derive, host);
  // Tracks revs created by AI; cleared when the user commits or undoes.
  const aiRevs: number[] = [];
  let internal = false;
  store.onCommit(c => {
    if (internal) return;
    if (c.by === 'ai') aiRevs.push(c.rev);
    else aiRevs.length = 0;
  });

  const hatchOf = (mat: Id): { id: HatchId; record?: HatchRecord } => {
    const id = (store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal';
    return { id, record: id.startsWith('h-') ? store.get(id) as HatchRecord | undefined : undefined };
  };

  return {
    find(q): FindResult {
      const raw = (q ?? {}) as Record<string, unknown>;
      let target: Where;
      if (raw.where !== undefined) {
        target = raw.where as Where;
      } else {
        const { where: _, fields: __, limit: ___, ...rest } = raw;
        if (!Object.keys(rest).length) {
          return { ok: false, rev: store.rev, refused: 'bad-argument', say: 'Give "where" or direct filters such as { kind: "wall" }.' };
        }
        target = { find: rest } as Where;
      }
      if (target && typeof target === 'object' && 'find' in target) {
        const bad = validateFind((target as { find: unknown }).find);
        if (bad) return { ok: false, rev: store.rev, refused: 'bad-argument', say: bad };
      }
      const res = core.where.elements(target, look);
      if (!res.ok) return { ok: false, rev: store.rev, refused: res.why, say: res.say, candidates: res.candidates };
      const unique = [...new Set(res.value.map(r => r.el))].flatMap(id => store.element(id) ?? []);
      const limit = q.limit ?? 20;
      const items = unique.slice(0, limit).map(el => {
        const b = briefOf(el, store, host, derive, core);
        if (!q.fields?.length) return b;
        const fields = Object.fromEntries(q.fields.map(f => [f, fieldValue(el, f, store, host, derive, core)])) as unknown as Settings;
        return { ...b, fields };
      });
      return {
        ok: true, rev: store.rev, total: unique.length, items,
        ...(unique.length === 0 && { note: 'No elements matched that query.' }),
      };
    },

    async describe(q) {
      const { describeTopic } = await import('./guide');
      return describeTopic(q.topic, look, commands, core, session, deps.style?.());
    },

    async run(q): Promise<RunResult> {
      const calls: readonly CommandCall[] = q.calls ?? [];
      if (!calls.length) return { ok: false, rev: store.rev, call: 0, refused: 'bad-argument', say: 'No commands given.' };
      for (const [i, c] of calls.entries()) {
        const spec = commands.specs.get(c.cmd);
        if (spec?.ai === 'no') return { ok: false, rev: store.rev, call: i, refused: 'only-by-user', say: `Only the user can start ${c.cmd}.` };
      }
      const busy = editingIds?.() ?? [];
      if (busy.length && !q.dry && calls.every(c => commands.specs.get(c.cmd)?.scope === 'model')) {
        const p = commands.preview(calls);
        if (p.result.ok) {
          const touched = new Set([...p.result.changed.map(x => x.id), ...p.result.followed.map(x => x.id), ...p.result.removed]);
          const hit = busy.filter(id => touched.has(id));
          if (hit.length) return { ok: false, rev: store.rev, call: 0, refused: 'user-is-editing', say: `The user is editing ${hit.join(', ')} right now. Retry after they finish.` };
        }
      }
      const result = await commands.send(calls, { by: 'ai', dry: q.dry, basedOn: q.basedOn, title: q.title });
      if (!result.ok) return result;
      if (calls.some(c => c.cmd === 'edit.curveEdge')) {
        const previewDerive = q.dry ? commands.preview(calls).derive : null;
        const notes = result.changed.flatMap(ch => {
          const piece = previewDerive
            ? (() => { const at = previewDerive.of(ch.id)?.built.parts.find(p => p.name === 'ref' || p.name === 'edge.0')?.at; return at && 'turn' in at ? at : null; })()
            : (() => { const el = store.element(ch.id); return el && el.shape.base === 'path' && el.shape.pts.length >= 2 ? { a: el.shape.pts[0]!, b: el.shape.pts[1]!, turn: el.shape.turns?.[0] ?? 0 } : null; })();
          if (!piece) return [];
          const chord = Math.hypot(piece.b[0] - piece.a[0], piece.b[1] - piece.a[1]);
          const rad = core.band.radius(piece);
          const rise = -(chord / 2) * Math.tan((piece.turn * Math.PI / 180) / 4);
          return [`${ch.id}: radius=${rad === null ? 'straight' : `${round1(rad)} mm`}, rise=${round1(rise)} mm, turn=${round1(piece.turn)} deg`];
        });
        if (notes.length) return { ...result, note: [result.note, ...notes].filter(Boolean).join(' | ') };
      }
      return result;
    },

    async look(q): Promise<LookResult> {
      const storyId = q.story ? (() => {
        const r = [...store.project.records.values()].find(x => x.k === 'story' && (x.id === q.story || ('name' in x && x.name === q.story)));
        return r?.id;
      })() : session?.view.value.story || undefined;

      const els = [...store.project.records.values()].filter((r): r is ElementRecord => {
        if (!('shape' in r)) return false;
        if (storyId && r.story !== storyId) return false;
        const layer = store.get(r.layer ?? host.modules.get(r.k)?.defaultLayer ?? '');
        return !(layer && 'hidden' in layer && layer.hidden);
      });

      if (q.as === 'text') {
        const lines = [`rev=${store.rev} elements=${els.length}`];
        for (const el of els) lines.push(lineOf(el, store, host, derive, core));
        const iss = derive.issues();
        if (iss.length) lines.push(`issues=${iss.length}: ${iss.slice(0, 8).map(i => `${i.code}(${i.els.join(',')}) ${i.say}`).join(' | ')}`);
        return { rev: store.rev, text: lines.join('\n') };
      }

      const margin = q.margin ?? 500;
      let box: Box | null = null;
      if (q.around) {
        const r = core.where.elements(q.around as Where, look);
        if (r.ok && r.value.length) box = core.modelBox(look, storyId, r.value.map(x => x.el));
      }
      box ??= core.modelBox(look, storyId) ?? [0, 0, 6000, 4000];
      const padded: Box = [box[0] - margin, box[1] - margin, box[2] + margin, box[3] + margin];
      const items = new Map<Id, readonly PlanItem[]>();
      for (const el of els) {
        const d = derive.of(el.id);
        if (d) items.set(el.id, d.plans.flatMap(p => p.items));
      }
      const style = deps.style?.() ?? core.defaultStyle;
      const scale = session?.view.value.scale ?? 50;
      const data = createSvg(hatchOf).picture(items, padded, style, { scale, ids: q.ids ?? true, widthPx: 900 });
      return { rev: store.rev, mime: 'image/svg+xml', data, box: padded };
    },

    check(q): { readonly rev: number; readonly issues: readonly Issue[]; readonly checked: number } {
      const all = derive.issues();
      if (!q.els?.length) return { rev: store.rev, issues: all, checked: [...store.project.records.values()].filter(r => 'shape' in r).length };
      const r = core.where.elements(q.els, look);
      if (!r.ok) return { rev: store.rev, issues: [{ code: 'reference-lost', level: 'error', els: [], say: r.say }], checked: 0 };
      const set = new Set(r.value.map(x => x.el));
      return { rev: store.rev, issues: all.filter(i => i.els.some(id => set.has(id))), checked: set.size };
    },

    undo(q): RunResult {
      if (deps.singleShot) {
        return { ok: false, rev: store.rev, call: 0, refused: 'nothing-to-undo', say: 'Each CLI run starts fresh from the saved file, so there is nothing to undo. Use dry: true on run() to preview changes before saving.' };
      }
      if (q.rev !== store.rev) return { ok: false, rev: store.rev, call: 0, refused: 'changed-meanwhile', say: `The drawing is at rev ${store.rev}, not ${q.rev}. Read it again first.` };
      if (aiRevs.at(-1) !== store.rev) return { ok: false, rev: store.rev, call: 0, refused: aiRevs.length ? 'only-by-user' : 'nothing-to-undo', say: 'The last change was not made by AI, so AI cannot undo it.' };
      internal = true;
      let c;
      try { c = store.undo(); } finally { internal = false; }
      if (!c) return { ok: false, rev: store.rev, call: 0, refused: 'nothing-to-undo', say: 'Nothing to undo.' };
      aiRevs.pop();
      const changed = [...c.changes].filter(([, x]) => x.after && x.before).map(([id]) => ({ id, fields: [] }));
      const removed = [...c.changes].filter(([, x]) => !x.after && x.before).map(([id]) => id);
      return { ok: true, rev: store.rev, dry: false, created: [], changed, followed: [], removed, newIssues: [], solved: [], note: `Undid "${c.title}".` };
    },
  };
}
