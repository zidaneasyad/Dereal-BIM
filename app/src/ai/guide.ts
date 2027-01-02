/** What describe() answers. The explanations stand in the folders of the elements; only what all share stands here. */
import type { AnyRecord, CommandAbout, CommandApi, CommandSpec, CompositeRecord, ElementRecord, ModelView, ModuleAbout, SessionApi, StoryRecord } from '../contracts';
import { byMeaning } from './where';

export function loadAbouts(): ReadonlyMap<string, ModuleAbout> {
  const found = import.meta.glob<{ readonly default?: ModuleAbout }>('/src/modules/*/about.ts', { eager: true });
  return new Map(Object.entries(found).flatMap(([path, m]) => (m.default ? [[path.split('/').at(-2)!, m.default] as const] : [])));
}

const SHARED: { readonly [cmd: string]: CommandAbout } = {
  'edit.settings': {
    does: 'Changes settings, type (composite), layer, story, label, or note of elements.',
    args: { els: 'Element ids or Where selector.', set: 'Settings object to merge.', type: 'Composite id or name.', layer: 'Layer id or name.', story: 'Story id or name.', label: 'Visible label.', note: 'Free text note.' },
    example: { cmd: 'edit.settings', args: { els: 'w5', type: 'c-merah' } },
  },
  'edit.move': {
    does: 'Moves named elements only (does NOT drag attached neighbours; use edit.stretch on :middle for that).',
    args: { els: 'Element ids or Where.', by: '[dx, dy] mm offset.', from: 'Start point.', to: 'End point.', keep: 'Copy instead of moving when true.' },
    example: { cmd: 'edit.move', args: { els: 'w1', by: [500, 0] } },
  },
  'edit.rotate': {
    does: 'Rotates elements around centre by angle in degrees (positive = counter-clockwise).',
    args: { els: 'Element ids or Where.', centre: '[x, y] pivot.', angle: 'Degrees.', keep: 'Copy when true.' },
    example: { cmd: 'edit.rotate', args: { els: 'w1', centre: [0, 0], angle: 90 } },
  },
  'edit.mirror': {
    does: 'Mirrors elements across line a–b.',
    args: { els: 'Element ids or Where.', a: 'First point on line.', b: 'Second point on line.', keep: 'Keep original when true.' },
    example: { cmd: 'edit.mirror', args: { els: 'w1', a: [0, 0], b: [0, 1000] } },
  },
  'edit.multiply': {
    does: 'Creates row, grid, or radial copies.',
    args: { els: 'Element ids or Where.', how: '{way:"row",by,count,spacing} | {way:"grid",by:[u,v],count:[n,m]} | {way:"around",centre,angle,count,spacing}.' },
    example: { cmd: 'edit.multiply', args: { els: 'w1', how: { way: 'row', by: [1000, 0], count: 2, spacing: 'each' } } },
  },
  'edit.stretch': {
    does: 'Moves one handle/part to point to. On the ":middle" of something drawn as a line, moves it sideways and takes attached neighbours along, so rooms stay closed.',
    args: { part: 'Part, such as "w3:middle" or "w5:end.end"; describe an element to see its parts.', to: 'Target point or Where such as {on:"W-004",from:"start",dist:1500}.', attached: 'Drag connected ends (default true).' },
    example: { cmd: 'edit.stretch', args: { part: 'w3:middle', to: { at: 'w3:middle', plus: [500, 0] } } },
  },
  'edit.split': {
    does: 'Splits paths or areas at a point, along a 2-point line, or at crossings.',
    args: { els: 'Element ids or Where.', at: 'Split point.', line: 'Two-point line.', crossings: 'Split at crossings when true.' },
    example: { cmd: 'edit.split', args: { els: 'w1', at: { on: 'w1', from: 'start', dist: 'middle' } } },
  },
  'edit.trim': {
    does: 'Extends or trims one end of a path to meet another element.',
    args: { part: 'End part ref like "w1:end.end".', to: 'Target element or part.', both: 'Trim both when true.' },
    example: { cmd: 'edit.trim', args: { part: 'w1:end.end', to: 'w2' } },
  },
  'edit.offset': {
    does: 'Makes a parallel copy of a path or offsets an area edge.',
    args: { part: 'Element or edge ref.', distance: 'Offset distance in mm.', side: '"left", "right", "outside", or "inside".', to: 'Point copy passes through.', count: 'Number of copies (1..200).' },
    example: { cmd: 'edit.offset', args: { part: 'w1', distance: 1000, side: 'left' } },
  },
  'edit.curveEdge': {
    does: 'Curves or straightens an edge or a line. Use rise (positive bulges left of path; negative bulges right), through, radius + side, or turn (0 = straight).',
    args: { part: 'Edge or line (e.g. "w2:edge.0" or "w2:ref").', through: 'Point the arc passes through.', radius: 'Arc radius in mm.', side: 'Bulge side.', rise: 'Bulge height in mm (+ = left of path).', turn: 'Turn angle in degrees (0 straightens).' },
    example: { cmd: 'edit.curveEdge', args: { part: 'w2:edge.0', rise: -300 } },
  },
  'edit.addCorner': { does: 'Adds a corner at point at.', args: { part: 'Edge ref.', at: 'Point [x, y].' }, example: { cmd: 'edit.addCorner', args: { part: 'w1:edge.0', at: [1000, 0] } } },
  'edit.removeCorner': { does: 'Removes a corner.', args: { part: 'Corner ref.' }, example: { cmd: 'edit.removeCorner', args: { part: 'sl1:corner.1' } } },
  'edit.roundCorner': { does: 'Rounds a corner with radius mm.', args: { part: 'Corner or end.', radius: 'Radius in mm.' }, example: { cmd: 'edit.roundCorner', args: { part: 'w1:end.end', radius: 500 } } },
  'edit.chamferCorner': { does: 'Chamfers a corner by distance mm.', args: { part: 'Corner or end.', distance: 'Distance in mm.' }, example: { cmd: 'edit.chamferCorner', args: { part: 'w1:end.end', distance: 300 } } },
  'edit.heightChange': { does: 'Sets or clears slope/step height change on top or bottom edge.', args: { part: 'e.g. "w1:top".', change: '{slope:[a,b]} | {steps:[{s,z}]} | null.' }, example: { cmd: 'edit.heightChange', args: { part: 'w1:top', change: { slope: [3500, 2800] } } } },
  'edit.apply': { does: 'Copies settings/type/layer from another element or favorite.', args: { els: 'Targets.', from: 'Source element id or favorite name.', settings: 'Settings object.' }, example: { cmd: 'edit.apply', args: { els: 'w2', from: 'w1' } } },
  'edit.delete': { does: 'Deletes named elements.', args: { els: 'Element ids or Where selector.' }, example: { cmd: 'edit.delete', args: { els: 'w1' } } },
  'group.make': { does: 'Groups two or more elements.', args: { els: 'Elements to group.' }, example: { cmd: 'group.make', args: { els: ['w1', 'w2'] } } },
  'group.release': { does: 'Ungroups elements.', args: { els: 'Grouped elements.' }, example: { cmd: 'group.release', args: { els: 'w1' } } },
  'layer.set': { does: 'Adds, renames, hides, or locks a layer.', args: { layer: 'Layer id or name.', hidden: 'Boolean.', locked: 'Boolean.', name: 'New name.', add: 'Create new layer when true.' }, example: { cmd: 'layer.set', args: { layer: 'l-teks', hidden: false } } },
  'layer.combination': { does: 'Applies, saves, renames, or deletes a layer combination.', args: { do: '"apply", "save", "rename", or "delete".', name: 'Combination name/id.', to: 'New name for rename.' }, example: { cmd: 'layer.combination', args: { do: 'apply', name: 'Architectural plan' } } },
  'library.material': { does: 'Adds, edits, or deletes a material.', args: { do: '"add", "edit", or "delete".', item: 'Material id or name.', values: '{name,priority,hatch,colour}.', replaceBy: 'Replacement for delete.' }, example: { cmd: 'library.material', args: { do: 'edit', item: 'm-plester', values: { colour: '#eeeae2' } } } },
  'library.composite': {
    does: 'Adds, edits, or deletes a composite. Editing skins updates every element using that composite everywhere in one undo step.',
    args: { do: '"add", "edit", or "delete".', item: 'Composite id or name.', values: '{name?,for?,skins:[{mat,t,role}]}.', replaceBy: 'Replacement for delete.' },
    example: { cmd: 'library.composite', args: { do: 'edit', item: 'c-ringan-100', values: { skins: [{ mat: 'm-plester', t: 20, role: 'finish' }, { mat: 'm-ringan', t: 100, role: 'core' }, { mat: 'm-plester', t: 20, role: 'finish' }] } } },
  },
  'library.favorite': { does: 'Saves, renames, or deletes a favorite.', args: { do: '"save", "rename", or "delete".', name: 'Favorite name.', from: 'Source element.', to: 'New name.' }, example: { cmd: 'library.favorite', args: { do: 'save', name: 'Exterior wall', from: 'w1' } } },
  'edit.cutPiece': { does: 'Cuts out the piece between the two crossings around a point.', args: { el: 'Something drawn as a line.', at: 'Point on the piece to take away.' }, example: { cmd: 'edit.cutPiece', args: { el: 'w1', at: [1000, 0] } } },
  'edit.round': { does: 'Sets the radius of something round, or how far round it goes.', args: { els: 'Element ids or Where.', radius: 'mm.', arc: 'Degrees; 360 is a full circle.', attached: 'Drag connected ends (default true).' }, example: { cmd: 'edit.round', args: { els: 'w1', radius: 3000 } } },
  'edit.moveToStory': { does: 'Moves elements to another story.', args: { els: 'Element ids or Where.', story: 'Story id or name.' }, example: { cmd: 'edit.moveToStory', args: { els: 'w1', story: 'Floor 2' } } },
  'edit.copyToStories': { does: 'Copies elements to other stories at the same place.', args: { els: 'Element ids or Where.', stories: 'List of story ids.' }, example: { cmd: 'edit.copyToStories', args: { els: 'w1', stories: ['s2'] } } },
  'edit.unlink': { does: 'Lets elements go from what they follow.', args: { els: 'Element ids or Where.', link: 'Only this link; left out, all.' }, example: { cmd: 'edit.unlink', args: { els: 'w1' } } },
  'edit.pointHeight': { does: 'Gives one corner or end its own height.', args: { part: 'Corner or end.', z: 'Height above its story in mm.' }, example: { cmd: 'edit.pointHeight', args: { part: 'w1:end.end', z: 3000 } } },
  'story.edit': { does: 'Adds, changes or deletes a story.', args: { do: '"addAbove", "addBelow", "edit", "rename" or "delete".', story: 'The story meant, or the one next to it.', name: 'Name, such as "Floor 2".', height: 'Floor to floor in mm.', level: 'Level in mm.', cut: 'Cut height of its plan in mm.' }, example: { cmd: 'story.edit', args: { do: 'addAbove', story: 'Floor 1', name: 'Floor 2', height: 3500 } } },
};

