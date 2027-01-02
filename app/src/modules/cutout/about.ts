import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Plan cut-out',
  summary: 'An area of the plan that is cut at another height, for example over a mezzanine or a high window. Changes only the drawing, never the building.',
  settings: {
    cutHeight: { means: 'Height of the cut above the story in mm.', example: 3500 },
    printable: { means: 'True: its outline is also printed.', example: false },
  },
  parts: {
    'edge.0': 'An edge; edge.1 and so on.',
    'corner.0': 'A corner; corner.1 and so on.',
  },
  commands: {
    'cutout.draw': { does: 'Draws the area. Needs three corners or more.', args: { path: 'Points [x, y] in mm, in order.', turns: 'Arc per side in degrees, one number per side.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'cutout.draw', args: { path: [[0, 0], [3000, 0], [3000, 2000], [0, 2000]], set: { cutHeight: 4000 } } } },
  },
};

export default about;
