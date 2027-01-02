import type { ArgValue, CommandCall, Pt, ToolInput, ToolSpec, ToolStep } from '../../contracts';
import { circleTool } from '../../abilities/circle';
import { band } from '../../core/geo/band';

const start: ToolStep = { key: 'start', ask: 'point', prompt: 'Start of the wall' };
const end: ToolStep = { key: 'end', ask: 'point', from: 'start', fields: ['length', 'angle'], prompt: 'End of the wall' };

const draw = (k: ToolInput, path: readonly Pt[], more: { readonly [a: string]: ArgValue } = {}): CommandCall[] => {
  const { type, layer, set } = k.settings;
  return [{ cmd: 'wall.draw', args: { path, story: k.story, ...(type && { type }), ...(layer && { layer }), ...(Object.keys(set).length && { set }), ...more } }];
};
const segment: ToolSpec['calls'] = (k, cursor) => {
  const a = k.points.start, b = k.points.end ?? cursor;
  return a && b ? draw(k, [a, b]) : null;
};

export const tools: readonly ToolSpec[] = [
  { id: 'wall.chain', command: 'wall.draw', mode: 'chain', then: 'chain', steps: [start, { ...end, prompt: 'Next corner. Enter or the first point finishes' }], calls: segment },
  { id: 'wall.single', command: 'wall.draw', mode: 'single', then: 'again', steps: [start, end], calls: segment },
  {
    id: 'wall.rectangle', command: 'wall.draw', mode: 'rectangle', then: 'again',
    steps: [{ ...start, prompt: 'First corner of the room' }, { key: 'end', ask: 'point', from: 'start', fields: ['width', 'height'], prompt: 'Opposite corner' }],
    calls(k, cursor) {
      const a = k.points.start, b = k.points.end ?? cursor;
      if (!a || !b) return null;
      const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      // Clockwise, so the outside is out; the other way round when the outside is on the right.
      const path: Pt[] = [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
      return draw(k, k.settings.set.flip === true ? [path[0]!, path[3]!, path[2]!, path[1]!] : path, { close: true });
    },
  },
  {
    id: 'wall.curved', command: 'wall.draw', mode: 'curved', then: 'again',
    steps: [start, end, { key: 'through', ask: 'point', from: 'end', fields: ['radius'], prompt: 'A point on the curve, or type the radius' }],
    calls(k, cursor) {
      const a = k.points.start, b = k.points.end ?? cursor, on = k.points.end && (k.points.through ?? cursor);
      if (!a || !b) return null;
      if (!on) return draw(k, [a, b]);
      const side = band.st({ a, b, turn: 0 }, on)[1] >= 0 ? 'left' : 'right';
      const turn = k.numbers.radius ? band.turnForRadius(a, b, k.numbers.radius, side) ?? (side === 'left' ? -180 : 180) : band.turnThrough(a, b, on);
      return draw(k, [a, b], { turns: [turn] });
    },
  },
  // Clockwise like the rectangle, so the outside is out.
  circleTool('wall.draw', 'path', (k, { path, turns }) => draw(k, path, { turns }), { least: 100, clockwise: k => k.settings.set.flip !== true }),
];
