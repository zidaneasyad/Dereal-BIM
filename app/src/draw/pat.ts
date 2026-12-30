/** Reads .pat files, the hatch format of AutoCAD, Revit and Rhino: rows of "angle, x, y, shift, spacing, dash, gap, ...". */
import type { HatchRecord } from '../contracts';

export type Loaded = Pick<HatchRecord, 'name' | 'size' | 'lines'>;

export function readPat(text: string): Loaded[] {
  const out: Loaded[] = [];
  let name = '', rows: number[][] = [], model: boolean | undefined, unit = 0;
  const close = () => {
    const good = rows.filter(r => r.length >= 5 && r.every(Number.isFinite) && r[4]);
    if (name && good.length) {
      const widest = Math.max(...good.map(r => Math.abs(r[4]!)));
      // Without a unit in the file: spacings under 1 only make sense in inches.
      const k = unit || (widest < 1 ? 25.4 : 1);
      out.push({
        name, size: model ?? widest * k > 12 ? 'real' : 'paper',
        lines: good.map(([angle, x, y, dx, dy, ...marks]) => {
          const a = angle! * Math.PI / 180, turn = dy! < 0 ? -1 : 1, dash: number[] = [];
          // Pen down and pen up take turns, starting with pen down. A 0 is a dot.
          let skip = 0;
          for (const m of marks) {
            if (m >= 0 === (dash.length % 2 === 0)) dash.push(Math.abs(m));
            else if (dash.length) dash[dash.length - 1]! += Math.abs(m);
            else skip = -m;
          }
          if (skip) { if (dash.length % 2) dash.push(skip); else if (dash.length) dash[dash.length - 1]! += skip; }
          else if (dash.length % 2) dash.push(0);
          return {
            angle: angle!, from: [(x! + skip * Math.cos(a)) * k, (y! + skip * Math.sin(a)) * k] as const, spacing: Math.abs(dy!) * k,
            ...(dx && { shift: dx * turn * k }), ...(dash.length > 1 && { dash: dash.map((d, i) => (i % 2 ? d : Math.max(d, widest * 0.03)) * k) }),
          };
        }),
      });
    }
    name = ''; rows = []; model = undefined;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(), note = /^;%\s*(UNITS|TYPE)\s*=\s*(\w+)/i.exec(line);
    if (note) { if (/units/i.test(note[1]!)) unit = /mm/i.test(note[2]!) ? 1 : 25.4; else model = /model/i.test(note[2]!); }
    else if (line.startsWith('*')) { close(); const [short, ...long] = line.slice(1).split(','); name = long.join(',').trim() || short!.trim(); }
    else if (line && !line.startsWith(';')) rows.push(line.split(';')[0]!.split(',').filter(p => p.trim()).map(Number));
  }
  close();
  return out;
}
