import type { FormatMigration, Settings } from '../contracts';

export const VERSION = 1;
/** For a short while a hanging or climbing plant stood on a point; now it grows along a line. */
const WIDE: Readonly<Record<string, number>> = { 'lee-kuan-yew': 2000, dollar: 2600 };
const alongLine: FormatMigration = {
  from: 1,
  run(line) {
    const set = line.set as Settings | undefined, shape = line.shape as unknown as { at?: readonly [number, number]; angle?: number } | undefined, usual = WIDE[String(set?.species)];
    if (line.k !== 'plant' || !usual || !shape?.at) return line;
    const { crown, fallen: _f, shade: _s, ...rest } = set!, a = (shape.angle ?? 0) * Math.PI / 180, half = (Number(crown) || usual) / 2, at = (t: number) => [Math.round(shape.at![0] + Math.cos(a) * t), Math.round(shape.at![1] + Math.sin(a) * t)];
    return { ...line, k: 'vine', shape: { base: 'path', pts: [at(-half), at(half)] }, set: { ...rest, toward: 'left' } } as unknown as Settings;
  },
};
const steps: readonly FormatMigration[] = [alongLine];
export const migrate = (line: Settings, from: number): Settings =>
  steps.filter(s => s.from >= from).reduce((l, s) => s.run(l), line);
