import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Fill',
  summary: '2D hatched or solid polygonal area used for drafting details and paving.',
  settings: {
    colour: { means: 'Own colour such as "#d0d0d0"; null follows the hatch.', example: null },
    anchor: { means: 'On a master layout: which paper edge it keeps to. Kept by the app; leave it alone.', example: null },
    pattern: {
      means: 'Hatch pattern or solid fill.',
      example: 'diagonal',
      choices: { solid: 'Solid material colour.', diagonal: 'Diagonal lines.', cross: 'Cross hatch.', concrete: 'Concrete hatch.', brick: 'Brick hatch.', dots: 'Dot stipple.' },
    },
    material: { means: 'Material id controlling fill colour.', example: 'm-beton' },
    outline: { means: 'Draws perimeter border line when true.', example: true },
  },
  parts: {
    'edge.0': 'Outer edge 0 (edge.1, ... follow).',
    'corner.0': 'Outer corner 0 (corner.1, ... follow).',
    middle: 'Centroid of the fill.',
  },
  commands: {
    'fill.draw': {
      does: 'Draws a polygonal fill from three or more points (or appends one corner with two points).',
      args: { turns: 'Arc per piece in degrees (-340 to 340; 0 is straight).', path: 'Three or more [x, y] corners in mm.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Fill settings.' },
      example: { cmd: 'fill.draw', args: { path: [[0, 0], [2000, 0], [2000, 2000], [0, 2000]] } },
    },
  },
};

export default about;
