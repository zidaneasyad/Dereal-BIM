import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Door',
  summary: 'Door frame and leaf hosted inside a wall. Can point at its host wall with { between: ["Dapur", "KM"] }, opening side with { toward: "KM" }, and hinge end with { near: "axis 3" }.',
  settings: {
    glazing: { means: 'Glass in the leaf.', example: 'solid', choices: { solid: 'No glass.', glass: 'One pane.', cross: 'Panes divided by a cross.', grid: 'Small panes.' } },
    handle: { means: 'Handle on the leaf.', example: 'none', choices: { none: 'Not drawn.', lever: 'Lever.', knob: 'Knob.', bar: 'Long bar.' } },
    side: {
      means: 'Side of the host wall the door opens toward.',
      example: 'right',
      choices: { left: 'Left of the host path (accepts { toward: where }).', right: 'Right of the host path (accepts { toward: where }).' },
    },
    hinge: {
      means: 'End of the host wall the hinge sits closest to.',
      example: 'start',
      choices: { start: 'Nearer the start of the host (accepts { near: where }).', end: 'Nearer the end of the host (accepts { near: where }).' },
    },
    sill: { means: 'Bottom height above the story level in mm.', example: 0 },
    width: { means: 'Clear overall width including frame in mm (100 to 20000).', example: 800 },
    height: { means: 'Overall height including frame in mm (100 to 20000).', example: 2100 },
    leaf: {
      means: 'Door leaf style.',
      example: 'single',
      choices: { single: 'One swinging leaf.', double: 'Two swinging leaves.', sliding: 'Sliding leaf on track.', folding: 'Folding paired leaves.', none: 'Frame only.' },
    },
    frame: { means: 'Frame material profile.', example: 'aluminium', choices: { aluminium: 'Aluminium frame.', wood: 'Timber frame.' } },
    frameWidth: { means: 'Frame profile width in mm (0 = usual size).', example: 0 },
    frameDepth: { means: 'Frame depth in mm (0 = usual size).', example: 0 },
    framePlace: {
      means: 'Depth position of the frame across the host wall.',
      example: 'opening side',
      choices: { 'opening side': 'Flush with the opening side.', centre: 'Centred in the host.', 'other side': 'Flush with the far side.' },
    },
    thickness: { means: 'Leaf thickness in mm (5 to 200).', example: 40 },
    angle: { means: 'Open swing angle shown in plan in degrees (0 to 180).', example: 90 },
    threshold: { means: 'Draws threshold line in plan when true.', example: true },
    mark: { means: 'Draws the type mark (such as P1) in plan when true.', example: true },
  },
  parts: {
    'jamb.start': 'Frame jamb nearer the host start.',
    'jamb.end': 'Frame jamb nearer the host end.',
    'side.left': 'Left face of the opening.',
    'side.right': 'Right face of the opening.',
    middle: 'Centre of the door opening.',
  },
  commands: {
    'door.place': {
      does: 'Places one door (or count evenly spaced doors) into a host wall.',
      args: {
        host: 'Host wall id, label, or Where selector such as { between: ["Dapur", "KM"] }.',
        at: 'Optional point near where the door sits.',
        dist: 'Distance in mm from the holding wall face.',
        hold: '"nearer", "start", "end", or "middle".',
        toward: 'Point or room name on the opening side near the hinge.',
        count: 'Number of evenly spaced doors (1 to 200).',
        step: 'Optional rounding step in mm.',
        layer: 'Layer id or name.',
        label: 'Optional type mark override.',
        set: 'Door settings (supports side: { toward } and hinge: { near }).',
      },
      example: { cmd: 'door.place', args: { host: 'w1', hold: 'middle', set: { width: 800 } } },
    },
    'door.flip': {
      does: 'Flips which side of the host wall the door opens toward.',
      args: { els: 'Door ids or Where selector.' },
      example: { cmd: 'door.flip', args: { els: 'o1' } },
    },
    'door.hinge': {
      does: 'Swaps the hinge side between start and end.',
      args: { els: 'Door ids or Where selector.' },
      example: { cmd: 'door.hinge', args: { els: 'o1' } },
    },
    'door.centre': {
      does: 'Centres the door within the free stretch of its host wall.',
      args: { els: 'Door ids or Where selector.' },
      example: { cmd: 'door.centre', args: { els: 'o1' } },
    },
    'door.hold': {
      does: 'Changes which end holds the door and its distance from the nearest meeting wall.',
      args: { els: 'Door ids or Where selector.', hold: '"nearer", "start", "end", or "middle".', dist: 'Distance in mm.' },
      example: { cmd: 'door.hold', args: { els: 'o1', hold: 'start', dist: 200 } },
    },
    'door.repeat': {
      does: 'Replaces the door with count evenly spaced copies along the free stretch.',
      args: { els: 'Door ids or Where selector.', count: 'Number of doors (1 to 200).' },
      example: { cmd: 'door.repeat', args: { els: 'o1', count: 2 } },
    },
  },
};

export default about;
