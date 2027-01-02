import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Roof',
  summary: 'Hip, gable, shed, or flat roof with per-edge slope/overhang settings and wall trimming.',
  settings: {
    plane: { means: 'Which face of the build-up lies at the given level.', example: 'bottom', choices: { top: 'Upper finish.', 'core top': 'Top of the core.', 'core bottom': 'Underside of the core.', bottom: 'Underside.' } },
    edge: { means: 'How the eaves are cut.', example: 'vertical', choices: { perpendicular: 'Square to the roof.', horizontal: 'Level.', vertical: 'Upright.' } },
    eaves: { means: 'Eave height above home story in mm.', example: 3500 },
    form: { means: 'Start shape: hip, gable, shed, or flat.', example: 'hip' },
    sides: { means: 'Per-edge overrides for slope, gable, pitch, and overhang.', example: {} },
    pitch: { means: 'Default slope angle in degrees.', example: 30 },
    overhang: { means: 'Default eave overhang in mm.', example: 800 },
    thickness: { means: 'Roof thickness in mm (0 uses composite thickness).', example: 200 },
    showAs: { means: 'Plan display: above (dashed) or roof plan.', example: 'above' },
    arrows: { means: 'Show slope arrows in roof plan.', example: true },
  },
  parts: { 'edge.0': 'First roof edge.', 'corner.0': 'First roof corner.' },
  commands: {
    'roof.horn': { does: 'Lets one end of a ridge rise and reach out, as on a traditional curved roof. up 0 and out 0 take it away.', args: { part: 'End of the ridge: the roof side it ends at, such as "r1:edge.1".', up: 'How much higher the end is, in mm.', out: 'How far it reaches out, in mm.', from: 'How far back from the end it begins to rise, in mm (100 or more).', straight: 'True: straight instead of curved.' }, example: { cmd: 'roof.horn', args: { part: 'r1:edge.1', up: 600, out: 400 } } },
    'roof.trimWalls': { does: 'Lets all walls under these roofs end at the underside.', args: { els: 'Roof ids or Where.' }, example: { cmd: 'roof.trimWalls', args: { els: 'r1' } } },
    'roof.draw': {
      does: 'Draws a roof from an outline of three or more corners.',
      args: { path: 'Outline corner points in mm.', type: 'Composite id or name.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings overrides.' },
      example: { cmd: 'roof.draw', args: { path: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], set: { form: 'hip', pitch: 30 } } },
    },
    'roof.edge': {
      does: 'Changes slope, gable, pitch, or overhang on one roof edge.',
      args: { part: 'Edge ref like "rf1:edge.0".', slope: 'Boolean.', gable: 'Boolean.', pitch: 'Degrees.', overhang: 'mm.' },
      example: { cmd: 'roof.edge', args: { part: 'rf1:edge.0', gable: true } },
    },
    'roof.turn': { does: 'Rotates gable/shed direction on rectangular roofs.', args: { els: 'Roof ids.' }, example: { cmd: 'roof.turn', args: { els: 'rf1' } } },
    'roof.trimWall': { does: 'Turns automatic wall trimming under roofs on or off.', args: { els: 'Wall ids.', on: 'Boolean.' }, example: { cmd: 'roof.trimWall', args: { els: 'w1', on: true } } },
  },
};
export default about;
