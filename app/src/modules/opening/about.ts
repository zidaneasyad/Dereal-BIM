import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Opening',
  summary: 'Empty cased hole cut through a host wall without frame or leaf.',
  settings: {
    sill: { means: 'Bottom height above story level in mm.', example: 0 },
    width: { means: 'Opening width in mm (100 to 20000).', example: 1000 },
    height: { means: 'Opening height in mm (100 to 20000).', example: 2100 },
    toTop: { means: 'When true, cuts all the way to the top of the host wall.', example: false },
  },
  parts: {
    'jamb.start': 'Edge nearer host start.',
    'jamb.end': 'Edge nearer host end.',
    'side.left': 'Left side of opening.',
    'side.right': 'Right side of opening.',
    middle: 'Centre of opening.',
  },
  commands: {
    'opening.place': {
      does: 'Cuts one or more empty openings in a host wall.',
      args: { host: 'Host wall id or Where selector.', at: 'Optional point along wall.', dist: 'Distance in mm.', hold: '"nearer", "start", "end", or "middle".', toward: 'Unused direction hint.', count: 'Count (1 to 200).', step: 'Rounding step in mm.', layer: 'Layer id or name.', label: 'Type mark override.', set: 'Opening settings.' },
      example: { cmd: 'opening.place', args: { host: 'w1', hold: 'middle', set: { width: 1000 } } },
    },
    'opening.centre': { does: 'Centres the opening along the free stretch.', args: { els: 'Opening ids or Where selector.' }, example: { cmd: 'opening.centre', args: { els: 'o1' } } },
    'opening.hold': { does: 'Sets hold anchor and distance in mm.', args: { els: 'Opening ids or Where selector.', hold: '"nearer", "start", "end", or "middle".', dist: 'Distance in mm.' }, example: { cmd: 'opening.hold', args: { els: 'o1', hold: 'start', dist: 200 } } },
    'opening.repeat': { does: 'Repeats the opening count times evenly.', args: { els: 'Opening ids or Where selector.', count: 'Count (1 to 200).' }, example: { cmd: 'opening.repeat', args: { els: 'o1', count: 2 } } },
  },
};

export default about;
