import type { Mm, PartName, Pt } from '../../contracts';
/** Has points where something can connect: water, power, steel. */
export interface Port { readonly part: PartName; readonly at: Pt; readonly z: Mm; readonly carries: string; readonly flow: 'in' | 'out' | 'both' }
export interface Eave { readonly line: readonly Pt[]; readonly z: readonly Mm[]; readonly roofArea: number }
declare module '../../contracts' { interface AbilityMap { ports: readonly Port[]; eaves: readonly Eave[] } }
