import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Shell',
  summary: 'Curved roof: a vault along a line, a dome around a point, or a ruled surface between two lines. The drawn surface is the inside face; thickness grows outward. Its type is a composite.',
  settings: {
    baseOffset: { means: 'Where it springs, above the story in mm.', example: 3000 },
    form: { means: 'Kind of surface; choose it when drawing.', example: 'vault', choices: { vault: 'Along a line.', dome: 'Around its first point; the second point gives the radius.', ruled: 'Between two lines.' } },
    profile: { means: 'Curve of a vault or dome.', example: 'round', choices: { round: 'Part of a circle, or half an ellipse when high.', parabola: 'Parabola.', pointed: 'Pointed arch.' } },
    width: { means: 'Vault: width across in mm.', example: 6000 },
    rise: { means: 'Height of the curve in mm.', example: 2000 },
    sweep: { means: 'Dome: degrees around; 360 is whole.', example: 360 },
    thickness: { means: 'Thickness in mm; 0 is as the composite.', example: 0 },
    openings: { means: 'Openings in it. Use shell.opening.', example: {  } },
  },
  parts: {
    ref: 'The drawn line.',
    'rim.0': 'A piece of its edge; rim.1 and so on.',
  },
  commands: {
    'shell.draw': { does: 'Draws one shell. Vault and dome: two points. Ruled: four points, both ends of one line and then of the other.', args: { path: 'Points [x, y] in mm, in order.', turns: 'Arc per piece in degrees (-340 to 340; 0 is straight).', heights: 'Ruled: height above its base per point, in mm.', type: 'Composite id, such as "c-shell-80".', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'shell.draw', args: { path: [[0, 0], [8000, 0]], set: { form: 'vault', width: 5000, rise: 1500 } } } },
    'shell.opening': { does: 'Cuts an opening in the shell above two corner points.', args: { a: 'First corner in plan.', b: 'Opposite corner in plan.', story: 'Story id or name.' }, example: { cmd: 'shell.opening', args: { a: [2000, -500], b: [3000, 500] } } },
    'shell.close': { does: 'Closes one opening.', args: { els: 'Shell ids or Where.', opening: 'Its name in settings.openings.' }, example: { cmd: 'shell.close', args: { els: 'sh1', opening: '1' } } },
    'shell.trimWalls': { does: 'Lets the walls under it end at its inside face.', args: { els: 'Shell ids or Where.' }, example: { cmd: 'shell.trimWalls', args: { els: 'sh1' } } },
  },
};

export default about;
