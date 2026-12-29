import type { Deg, PartName, Piece, ZRange } from '../contracts';
/** A level edge that water runs to. z: bottom and top of the roof there. drains: the area in plan that comes down to it, in mm2. */
export interface Eave { readonly part: PartName; readonly line: Piece; readonly z: ZRange; readonly drains: number; readonly pitch: Deg }
declare module '../contracts' { interface AbilityMap { eaves: readonly Eave[] } }