export interface GuideDeps {
  readonly look: ModelView;
  readonly commands: CommandApi;
  readonly abouts: ReadonlyMap<string, ModuleAbout>;
  readonly lineOf: (el: ElementRecord) => string;
  readonly field: (el: ElementRecord, key: string) => unknown;
  readonly session?: SessionApi | undefined;
}

const WHERE = `Pointing at things. Everywhere a command asks for an element, a place, a side or an end:
  "w1", "w1:end.start"          id, with a part if needed (describe("w1") lists its parts)
  "WL-001"                      label, as the user sees it
  "Kitchen", "axis 3"           a name the user gave, such as a room or an axis
  [x, y]                        place in mm
  {"on": "WL-004", "from": "start", "dist": 1500}   along something, from one end; dist can be "middle"
  {"between": ["Kitchen", "Bath"], "kind": "..."}   what separates two rooms
  {"near": "Kitchen", "kind": "..."}                what borders a room, or is closest to a place
  {"cross": ["axis 3", "axis A"]}                   where two lines cross
  {"at": "w1:middle", "plus": [500, 0]}             a place, moved
  {"find": {"kind", "type", "layer", "story", "label", "thickness", "set", "inside", "hasIssue"}}   everything that matches
     numbers: a value or {"lt", "gt", "min", "max"}; set: {"height": {"lt": 2000}}
Sides: "left", "right", "outside", "inside", {"toward": where}, {"away": where}. Ends: "start", "end", {"near": where}, {"far": where}.
When more than one thing matches and one is needed, nothing happens and you get the candidates. Ask the user, don't guess.`;

