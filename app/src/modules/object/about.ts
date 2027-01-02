import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Object',
  summary: 'Furniture or sanitary block placed by its centre point. Snaps its back flush against nearby wall faces automatically.',
  settings: {
    block: {
      means: 'Furniture or sanitary fixture name.',
      example: 'single-bed',
      choices: {
        'single-bed': 'Single bed (1000×2000).',
        'double-bed': 'Double bed (1600×2000).',
        wardrobe: 'Wardrobe (1200×600).',
        'sofa-2': 'Two-seat sofa (1500×850).',
        'sofa-3': 'Three-seat sofa (2100×850).',
        armchair: 'Armchair (900×850).',
        'coffee-table': 'Coffee table (1000×550).',
        'dining-table-4': '4-seat dining table (1200×1600).',
        'dining-table-6': '6-seat dining table (1800×1700).',
        'desk-chair': 'Desk with chair (1400×1150).',
        'kitchen-counter': 'Kitchen counter (1800×600).',
        sink: 'Kitchen sink (800×600).',
        stove: 'Stove (600×600).',
        fridge: 'Fridge (700×700).',
        toilet: 'WC toilet (400×700).',
        basin: 'Washbasin (550×450).',
        shower: 'Shower tray (900×900).',
      },
    },
    width: { means: 'Width override in mm (0 = block default size).', example: 0 },
    depth: { means: 'Depth override in mm (0 = block default size).', example: 0 },
    flip: { means: 'Mirrors left and right across the block front axis.', example: false },
    offset: { means: 'Elevation above story level in mm (-3000 to 30000).', example: 0 },
  },
  parts: {
    centre: 'Centre point of the block.',
    back: 'Midpoint of the back edge.',
    'corner.0': 'Corner 0 (corner.0 to corner.3).',
  },
  commands: {
    'object.place': {
      does: 'Places one or more blocks at the given points.',
      args: { turn: 'Extra rotation in degrees, added to angle.', at: 'List of [x, y] points.', angle: 'Direction in degrees the front faces.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Object settings.' },
      example: { cmd: 'object.place', args: { at: [[1000, 1000]], set: { block: 'single-bed' } } },
    },
  },
};

export default about;
