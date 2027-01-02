/** The pixel light itself: dots, a pair of eyes, and time. It knows nothing of the app, and asks for a frame only while something changes. */
/** One dot of the light: how bright it is, 0 to 1. t runs from 0 to 1, chance is a number of its own for each dot. */
export type Dots = (x: number, y: number, t: number, chance: number) => number;
/** A drawing in rows, # is a dot. */
export const rows = (x0: number, ...r: readonly string[]): Dots => (x, y) => (r[y]?.[x - x0] === '#' ? 1 : 0);
/** Is this dot on the line from a to b? */
export const onLine = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const u = bx - ax, v = by - ay, q = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1)));
  return Math.hypot(x - ax - u * q, y - ay - v * q) < 0.62 ? 1 : 0;
};

export const W = 41, H = 7;
export type Ink = 'ink' | 'accent' | 'amber' | 'red';
/** ms: how long. until: it goes on, a second at a time, until this says so. */
export interface Step { readonly f: Dots; readonly ms: number; readonly ink?: Ink; until?(): boolean }

/** Seven rows of five dots for each letter, a row is one digit of base 32. */
const LETTERS: { readonly [c: string]: string } = { A: 'ehhvhhh', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', P: 'uhhuggg', S: 'fgge11u', V: 'hhhhha4', '%': 'pq248bj', L: 'ggggggv', T: 'v444444', M: 'hrllhhh', '.': '0000004', '?': 'eh16404', '✓': '012k800', '!': '4444404', 0: 'ehjlphe', 1: '4c4444e', 2: 'eh168gv', 3: 'u11e11u', 4: '26aiv22', 5: 'vgu11he', 6: 'egguhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf11e' };
export const text = (s: string, x0 = Math.round((W - s.length * 6 + 1) / 2)): Dots => (x, y) => {
  const c = (x - x0) % 6, row = x < x0 || c > 4 ? undefined : LETTERS[s[(x - x0 - c) / 6] ?? '']?.[y];
  return row && parseInt(row, 32) >> (4 - c) & 1 ? 1 : 0;
};
export const sweep: Dots = (x, _, t) => Math.max(0, 1 - Math.abs(x - (t * 1.3 - 0.15) * W) / 5);

const WALKER = [rows(0, '', '', '.#.', '.#.', '###', '.#.', '#.#'), rows(0, '', '', '.#.', '.#.', '###', '.#.', '.#.')] as const;
const Z = rows(0, '###', '.#.', '###');

export interface Light {
  /** Shows these one after the other, in place of what it shows now. */
  show(...steps: readonly Step[]): void;
  /** Something I do: a short answer, when it is alive. */
  react(f: Dots, ms?: number, ink?: Ink): void;
  /** Where the pointer is, from -1 to 1. */
  look(x: number, y: number): void;
  /** I am here, so it stays awake. */
  here(): void;
  /** The colours changed: once more, in the new ones. */
  fresh(): void;
  tap(): void;
  stop(): void;
}
/** open: whether it has anything to show. late: it is night. */
export function makeLight(o: { paint(v: Float32Array, ink: Ink): void; open(on: boolean): void; readonly alive: boolean; late?(): boolean }): Light {
  const v = new Float32Array(W * H), chance = v.map(() => Math.random());
  let steps: Step[] = [], now: Step | null = null, began = 0, frame = 0, over = false;
  let lid = false, nap = false, ex = 0, ey = 0, blinking: Timer, sleeping: Timer, walking: Timer, taps: number[] = [];

  const eyes: Dots = (x, y) => {
    for (const side of [12, 20]) {
      const a = x - side - Math.round(ex * 12);
      if (a < 0 || a > 4 || y < 1 || y > 5) continue;
      if (nap || lid) return y === 4 ? (nap ? 0.45 : 1) : 0;
      if ((a === 0 || a === 4) && (y === 1 || y === 5)) return 0;
      const px = ex > 0.15 ? 2 : 1, py = ey > 0.2 ? 3 : 2;
      return a >= px && a < px + 2 && y >= py && y < py + 2 ? 0 : 1;
    }
    return 0;
  };
  const ask = () => { if (!over) frame ||= requestAnimationFrame(step); };
  function step(at: number) {
    frame = 0;
    // A step that took too long doesn't eat the next one.
    if (now && (now.until ? now.until() : at - began >= now.ms)) { now = null; began = at; }
    if (!now && steps.length) { now = steps.shift()!; began = at; }
    const t = now ? (at - began) / now.ms % (now.until ? 1 : Infinity) : 0;
    let busy = !!now;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const to = now ? now.f(x, y, Math.min(1, t), chance[i]!) : o.alive ? eyes(x, y, 0, 0) : 0, d = to - v[i]!;
      // It lights up fast and fades dot by dot.
      if (Math.abs(d) < 0.02) v[i] = to; else { v[i]! += d * (d > 0 ? 0.48 : 0.22 * (0.5 + chance[i]!)); busy = true; }
    }
    if (now) ink = now.ink ?? 'ink';
    o.paint(v, ink);
    if (busy) ask(); else { ink = 'ink'; o.paint(v, ink); if (!o.alive) o.open(false); }
  }
  let ink: Ink = 'ink';
  const show = (...list: readonly Step[]) => { if (over) return; steps = [...list]; now = null; o.open(true); ask(); };
  const blink = () => {
    clearTimeout(blinking);
    blinking = setTimeout(() => { lid = true; ask(); blinking = setTimeout(() => { lid = false; ask(); blink(); }, 130); }, 2200 + Math.random() * 3800);
  };
  function sleep() {
    clearTimeout(blinking);
    blinking = undefined;
    lid = false;
    nap = true;
    show(...(o.late?.() ? [{ f: text('SLEEP?'), ms: 1800 }] : []), { ms: 4200, f: (x, y, t, c) => { const u = t * 3 % 1; return Math.max(eyes(x, y, t, c), Z(x - 30 - Math.round(u * 5), y - 4 + Math.round(u * 5), t, c) * (1 - u * 0.7)); } });
    walking = setTimeout(() => show({ ms: 5200, f: (x, y, t, c) => { const X = Math.round(t * 50) - 5; return WALKER[Math.floor(t * 40) % 2]!(x - X, y, t, c) || (y === 6 && x < X && x % 6 === 1 ? 0.35 : 0); } }), 9000);
  }
  function here() {
    if (!o.alive || over) return;
    clearTimeout(sleeping);
    clearTimeout(walking);
    if (nap) { nap = false; if (!now?.until) { now = null; steps = []; } ask(); }
    if (!blinking) blink();
    sleeping = setTimeout(sleep, 12000);
  }
  const react: Light['react'] = (f, ms = 900, ink) => { if (!o.alive || now?.until) return; here(); show({ f, ms, ink }); };
  /** Game of life, for who taps it five times. */
  const life = () => {
    let a = v.map(() => +(Math.random() < 0.38)), at = 0;
    react((x, y, t) => {
      const k = Math.floor(t * 70);
      if (k !== at) { at = k; a = a.map((c, i) => { let n = 0; for (const q of [-1, 0, 1]) for (const w of [-1, 0, 1]) if (q || w) n += a[((Math.floor(i / W) + q + H) % H) * W + (i % W + w + W) % W]!; return +(n === 3 || (!!c && n === 2)); }); }
      return a[y * W + x]!;
    }, 9000, 'accent');
  };
  o.open(o.alive);
  if (o.alive) { ask(); here(); }
  return {
    show, react, here, fresh: ask,
    look(x, y) { const a = Math.round(x * 10) / 10, b = Math.round(y * 3) / 3; if (a !== ex || b !== ey) { ex = a; ey = b; if (!now) ask(); } here(); },
    tap() {
      const t = performance.now();
      taps = [...taps.filter((q) => t - q < 1600), t];
      if (taps.length > 4) { taps = []; life(); return; }
      react((x, y) => { for (const side of [12, 20]) { const a = x - side - Math.round(ex * 12); if (a >= 0 && a < 5 && y === [4, 3, 2, 3, 4][a]) return 1; } return 0; }, 600);
    },
    stop() { over = true; cancelAnimationFrame(frame); for (const t of [blinking, sleeping, walking]) clearTimeout(t); },
  };
}
type Timer = ReturnType<typeof setTimeout> | undefined;
