import { expect, test } from 'vitest';
import { palettes } from '../src/draw/style';
import { BLUE, contrast, dye } from '../src/themes/accent';

test('any accent can be read, in light and dark, and stays apart from the own line', () => {
  for (const hex of ['#7a3fd1', '#c22f86', '#c2540a', '#2c7a3f', '#0b7480', '#ffff00', '#000000', '#ffffff', '#ff0000', '#00ff00', '#808080', '#d9730d'])
    for (const t of ['light', 'dark'] as const) {
      const d = dye(hex, t)!;
      expect(contrast(d.css['--accent']!, t === 'dark' ? '#2b2b2e' : '#ffffff'), `${hex} ${t}`).toBeGreaterThan(3.9);
      expect(contrast(d.css['--accent']!, palettes[t].canvas), `${hex} ${t}`).toBeGreaterThan(4.4);
      expect(contrast(d.css['--accent']!, d.css['--on-accent']!), `${hex} ${t}`).toBeGreaterThan(4.5);
      expect(d.canvas.refLine).not.toBe(d.canvas.accent);
    }
  expect(dye('#c2540a', 'light')!.canvas.refLine).toBe(BLUE);
  expect(dye(BLUE, 'dark')).toBeNull();
});
