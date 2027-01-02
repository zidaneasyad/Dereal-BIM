/** Pictures on faces. All of them lie in one stack, so the scene stays one drawing step however many materials show a picture. */
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type MeshLambertMaterial } from 'three';
import type { SceneLook } from '../contracts';

const SIDE = 512, BYTES = SIDE * SIDE * 4, MOST = 48;
export const NONE = [0, 0, 0] as const;
type Picture = ReturnType<NonNullable<SceneLook['pictureOf']>>;

/** again: called once a picture has arrived. */
export function tilesOn(mat: MeshLambertMaterial, again: () => void) {
  const at = new Map<string, number>(), blank = new DataArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1), uniform: { value: DataArrayTexture } = { value: blank };
  blank.needsUpdate = true;
  let stack = new Uint8Array(0);
  const load = async (src: string) => {
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      const ctx = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
      // The first row of a texture is its lowest one.
      ctx.translate(0, SIDE); ctx.scale(1, -1);
      ctx.drawImage(image, 0, 0, SIDE, SIDE);
      const n = stack.length / BYTES, next = new Uint8Array(stack.length + BYTES);
      next.set(stack);
      next.set(ctx.getImageData(0, 0, SIDE, SIDE).data, stack.length);
      stack = next;
      const t = new DataArrayTexture(stack, SIDE, SIDE, n + 1);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
      if (uniform.value !== blank) uniform.value.dispose();
      uniform.value = t;
      at.set(src, n + 1);
      again();
    } catch { /* the colour stays */ }
  };
  mat.onBeforeCompile = (s) => {
    s.uniforms.tiles = uniform;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tile;\nflat varying vec3 vTile;\nvarying vec3 vAt;\nvarying vec3 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = tile;\nvAt = position;\nvOut = normal;');
    // Laid on by the way a face looks: level ones from above, upright ones along their own width.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray tiles;\nflat varying vec3 vTile;\nvarying vec3 vAt;\nvarying vec3 vOut;').replace('#include <color_fragment>', `#include <color_fragment>
      if (vTile.x > 0.5) {
        vec3 o = normalize(vOut);
        vec2 on = abs(o.z) > 0.7 ? vAt.xy : vec2(dot(vAt.xy, normalize(vec2(-o.y, o.x))), vAt.z);
        diffuseColor.rgb = texture(tiles, vec3(on * vTile.yz, vTile.x - 1.0)).rgb;
      }`);
  };
  return {
    /** What goes with every corner: which picture, and how often per mm. Nothing until the picture is there. */
    of(p: Picture | undefined): readonly [number, number, number] {
      if (!p) return NONE;
      const n = at.get(p.src);
      if (n === undefined) { if (at.size < MOST) { at.set(p.src, 0); void load(p.src); } return NONE; }
      return n ? [n, 1 / p.size[0], 1 / p.size[1]] : NONE;
    },
  };
}
