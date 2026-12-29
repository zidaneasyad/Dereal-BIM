import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Zone',
  summary: 'Room label and area calculator placed as one point inside a closed space. Teaches its room name (such as "KM" or "Dapur") to Where selectors.',
  settings: {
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
    'zone.place': {
      does: 'Places a room zone inside a closed space.',
      args: { at: 'Point [x, y] inside the room.', name: 'Room name such as "KM" or "Dapur".', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Zone settings.' },
      example: { cmd: 'zone.place', args: { at: [1500, 1500], name: 'KM' } },
    },
  },
};

export default about;
