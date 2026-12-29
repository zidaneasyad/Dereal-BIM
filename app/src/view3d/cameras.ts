import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import type { ViewState } from '../contracts';
import { angles, EYE, FOV, type Size } from './orbit';

const flat = new OrthographicCamera(), deep = new PerspectiveCamera(FOV), basis = new Matrix4();

/** The camera for this view. Isometric uses the plan's mmPerPixel directly; 3D matches it at the point it turns around. */
export function cameraFor(v: ViewState, [w, h]: Size): OrthographicCamera | PerspectiveCamera {
  const o = angles(v), a = o.around * Math.PI / 180, u = o.up * Math.PI / 180;
  const back = new Vector3(Math.cos(u) * Math.cos(a), Math.cos(u) * Math.sin(a), Math.sin(u));
  const right = new Vector3(-Math.sin(a), Math.cos(a), 0), up = new Vector3().crossVectors(back, right);
  let camera: OrthographicCamera | PerspectiveCamera, far: number;
  if (v.name === '3d') {
    far = h * v.mmPerPixel / (2 * Math.tan(FOV * Math.PI / 360));
    deep.aspect = w / h;
    deep.near = Math.max(10, far / 40);
    deep.far = far * 4 + 300000;
    camera = deep;
  } else {
    far = 300000;
    const x = w * v.mmPerPixel / 2, y = h * v.mmPerPixel / 2;
    flat.left = -x; flat.right = x; flat.top = y; flat.bottom = -y;
    flat.near = 1;
    flat.far = 2 * far;
    camera = flat;
  }
  camera.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, back));
  camera.position.set(v.centre[0], v.centre[1], v.centreZ ?? EYE).addScaledVector(back, far);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}
