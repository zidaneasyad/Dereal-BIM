import type { Mm, Region } from '../contracts';
/** Encloses a room. floor and height are above the story. */
export interface Room { readonly region: Region; readonly name: string; readonly floor: Mm; readonly height: Mm }
declare module '../contracts' { interface AbilityMap { room: Room } }
