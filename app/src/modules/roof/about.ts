import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Roof',
  summary: 'Hip, gable, shed, or flat roof with per-edge slope/overhang settings and wall trimming.',
  settings: {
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
