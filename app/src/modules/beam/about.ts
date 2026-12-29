import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Beam',
  summary: 'Horizontal or sloped structural beam (rectangle or steel I section), straight or curved.',
  settings: {
    ref: { means: 'Which edge lies on the drawn line: left, centre, or right.', example: 'centre' },
    at: { means: 'Whether level measures to the top or bottom face of the beam.', example: 'top' },
    level: { means: 'Elevation above story level in mm.', example: 3500 },
    profile: { means: 'Cross-section shape: rectangle or steel I.', example: 'rectangle' },
    width: { means: 'Beam width in mm.', example: 200 },
    height: { means: 'Beam depth in mm.', example: 400 },
    web: { means: 'Web thickness for steel I profile in mm.', example: 8 },
    flange: { means: 'Flange thickness for steel I profile in mm.', example: 13 },
    material: { means: 'Building material id or name.', example: 'm-beton' },
    centreline: { means: 'Draw a dashed centreline in plan.', example: false },
    showSize: { means: 'Show beam dimensions label in plan.', example: false },
    mark: { means: 'Type mark label such as B1.', example: 'B1' },
  },
  parts: { ref: 'Beam line.', top: 'Top edge.', bottom: 'Bottom edge.', 'end.start': 'Start end.', 'end.end': 'End end.' },
  commands: {
    'beam.draw': {
      does: 'Draws a beam along a path or between two columns.',
      args: { path: 'List of [x, y] points.', between: 'Two column ids.', turns: 'Arc turn angles in degrees per segment.', heights: 'Elevation per point in mm.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings overrides.' },
      example: { cmd: 'beam.draw', args: { path: [[0, 0], [4000, 0]], set: { width: 200, height: 400 } } },
    },
    'beam.endLevel': {
      does: 'Sets the elevation of one end of a beam.',
      args: { el: 'Beam id or label.', end: 'start, end, or near/far selector.', z: 'Elevation above story in mm.' },
      example: { cmd: 'beam.endLevel', args: { el: 'bm1', end: 'end', z: 3000 } },
    },
  },
};
export default about;
