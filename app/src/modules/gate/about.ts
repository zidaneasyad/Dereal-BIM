import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Gate',
  summary: 'Single, double, or sliding gate placed inside a railing or fence.',
  settings: {
    side: { means: 'Side it opens toward (left, right, or toward/away selector).', example: 'right' },
    hinge: { means: 'Hinge end (start, end, or near/far selector).', example: 'start' },
    width: { means: 'Gate width in mm.', example: 1000 },
    height: { means: 'Gate height in mm (0 matches host railing).', example: 0 },
    leaf: { means: 'Leaf style: single, double, or sliding.', example: 'single' },
    thickness: { means: 'Leaf thickness in mm.', example: 40 },
    angle: { means: 'Plan opening angle in degrees.', example: 90 },
    material: { means: 'Leaf material id or name.', example: 'm-hollow' },
    mark: { means: 'Show type mark label in plan.', example: true },
  },
  parts: { middle: 'Centre of gate.', 'jamb.start': 'Start post edge.', 'jamb.end': 'End post edge.' },
  commands: {
    'gate.place': {
      does: 'Places a gate inside a railing or fence.',
      args: { host: 'Railing id or label.', at: 'Point along host.', dist: 'Distance from end in mm.', hold: 'nearer, start, end, or middle.', toward: 'Point on open side.', count: 'Place multiple evenly.', step: 'Snap step in mm.', layer: 'Layer id.', label: 'Type mark.', set: 'Settings overrides.' },
      example: { cmd: 'gate.place', args: { host: 'rl1', at: [2000, 0], set: { width: 1000 } } },
    },
    'gate.flip': { does: 'Flips opening side of gates.', args: { els: 'Gate ids.' }, example: { cmd: 'gate.flip', args: { els: 'gt1' } } },
    'gate.hinge': { does: 'Swaps hinge end of gates.', args: { els: 'Gate ids.' }, example: { cmd: 'gate.hinge', args: { els: 'gt1' } } },
    'gate.centre': { does: 'Centres gates in their host segment.', args: { els: 'Gate ids.' }, example: { cmd: 'gate.centre', args: { els: 'gt1' } } },
    'gate.hold': { does: 'Changes hold end and distance of gates.', args: { els: 'Gate ids.', hold: 'nearer, start, end, or middle.', dist: 'Distance in mm.' }, example: { cmd: 'gate.hold', args: { els: 'gt1', hold: 'middle' } } },
    'gate.repeat': { does: 'Repeats a gate evenly across its host segment.', args: { els: 'Gate ids.', count: 'Number of gates.' }, example: { cmd: 'gate.repeat', args: { els: 'gt1', count: 2 } } },
  },
};
export default about;
