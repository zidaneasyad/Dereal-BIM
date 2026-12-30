import type { Mm, Region } from '../contracts';
export interface RoomSecShow {
  readonly name: boolean;
  readonly floor: boolean;
  readonly ceiling: boolean;
  readonly clear: boolean;
  readonly ceilingFmt: 'plafon' | 'ch';
  readonly textSize: Mm;
}
/** Encloses a room. floor and ceiling are world heights (or relative to zero). */
export interface Room {
  readonly region: Region;
  readonly name: string;
  readonly number?: string;
  readonly floor: Mm;
  readonly ceiling?: readonly [Mm, Mm] | null;
  readonly height: Mm;
  readonly secShow?: RoomSecShow;
}
declare module '../contracts' { interface AbilityMap { room: Room } }
