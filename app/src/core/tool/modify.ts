import type { ArgValue, CommandCall, Json, PartRef, Pt, ToolInput, ToolSpec, ToolStep } from '../../contracts';
import { textOf } from '../where';

const call = (cmd: string, args: { readonly [k: string]: ArgValue }): CommandCall[] => [{ cmd, args }];
const point = (key: string, prompt: string, from?: string, ...fields: NonNullable<ToolStep['fields']>): ToolStep => ({ key, ask: 'point', prompt, ...(from && { from }), ...(fields.length && { fields }) });
const number = (key: string, field: NonNullable<ToolStep['fields']>[number], prompt: string): ToolStep => ({ key, ask: 'number', fields: [field], prompt });
const part = (what: 'end' | 'edge', prompt: string, base: NonNullable<NonNullable<ToolStep['only']>['base']> = ['path', 'area']): ToolStep => ({ key: 'part', ask: 'part', only: { part: what, base }, prompt });

const vec = (a?: Pt | null, b?: Pt | null): Pt | null => a && b ? [b[0] - a[0], b[1] - a[1]] : null;
/** Turn from the start direction to the end direction, as seen from the centre. */
function turn(k: ToolInput, cursor: Pt | null): number | null {
  const u = vec(k.points.centre, k.points.start), v = vec(k.points.centre, k.points.end ?? cursor);
  return u && v ? Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180 / Math.PI : null;
}
const keep = (k: ToolInput) => ({ keep: k.settings.set.keep === true });
const ref = (p: PartRef | undefined) => p && textOf(p);

/** A shape over the selected areas. The last question ends the tool, so a polygon gets one more for every corner. */
function areaTools(command: string, prompt: string): ToolSpec[] {
  const edit = (k: ToolInput, path: readonly Pt[]) => path.length > 2 ? call(command, { els: k.selection, path }) : null;
  const corner = (i: number) => point(`p${i}`, i > 1 ? 'Next corner. Enter or a second click ends' : i ? 'Second corner' : prompt, i ? `p${i - 1}` : undefined, ...(i ? ['length', 'angle'] as const : []));
  const steps = [corner(0), corner(1), corner(2)];
  // rest: where the pointer was when a corner was set. As long as it hasn't moved there is no next one.
  let n = 0, rest: Pt | null = null;
  return [
    finish(command, [point('start', prompt), point('end', 'Opposite corner', 'start', 'width', 'height')], (k, c) => {
      const a = k.points.start, b = k.points.end ?? c;
      return a && b ? edit(k, [a, [b[0], a[1]], b, [a[0], b[1]]]) : null;
    }, 'rectangle'),
    finish(command, steps, (k, c) => {
      const pts = steps.map(s => k.points[s.key]).filter(p => p !== undefined), last = c ?? pts.pop();
      if (!last) return null;
      if (pts.length !== n) { rest = pts.length > n ? last : null; n = pts.length; }
      const ends = n > 2 && [rest, pts[0], pts.at(-1)].some(p => p && Math.hypot(...vec(p, last)!) < 1);
      if (c) steps.splice(n + 1, steps.length, ...(ends ? [] : [corner(n + 1)]));
      return edit(k, ends ? pts : [...pts, last]);
    }, 'polygon'),
  ];
}

const finish = (command: string, steps: readonly ToolStep[], calls: ToolSpec['calls'], mode?: string): ToolSpec =>
  ({ id: mode ? `${command}.${mode.replace(/ /g, '-')}` : command, command, steps, then: 'finish', calls, ...(mode && { mode }) });

