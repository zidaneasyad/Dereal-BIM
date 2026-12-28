import type { Mm, Region } from '../../contracts';
/** Has a constant cross-section along its axis. */
export interface Section { readonly outline: Region; readonly cover: Mm }
declare module '../../contracts' { interface AbilityMap { section: Section } }
