/** What an AI can do: find, describe, run, look, check, undo. Everything it changes goes through the same commands as my hand. No element is named here: a new one is known by its folder. */
import type { AiTools, Box, CommandApi, CommandCall, DeriveApi, DrawStyle, ElementBrief, ElementRecord, HatchId, HatchRecord, Id, LookResult, MaterialRecord, ModuleAbout, ModuleHost, PlanItem, RunResult, SessionApi, Settings, Store, Where } from '../contracts';
import { modelBox } from '../core/command/list';
import { createLook } from '../core/command/run';
import { elementsOf, lengthOf } from '../core/edit/transform';
import { band } from '../core/geo/band';
import { resolve } from '../core/resolve';
import { pointingBy } from '../core/where';
import { createSvg } from '../draw/svg';
import { styles } from '../library/start';
import { byMeaning, thickOf, validateFind } from './where';

export interface AiDeps {
  readonly store: Store;
  readonly derive: DeriveApi;
  readonly host: ModuleHost;
  readonly commands: CommandApi;
  readonly session?: SessionApi;
  readonly style?: () => DrawStyle;
  /** What I am busy with in a tool right now. */
  readonly editing?: () => readonly Id[];
  /** The explanations; left out, those in the folders of the elements. */
  readonly abouts?: ReadonlyMap<string, ModuleAbout>;
}

const round = (v: number) => Math.round(v * 10) / 10;
/** Undo by hand also takes back my own steps, and settings are mine. */
const MINE = /^(edit\.(undo|redo|pickUp)|settings\.)/;

