/** Dots or lines behind the drawing. A screen aid only. */
import type { BackdropApi, Pt, SettingsApi } from '../contracts';
import { onScreen } from '../themes/now';
import { type Theme } from './style';

/** The step grows until it is at least 9 px, so zooming out never turns grey. */
export function stepFor(spacing: number, mmPerPixel: number): number {
  let g = spacing;
  for (let i = 0; g / mmPerPixel < 9; i++) g *= [2, 2.5, 2][i % 3]!;
  return g;
}

export function createBackdrop(settings: Pick<SettingsApi, 'get'>, theme: () => Theme): BackdropApi {
  return {
    paint(ctx, view) {
      const look = settings.get('backdrop.look'), strength = settings.get('backdrop.strength');
      if (look === 'off' || strength <= 0) return;
      const dpr = ctx.canvas.width / (ctx.canvas.clientWidth || ctx.canvas.width);
      const w = ctx.canvas.width, h = ctx.canvas.height, k = dpr / view.mmPerPixel;
      const g = stepFor(settings.get('backdrop.spacing'), view.mmPerPixel) * k;
      // Device pixel of the project origin, then the first grid place inside the canvas.
      const x0 = (((w / 2 - view.centre[0] * k) % g) + g) % g, y0 = (((h / 2 + view.centre[1] * k) % g) + g) % g;
      const strong = strength > 0.75, p = onScreen(theme());
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = strong ? p.fine : p.dot;
      ctx.globalAlpha = (strong ? 0.75 : Math.min(1, strength * 2)) * (look === 'lines' ? 0.8 : 1);
      ctx.beginPath();
      if (look === 'dots') {
        const d = Math.max(1, Math.round(2.1 * dpr));
        for (let y = y0; y < h; y += g) for (let x = x0; x < w; x += g) ctx.rect(Math.round(x - d / 2), Math.round(y - d / 2), d, d);
      } else {
        const d = Math.max(1, Math.round(1.2 * dpr));
        for (let x = x0; x < w; x += g) ctx.rect(Math.round(x), 0, d, h);
        for (let y = y0; y < h; y += g) ctx.rect(0, Math.round(y), w, d);
      }
      ctx.fill();
      ctx.restore();
    },
    snap(p: Pt, radius) {
      if (!settings.get('backdrop.snap') || settings.get('backdrop.look') === 'off') return null;
      const g = settings.get('backdrop.spacing'), q: Pt = [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g];
      return Math.hypot(q[0] - p[0], q[1] - p[1]) <= radius ? q : null;
    },
  };
}
