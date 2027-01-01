import type { Mesh } from '../../contracts';
import { bendsOf, normalOf } from '../../core/geo/mesh';
import type { Body, SolidKind } from '../scene';

/** Light runs on smoothly over a round body. It gets no lines: around every leaf they would turn a tree black. Something built has its sharp edges. */
export function build(s: Mesh): Body {
  const body: Body = { mat: s.mat, pos: [], nor: [], uprights: [] }, flat = s.faces.map((f) => normalOf(s, f)), sum = s.smooth && new Float64Array(s.at.length);
  if (sum) s.faces.forEach((f, k) => { if (!s.built || f.length === 4) for (const i of f) for (let d = 0; d < 3; d++) sum[i * 3 + d]! += flat[k]![d]!; });
  const put = (i: number, n: readonly number[], sign: number, own: boolean) => {
    const [x, y, z] = sum && !own ? [sum[i * 3]!, sum[i * 3 + 1]!, sum[i * 3 + 2]!] : n as [number, number, number], l = (Math.hypot(x, y, z) || 1) * sign;
    body.pos.push(s.at[i * 3]!, s.at[i * 3 + 1]!, s.at[i * 3 + 2]!); body.nor.push(x / l, y / l, z / l);
  };
  const smooth = s.built && bendsOf(s);
  s.faces.forEach((f, k) => {
    const own = !!s.built && f.length !== 4;
    for (let i = 1; i + 1 < f.length; i++) {
      for (const c of [0, i, i + 1]) put(f[c]!, flat[k]!, 1, own);
      if (s.sheet) for (const c of [0, i + 1, i]) put(f[c]!, flat[k]!, -1, own);
    }
    if (smooth) f.forEach((a, i) => { const b = f[(i + 1) % f.length]!; if (a < b && !smooth(a, b)) (body.edges ??= []).push(...s.at.slice(a * 3, a * 3 + 3), ...s.at.slice(b * 3, b * 3 + 3)); });
  });
  return body;
}
export default { solid: 'mesh', build } satisfies SolidKind<Mesh>;
