import type { Mesh } from '../../contracts';
import { piecesOf } from '../edit/transform';
import { cutMesh, flatsOfMesh } from '../geo/mesh';
import type { CutKind } from '../section';

const mesh: CutKind<Mesh> = {
  solid: 'mesh',
  faces: flatsOfMesh,
  cut: (s, a, u) => cutMesh(s, (p) => (p[1] - a[1]) * u[0] - (p[0] - a[0]) * u[1], (p) => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], p[2]]),
  level: (s, z) => cutMesh(s, (p) => p[2] - z, (p) => [p[0], p[1]]).map((pts) => [piecesOf({ pts }, true)]),
};
export default mesh;
