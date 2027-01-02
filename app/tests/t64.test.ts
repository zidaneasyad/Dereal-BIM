import { expect, test } from 'vitest';
import type { PlanItem } from '../src/contracts';
import { prepare } from '../src/draw/paths';
import { palettes } from '../src/draw/style';
import { styles } from '../src/library/start';
import { paperSize } from '../src/sheet/paper';
import { pdf } from '../src/sheet/pdf';
import { planOps } from '../src/sheet/view';
import { THEMES } from '../src/themes/list';
import { onScreen, skinOf, worn } from '../src/themes/now';
import { Icon, PATHS } from '../src/ui/icons';

const sets = import.meta.glob<Record<string, string>>('../src/themes/*/icons.ts', { import: 'icons', eager: true });
const fonts = Object.keys(import.meta.glob('../src/themes/*/*.woff2')), licences = Object.keys(import.meta.glob('../src/themes/*/*-OFL.txt', { query: '?raw' }));
const ids = Object.keys(sets).map((p) => p.split('/').at(-2)!);
// Vitest hands out empty style sheets, so they are read from the disk.
const { readFileSync } = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(path: string, as: 'utf8'): string };
const light = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
/** Words on what they stand on. */
const PAIRS = [['ink', 'surface'], ['ink-2', 'surface'], ['ink', 'field'], ['ink-2', 'field'], ['ink', 'hover'], ['ink-2', 'hover'], ['ink', 'ground'], ['ink-2', 'ground'], ['ink', 'pressed'], ['on-accent', 'accent'], ['accent-ink', 'surface'], ['warn', 'warn-soft'], ['warn', 'surface']] as const;

test('every theme of the list has its folder, readable words, and a licence next to each font', () => {
  expect(ids.sort()).toEqual(Object.keys(THEMES).sort());
  for (const id of ids) {
    const css = readFileSync(`src/themes/${id}/look.css`, 'utf8');
    const token = (n: string): string => new RegExp(`--${n}:(#[0-9a-f]{6})`).exec(css)?.[1] ?? (n === 'accent-ink' ? token('accent') : '');
    for (const [a, b] of PAIRS) expect(contrast(token(a), token(b)), `${id}: ${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  }
  for (const f of fonts) expect(licences).toContain(f.replace('.woff2', '-OFL.txt'));
});

test('a theme only uses names the app has, and what it lacks falls back', () => {
  for (const id of ids) {
    const icons = sets[`../src/themes/${id}/icons.ts`]!;
    expect(Object.keys(icons).filter((n) => !PATHS[n]), id).toEqual([]);
    console.log(`${id}: ${Object.keys(icons).length} own icons; normal: ${Object.keys(PATHS).filter((n) => !icons[n]).join(' ')}`);
  }
  const drawn = (name: string) => JSON.stringify(Icon({ name, of: { mode: 'light', icons: { wall: '<path d="M1 1"/>' } } }).props);
  expect(drawn('wall')).toContain('M1 1');
  expect(drawn('chev')).toContain(JSON.stringify(PATHS['chev']).slice(1, -1));
});

test('the same drawing gives the same PDF in every theme, and only the screen changes', async () => {
  const style = styles[0]!, size = paperSize({ paper: 'A3' });
  const items: PlanItem[] = [{ t: 'line', pieces: [{ a: [0, 0], b: [1000, 0], turn: 0 }], pen: 'edge' }, { t: 'line', pieces: [{ a: [0, 0], b: [0, 900], turn: 0 }], pen: 'cut' }];
  const print = async () => (await pdf([{ size, ops: planOps([prepare(items, { scale: 50, style, hatchOf: () => ({ id: 'none' }) })], style, 50, [500, 0], [100, 100]) }])).text();
  const plain = await print();
  for (const id of ids) {
    worn.value = { id, skin: await skinOf(id) };
    expect(onScreen('light').canvas).not.toBe(palettes.light.canvas);
    expect(await print(), id).toBe(plain);
  }
  worn.value = { id: 'system', skin: null };
});
