import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Pad foundation',
  summary: 'Concrete pad under a column, with pedestal, blinding, sand and piles when asked. It follows its column. It never says that a size is strong enough: ask an engineer.',
  settings: {
    underside: { means: 'Underside of the pad from the story in mm; negative is below the floor.', example: -1500 },
    anchor: { means: 'Where the column stands on the pad.', example: 'centre', choices: { centre: 'At the centre.', left: 'At the left.', right: 'At the right.', top: 'At the top.', bottom: 'At the bottom.', 'top-left': 'At the top left.', 'top-right': 'At the top right.', 'bottom-left': 'At the bottom left.', 'bottom-right': 'At the bottom right.' } },
    piles: { means: 'Number of piles; 0 for none.', example: 0 },
    width: { means: 'Width in mm.', example: 1000 },
    depth: { means: 'Other side in mm.', example: 1000 },
    thickness: { means: 'Thickness in mm.', example: 300 },
    rim: { means: 'Thickness at the edge in mm for a sloping top; 0 is flat.', example: 0 },
    pedestal: { means: 'A short column between pad and column.', example: true },
    pedestalWidth: { means: 'Its width in mm; 0 is as the column.', example: 0 },
    pedestalDepth: { means: 'Its other side in mm; 0 is as the column.', example: 0 },
    pileForm: { means: 'Form of the piles.', example: 'square', choices: { square: 'Square.', round: 'Round.' } },
    pileSize: { means: 'Width of a pile in mm.', example: 250 },
    pileLength: { means: 'Length of a pile in mm.', example: 6000 },
    pileEdge: { means: 'Distance from pile to the edge of the pad in mm.', example: 250 },
    material: { means: 'Material.', example: 'm-beton' },
    blinding: { means: 'Lean concrete under it in mm.', example: 50 },
    sand: { means: 'Sand under it in mm.', example: 100 },
    sticksOut: { means: 'How far these beds stick out in mm.', example: 50 },
  },
  parts: {
    centre: 'Middle of the pad.',
    'side.0': 'A side; side.1, side.2, side.3.',
  },
  commands: {
    'footing.place': { does: 'Puts a foundation under each named column that has none, or at free points.', args: { els: 'Columns (ids or Where).', at: 'Free points [x, y], instead of els.', angle: 'Rotation in degrees, for free points.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'footing.place', args: { els: 'k1', set: { width: 1200, depth: 1200 } } } },
  },
};

export default about;
