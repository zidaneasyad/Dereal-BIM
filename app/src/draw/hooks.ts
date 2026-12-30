/** Hooks filled lazily by ui/master.tsx so draw/ never imports from ui/. */
import type { MasterRecord, Pt, ViewState } from '../contracts';

export interface MasterHooks {
  paintBase?: (ctx: CanvasRenderingContext2D, m: MasterRecord, v: ViewState, dpr: number, repaint: () => void, exclude?: ReadonlySet<string>) => void;
  paintLive?: (ctx: CanvasRenderingContext2D, m: MasterRecord, v: ViewState, p: { readonly accent: string; readonly handle: string }, X: (x: number) => number, Y: (y: number) => number, tool: boolean) => void;
  within?: (m: MasterRecord) => { readonly points: readonly Pt[]; readonly lines: readonly never[]; at(): readonly never[] };
  press?: (m: MasterRecord, p: Pt, r: number) => boolean;
  move?: (m: MasterRecord, p: Pt, repaintLive: () => void) => void;
  key?: (m: MasterRecord, e: KeyboardEvent) => boolean;
  clear?: () => void;
  fitBox?: (m: MasterRecord) => readonly [number, number, number, number];
}

export const masterHooks: MasterHooks = {};
