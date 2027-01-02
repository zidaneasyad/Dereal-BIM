import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Climbing plant',
  summary: 'A plant along a line: a climber fills the face above it, a hanging one comes down from it. Along a wall it takes the side, foot and top of that face by itself.',
  settings: {
    species: { means: 'Which plant.', example: 'lee-kuan-yew', choices: { 'lee-kuan-yew': 'Hangs down as a curtain.', dollar: 'Climbs and covers the wall.' } },
    height: { means: 'Height in mm; 0 is usual, or the whole wall.', example: 0 },
    seed: { means: 'Another number grows another plant.', example: 1 },
    leaves: { means: 'With leaves.', example: true },
    toward: { means: 'Side of the line it grows on.', example: 'left', choices: { left: 'Left of the path.', right: 'Right of the path.' } },
    offset: { means: 'Foot of a climber, or top of a hanging one, from the story in mm.', example: 0 },
  },
  parts: {
    ref: 'The drawn line.',
    front: 'Its front.',
  },
  commands: {
    'vine.draw': { does: 'Draws the plant along a path.', args: { path: 'Points [x, y] in mm, in order.', turns: 'Arc per piece in degrees (-340 to 340; 0 is straight).', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'vine.draw', args: { path: [[0, 0], [4000, 0]], set: { species: 'dollar' } } } },
    'vine.flip': { does: 'Grows on the other side of the line.', args: { els: 'Plant ids or Where.' }, example: { cmd: 'vine.flip', args: { els: 'vn1' } } },
    'vine.another': { does: 'Grows another one of the same species.', args: { els: 'Plant ids or Where.' }, example: { cmd: 'vine.another', args: { els: 'vn1' } } },
  },
};

export default about;