const commandText = (spec: CommandSpec, doc: CommandAbout | undefined) => [
  `${spec.name}: ${doc?.does ?? 'not explained yet; try it with dry.'}`,
  ...spec.args.map((a) => `  ${a.name}${a.optional ? '?' : ''} (${a.type}${a.choices ? `: ${a.choices.join(' | ')}` : ''}) ${doc?.args[a.name] ?? ''}`.trimEnd()),
  ...(doc ? [`  Example: ${JSON.stringify(doc.example)}`] : []),
].join('\n');

export function describe(topic: string | undefined, { look, commands, abouts, lineOf, field, session }: GuideDeps): string {
  const q = topic?.trim() ?? '', records = [...look.store.project.records.values()], open = [...commands.specs.values()].filter((c) => c.ai === 'yes' && (c.scope === 'model' || c.scope === 'session'));
  const docOf = (name: string) => SHARED[name] ?? [...abouts.values()].find((a) => a.commands[name])?.commands[name];
  const list = (k: AnyRecord['k'], more: (r: AnyRecord) => string = () => '') => records.filter((r) => r.k === k).map((r) => `  ${r.id} "${'name' in r ? r.name : ''}"${more(r)}`);

  if (!q) {
    const own = (kind: string) => open.filter((c) => look.modules.get(kind)!.commands.some((x) => x.name === c.name)).map((c) => c.name).join(', ');
    const rest = new Map<string, string[]>();
    for (const c of open) if (![...look.modules.values()].some((m) => m.commands.some((x) => x.name === c.name))) { const [family, name] = c.name.split('.') as [string, string]; rest.set(family, [...rest.get(family) ?? [], name]); }
    return [
      'mm and degrees. x right, y up, angles counter-clockwise. Levels count from the story.',
      `Project at rev ${look.store.rev}. Stories: ${records.filter((r): r is StoryRecord => r.k === 'story').map((r) => `${r.id} "${r.name}" level ${r.level}`).join(', ')}.`,
      'Ask describe for one of these before you use it: an element kind, a command, "where" (pointing at things), "library" (materials, composites, layers), or the id or label of something drawn.',
      '', 'Elements (kind: name; commands)',
      ...[...look.modules.keys()].map((k) => `  ${k}: ${abouts.get(k)?.title ?? look.modules.get(k)!.name}; ${own(k)}`),
      '', 'For all elements',
      ...[...rest].map(([family, names]) => `  ${family}. ${names.join(', ')}`),
      '', 'edit.settings changes any setting of any element. To change a build-up everywhere, edit its composite (library.composite).',
      'edit.move moves only what you name. edit.stretch on a ":middle" takes the neighbours along.',
    ].join('\n');
  }
  if (/^where$/i.test(q)) return WHERE;
  if (/^(library|materials?|composites?|layers?|stories|story)$/i.test(q)) {
    const skins = (r: AnyRecord) => { const c = r as CompositeRecord; return ` ${c.skins.reduce((n, s) => n + s.t, 0)} mm, for ${c.for.join(', ')}: ${c.skins.map((s) => `${s.mat} ${s.t}${s.role === 'core' ? ' (core)' : ''}`).join(' | ')}`; };
    return ['Stories', ...list('story'), 'Layers', ...list('layer', (r) => `${'hidden' in r && r.hidden ? ' hidden' : ''}${'locked' in r && r.locked ? ' locked' : ''}`), 'Layer combinations', ...list('combo'), 'Composites (outside to inside)', ...list('composite', skins), 'Materials', ...list('material'), '', commandText(commands.specs.get('library.composite')!, docOf('library.composite'))].join('\n');
  }
  if (/^settings$/i.test(q)) return session ? ['These are the user\'s own. You can read them, only the user changes them.', ...session.settings.defs.map((d) => `  ${d.key} = ${JSON.stringify(session.settings.get(d.key))}`)].join('\n') : 'These belong to the window of the user.';

  const mod = look.modules.get(q.toLowerCase()) ?? [...look.modules.values()].find((m) => m.name?.toLowerCase() === q.toLowerCase() || abouts.get(m.kind)?.title.toLowerCase() === q.toLowerCase());
  if (mod) {
    const a = abouts.get(mod.kind);
    return [
      `${a?.title ?? mod.name} (${mod.kind}): ${a?.summary ?? ''}`, '', 'Settings',
      ...mod.settings.filter((s) => !/leave it alone/.test(a?.settings[s.key]?.means ?? '')).map((s) => {
        const e = a?.settings[s.key], range = s.min !== undefined || s.max !== undefined ? ` ${s.min ?? ''}..${s.max ?? ''}` : '';
        return `  ${s.key} = ${JSON.stringify(s.initial)}${s.per ? ` per ${s.per}` : ''}${range}: ${e?.means ?? ''}${s.choices ? ` ${s.choices.map((c) => (e?.choices?.[c] ? `"${c}" ${e.choices[c]}` : `"${c}"`)).join(' ')}` : ''}`;
      }),
      '', 'Parts', ...Object.entries(a?.parts ?? {}).map(([k, v]) => `  ${k}: ${v}`),
      '', 'Commands', ...mod.commands.filter((c) => c.ai === 'yes').map((c) => commandText(c, a?.commands[c.name])),
    ].join('\n');
  }

  const named = open.filter((c) => c.name.toLowerCase() === q.toLowerCase()), found = named.length ? named : open.filter((c) => c.name.toLowerCase().endsWith(`.${q.toLowerCase()}`) || c.name.startsWith(`${q}.`));
  if (found.length) return found.map((c) => commandText(c, docOf(c.name))).join('\n');

  const r = byMeaning.element(q, look), el = r.ok ? look.store.element(r.value.el) : undefined;
  if (el) return [lineOf(el), ...['length', 'thickness', 'radius'].flatMap((k) => { const v = field(el, k); return v === null ? [] : [`${k}=${v}`]; }), `settings=${JSON.stringify(field(el, 'set'))}`, `parts=${(field(el, 'parts') as string[]).slice(0, 40).join(', ')}`, `quantities=${JSON.stringify(look.derive.of(el.id)?.built.quantities ?? [])}`, `problems=${JSON.stringify(field(el, 'issues'))}`].join('\n');
  return !r.ok && r.why === 'ambiguous' ? r.say : `I don't know "${q}". Ask without a topic for the list of elements and commands.`;
}
