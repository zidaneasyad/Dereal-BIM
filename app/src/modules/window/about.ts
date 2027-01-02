import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Window',
  summary: 'Window frame with glazing panes hosted inside a wall. "side" points toward the outside.',
  settings: {
    bars: { means: 'Glazing bars.', example: 'none', choices: { none: 'One pane.', transom: 'One bar across.', cross: 'A cross.', grid: 'Small panes.' } },
    handle: { means: 'Handle on the sash.', example: 'none', choices: { none: 'Not drawn.', lever: 'Lever.' } },
    side: { means: 'Outside face direction of the window.', example: 'left', choices: { left: 'Left of the host path.', right: 'Right of the host path.' } },
    hinge: { means: 'Hinge end for the first casement pane.', example: 'start', choices: { start: 'Nearer host start.', end: 'Nearer host end.' } },
    sill: { means: 'Bottom sill height above story level in mm.', example: 900 },
    width: { means: 'Overall width in mm (100 to 20000).', example: 1200 },
    height: { means: 'Overall height in mm (100 to 20000).', example: 1200 },
    panels: { means: 'Number of glazing panels (1 to 20).', example: 2 },
    panelType: {
      means: 'Opening mechanism of the panels.',
      example: 'casement',
      choices: { fixed: 'Non-opening glass.', casement: 'Side-hung swing panes.', sliding: 'Offset sliding panes.', 'top-hung': 'Top-hung awning panes.' },
    },
    frame: { means: 'Frame material profile.', example: 'aluminium', choices: { aluminium: 'Aluminium frame.', wood: 'Timber frame.' } },
    frameWidth: { means: 'Frame profile width in mm (0 = usual size).', example: 0 },
    frameDepth: { means: 'Frame depth in mm (0 = usual size).', example: 0 },
    framePlace: {
      means: 'Depth position of the frame across the host wall.',
      example: 'centre',
      choices: { 'opening side': 'Flush with outside side.', centre: 'Centred in the host.', 'other side': 'Flush with inside side.' },
    },
    ledge: { means: 'Exterior sill projection in mm (0 = none).', example: 45 },
    mark: { means: 'Draws the type mark (such as J1) in plan when true.', example: true },
  },
  parts: {
    'jamb.start': 'Frame jamb nearer the host start.',
    'jamb.end': 'Frame jamb nearer the host end.',
    'side.left': 'Left face of the opening.',
    'side.right': 'Right face of the opening.',
    middle: 'Centre of the window.',
  },
  commands: {
    'window.place': {
      does: 'Places one window (or count evenly spaced windows) in a host wall.',
      args: { host: 'Host wall id or Where selector.', at: 'Optional point along wall.', dist: 'Distance from holding face in mm.', hold: '"nearer", "start", "end", or "middle".', toward: 'Point on outside side.', count: 'Count (1 to 200).', step: 'Rounding step in mm.', layer: 'Layer id or name.', label: 'Type mark override.', set: 'Window settings.' },
      example: { cmd: 'window.place', args: { host: 'w1', hold: 'middle', set: { width: 1200 } } },
    },
    'window.flip': { does: 'Flips which side is the outside.', args: { els: 'Window ids or Where selector.' }, example: { cmd: 'window.flip', args: { els: 'o1' } } },
    'window.hinge': { does: 'Swaps the hinge side of the casement panes.', args: { els: 'Window ids or Where selector.' }, example: { cmd: 'window.hinge', args: { els: 'o1' } } },
    'window.centre': { does: 'Centres the window along the free stretch of its host wall.', args: { els: 'Window ids or Where selector.' }, example: { cmd: 'window.centre', args: { els: 'o1' } } },
    'window.hold': { does: 'Changes holding end and distance in mm.', args: { els: 'Window ids or Where selector.', hold: '"nearer", "start", "end", or "middle".', dist: 'Distance in mm.' }, example: { cmd: 'window.hold', args: { els: 'o1', hold: 'start', dist: 300 } } },
    'window.repeat': { does: 'Replaces the window with count evenly spaced copies.', args: { els: 'Window ids or Where selector.', count: 'Count (1 to 200).' }, example: { cmd: 'window.repeat', args: { els: 'o1', count: 2 } } },
  },
};

export default about;
