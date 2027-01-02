/** Small pictures of a body that isn't in the project yet: beside a person of 1.80 m, and in plan. */
import { unpack } from '../core/body';
import type { Made } from '../import/shape';
import { axes } from '../view3d/orbit';

type Look = Pick<Made, 'size' | 'bodies' | 'white' | 'outline' | 'lines'>;
const TALL = 1800, WIDE = 460;

export function drawBody(c: HTMLCanvasElement, m: Look, colours: readonly string[], person = true) {
  const ctx = c.getContext('2d')!, [w, d, h] = m.size, { r, up, back } = axes({ around: -35, up: 18 });
  // Ours is from the back, across, up. Seen from the front right, so its back is far away.
  const at = (u: number, v: number, z: number) => [v * r[0] + u * r[1] + z * r[2], -(v * up[0] + u * up[1] + z * up[2]), v * back[0] + u * back[1] + z * back[2]] as const;
  const faces: { p: (readonly [number, number, number])[]; deep: number; light: number; colour: string }[] = [];
  m.bodies.forEach((b) => {
    const pts = unpack(b.at), n = unpack(b.faces), all = Array.from({ length: pts.length / 3 }, (_, i) => at(pts[i * 3]! / 10, pts[i * 3 + 1]! / 10, pts[i * 3 + 2]! / 10)), colour = colours[b.part] ?? '#d9dde2';
    for (let i = 0; i < n.length; i += 3) {
      const p = [all[n[i]!]!, all[n[i + 1]!]!, all[n[i + 2]!]!], [x1, y1, z1] = [0, 1, 2].map((k) => p[1]![k]! - p[0]![k]!) as [number, number, number], [x2, y2, z2] = [0, 1, 2].map((k) => p[2]![k]! - p[0]![k]!) as [number, number, number];
      const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2, l = Math.hypot(nx, ny, nz) || 1, s = nz > 0 ? -1 : 1;
      if (nz > 0 && !b.sheet) continue;
      faces.push({ p, deep: p[0]![2] + p[1]![2] + p[2]![2], light: 0.62 + 0.38 * Math.max(0, (nx * 0.35 + ny * 0.75 - nz * 0.55) * s / l), colour });
    }
  });
  faces.sort((a, b) => a.deep - b.deep);
  const shade = new Map<string, string>(), paint = (colour: string, light: number) => {
    const k = Math.round(light * 24), key = colour + k;
    if (!shade.has(key)) shade.set(key, `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(colour.slice(i, i + 2), 16) * k / 24)).join()})`);
    return shade.get(key)!;
  };
  // The person stands beside it, a flat figure that always faces us.
  const foot = at(-WIDE / 2 - 250, d / 2, 0), corners = [0, w].flatMap((u) => [0, d].flatMap((v) => [0, h].map((z) => at(u, v, z))));
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  if (person) { xs.push(foot[0] - WIDE / 2); ys.push(foot[1], foot[1] - TALL); }
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], k = Math.min(c.width / (x1 - x0), c.height / (y1 - y0)) * 0.92;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.setTransform(k, 0, 0, k, c.width / 2 - (x0 + x1) / 2 * k, c.height / 2 - (y0 + y1) / 2 * k);
  if (person) {
    ctx.fillStyle = '#c9ccd1';
    ctx.beginPath(); ctx.arc(foot[0], foot[1] - TALL + 115, 115, 0, 2 * Math.PI); ctx.fill();
    ctx.beginPath(); ctx.roundRect(foot[0] - WIDE / 2, foot[1] - TALL + 260, WIDE, 720, 130); ctx.fill();
    ctx.beginPath(); ctx.roundRect(foot[0] - 150, foot[1] - 900, 300, 900, 60); ctx.fill();
  }
  ctx.lineWidth = 0.7 / k; ctx.lineJoin = 'round';
  for (const f of faces) {
    ctx.beginPath();
    f.p.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = paint(f.colour, f.light);
    ctx.fill(); ctx.stroke();
  }
}
/** Its back is at the top, where the wall is. */
export function drawPlan(c: HTMLCanvasElement, m: Look) {
  const ctx = c.getContext('2d')!, [w, d] = m.size, k = Math.min(c.width / w, c.height / d) * 0.8, x = (u: number) => c.width / 2 + (u - w / 2) * k, y = (v: number) => c.height / 2 + (v - d / 2) * k;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#4a4b4e';
  ctx.fillRect(0, 0, c.width, Math.max(3, y(0) - 2));
  const path = (l: readonly number[]) => { ctx.beginPath(); for (let i = 0; i < l.length; i += 2) (i ? ctx.lineTo(x(l[i]!), y(l[i + 1]!)) : ctx.moveTo(x(l[i]!), y(l[i + 1]!))); };
  ctx.fillStyle = '#fff';
  for (const l of m.white) { path(l); ctx.fill(); }
  ctx.strokeStyle = '#161617';
  for (const [list, wide] of [[m.lines, 0.7], [m.outline, 1.5]] as const) { ctx.lineWidth = wide; for (const l of list) { path(l); ctx.stroke(); } }
}
export function thumbOf(m: Look, colours: readonly string[]): string {
  const c = document.createElement('canvas');
  c.width = c.height = 72;
  drawBody(c, m, colours, false);
  return c.toDataURL();
}
