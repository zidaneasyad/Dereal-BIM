import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Column',
  summary: 'Rectangular or round structural column. Drawn solid in plan and offers section, axis, footprint, faces, and volume.',
  settings: {
    baseOffset: { means: 'Foot above its story in mm.', example: 0 },
    linkTop: { means: 'True: the top follows the next story, so height is not used.', example: false },
    topOffset: { means: 'With linkTop: top above (+) or below (-) the next story, in mm.', example: 0 },
    ends: { means: 'How a leaning column is cut at [foot, head].', example: ['level', 'level'], choices: { level: 'Horizontal.', square: 'Square to the column.', along: 'Along the face it stands on or ends under.' } },
    anchor: {
      means: 'Which point of the column sits on its saved coordinate.',
      example: 'centre',
      choices: { centre: 'Middle.', left: 'Left middle.', right: 'Right middle.', top: 'Top middle.', bottom: 'Bottom middle.', 'top-left': 'Top-left corner.', 'top-right': 'Top-right corner.', 'bottom-left': 'Bottom-left corner.', 'bottom-right': 'Bottom-right corner.' },
    },
    profile: { means: 'Cross-section shape.', example: 'rectangular', choices: { rectangular: 'Width × depth rectangle.', round: 'Circle of diameter width.' } },
    width: { means: 'Width (or diameter for round) in mm (50 to 5000).', example: 300 },
    depth: { means: 'Depth of rectangular column in mm (50 to 5000).', example: 300 },
    height: { means: 'Column height in mm (1 to 30000).', example: 3500 },
    material: { means: 'Core material id.', example: 'm-beton' },
    plaster: { means: 'Plaster thickness around the core in mm (0 to 100).', example: 0 },
  },
  parts: {
    centre: 'Centre point of the column.',
    'face.0': 'Outer face segment 0 (and face.1, face.2, face.3 for rectangular).',
  },
  commands: {
    'column.upright': { does: 'Makes leaning columns upright again; the foot stays.', args: { els: 'Column ids or Where.' }, example: { cmd: 'column.upright', args: { els: 'k1' } } },
    'column.lean': { does: 'Leans columns; the foot stays.', args: { els: 'Column ids or Where.', angle: 'Degrees from upright, 75 at most.', toward: 'Direction in plan in degrees: 0 is right (x), 90 is up (y).' }, example: { cmd: 'column.lean', args: { els: 'k1', angle: 15, toward: 0 } } },
    'column.place': {
      does: 'Places columns at explicit points or at the crossings of grid axes.',
      args: { head: 'Where its top stands in plan, for a leaning column. Left out: upright.', turn: 'Extra rotation in degrees, added to angle.', at: 'List of [x, y] points.', axes: 'Elements whose axis crossings receive columns.', angle: 'Rotation angle in degrees.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Column settings.' },
      example: { cmd: 'column.place', args: { at: [[0, 0]], set: { width: 300, depth: 300 } } },
    },
    'column.anchor': {
      does: 'Changes the anchor point while keeping the physical column in place.',
      args: { els: 'Column ids or Where selector.', anchor: 'Anchor name such as "centre" or "top-left".' },
      example: { cmd: 'column.anchor', args: { els: 'k1', anchor: 'top-left' } },
    },
  },
};

export default about;
