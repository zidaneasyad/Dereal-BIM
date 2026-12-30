/** A small PDF writer: vector lines in true paper millimetres, built-in Helvetica, JPEG pictures, deflated streams. */
import type { Cmd } from '../draw/paths';
import type { Mm } from '../contracts';
import { textWidth, type Op } from './paper';

export interface Page { readonly size: readonly [Mm, Mm]; readonly ops: readonly Op[] }

const PT = 72 / 25.4;
const n = (v: number) => String(Math.round(v * 1000) / 1000 + 0);
const rgb = (c: string) => [1, 3, 5].map(i => n(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ');

/** WinAnsi, as a PDF hex string. */
const HIGH: Record<string, number> = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '−': 0x2d };
const hex = (text: string) => '<' + [...text].map(c => {
  const code = c.charCodeAt(0);
  return (HIGH[c] ?? ((code >= 32 && code < 127) || (code >= 160 && code < 256) ? code : 63)).toString(16).padStart(2, '0');
}).join('') + '>';

/** Path operators. Arcs become Bezier curves of at most 90 degrees each. */
function path(cmds: readonly Cmd[]): string {
  let out = '', x = NaN, y = NaN;
  const to = (op: 'm' | 'l', a: number, b: number) => { out += `${n(a)} ${n(b)} ${op}\n`; x = a; y = b; };
  for (const c of cmds) {
    if (c[0] === 'Z') out += 'h\n';
    else if (c[0] === 'C') { out += `${n(c[1])} ${n(c[2])} ${n(c[3])} ${n(c[4])} ${n(c[5])} ${n(c[6])} c\n`; x = c[5]; y = c[6]; }
    else if (c[0] !== 'A') to(c[0] === 'M' ? 'm' : 'l', c[1], c[2]);
    else {
      const [, cx, cy, r, a0, a1] = c, parts = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2))), d = (a1 - a0) / parts, k = 4 / 3 * Math.tan(d / 4) * r;
      let px = cx + r * Math.cos(a0), py = cy + r * Math.sin(a0);
      if (!(Math.abs(px - x) < 1e-3 && Math.abs(py - y) < 1e-3)) to(Number.isNaN(x) ? 'm' : 'l', px, py);
      for (let i = 1; i <= parts; i++) {
        const s = a0 + d * (i - 1), e = a0 + d * i, ex = cx + r * Math.cos(e), ey = cy + r * Math.sin(e);
        out += `${n(px - k * Math.sin(s))} ${n(py + k * Math.cos(s))} ${n(ex + k * Math.sin(e))} ${n(ey - k * Math.cos(e))} ${n(ex)} ${n(ey)} c\n`;
        px = x = ex; py = y = ey;
      }
    }
  }
  return out;
}

function content(ops: readonly Op[], images: Extract<Op, { t: 'image' }>[]): string {
  let out = '';
  for (const op of ops) {
    if (op.t === 'fill') out += `${rgb(op.colour)} rg\n${path(op.cmds)}f\n`;
    else if (op.t === 'stroke') out += `${rgb(op.colour)} RG ${n(op.width)} w ${op.cap ?? 0} J [${(op.dash ?? []).map(n).join(' ')}] 0 d\n${path(op.cmds)}S\n`;
    else if (op.t === 'clip') out += `q\n${path(op.cmds)}W n\n${content(op.ops, images)}Q\n`;
    else if (op.t === 'image') {
      if (!op.jpeg) continue;
      out += `q ${n(op.size[0])} 0 0 ${n(op.size[1])} ${n(op.at[0])} ${n(op.at[1])} cm /I${images.length} Do Q\n`;
      images.push(op);
    } else {
      const a = (op.angle ?? 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const back = op.align === 'centre' ? 0.5 : op.align === 'right' ? 1 : 0, w = textWidth(op.text, op.size, op.bold) * back;
      out += `${rgb(op.colour)} rg BT /F${op.bold ? 2 : 1} ${n(op.size)} Tf ${n(cos)} ${n(sin)} ${n(-sin)} ${n(cos)} ${n(op.at[0] - w * cos)} ${n(op.at[1] - w * sin)} Tm ${hex(op.text)} Tj ET\n`;
    }
  }
  return out;
}

const bytes = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
const deflate = async (s: string) => new Uint8Array(await new Response(new Blob([bytes(s)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

export async function pdf(pages: readonly Page[]): Promise<Blob> {
  /** Object k is objects[k - 1]: its dictionary and, for a stream, its bytes. */
  const objects: [string, Uint8Array?][] = [['<< /Type /Catalog /Pages 2 0 R >>'], ['']];
  const add = (dict: string, data?: Uint8Array) => objects.push([dict, data]);
  const font = (name: string) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
  const fonts = `/Font << /F1 ${font('Helvetica')} 0 R /F2 ${font('Helvetica-Bold')} 0 R >>`;
  const kids: number[] = [];
  for (const p of pages) {
    const images: Extract<Op, { t: 'image' }>[] = [];
    // Everything inside is written in paper mm.
    const data = await deflate(`${PT.toFixed(9)} 0 0 ${PT.toFixed(9)} 0 0 cm\n${content(p.ops, images)}`);
    const body = add(`<< /Filter /FlateDecode /Length ${data.length} >>`, data);
    const pictures = images.map((i, k) => `/I${k} ${add(`<< /Type /XObject /Subtype /Image /Width ${i.px![0]} /Height ${i.px![1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${i.jpeg!.length} >>`, i.jpeg)} 0 R`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(p.size[0] * PT)} ${n(p.size[1] * PT)}] /Resources << ${fonts} /XObject << ${pictures.join(' ')} >> >> /Contents ${body} 0 R >>`));
  }
  objects[1] = [`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] >>`];

  const out: Uint8Array[] = [], at: number[] = [];
  let length = 0;
  const write = (b: Uint8Array) => { out.push(b); length += b.length; };
  write(bytes('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'));
  objects.forEach(([dict, data], i) => {
    at.push(length);
    write(bytes(`${i + 1} 0 obj\n${dict}\n`));
    if (data) { write(bytes('stream\n')); write(data); write(bytes('\nendstream\n')); }
    write(bytes('endobj\n'));
  });
  const xref = length;
  write(bytes(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return new Blob(out as BlobPart[], { type: 'application/pdf' });
}