export function createAiTools({ store, derive, host, commands, session, style, editing, abouts }: AiDeps): AiTools {
  const look = createLook(store, derive, host), no = (refused: 'bad-argument' | 'only-by-user' | 'changed-meanwhile' | 'nothing-to-undo' | 'user-is-editing', say: string, call = 0) => ({ ok: false as const, rev: store.rev, call, refused, say });
  /** The steps an AI made, as long as nothing of mine came after them. */
  const steps: number[] = [];
  let own: 'run' | 'undo' | null = null;
  store.onCommit((c) => { if (own === 'run') steps.push(c.rev); else if (!own) steps.length = 0; });

  const thick = (el: ElementRecord) => { const t = thickOf(el, look); return t === null ? null : round(t); };
  const nameOfType = (el: ElementRecord) => { const id = resolve(store, host, el).type, t = id && store.get(id); return t && 'name' in t ? t.name : null; };
  /** One field of an element: of its record, its settings, or what the model knows about it. */
  function field(el: ElementRecord, key: string): unknown {
    const full = resolve(store, host, el), d = derive.of(el.id), s = el.shape, first = s.base === 'path' ? { a: s.pts[0]!, b: s.pts[1]!, turn: s.turns?.[0] ?? 0 } : null;
    switch (key) {
      case 'id': case 'label': case 'note': case 'story': case 'shape': return el[key] ?? null;
      case 'kind': return el.k;
      case 'layer': return el.layer ?? host.modules.get(el.k)?.defaultLayer ?? null;
      case 'type': return full.type ?? null;
      case 'typeName': return nameOfType(el);
      case 'set': return full.set;
      case 'length': return s.base === 'path' ? round(lengthOf(s)) : null;
      case 'radius': { const r = first && band.radius(first); return r ? round(r) : null; }
      case 'turn': return first?.turn ?? null;
      case 'box': return d?.placed.box ?? null;
      case 'issues': return d?.built.issues ?? [];
      case 'parts': return d?.built.parts.map((p) => p.name) ?? [];
      case 'faces': return d?.built.offers.faces ?? [];
      default: return full.set[key.replace(/^set\./, '')] ?? (key === 'thickness' ? thick(el) : d?.built.quantities.find((q) => q.key === key)?.value ?? null);
    }
  }
  const room = (el: ElementRecord) => derive.of(el.id)?.built.offers.room?.name;
  const placeOf = (el: ElementRecord): string => {
    const s = el.shape, p = (q: readonly [number, number]) => `[${round(q[0])},${round(q[1])}]`;
    return s.base === 'path' ? s.pts.map(p).join('->') + (s.turns?.some(Boolean) ? ` turns=${JSON.stringify(s.turns)}` : '') : s.base === 'area' ? s.outline.pts.map(p).join('->') : s.base === 'hole' ? `in=${s.host} ${s.hold ?? 'start'}+${round(s.dist ?? 0)}` : `at=${p(s.at)}`;
  };
  function briefOf(el: ElementRecord): ElementBrief {
    const s = el.shape, t = thick(el), h = resolve(store, host, el).set.height, r = room(el);
    const size = s.base === 'path' ? `${round(lengthOf(s))} long` : s.base === 'area' ? `${s.outline.pts.length} corners` : s.base === 'hole' ? `in ${s.host}` : `at ${round(s.at[0])}, ${round(s.at[1])}`;
    return { id: el.id, kind: el.k, label: el.label ?? el.id, short: [size, h && `h ${h}`, t && `${t} thick`, nameOfType(el), r && `room ${JSON.stringify(r)}`].filter(Boolean).join(', ') };
  }
  /** One line for an element; of its settings only what differs from the usual. */
  function lineOf(el: ElementRecord): string {
    const set = Object.entries(el.set ?? {}).filter(([, v]) => v !== null && (typeof v !== 'object' || Array.isArray(v))).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' '), n = derive.of(el.id)?.built.issues.length, type = resolve(store, host, el).type;
    return [el.id, el.k, JSON.stringify(el.label ?? ''), placeOf(el), type && `type=${type}`, set.length > 160 ? `${set.slice(0, 160)}...` : set, n && `issues=${n}`].filter(Boolean).join(' ');
  }

  const calls = (q: { readonly calls?: readonly CommandCall[] }) => (Array.isArray(q.calls) ? q.calls as readonly CommandCall[] : []);

  return {
    find(q) {
      const { where, fields, limit = 20, ...rest } = (q ?? {}) as { where?: Where; fields?: readonly string[]; limit?: number };
      const target = where ?? (Object.keys(rest).length ? { find: rest } as Where : null);
      if (!target) return no('bad-argument', 'Say what to find: {"where": ...}, or a filter such as {"kind": "..."}. describe() lists the kinds.');
      const bad = typeof target === 'object' && 'find' in target ? validateFind(target.find) : null;
      if (bad) return no('bad-argument', bad);
      const r = byMeaning.elements(target, look);
      if (!r.ok) return { ok: false, rev: store.rev, refused: r.why, say: r.say, candidates: r.candidates };
      const all = [...new Set(r.value.map((x) => x.el))].flatMap((id) => store.element(id) ?? []);
      const shown = all.slice(0, limit), none = (fields ?? []).filter((f) => shown.length && shown.every((el) => field(el, f) === null && !(f.replace(/^set\./, '') in resolve(store, host, el).set)));
      return {
        ok: true, rev: store.rev, total: all.length,
        items: shown.map((el) => ({ ...briefOf(el), ...(fields?.length && { fields: Object.fromEntries(fields.map((f) => [f, field(el, f)])) as Settings }) })),
        ...(!all.length && { note: 'Nothing in the drawing matches that.' }),
        ...(none.length && { note: `No such field here: ${none.join(', ')}. describe("${shown[0]!.k}") lists the settings; look shows where things are.` }),
      };
    },

    async describe(q) {
      const { describe, loadAbouts } = await import('./guide');
      return describe(q?.topic, { look, commands, abouts: abouts ?? loadAbouts(), lineOf, field, session });
    },

    async run(q): Promise<RunResult> {
      const list = calls(q ?? {});
      if (!list.length) return no('bad-argument', 'Give calls: [{"cmd": "...", "args": {...}}]. describe() lists the commands.');
      const mine = list.findIndex((c) => MINE.test(c?.cmd) || commands.specs.get(c?.cmd)?.ai === 'no');
      if (mine >= 0) return no('only-by-user', `Only the user can start ${list[mine]!.cmd}.${/undo$/.test(list[mine]!.cmd) ? ' To take back your own last step, use the tool undo.' : ''}`, mine);
      const fixed = list.map((c) => ({ cmd: c.cmd, args: c.args ?? {} })), busy = editing?.() ?? [];
      if (busy.length && !q.dry) {
        const r = pointingBy(byMeaning, () => commands.preview(fixed)).result;
        const hit = r.ok ? busy.filter((id) => r.removed.includes(id) || [...r.changed, ...r.followed].some((c) => c.id === id)) : [];
        if (hit.length) return no('user-is-editing', `The user is working on ${hit.join(', ')} right now. Do something else first, or try again in a moment.`);
      }
      // The commands read what they point at before anything else can happen, so this holds for the whole call.
      own = 'run';
      try { return pointingBy(byMeaning, () => commands.send(fixed, { by: 'ai', dry: !!q.dry, ...(q.basedOn !== undefined && { basedOn: q.basedOn }), title: q.title ?? q.say })); } finally { own = null; }
    },

    async look(q): Promise<LookResult> {
      const named = (w: unknown) => [...store.project.records.values()].find((r) => r.k === 'story' && (r.id === w || ('name' in r && r.name === w)))?.id;
      const story = named(q?.story) ?? session?.view.value.story ?? [...store.project.records.values()].find((r) => r.k === 'story')?.id;
      const els = elementsOf(store).filter((r) => {
        const layer = store.get(r.layer ?? host.modules.get(r.k)?.defaultLayer ?? '');
        return (!story || r.story === story) && !(layer && 'hidden' in layer && layer.hidden);
      });
      if (q?.as !== 'picture') {
        const bad = derive.issues();
        return { rev: store.rev, text: [`rev=${store.rev} story=${story ?? 'all'} elements=${els.length}`, ...els.map(lineOf), ...(bad.length ? [`problems=${bad.length}`, ...bad.slice(0, 8).map((i) => `  ${i.code} (${i.els.join(', ')}): ${i.say}`)] : [])].join('\n') };
      }
      const near = q.around ? byMeaning.elements(q.around, look) : null, m = q.margin ?? 500;
      const [x0, y0, x1, y1] = (near?.ok && near.value.length ? modelBox(look, story, near.value.map((r) => r.el)) : null) ?? modelBox(look, story) ?? [0, 0, 6000, 4000], box: Box = [x0 - m, y0 - m, x1 + m, y1 + m];
      const items = new Map<Id, readonly PlanItem[]>(els.flatMap((el) => { const d = derive.of(el.id); return d ? [[el.id, d.plans.flatMap((p) => p.items)] as const] : []; }));
      const hatch = (mat: Id): { id: HatchId; record?: HatchRecord } => { const id = (store.get(mat) as MaterialRecord | undefined)?.hatch ?? 'diagonal'; return { id, ...(id.startsWith('h-') && { record: store.get(id) as HatchRecord }) }; };
      return { rev: store.rev, mime: 'image/svg+xml', box, data: createSvg(hatch).picture(items, box, style?.() ?? styles[0]!, { scale: session?.view.value.scale ?? 50, ids: q.ids ?? true, widthPx: 900 }) };
    },

    check(q) {
      const all = derive.issues();
      if (!q?.els?.length) return { rev: store.rev, issues: all, checked: elementsOf(store).length };
      const r = byMeaning.elements(q.els, look);
      if (!r.ok) return { rev: store.rev, issues: [{ code: 'reference-lost', level: 'error', els: [], say: r.say }], checked: 0 };
      const ids = new Set(r.value.map((x) => x.el));
      return { rev: store.rev, issues: all.filter((i) => i.els.some((id) => ids.has(id))), checked: ids.size };
    },

    undo(q) {
      if (q?.rev !== store.rev) return no('changed-meanwhile', `The drawing is at rev ${store.rev} now. Read it again, then give that rev.`);
      if (steps.at(-1) !== store.rev) return no(steps.length ? 'only-by-user' : 'nothing-to-undo', 'The last step was not made by an AI, so only the user can take it back.');
      own = 'undo';
      let c;
      try { c = store.undo(); } finally { own = null; }
      if (!c) return no('nothing-to-undo', 'There is nothing to take back.');
      steps.pop();
      // Taking back is a step of its own, so the one before it can be next.
      if (steps.length) steps[steps.length - 1] = store.rev;
      const ids = (f: (x: { before?: unknown; after?: unknown }) => boolean) => [...c.changes].filter(([, x]) => f(x)).map(([id]) => id);
      return { ok: true, rev: store.rev, dry: false, created: ids((x) => !x.before).flatMap((id) => { const e = store.element(id); return e ? [briefOf(e)] : []; }), changed: ids((x) => !!x.before && !!x.after).map((id) => ({ id, fields: [] })), followed: [], removed: ids((x) => !x.after), newIssues: [], solved: [], note: `Took back "${c.title}".` };
    },
  };
}
