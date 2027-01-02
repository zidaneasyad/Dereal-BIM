import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Line',
  summary: '2D drafting line or polyline. When divides is true it also closes rooms where there is no wall.',
  settings: {
    followStory: { means: 'In sections: the story whose level it goes along with when that changes; null for none.', example: null },
    followBase: { means: 'Level it was last fitted to. Kept by the app; leave it alone.', example: null },
    colour: { means: 'Own colour such as "#303030"; null is ink.', example: null },
    anchor: { means: 'On a master layout: which paper edge it keeps to. Kept by the app; leave it alone.', example: null },
    width: { means: 'Own line width in mm on paper; null follows the pen.', example: null },
    anchors: { means: 'On a master layout: the paper edge per point. Kept by the app; leave it alone.', example: null },
    pen: {
      means: 'Line weight and dash role.',
      example: 'thin',
      choices: { thin: 'Thin solid line.', medium: 'Medium edge line.', dashed: 'Dashed above line.', 'dash-dot': 'Reference dash-dot line.' },
    },
    divides: { means: 'Acts as a virtual room boundary for zones and room slabs when true.', example: false },
  },
  parts: {
    ref: 'Line segment when single-segment.',
    'edge.0': 'Edge segment 0 on multi-segment lines (edge.1, ... follow).',
  },
  commands: {
    'line.draw': {
      does: 'Draws a straight or curved 2D line or polyline.',
      args: { path: 'Two or more [x, y] points in mm.', turns: 'Optional arc turn in degrees per segment (-340 to 340).', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Line settings.' },
      example: { cmd: 'line.draw', args: { path: [[0, 0], [2000, 0]] } },
    },
  },
};

export default about;
