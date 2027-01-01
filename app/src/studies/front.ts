/** Draws a crisp front-elevation thumbnail of an opening (door/window) using PlanItem lines in mm [0..width, 0..height]. */
import type { Piece, PlanItem } from '../contracts';
import { barsIn } from '../core/edit/openings';

const seg = (x0: number, y0: number, x1: number, y1: number): Piece => ({ a: [x0, y0], b: [x1, y1], turn: 0 });
const rect = (x0: number, y0: number, x1: number, y1: number): Piece[] => [
  seg(x0, y0, x1, y0), seg(x1, y0, x1, y1), seg(x1, y1, x0, y1), seg(x0, y1, x0, y0),
];

export interface OpeningFrontOpts {
  readonly sill?: boolean;
  readonly frame?: number;
  readonly double?: boolean;
  readonly leaf?: string;
  readonly swing?: 'start' | 'end';
  readonly panes?: number;
  readonly panelType?: string;
  /** Glazing bars of a window, or the leaf fill of a door: 'glass' has a border and no bars. */
  readonly bars?: string;
}

export function openingFront(width: number, height: number, opts: OpeningFrontOpts = {}): PlanItem[] {
  const w = Math.max(100, width), h = Math.max(100, height), f = Math.min(opts.frame ?? 55, w / 6, h / 6);
  const out: PlanItem[] = [{ t: 'line', pieces: rect(0, 0, w, h), pen: 'cut' }];
  const glazed = (x0: number, y0: number, x1: number, y1: number) => { for (const [a, b, c, d] of barsIn(opts.bars ?? 'none', [x0, x1, y0, y1])) out.push({ t: 'line', pieces: rect(a, c, b, d), pen: 'skin' }); };
  const ix0 = f, iy0 = opts.sill ? f : 0, ix1 = w - f, iy1 = h - f;
  out.push({ t: 'line', pieces: rect(ix0, iy0, ix1, iy1), pen: 'edge' });

  if (opts.sill) {
    out.push({ t: 'line', pieces: [seg(-40, 0, w + 40, 0)], pen: 'cut' });
    const panes = Math.max(1, opts.panes ?? (w >= 1400 ? 2 : 1));
    const pw = (ix1 - ix0) / panes;
    for (let i = 1; i < panes; i++) {
      const mx = ix0 + pw * i;
      out.push({ t: 'line', pieces: [seg(mx, iy0, mx, iy1)], pen: 'edge' });
    }
    const pType = opts.panelType ?? 'casement';
    for (let i = 0; i < panes; i++) {
      const px0 = ix0 + pw * i + 35, px1 = ix0 + pw * (i + 1) - 35;
      const py0 = iy0 + 35, py1 = iy1 - 35;
      if (px1 <= px0 + 20 || py1 <= py0 + 20) continue;
      out.push({ t: 'line', pieces: rect(px0, py0, px1, py1), pen: 'skin' });
      glazed(px0, py0, px1, py1);
      const midX = (px0 + px1) / 2, midY = (py0 + py1) / 2;
      if (pType === 'casement') {
        const low = (i % 2 === 0) === (opts.swing !== 'end');
        const hx = low ? px0 : px1, lx = low ? px1 : px0;
        out.push({ t: 'line', pieces: [seg(hx, py0, lx, midY), seg(lx, midY, hx, py1)], pen: 'hatch' });
      } else if (pType === 'top-hung') {
        out.push({ t: 'line', pieces: [seg(px0, py1, midX, py0), seg(midX, py0, px1, py1)], pen: 'hatch' });
      } else if (pType === 'sliding') {
        const dir = i % 2 === 0 ? 1 : -1, span = Math.min(180, (px1 - px0) * 0.35);
        out.push({ t: 'line', pieces: [seg(midX - dir * span, midY, midX + dir * span, midY), seg(midX + dir * span, midY, midX + dir * (span - 45), midY + 35), seg(midX + dir * span, midY, midX + dir * (span - 45), midY - 35)], pen: 'hatch' });
      }
    }
  } else {
    const leaf = opts.leaf ?? (opts.double ? 'double' : 'single');
    if (leaf === 'none') return out;
    const mid = (ix0 + ix1) / 2, handleY = Math.min(iy1 - 150, 1000);
    if (opts.bars && opts.bars !== 'solid') {
      const n = leaf === 'double' ? 2 : leaf === 'folding' ? 4 : 1, lw = (ix1 - ix0) / n, b = Math.min(100, lw / 4);
      for (let i = 0; i < n; i++) {
        const r = [ix0 + lw * i + b, iy0 + 200, ix0 + lw * (i + 1) - b, iy1 - b] as const;
        out.push({ t: 'line', pieces: rect(...r), pen: 'skin' });
        glazed(...r);
      }
    }
    if (leaf === 'double') {
      out.push({ t: 'line', pieces: [seg(mid, iy0, mid, iy1)], pen: 'edge' });
      out.push({ t: 'line', pieces: [seg(ix0, iy0, mid, handleY), seg(mid, handleY, ix0, iy1)], pen: 'hatch' });
      out.push({ t: 'line', pieces: [seg(ix1, iy0, mid, handleY), seg(mid, handleY, ix1, iy1)], pen: 'hatch' });
    } else if (leaf === 'sliding') {
      const dir = opts.swing === 'end' ? -1 : 1, span = Math.min(260, (ix1 - ix0) * 0.32), cy = (iy0 + iy1) / 2;
      out.push({ t: 'line', pieces: [seg(mid - dir * span, cy, mid + dir * span, cy), seg(mid + dir * span, cy, mid + dir * (span - 60), cy + 45), seg(mid + dir * span, cy, mid + dir * (span - 60), cy - 45)], pen: 'hatch' });
    } else if (leaf === 'folding') {
      const n = 4, sw = (ix1 - ix0) / n;
      for (let i = 1; i < n; i++) out.push({ t: 'line', pieces: [seg(ix0 + sw * i, iy0, ix0 + sw * i, iy1)], pen: 'edge' });
      for (let i = 0; i < n; i += 2) {
        const ax = ix0 + sw * i, bx = ax + sw, cx = bx + sw, cy = (iy0 + iy1) / 2;
        out.push({ t: 'line', pieces: [seg(ax, iy0, bx, cy), seg(bx, cy, cx, iy0)], pen: 'hatch' });
      }
    } else {
      const hingeX = opts.swing === 'end' ? ix1 : ix0, latchX = opts.swing === 'end' ? ix0 : ix1;
      out.push({ t: 'line', pieces: [seg(hingeX, iy0, latchX, handleY), seg(latchX, handleY, hingeX, iy1)], pen: 'hatch' });
      const hx = latchX + (hingeX > latchX ? 90 : -90);
      out.push({ t: 'line', pieces: [seg(hx, handleY - 25, hx, handleY + 25)], pen: 'edge' });
    }
  }
  return out;
}
