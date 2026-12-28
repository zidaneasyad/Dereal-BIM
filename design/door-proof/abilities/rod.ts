import type { Id, Mm } from '../../contracts';
export interface Rod { readonly line: readonly (readonly [Mm, Mm, Mm])[]; readonly diameter: Mm; readonly mat: Id }
declare module '../../contracts' { interface SolidMap { rod: Rod } }