/** Tools that change what is there. They work on base shapes, so every new element gets them by itself. */
export const modifyTools: readonly ToolSpec[] = [
  finish('edit.move', [point('from', 'Move from where?'), point('to', 'To where? Click, or type the distance', 'from', 'length', 'angle')], (k, c) => {
    const by = vec(k.points.from, k.points.to ?? c);
    return by && call('edit.move', { els: k.selection, by, ...keep(k) });
  }),
  finish('edit.rotate', [point('centre', 'Turn around which point?'), point('start', 'Click the direction to turn from', 'centre'), point('end', 'Click the new direction, or type the angle', 'centre', 'angle')], (k, c) => {
    const angle = turn(k, c);
    return k.points.centre && angle !== null ? call('edit.rotate', { els: k.selection, centre: k.points.centre, angle, ...keep(k) }) : null;
  }),
  finish('edit.mirror', [point('a', 'First point of the mirror line'), point('b', 'Second point of the mirror line', 'a', 'length', 'angle')], (k, c) => {
    const b = k.points.b ?? c;
    return k.points.a && b ? call('edit.mirror', { els: k.selection, a: k.points.a, b, ...keep(k) }) : null;
  }),
  finish('edit.multiply', [point('from', 'Copies start from where?'), point('to', 'Click the place of the next copy, or type the spacing', 'from', 'length', 'angle'), number('count', 'count', 'How many in total, the original included?')], (k, c) => {
    const by = vec(k.points.from, k.points.to ?? c);
    return by && call('edit.multiply', { els: k.selection, how: { way: 'row', by, count: k.numbers.count ?? 2, spacing: 'each' } });
  }, 'row'),
  finish('edit.multiply', [point('from', 'Copies start from where?'), point('to', 'Spacing in the first direction', 'from', 'length', 'angle'), number('count', 'count', 'How many in the first direction?'),
    point('to2', 'Spacing in the second direction', 'from', 'length', 'angle'), number('count2', 'count', 'How many in the second direction?')], (k, c) => {
    const u = vec(k.points.from, k.points.to ?? c), v = k.numbers.count === undefined ? null : vec(k.points.from, k.points.to2 ?? c);
    return u && call('edit.multiply', { els: k.selection, how: { way: 'grid', by: [u, v ?? [0, 0]] as unknown as Json, count: [k.numbers.count ?? 2, v ? k.numbers.count2 ?? 2 : 1] } });
  }, 'grid'),
  finish('edit.multiply', [point('centre', 'Copies turn around which point?'), point('start', 'Click the direction of the original', 'centre'), point('end', 'Click the direction of the next copy, or type the angle', 'centre', 'angle'), number('count', 'count', 'How many in total, the original included?')], (k, c) => {
    const angle = turn(k, c);
    return k.points.centre && angle ? call('edit.multiply', { els: k.selection, how: { way: 'around', centre: k.points.centre as unknown as Json, angle, count: k.numbers.count ?? 2, spacing: 'each' } }) : null;
  }, 'around'),

  finish('edit.stretch', [{ key: 'part', ask: 'part', only: { base: ['path', 'area', 'hole'] }, prompt: 'Which end, corner or edge?' }, point('to', 'New place: click, or type the distance', 'part', 'distance', 'angle')], (k, c) => {
    const to = k.points.to ?? c, p = ref(k.parts.part);
    return p && to ? call('edit.stretch', { part: p, to }) : null;
  }),
  finish('edit.split', [{ key: 'el', ask: 'element', optional: true, only: { base: ['path'] }, prompt: 'What do you want to split?' }, point('at', 'Click where to cut')], (k, c) => {
    const at = k.points.at ?? c, el = k.parts.el;
    return at && (el || k.selection.length) ? call('edit.split', { els: el ? [el.el] : k.selection, at }) : null;
  }, 'at a point'),
  finish('edit.split', [{ key: 'el', ask: 'element', optional: true, only: { base: ['path', 'area'] }, prompt: 'What do you want to split?' }, point('a', 'First point of the cut line'), point('b', 'Second point of the cut line', 'a', 'length', 'angle')], (k, c) => {
    const b = k.points.b ?? c, el = k.parts.el;
    return k.points.a && b ? call('edit.split', { els: el ? [el.el] : k.selection, line: [k.points.a, b] }) : null;
  }, 'along a line'),
  finish('edit.split', [], k => call('edit.split', { els: k.selection, crossings: true }), 'at every crossing'),
  ...([['one end', false], ['clean corner', true]] as const).map(([mode, both]) =>
    finish('edit.trim', [part('end', 'Which end gets shorter or longer?', ['path']), { key: 'to', ask: 'element', only: { base: ['path', 'area'] }, prompt: both ? 'Meet which one? Both get the corner' : 'Up to which one?' }], k => {
      const p = ref(k.parts.part), to = ref(k.parts.to);
      return p && to ? call('edit.trim', { part: p, to, ...(both && { both }) }) : null;
    }, mode)),
  // The copy becomes the next original, so Enter repeats the same distance.
  { id: 'edit.offset', command: 'edit.offset', then: 'again', steps: [part('edge', 'Offset which side?'), point('to', 'Click the side and distance, or type it', 'part', 'distance')], calls(k, c) {
    const p = ref(k.parts.part), to = k.points.to ?? c;
    return p && to ? call('edit.offset', { part: p, to }) : null;
  } },

  ...areaTools('edit.addArea', 'First corner of the part to add'),
  ...areaTools('edit.cutArea', 'First corner of the part to cut out'),
  finish('edit.addCorner', [part('edge', 'Where does the corner go?'), point('at', 'Click the place of the new corner')], (k, c) => {
    const p = ref(k.parts.part), at = k.points.at ?? c;
    return p && at ? call('edit.addCorner', { part: p, at }) : null;
  }),
  finish('edit.roundCorner', [part('end', 'Which corner?'), number('radius', 'radius', 'Type the radius')], k => {
    const p = ref(k.parts.part);
    return p ? call('edit.roundCorner', { part: p, radius: k.numbers.radius ?? 500 }) : null;
  }),
  finish('edit.chamferCorner', [part('end', 'Which corner?'), number('distance', 'distance', 'Type the distance from the corner')], k => {
    const p = ref(k.parts.part);
    return p ? call('edit.chamferCorner', { part: p, distance: k.numbers.distance ?? 500 }) : null;
  }),
  finish('edit.removeCorner', [part('end', 'Which corner?')], k => {
    const p = ref(k.parts.part);
    return p ? call('edit.removeCorner', { part: p }) : null;
  }),
  finish('edit.curveEdge', [part('edge', 'Which side becomes curved?'), point('through', 'Click a point on the curve, or type the radius', 'part', 'radius')], (k, c) => {
    const p = ref(k.parts.part), through = k.points.through ?? c, radius = k.numbers.radius;
    return p && through ? call('edit.curveEdge', radius ? { part: p, radius, side: { toward: through } } : { part: p, through }) : null;
  }, 'curve'),
  finish('edit.curveEdge', [part('edge', 'Which side becomes straight?')], k => {
    const p = ref(k.parts.part);
    return p ? call('edit.curveEdge', { part: p, turn: 0 }) : null;
  }, 'straighten'),
  finish('edit.heightChange', [part('edge', 'The top of which side?', ['path']), number('start', 'height', 'Height at the start'), number('end', 'height', 'Height at the end')], k => {
    const p = k.parts.part, { start, end } = k.numbers;
    return p && start !== undefined ? call('edit.heightChange', { part: heightPart(p), change: { slope: [start, end ?? start] } }) : null;
  }, 'slope'),
  finish('edit.heightChange', [part('edge', 'The top of which side?', ['path']), number('start', 'height', 'Height before the step'), point('at', 'Click where the step is'), number('end', 'height', 'Height after the step')], k => {
    const p = k.parts.part, { start, end } = k.numbers, s = k.numbers['at.along'];
    return p && start !== undefined && s !== undefined ? call('edit.heightChange', { part: heightPart(p), change: { steps: [{ s: 0, z: start }, { s, z: end ?? start }] } }) : null;
  }, 'step'),
  finish('edit.heightChange', [part('edge', 'Which side becomes level again?', ['path'])], k => {
    const p = k.parts.part;
    return p ? call('edit.heightChange', { part: heightPart(p), change: null }) : null;
  }, 'level'),
];

/** On a line the whole top or bottom changes; on an outline one edge. */
function heightPart(p: PartRef): string {
  return textOf(/^(bottom|edge\.\d+|hole\.\d+\.edge\.\d+)$/.test(p.part ?? '') ? p : { el: p.el, part: 'top' });
}
