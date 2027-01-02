import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Wall',
  summary: 'Straight or curved wall built from composite skins. Walls join by themselves where their reference lines meet. So end a partition ON the reference line of the other wall, not on its inner face: bodies that only touch stay apart, with a line between them. The clear size stays the same. Default refLine is "outside" on the left of the drawn path (clockwise rectangle puts outside faces out). For a room with clear inside width W × D and wall thickness T (c-ringan-100 = 130 mm), trace clockwise with outer points spanning (W + 2T) × (D + 2T).',
  settings: {
    linkTop: { means: 'True: the top follows the next story, so height is not used.', example: false },
    topOffset: { means: 'With linkTop: top above (+) or below (-) the next story, in mm.', example: 0 },
    refLine: {
      means: 'Which line of the wall stays on the drawn path.',
      example: 'outside',
      choices: {
        outside: 'Outer finished face lies on the path (default).',
        centre: 'Middle of the total thickness lies on the path.',
        inside: 'Inner finished face lies on the path.',
        core: 'Outer face of the core skin lies on the path.',
      },
    },
    flip: { means: 'False: outside is on the left of the path. True: outside is on the right.', example: false },
    refOffset: { means: 'Shifts the wall body toward the outside in mm (-5000 to 5000).', example: 0 },
    baseOffset: { means: 'Bottom height above the home story in mm (-20000 to 20000).', example: 0 },
    height: { means: 'Wall height from bottom to top in mm (1 to 30000).', example: 3500 },
    role: {
      means: 'Purpose of the wall for finding and schedules; does not change geometry.',
      example: 'interior',
      choices: { exterior: 'Outer envelope wall.', interior: 'Internal wall.', partition: 'Light dividing wall.' },
    },
    endFinish: {
      means: 'Finish at each free end as [start, end].',
      example: ['wrap', 'wrap'],
      choices: { wrap: 'Outer finish wraps across the end.', flush: 'All skins stop flush at the end.', bare: 'Core runs to the end; finishes stop short.' },
    },
    joint: { means: 'Per-end joint override as [start, end]: "auto", "apart", or another wall id that runs through.', example: ['auto', 'auto'] },
    showLines: { means: 'Draws lines above and below the cut height when true.', example: true },
    underRoof: { means: 'When true, automatically trims the top of the wall under a roof above it.', example: true },
  },
  parts: {
    ref: 'The drawn reference line.',
    'face.out': 'Outer finished face.',
    'face.in': 'Inner finished face.',
    'core.out': 'Outer face of the core skin.',
    'core.in': 'Inner face of the core skin.',
    top: 'Top edge of the wall.',
    bottom: 'Bottom edge of the wall.',
    'end.start': 'Start point of the wall path.',
    'end.end': 'End point of the wall path.',
    middle: 'Midpoint of the wall path (use edit.stretch on :middle to move the wall and drag attached neighbours).',
  },
  commands: {
    'wall.underRoof': { does: 'Lets walls end under the roof above them; when they all do already, lets them go again.', args: { els: 'Wall ids or Where.' }, example: { cmd: 'wall.underRoof', args: { els: 'w1' } } },
    'wall.draw': {
      does: 'Draws one wall per segment along path. Use close: true for a closed room.',
      args: {
        path: 'Two or more [x, y] points in mm.',
        turns: 'Optional arc turn in degrees per segment (-340 to 340; 0 is straight).',
        close: 'Close back to the first point to make a room.',
        outside: '"left", "right", {"toward": where}, or {"away": where}.',
        type: 'Composite id or name, such as "c-ringan-100" or "c-merah".',
        layer: 'Layer id or name.',
        story: 'Story id or name.',
        set: 'Wall settings object.',
      },
      example: { cmd: 'wall.draw', args: { path: [[0, 0], [0, 3260], [4260, 3260], [4260, 0]], close: true, type: 'c-ringan-100', set: { role: 'exterior' } } },
    },
    'wall.setReference': {
      does: 'Changes refLine while keeping the physical wall body in place.',
      args: { els: 'Wall ids or Where selector.', refLine: '"outside", "centre", "inside", or "core".' },
      example: { cmd: 'wall.setReference', args: { els: 'w1', refLine: 'centre' } },
    },
    'wall.reverse': {
      does: 'Swaps outside and inside while keeping the physical wall body in place.',
      args: { els: 'Wall ids or Where selector.' },
      example: { cmd: 'wall.reverse', args: { els: 'w1' } },
    },
    'wall.endFinish': {
      does: 'Sets the free-end finish on one end of a wall.',
      args: { el: 'Wall id or label.', end: '"start", "end", {"near": where}, or {"far": where}.', finish: '"wrap", "flush", or "bare".' },
      example: { cmd: 'wall.endFinish', args: { el: 'w1', end: 'start', finish: 'flush' } },
    },
    'wall.jointOverride': {
      does: 'Sets joint priority at one end: "auto", "apart", or the id of a wall that runs through.',
      args: { el: 'Wall id or label.', end: '"start", "end", {"near": where}, or {"far": where}.', do: '"auto", "apart", or a wall id.' },
      example: { cmd: 'wall.jointOverride', args: { el: 'w1', end: 'end', do: 'auto' } },
    },
  },
};

export default about;
