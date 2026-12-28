import type { Piece } from '../contracts';
declare module '../contracts' {
  /** Lines that close a room where there is no wall. */
  interface AbilityMap { divides: readonly Piece[] }
}
