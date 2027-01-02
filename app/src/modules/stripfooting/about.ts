import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Strip foundation',
  summary: 'Foundation along walls: river stone with sloping sides or a concrete strip, with its beds and the tie beam (sloof) on top. One strip carries a whole run of walls and follows them. It never says that a size is strong enough.',
  settings: {
    top: { means: 'Top of the strip, where the tie beam ends, from the story in mm.', example: 0 },
    refLine: { means: 'Side of its line, for a strip without walls.', example: 'centre', choices: { outside: 'Outer side.', centre: 'Middle.', inside: 'Inner side.' } },
    aside: { means: 'Shifts it sideways in mm.', example: 0 },
    sort: { means: 'Kind of foundation.', example: 'river stone', choices: { 'river stone': 'Stone with sloping sides.', concrete: 'Concrete strip.' } },
    width: { means: 'Width at the foot in mm.', example: 700 },
    topWidth: { means: 'River stone: width at its top in mm.', example: 300 },
    height: { means: 'Height of stone or concrete in mm.', example: 700 },
    plate: { means: 'Concrete: thickness of the strip in mm.', example: 250 },
    sloofHeight: { means: 'Height of the tie beam in mm; 0 for none.', example: 200 },
    sloofWidth: { means: 'Width of the tie beam in mm.', example: 150 },
    material: { means: 'Material of the stone.', example: 'm-batukali' },
    cast: { means: 'Material of what is cast.', example: 'm-beton' },
    bedding: { means: 'Loose stone or lean concrete under it in mm.', example: 150 },
    sand: { means: 'Sand under it in mm.', example: 50 },
    sticksOut: { means: 'How far these beds stick out in mm.', example: 50 },
  },
  parts: {
    'edge.0': 'A stretch of it; edge.1 and so on.',
    'rim.0': 'A piece of its outline; rim.1 and so on.',
  },
  commands: {
    'stripfooting.draw': { does: 'Puts a strip under walls that have none, or along a free path.', args: { els: 'Walls (ids or Where).', run: 'True: also under all walls that join on.', path: 'Free line of points, instead of els.', turns: 'Arc per piece in degrees (-340 to 340; 0 is straight).', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'stripfooting.draw', args: { els: 'w1', run: true } } },
  },
};

export default about;
