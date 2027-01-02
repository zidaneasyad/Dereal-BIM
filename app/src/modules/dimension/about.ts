import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Dimension',
  summary: 'Associative chain dimension measuring linked points or wall faces along one direction.',
  settings: {
    offset: { means: 'Distance from measured points to the dimension line in mm.', example: 1000 },
    along: {
      means: 'Measurement direction.',
      example: 'auto',
      choices: { auto: 'Picked from line placement.', horizontal: 'Along X.', vertical: 'Along Y.', aligned: 'Along first two points.' },
    },
    unit: { means: 'Display unit on the drawing.', example: 'mm', choices: { mm: 'Millimetres.', cm: 'Centimetres.', m: 'Metres.' } },
    textSize: { means: 'Text height on paper in mm (1 to 10).', example: 2.5 },
    total: { means: 'Draws an overall total line outside the chain when true.', example: false },
    totalGap: { means: 'Spacing in mm between chain and total line (1 to 5000).', example: 400 },
    on: { means: 'Internal link position list along measured parts.', example: [] },
  },
  parts: {
    line: 'The dimension line segment.',
  },
  commands: {
    'dimension.draw': {
      does: 'Draws a chain dimension through points or wall sides, placed at line.',
      args: { points: 'Points to measure.', sides: 'Points on walls whose faces or ends are measured.', line: 'Point the dimension line passes through.', along: '"auto", "horizontal", "vertical", or "aligned".', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Dimension settings.' },
      example: { cmd: 'dimension.draw', args: { points: [[0, 0], [4000, 0]], line: [2000, -800] } },
    },
    'dimension.editPoints': {
      does: 'Adds or removes a measured point, or shifts the dimension line.',
      args: { el: 'Dimension id (defaults to newest).', add: 'Point to add.', remove: '0-based point index to remove.', line: 'New point for the dimension line.', toggle: 'Adds a point or removes an existing mark there.' },
      example: { cmd: 'dimension.editPoints', args: { el: 'dm1', line: [2000, -1000] } },
    },
  },
};

export default about;
