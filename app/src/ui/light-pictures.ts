/** What the pixel light draws for a tool, by the element it makes. All of them are here, so nothing in the elements knows about the light. No picture, no reaction. */
import { type Dots, onLine, rows } from './pixels';

/** use: once when I take the tool and when I place one. eighth: at each eighth one. */
export const PICTURES: { readonly [kind: string]: { readonly use: Dots; readonly eighth?: Dots } | undefined } = {
  wall: { use: (x, y, t) => (y > 1 && y < 6 && x > 5 && x < 6 + t * 43 && !((y === 3 && x % 4 === 1) || (y === 5 && x % 4 === 3)) ? 1 : 0) },
  column: {
    use: (x, y, t) => { const d = Math.max(Math.abs(x - 20), Math.abs(y - 3)); return d <= Math.min(2, t * 8) ? 1 : d === Math.round(3 + t * 9) ? 0.5 : 0; },
    eighth: rows(9, '..........###..........', '.......###...###.......', '....###.........###....', '#######################', '.#.#..#..#..#..#..#.#..', '.#.#..#..#..#..#..#.#..', '#######################'),
  },
  door: { use: (x, y, t) => { const a = Math.min(1, t * 1.6) * 1.15; return onLine(x, y, 17, 6, 17 + 6 * Math.sin(a), 6 - 6 * Math.cos(a)) || (y === 6 && ((x < 17 && x > 9) || (x > 23 && x < 32)) ? 1 : 0); } },
  window: { use: (x, y, t) => ((y === 2 || y === 4) && Math.abs(x - 20) < t * 14 ? 1 : y > 0 && y < 6 && ((x > 4 && x < 8) || (x > 32 && x < 36)) ? 0.8 : 0) },
  beam: { use: (x, y, t) => (y < 2 && x > 9 && x < 10 + t * 35 && x < 32 ? 1 : y > 1 && (x === 10 || x === 11 || x === 30 || x === 31) ? 0.6 : 0) },
  slab: { use: (x, y, t) => (y > 4 && Math.abs(x - 20) < t * 22 ? 1 : 0) },
  roof: { use: (x, y, t) => (Math.abs(x - 20) < t * 20 && y === Math.round(Math.abs(x - 20) * 0.45) ? 1 : 0) },
  stair: { use: (x, y, t) => { const k = Math.floor((x - 8) / 4), go = t * 30 + 8, up = 6 - Math.floor((go - 8) / 4); return x > 7 && x < 33 && y === 6 - k ? 1 : Math.round(go) === x && (y === up - 1 || y === up - 2) ? 1 : 0; } },
  zone: { use: (x, y, t) => (((x === 8 || x === 32) || ((y === 0 || y === 6) && x > 7 && x < 33)) && (x + y + Math.floor(t * 14)) % 4 < 2 ? 1 : 0) },
  object: { use: rows(17, '#......', '#......', '#......', '#######', '#.....#', '#.....#', '#.....#') },
};
