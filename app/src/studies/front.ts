/** Draws a crisp front-elevation thumbnail of an opening (door/window) using PlanItem lines in mm [0..width, 0..height]. */
import type { Piece, PlanItem } from '../contracts';

const seg = (x0: number, y0: number, x1: number, y1: number): Piece => ({ a: [x0, y0], b: [x1, y1], turn: 0 });
const rect = (x0: number, y0: number, x1: number, y1: number): Piece[] => [
  seg(x0, y0, x1, y0), seg(x1, y0, x1, y1), seg(x1, y1, x0, y1), seg(x0, y1, x0, y0),
];

export function openingFront(width: number, height: number, opts: { readonly sill?: boolean; readonly frame?: number; readonly double?: boolean; readonly swing?: 'start' | 'end'; readonly panes?: number } = {}): PlanItem[] {
  const w = Math.max(100, width), h = Math.max(100, height), f = Math.min(opts.frame ?? 55, w / 6, h / 6);
  const out: PlanItem[] = [{ t: 'line', pieces: rect(0, 0, w, h), pen: 'cut' }];
  const ix0 = f, iy0 = opts.sill ? f : 0, ix1 = w - f, iy1 = h - f;
  out.push({ t: 'line', pieces: rect(ix0, iy0, ix1, iy1), pen: 'edge' });

  if (opts.sill) {
    out.push({ t: 'line', pieces: [seg(-40, 0, w + 40, 0)], pen: 'cut' });
    const panes = Math.max(1, opts.panes ?? (w >= 1400 ? 2 : 1));
    for (let i = 1; i < panes; i++) {
      const mx = ix0 + (ix1 - ix0) * (i / panes);
      out.push({ t: 'line', pieces: [seg(mx, iy0, mx, iy1)], pen: 'edge' });
    }
    for (let i = 0; i < panes; i++) {
      const px0 = ix0 + (ix1 - ix0) * (i / panes) + 35, px1 = ix0 + (ix1 - ix0) * ((i + 1) / panes) - 35;
      if (px1 > px0 + 20 && iy1 - iy0 > 70) {
        out.push({ t: 'line', pieces: rect(px0, iy0 + 35, px1, iy1 - 35), pen: 'skin' });
      }
    }
  } else {
    const mid = (ix0 + ix1) / 2, handleY = Math.min(iy1 - 150, 1000);
    if (opts.double) {
      out.push({ t: 'line', pieces: [seg(mid, iy0, mid, iy1)], pen: 'edge' });
      out.push({ t: 'line', pieces: [seg(ix0, iy0, mid, handleY), seg(mid, handleY, ix0, iy1)], pen: 'hatch' });
      out.push({ t: 'line', pieces: [seg(ix1, iy0, mid, handleY), seg(mid, handleY, ix1, iy1)], pen: 'hatch' });
    } else {
      const hingeX = opts.swing === 'end' ? ix1 : ix0, latchX = opts.swing === 'end' ? ix0 : ix1;
      out.push({ t: 'line', pieces: [seg(hingeX, iy0, latchX, handleY), seg(latchX, handleY, hingeX, iy1)], pen: 'hatch' });
      const hx = latchX + (hingeX > latchX ? 90 : -90);
      out.push({ t: 'line', pieces: [seg(hx, handleY - 25, hx, handleY + 25)], pen: 'edge' });
    }
  }
  return out;
}
