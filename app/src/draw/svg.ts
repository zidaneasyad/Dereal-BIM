/** The drawing as an SVG picture, without a browser. Paper colours and true paper line widths. */
import type { HatchId, Id, PlanItem, SvgApi } from '../contracts';
import { inkAt, onWhite, widthAt } from './fade';
import { merged, prepare, type Cmd, type Look, type Sheet } from './paths';
import { fillColour, fillOrder, fillPass, penColour, penOrder } from './style';

const n = (v: number) => String(Math.round(v * 100) / 100 + 0);
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** hatchOf: the hatch of a material. Without it every cut has plain 45 degree lines. */
export function createSvg(hatchOf: Look['hatchOf'] = () => ({ id: 'diagonal' as HatchId }), surfaceOf?: Look['surfaceOf'], matColourOf?: Look['matColourOf']): SvgApi {
  return {
    picture(items: ReadonlyMap<Id, readonly PlanItem[]>, box, style, { scale, ids, widthPx }) {
      const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
      const X = (x: number) => n(x - x0), Y = (y: number) => n(y1 - y);
      const d = (cmds: readonly Cmd[]) => cmds.map(c => {
        if (c[0] === 'Z') return 'Z';
        if (c[0] === 'C') return `C${X(c[1])} ${Y(c[2])} ${X(c[3])} ${Y(c[4])} ${X(c[5])} ${Y(c[6])}`;
        if (c[0] !== 'A') return `${c[0]}${X(c[1])} ${Y(c[2])}`;
        // y is turned over, so a left turn (end > start) is sweep 0.
        const [, cx, cy, r, a0, a1] = c;
        return `A${n(r)} ${n(r)} 0 ${Math.abs(a1 - a0) > Math.PI ? 1 : 0} ${a1 > a0 ? 0 : 1} ${X(cx + r * Math.cos(a1))} ${Y(cy + r * Math.sin(a1))}`;
      }).join('');
      const min = 0.6 * w / widthPx;
      const path = (id: Id, cmds: readonly Cmd[], paint: string) => `<path data-id="${esc(id)}" d="${d(cmds)}" ${paint}/>`;
      const stroke = (colour: string, width: number, dash?: readonly number[], more = '') =>
        `fill="none" stroke="${colour}" stroke-width="${n(Math.max(min, width * scale))}"${dash ? ` stroke-dasharray="${dash.map(v => n(v * scale)).join(' ')}"` : ''}${more}`;

      const sheets = [...items].map(([id, list]): [Id, Sheet] => [id, prepare(list, { scale, style, hatchOf, surfaceOf, elId: id, matColourOf })]);
      const out: string[] = [`<rect width="${n(w)}" height="${n(h)}" fill="${style.colour?.paper ?? '#ffffff'}"/>`];
      for (const kind of fillOrder)
        for (const [id, s] of sheets) for (const f of s.fills) if (fillPass(f) === kind && !f.over) out.push(path(id, f.cmds, `fill="${fillColour(f, 'light')}"`));
      for (const [id, s] of sheets) for (const q of s.hatches)
        out.push(path(id, q.cmds, stroke(penColour(style, 'hatch', 'light'), style.pens.hatch.width, undefined, ' stroke-linecap="round"')));
      for (const role of penOrder) {
        const pen = style.pens[role], colour = penColour(style, role, 'light'), fade = style.fade ?? 'off';
        for (const [id, s] of sheets) for (const l of s.lines) if (l.pen === role && !l.over) {
          const col = fade !== 'off' && l.depth !== undefined ? onWhite(colour, inkAt(fade, l.depth)) : colour;
          const wid = fade !== 'off' && l.depth !== undefined ? widthAt(fade, pen.width, l.depth) : pen.width;
          out.push(path(id, l.cmds, stroke(col, wid, pen.dash, ' stroke-linecap="square"')));
        }
        if (role !== 'cut' || merged(scale, style) || !sheets.some(([, s]) => s.inside.length)) continue;
        const clip = sheets.flatMap(([, s]) => s.fills.filter(f => f.fill === 'cut').flatMap(f => f.cmds));
        out.push(`<clipPath id="core"><path d="${d(clip)}"/></clipPath><g clip-path="url(#core)">`);
        for (const [id, s] of sheets) if (s.inside.length) out.push(path(id, s.inside, stroke(colour, pen.width * 2, pen.dash, ' stroke-linecap="square"')));
        out.push('</g>');
      }
      for (const kind of ['white', 'cut'] as const)
        for (const [id, s] of sheets) for (const f of s.fills) if (f.over && f.fill === kind) out.push(path(id, f.cmds, `fill="${fillColour(f, 'light')}"`));
      for (const role of penOrder)
        for (const [id, s] of sheets) for (const l of s.lines) if (l.over && l.pen === role) out.push(path(id, l.cmds, stroke(penColour(style, role, 'light'), style.pens[role].width, style.pens[role].dash)));
      const text = (x: number, y: number, size: number, anchor: string, angle: number, t: string, bold?: boolean) =>
        `<text x="${X(x)}" y="${Y(y)}" font-size="${n(size)}" text-anchor="${anchor}" font-family="Segoe UI, sans-serif" fill="${penColour(style, 'cut', 'light')}"${bold ? ' font-weight="600"' : ''}${angle ? ` transform="rotate(${n(-angle)} ${X(x)} ${Y(y)})"` : ''}>${esc(t)}</text>`;
      for (const [, s] of sheets) for (const t of s.texts)
        out.push(text(t.at[0], t.at[1], t.size * scale, t.align === 'left' ? 'start' : t.align === 'right' ? 'end' : 'middle', t.angle, t.text, t.bold));
      if (ids) for (const [id, { box: b }] of sheets) if (b[0] <= b[2]) out.push(text((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 2.5 * scale, 'middle', 0, id));
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(widthPx)}" height="${n(widthPx * h / w)}" viewBox="0 0 ${n(w)} ${n(h)}">${out.join('')}</svg>`;
    },
  };
}
export const svg: SvgApi = createSvg();
