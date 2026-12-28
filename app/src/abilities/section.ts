import type { Mm, Region } from '../contracts';
/** Has a constant cross-section along its axis. The outline is centred on [0, 0]; cover is the concrete cover. */
export interface Section { readonly outline: Region; readonly cover: Mm }
declare module '../contracts' { interface AbilityMap { section: Section } }
