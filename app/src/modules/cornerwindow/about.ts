import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Corner window',
  summary: 'One window around the corner where two straight walls meet. Sizes are measured from the outer corner along each wall. It sits in both walls and follows both. Real element; never two windows side by side.',
  settings: {
    sill: { means: 'Bottom above the story in mm.', example: 900 },
    width: { means: 'Length along the first wall (the host) from the outer corner, in mm.', example: 1200 },
    width2: { means: 'Length along the other wall in mm.', example: 1200 },
    height: { means: 'Height in mm.', example: 1200 },
    panels: { means: 'Panes per side.', example: 1 },
    post: { means: 'True: a post in the corner. False: glass to glass.', example: true },
    frame: { means: 'Frame material.', example: 'aluminium', choices: { aluminium: 'Slim aluminium.', wood: 'Timber.' } },
    frameWidth: { means: 'Seen width of the frame in mm; 0 is usual.', example: 0 },
    frameDepth: { means: 'Depth of the frame in mm; 0 is usual.', example: 0 },
    framePlace: { means: 'Where the frame stands in the wall.', example: 'centre', choices: { 'opening side': 'Flush with the outside.', centre: 'In the middle.', 'other side': 'Flush with the inside.' } },
    ledge: { means: 'How far the sill sticks out in mm; 0 for none.', example: 45 },
    bars: { means: 'Glazing bars.', example: 'none', choices: { none: 'One pane.', transom: 'One bar across.', cross: 'A cross.', grid: 'Small panes.' } },
    mark: { means: 'Shows its mark on the plan.', example: true },
  },
  parts: {
    'jamb.a': 'Far end on the first wall.',
    'jamb.b': 'Far end on the other wall.',
    middle: 'The corner.',
  },
  commands: {
    'cornerwindow.place': { does: 'Puts one window around the corner of two walls.', args: { host: 'One of the two walls.', at: 'Point near the corner, such as its [x, y] or "w1:end.end".', layer: 'Layer id or name.', label: 'Own mark, such as "CW1".', set: 'Settings by name.' }, example: { cmd: 'cornerwindow.place', args: { host: 'w1', at: 'w1:end.end', set: { width: 1500, width2: 900 } } } },
  },
};

export default about;
