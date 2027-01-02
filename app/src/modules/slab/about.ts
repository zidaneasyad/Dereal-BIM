import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Slab',
  summary: 'Horizontal floor slab defined by an outline and optional holes. Can follow surrounding closed walls automatically.',
  settings: {
    plane: { means: 'Which face of the build-up lies at the given level.', example: 'top', choices: { top: 'Upper finish.', 'core top': 'Top of the core.', 'core bottom': 'Underside of the core.', bottom: 'Underside.' } },
    level: { means: 'Top surface height above story level in mm (-30000 to 30000).', example: 0 },
    followWalls: {
      means: 'Automatically updates outline when surrounding walls move (placed slabs).',
      example: 'off',
      choices: { off: 'Manual outline.', 'inner face': 'Follows inner wall faces.', core: 'Follows wall core faces.', 'outer face': 'Follows outer wall faces.' },
    },
    roomEdge: {
      means: 'Which face slab.room traces when creating a slab inside a closed room.',
      example: 'inner face',
      choices: { 'inner face': 'Inner wall faces.', core: 'Wall core faces.', 'outer face': 'Outer wall faces.' },
    },
    thickness: { means: 'Slab thickness override in mm (0 = composite total thickness).', example: 0 },
    pattern: {
      means: 'Floor tile line spacing shown in plan.',
      example: 'none',
      choices: { none: 'No tile grid.', '600': '600 × 600 mm tiles.', '400': '400 × 400 mm tiles.', '300': '300 × 300 mm tiles.' },
    },
  },
  parts: {
    'edge.0': 'Outer edge 0 (edge.1, edge.2, ... follow).',
    'corner.0': 'Outer corner 0 (corner.1, ... follow).',
    middle: 'Centroid of the slab outline.',
  },
  commands: {
    'slab.room': {
      does: 'Creates a slab filling the closed room around a point and follows those walls.',
      args: { at: 'Point or room name inside the room.', type: 'Composite id or name.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Slab settings.' },
      example: { cmd: 'slab.room', args: { at: [1000, 1000] } },
    },
    'slab.attach': {
      does: 'Links existing slabs back to follow the closed room around them.',
      args: { els: 'Slab ids or Where selector.' },
      example: { cmd: 'slab.attach', args: { els: 'sl1' } },
    },
    'slab.detach': {
      does: 'Stops slabs from automatically following surrounding walls.',
      args: { els: 'Slab ids or Where selector.' },
      example: { cmd: 'slab.detach', args: { els: 'sl1' } },
    },
    'slab.draw': {
      does: 'Draws a slab from three or more corner points.',
      args: { turns: 'Arc per piece in degrees (-340 to 340; 0 is straight).', path: 'Three or more [x, y] corners in mm.', type: 'Composite id or name.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Slab settings.' },
      example: { cmd: 'slab.draw', args: { path: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]] } },
    },
    'slab.hole': {
      does: 'Cuts a polygonal hole inside a slab, or removes a hole by index.',
      args: { el: 'Slab id or label.', path: 'Three or more [x, y] corners inside the slab.', remove: '0-based hole index to remove.' },
      example: { cmd: 'slab.hole', args: { el: 'sl1', path: [[500, 500], [1500, 500], [1500, 1500], [500, 1500]] } },
    },
  },
};

export default about;
