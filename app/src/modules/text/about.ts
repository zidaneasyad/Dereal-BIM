import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Text',
  summary: 'Multi-line drawing annotation placed at a point. Sized in paper millimetres.',
  settings: {
    followStory: { means: 'In sections: the story whose level it goes along with when that changes; null for none.', example: null },
    followBase: { means: 'Level it was last fitted to. Kept by the app; leave it alone.', example: null },
    colour: { means: 'Own colour such as "#303030"; null is ink.', example: null },
    anchor: { means: 'On a master layout: which paper edge it keeps to. Kept by the app; leave it alone.', example: null },
    fitTo: { means: 'On a master layout: the width it has to fit in. Kept by the app; leave it alone.', example: null },
    onPaper: { means: 'True: size in mm of paper, used on layouts. Kept by the app; leave it alone.', example: false },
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
      args: { turn: 'Extra rotation in degrees, added to angle.', at: 'Point [x, y] for a new note.', el: 'Existing text id to edit.', text: 'Words to display.', angle: 'Rotation angle in degrees.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Text settings.' },
      example: { cmd: 'text.place', args: { at: [0, 0], text: 'Catatan' } },
    },
  },
};

export default about;
