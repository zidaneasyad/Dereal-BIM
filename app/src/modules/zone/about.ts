import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Zone',
  summary: 'Room label and area calculator placed as one point inside a closed space. Teaches its room name (such as "KM" or "Dapur") to Where selectors.',
  settings: {
    material: { means: 'Floor finish as a material id; null for none.', example: null },
    showName: { means: 'Room name in the label on the plan.', example: true },
    showNumber: { means: 'Room number in the label on the plan.', example: true },
    showFloor: { means: 'Floor level in the label on the plan.', example: true },
    showCeiling: { means: 'Ceiling level in the label on the plan.', example: true },
    showClear: { means: 'Clear height in the label on the plan.', example: true },
    showArea: { means: 'Area in the label on the plan.', example: true },
    showPerimeter: { means: 'Perimeter in the label on the plan.', example: true },
    showFinish: { means: 'Floor finish in the label on the plan.', example: true },
    ceilingFmt: { means: 'How the ceiling level is written.', example: 'plafon', choices: { plafon: '"Plafon +3.00".', ch: '"CH 3000".' } },
    floorLevel: { means: 'Own floor level in mm; null is measured from the model.', example: null },
    ceilingLevel: { means: 'Own ceiling level in mm; null is measured from the model.', example: null },
    secName: { means: 'Room name in the label in sections.', example: true },
    secFloor: { means: 'Floor level in the label in sections.', example: true },
    secCeiling: { means: 'Ceiling level in the label in sections.', example: true },
    secClear: { means: 'Clear height in the label in sections.', example: true },
    name: { means: 'Room name used in the label and Where selectors.', example: 'Ruang tamu' },
    number: { means: 'Room number string (auto-numbered when placed).', example: '1' },
    finish: { means: 'Optional floor finish note shown under area.', example: 'Granit 600' },
    height: { means: 'Room height above story level in mm (1 to 30000).', example: 3000 },
    fill: { means: 'Draws a light tint across the room area when true.', example: false },
    textSize: { means: 'Label text height on paper in mm (1 to 10).', example: 2.5 },
  },
  parts: {
    'label.0': 'Edge segments of the label bounding box (label.0 to label.3).',
  },
  commands: {
    'zone.resetLabel': { does: 'Puts the label back to its usual place.', args: { els: 'Room ids or Where.' }, example: { cmd: 'zone.resetLabel', args: { els: 'z1' } } },
    'zone.place': {
      does: 'Places a room zone inside a closed space.',
      args: { at: 'Point [x, y] inside the room.', name: 'Room name such as "KM" or "Dapur".', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Zone settings.' },
      example: { cmd: 'zone.place', args: { at: [1500, 1500], name: 'KM' } },
    },
  },
};

export default about;
