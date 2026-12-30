/**
 * Renders a small real-code SVG preview of any DrawStyle on one tiny building corner.
 * Uses the exact hidden-line, shadow, fade, tone, cut, and colour code as drawings on paper.
 * Zero DOM, zero element kind names.
 */
import type { DrawStyle, Pt, Solid } from '../contracts';
import { computeHidden, makeProjector, type HiddenCamera, type HiddenDrawing, type HiddenSolid, type P3 } from '../core/hidden';
import { faceShadows, sunDir, type ShadowReceiver } from '../core/shadow';
import { blendHex, inkAt, onWhite, widthAt } from './fade';
import { penColour } from './style';

const boxSolid = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat: string): Solid => ({
  solid: 'prism',
  mat,
  z: [z0, z1],
  region: [[
    { a: [x0, y0], b: [x1, y0], turn: 0 },
    { a: [x1, y0], b: [x1, y1], turn: 0 },
    { a: [x1, y1], b: [x0, y1], turn: 0 },
    { a: [x0, y1], b: [x0, y0], turn: 0 },
  ]],
});

// Generic corner geometry: base deck, two upright L-blocks (cut near top), one tall pillar, one small accent block.
const CORNER_SOLIDS: readonly HiddenSolid[] = [
  { id: 'p-base', solids: [boxSolid(-400, -400, 3200, 3000, -200, 0, 'm-base')] },
  { id: 'p-a', solids: [boxSolid(0, 0, 2600, 240, 0, 2400, 'm-a')] },
  { id: 'p-b', solids: [boxSolid(0, 240, 240, 2400, 0, 2400, 'm-a')] },
  { id: 'p-c', solids: [boxSolid(1400, 1200, 1850, 1650, 0, 2400, 'm-accent')] },
  { id: 'p-d', solids: [boxSolid(2100, 1600, 2700, 2200, 0, 900, 'm-accent')] },
];
const ALL_SOLIDS: readonly Solid[] = CORNER_SOLIDS.flatMap(s => s.solids);

const MAT_COL: Record<string, string> = {
  'm-base': '#e8e5df',
  'm-a': '#d6d4ce',
  'm-accent': '#c98a6b',
};

const CAM: HiddenCamera = {
  mode: 'iso',
  orbit: { around: 222, up: 34 },
  centre: [1200, 1100],
  centreZ: 800,
  scale: 68,
  size: [84, 56],
};

const CUT = { kind: 'z' as const, z: 1850 };

const drawingCache = new Map<string, HiddenDrawing>();
const svgCache = new Map<string, string>();

const n2 = (v: number) => String(Math.round(v * 100) / 100 + 0);

function drawingFor(style: DrawStyle): HiddenDrawing {
  const sh = style.shadow?.on && style.shadow.strength > 0 ? style.shadow : undefined;
  const key = sh ? `${sh.from}:${sh.up}` : 'default';
  let d = drawingCache.get(key);
  if (!d) {
    d = computeHidden(CORNER_SOLIDS, CAM, {
      cut: CUT,
      faces: true,
      space: true,
      ...(sh && { sun: sunDir(sh.from, sh.up) }),
    });
    drawingCache.set(key, d);
  }
  return d;
}

