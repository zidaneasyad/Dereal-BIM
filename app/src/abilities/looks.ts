import type { Mm, Piece } from '../contracts';
/** Looks at the building from a line in the plan. The line runs to the right as seen in the picture, so it looks to its left. */
export interface Looks { readonly line: Piece; /** How far it sees; 0 = everything. */ readonly depth: Mm; /** Only as wide as the line; left out = also what lies beside its ends. */ readonly cropped?: boolean; readonly title: string }
declare module '../contracts' { interface AbilityMap { looks: Looks } }
