import type { Mesh } from '../../contracts';
import { normalOf } from '../../core/geo/mesh';
import type { Body, SolidKind } from '../scene';

/** Light runs on smoothly over a round body. It gets no lines: around every leaf they would turn a tree black. */
export function build(s: Mesh): Body {
  const body: Body = { mat: s.mat, pos: [], nor: [], uprights: [] }, flat = s.faces.map((f) => normalOf(s, f)), sum = s.smooth && new Float64Array(s.at.length);
  if (sum) s.faces.forEach((f, k) => { for (const i of f) for (let d = 0; d < 3; d++) sum[i * 3 + d]! += flat[k]![d]!; });
  const put = (i: number, n: readonly number[], sign: number) => {
    const [x, y, z] = sum ? [sum[i * 3]!, sum[i * 3 + 1]!, sum[i * 3 + 2]!] : n as [number, number, number], l = (Math.hypot(x, y, z) || 1) * sign;
    body.pos.push(s.at[i * 3]!, s.at[i * 3 + 1]!, s.at[i * 3 + 2]!); body.nor.push(x / l, y / l, z / l);
  };
  s.faces.forEach((f, k) => {
    for (let i = 1; i + 1 < f.length; i++) {
      for (const c of [0, i, i + 1]) put(f[c]!, flat[k]!, 1);
      if (s.sheet) for (const c of [0, i + 1, i]) put(f[c]!, flat[k]!, -1);
    }
  });
  return body;
}
export default { solid: 'mesh', build } satisfies SolidKind<Mesh>;
