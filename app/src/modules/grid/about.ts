import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Grid',
  summary: 'Structural axis lines with name bubbles. Teaches names like "axis 3" and "axis A" to Where selectors.',
  settings: {
    secBubbles: { means: 'Where the bubble stands in sections.', example: 'top', choices: { top: 'Above.', bottom: 'Below.', both: 'Both.' } },
    showOn: { means: 'On which stories the axis is seen.', example: 'all', choices: { all: 'Every story.', own: 'Only its own.', chosen: 'Those in showStories.' } },
    showStories: { means: 'Story ids, used with showOn "chosen".', example: ['s1'] },
    name: { means: 'Label shown inside the axis bubbles (such as "1" or "A").', example: '1' },
    bubbles: { means: 'Which ends show the bubble.', example: 'both', choices: { start: 'Start end only.', end: 'End only.', both: 'Both ends.' } },
    bubble: { means: 'Bubble diameter on paper in mm (4 to 30).', example: 8 },
    across: { means: 'Comma-separated X spacings in mm for grid.set.', example: '3500, 3500' },
    up: { means: 'Comma-separated Y spacings in mm for grid.set.', example: '3500, 3500' },
  },
  parts: {
    ref: 'The axis line segment.',
  },
  commands: {
    'grid.showOn': { does: 'Chooses on which stories axes are seen.', args: { els: 'Axis ids or Where.', on: '"all", "own" or "chosen".', stories: 'List of story ids, for "chosen".' }, example: { cmd: 'grid.showOn', args: { els: 'g1', on: 'all' } } },
    'grid.draw': {
      does: 'Draws one axis using path, or a full grid set using origin with across and up spacings.',
      args: { path: 'Two [x, y] points for one axis.', origin: 'Lower-left crossing point for a grid set.', across: 'Comma-separated X spacings in mm.', up: 'Comma-separated Y spacings in mm.', name: 'Axis name for a single axis.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Grid settings.' },
      example: { cmd: 'grid.draw', args: { origin: [0, 0], across: '3000, 3000', up: '4000' } },
    },
    'grid.rename': {
      does: 'Renames an axis, optionally renumbering parallel axes after it.',
      args: { el: 'Axis id or label.', name: 'New axis name.', renumber: 'When true, renumbers subsequent parallel axes.' },
      example: { cmd: 'grid.rename', args: { el: 'g1', name: '1' } },
    },
    'grid.spacing': {
      does: 'Sets the distance from this axis to the preceding parallel axis.',
      args: { el: 'Axis id or label.', spacing: 'Distance in mm (at least 1).', one: 'Move only this axis when true.' },
      example: { cmd: 'grid.spacing', args: { el: 'g2', spacing: 4000 } },
    },
  },
};

export default about;
