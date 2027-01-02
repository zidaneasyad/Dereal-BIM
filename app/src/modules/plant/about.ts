import type { ModuleAbout } from '../../contracts';

const about: ModuleAbout = {
  title: 'Plant',
  summary: 'Tree, shrub or ground plant, grown from a species and a number, so no two are the same. Its point is the foot of the trunk.',
  settings: {
    species: { means: 'Which plant.', example: 'ketapang-kencana', choices: { 'ketapang-kencana': 'Tree with flat layers.', bugenvil: 'Flowering shrub.', 'lidah-mertua': 'Upright leaves, low.', 'pisang-kipas': 'Fan palm shape.' } },
    height: { means: 'Height in mm; 0 is usual.', example: 0 },
    crown: { means: 'Width of the crown in mm; 0 is usual.', example: 0 },
    seed: { means: 'Another number grows another plant.', example: 1 },
    leaves: { means: 'With leaves.', example: true },
    fallen: { means: 'Fallen leaves below it.', example: true },
    shade: { means: 'Shade on the plan.', example: 'grey shade', choices: { 'no shade': 'None.', 'grey shade': 'Grey.', 'hatched shade': 'Hatched.' } },
    offset: { means: 'Foot above the story in mm.', example: 0 },
  },
  parts: {
    centre: 'Foot of the trunk.',
  },
  commands: {
    'plant.place': { does: 'Plants one at each point.', args: { at: 'List of [x, y] points.', angle: 'Rotation in degrees.', turn: 'Extra rotation in degrees, added to angle.', layer: 'Layer id or name.', story: 'Story id or name.', set: 'Settings by name.' }, example: { cmd: 'plant.place', args: { at: [[2000, 2000]], set: { species: 'ketapang-kencana' } } } },
    'plant.another': { does: 'Grows another one of the same species at the same place.', args: { els: 'Plant ids or Where.' }, example: { cmd: 'plant.another', args: { els: 'pl1' } } },
  },
};

export default about;