/** Returns an inline SVG string showing how this look renders one tiny building corner. */
export function lookPreviewSvg(style: DrawStyle): string {
  const key = JSON.stringify(style);
  const hit = svgCache.get(key);
  if (hit) return hit;

  const d = drawingFor(style);
  const proj = makeProjector(CAM);
  const W = 84, H = 56, cx = W / 2, cy = H / 2;
  const pt = (p: P3): Pt => {
    const o = proj.projectPoint(p);
    return [cx + o.x, cy - o.y];
  };
  const ringD = (pts: readonly Pt[]) => pts.length < 3 ? '' : `M${pts.map(p => `${n2(p[0])} ${n2(p[1])}`).join('L')}Z`;

  const paper = style.colour?.paper ?? '#ffffff';
  const fade = style.fade ?? 'off';
  const hasOnly = !!style.colour?.only?.length;
  const onlyAccent = hasOnly;
  const sh = style.shadow?.on && style.shadow.strength > 0 ? style.shadow : undefined;

  let near = Infinity, far = -Infinity;
  const away = (q: P3) => -(q[0] * proj.back[0] + q[1] * proj.back[1] + q[2] * proj.back[2]);
  if (fade !== 'off') {
    for (const l of d.lines) {
      const da = away(l.a3), db = away(l.b3);
      if (da < near) near = da; if (da > far) far = da;
      if (db < near) near = db; if (db > far) far = db;
    }
  }
  const depthT = (q: P3) => (far > near ? Math.max(0, Math.min(1, (away(q) - near) / (far - near))) : 0);

  let shadowMap: Map<number, readonly (readonly (readonly P3[])[])[]> | null = null;
  if (sh && !hasOnly) {
    const receivers: ShadowReceiver[] = [];
    d.faces.forEach((f, idx) => {
      if (!f.cut && f.tone !== 0 && f.rings3) receivers.push({ id: idx, n: f.normal, rings3: f.rings3 });
    });
    if (receivers.length) {
      shadowMap = faceShadows(ALL_SOLIDS, receivers, sh) as Map<number, readonly (readonly (readonly P3[])[])[]>;
    }
  }

  const out: string[] = [`<rect width="${W}" height="${H}" fill="${paper}"/>`];
  const darkHex = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex)
    && (0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16)) / 255 < 0.38;

  for (let idx = 0; idx < d.faces.length; idx++) {
    const f = d.faces[idx]!;
    const pd = f.rings.map(r => ringD(r.map(([x, y]) => [cx + x, cy - y] as Pt))).join('');
    if (!pd) continue;
    let fill: string;
    const isAccent = f.mat === 'm-accent';
    if (onlyAccent) {
      fill = isAccent ? (MAT_COL[f.mat] ?? '#c98a6b') : paper;
    } else if (f.cut) {
      fill = style.poche === 'colour' ? (style.cutColour ?? '#c63b32') : style.poche === 'white' ? '#ffffff' : style.poche === 'solid' ? '#161617' : '#d8d8dc';
    } else if (style.tone) {
      fill = [style.tone.dark, style.tone.light, style.tone.top][f.tone]!;
    } else {
      fill = '#ffffff';
    }
    out.push(`<path d="${pd}" fill="${fill}" stroke="${fill}" stroke-width="0.25"/>`);
    if (sh && !f.cut && f.tone !== 0 && shadowMap) {
      const shRegs = shadowMap.get(idx);
      if (shRegs) {
        const shCol = blendHex(fill, sh.colour, sh.strength);
        for (const regs of shRegs) {
          const sd = regs.map(rg => ringD(rg.map(pt))).join('');
          if (sd) out.push(`<path d="${sd}" fill="${shCol}"/>`);
        }
      }
    }
  }

  // Subtle surface hatching lines in the preview when surface3d is set.
  if (style.surface3d) {
    const hc = penColour(style, 'hatch', 'light');
    const hLines: string[] = [];
    for (let z = 300; z < 1800; z += 300) {
      const a = pt([0, 0, z]), b = pt([2600, 0, z]);
      hLines.push(`M${n2(a[0])} ${n2(a[1])}L${n2(b[0])} ${n2(b[1])}`);
    }
    if (hLines.length) out.push(`<path d="${hLines.join('')}" fill="none" stroke="${onWhite(hc, 0.55)}" stroke-width="0.4"/>`);
  }

  const edgeCol = penColour(style, 'edge', 'light');
  const cutCol = penColour(style, 'cut', 'light');
  const lightOnDark = style.colour?.lightOnDark;
  const paperDark = darkHex(paper);
  for (const l of d.lines) {
    const t = fade === 'off' ? 0 : depthT(l.a3);
    const baseW = l.kind === 'cut' ? style.pens.cut.width : l.kind === 'silhouette' ? style.pens.edge.width * 1.3 : style.pens.skin.width;
    const w = Math.max(0.35, widthAt(fade, baseW, t) * 2.1);
    const baseCol = l.kind === 'cut' ? cutCol : edgeCol;
    const col = lightOnDark && (paperDark || (l.kind === 'edge' && style.tone && darkHex(style.tone.dark)))
      ? lightOnDark
      : onWhite(baseCol, inkAt(fade, t));
    out.push(`<path d="M${n2(cx + l.a[0])} ${n2(cy - l.a[1])}L${n2(cx + l.b[0])} ${n2(cy - l.b[1])}" fill="none" stroke="${col}" stroke-width="${n2(w)}" stroke-linecap="round"/>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${out.join('')}</svg>`;
  if (svgCache.size > 64) svgCache.clear();
  svgCache.set(key, svg);
  return svg;
}
