// Sky, ground, light and the colours of the theme.
import { BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight, Mesh, MeshLambertMaterial, Scene, Vector3, type Box3 } from 'three';
import type { GroundLook, SceneLook } from '../contracts';

/** 3D is always shown in daylight, in the light and in the dark theme. */
export const THEME = { top: '#232325', edge: '#2b2b2e', sel: '#c3d2fa', 'sel-top': '#2354d8', 'sel-edge': '#2354d8', 'sky-top': '#d3e0ec', 'sky-low': '#f7f7f5', low: '.77' };
export type Theme = typeof THEME;

export const groundMode = (g: SceneLook['ground'] | undefined): GroundLook =>
  g === true ? 'solid' : g === false ? 'off' : g ?? 'solid';

/** Sky colours, top and bottom. The canvas is see-through; the sky is painted behind it. */
export function sky(look: SceneLook, t: Theme): readonly [top: string, low: string] {
  return look.sky === 'colour' ? [look.skyColour, look.skyColour] : look.sky === 'soft' ? [t['sky-top'], t['sky-low']] : [t['sky-low'], t['sky-low']];
}

export function surroundings(scene: Scene) {
  const skyLight = new HemisphereLight(0xffffff, 0xe8e8ec);
  const sun = new DirectionalLight(0xffffff);
  // Soft fill from below so undersides stay clear and readable when the camera goes under the ground.
  const under = new DirectionalLight(0xffffff, 0);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 15;
  const mat = new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: true, side: DoubleSide });
  const ground = new Mesh(new BufferGeometry(), mat);
  ground.receiveShadow = true;
  ground.renderOrder = -1;
  scene.add(skyLight, sun, sun.target, under, under.target, ground);

  let mode: GroundLook = 'solid';
  let groundLevel = -300;
  let underStrength = 0;

  return {
    update(look: SceneLook, t: Theme, box: Box3) {
      const empty = box.isEmpty(), mid = empty ? new Vector3() : box.getCenter(new Vector3()), size = empty ? new Vector3() : box.getSize(new Vector3());
      const r = Math.max(5000, size.length() / 2);
      // Faces away from the light get --v-low of their colour; the sun adds the rest.
      const low = Number(t.low);
      skyLight.position.set(0, 0, 1);
      skyLight.intensity = low * Math.PI;
      sun.intensity = (1 - low) * Math.PI / 0.8;
      underStrength = (1 - low) * Math.PI / 1.05;
      const o = look.sun, a = (o?.around ?? 0) * Math.PI / 180, u = (o?.up ?? 0) * Math.PI / 180;
      const from = o ? new Vector3(Math.cos(u) * Math.cos(a), Math.cos(u) * Math.sin(a), Math.sin(u)) : new Vector3(-0.42, -0.5, 0.76).normalize();
      sun.target.position.copy(mid);
      sun.position.copy(mid).addScaledVector(from, 3 * r);
      sun.castShadow = look.shadows;
      under.target.position.copy(mid);
      under.position.copy(mid).addScaledVector(new Vector3(0.38, 0.45, -0.81).normalize(), 3 * r);
      const c = sun.shadow.camera;
      c.left = c.bottom = -1.3 * r; c.right = c.top = 1.3 * r;
      c.near = r; c.far = 6 * r;
      c.updateProjectionMatrix();

      // A disc that fades out, so there is no horizon line.
      mode = groundMode(look.ground);
      groundLevel = look.groundLevel;
      const seeThrough = mode === 'see-through';
      mat.opacity = seeThrough ? 0.44 : 1;
      mat.depthWrite = !seeThrough;
      ground.receiveShadow = mode === 'solid';
      ground.renderOrder = seeThrough ? 2 : -1;
      ground.visible = mode !== 'off';
      const pos: number[] = [], col: number[] = [], nor: number[] = [], colour = new Color(look.groundColour), inner = r + 2000, outer = 2 * inner + 9000, n = 64;
      const push = (radius: number, i: number) => {
        const w = i / n * 2 * Math.PI;
        pos.push(mid.x + radius * Math.cos(w), mid.y + radius * Math.sin(w), look.groundLevel);
        col.push(colour.r, colour.g, colour.b, radius === outer ? 0 : 1);
        nor.push(0, 0, 1);
      };
      for (let i = 0; i < n; i++) {
        push(0, i); push(inner, i); push(inner, i + 1);
        push(inner, i); push(outer, i); push(outer, i + 1);
        push(inner, i); push(outer, i + 1); push(inner, i + 1);
      }
      ground.geometry.dispose();
      ground.geometry = new BufferGeometry()
        .setAttribute('position', new Float32BufferAttribute(pos, 3))
        .setAttribute('normal', new Float32BufferAttribute(nor, 3))
        .setAttribute('color', new Float32BufferAttribute(col, 4));
    },
    /** Called per frame before rendering: hides the ground and lifts underside lighting whenever the camera goes below groundLevel. */
    forCamera(cameraZ: number) {
      const below = cameraZ < groundLevel;
      ground.visible = mode !== 'off' && !below;
      under.intensity = below ? underStrength : 0;
      skyLight.groundColor.setHex(below ? 0xf3f3f6 : 0xe8e8ec);
    },
  };
}
