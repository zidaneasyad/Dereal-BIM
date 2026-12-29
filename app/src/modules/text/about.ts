import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Text',
  summary: 'Multi-line drawing annotation placed at a point. Sized in paper millimetres.',
  settings: {
    text: { means: 'Annotation text; "|" or newline starts a new line.', example: 'Ruang kerja' },
    size: { means: 'Text height on paper in mm (1 to 50).', example: 2.5 },
    align: { means: 'Horizontal alignment around the anchor point.', example: 'left', choices: { left: 'Starts at point.', centre: 'Centred on point.', right: 'Ends at point.' } },
    bold: { means: 'Uses semibold weight when true.', example: false },
  },
  parts: {
    'box.0': 'Text hit-box edge 0 (box.0 to box.3).',
  },
  commands: {
    'text.place': {
      does: 'Places a new text note at at, or updates an existing note el.',
      args: { at: 'Point [x, y] for a new note.', el: 'Existing text id to edit.', text: 'Words to display.', angle: 'Rotation angle in degrees.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Text settings.' },
      example: { cmd: 'text.place', args: { at: [0, 0], text: 'Catatan' } },
    },
  },
};

export default about;
