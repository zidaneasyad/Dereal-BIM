import type { Id, ModelView, Mm, PartName, Piece } from '../contracts';

/** Edges something can stand on: of a floor, the top of a wall, the sides of a stair. The floor or the steps are on the left. */
export interface Ledge {
  readonly part: PartName;
  readonly pieces: readonly Piece[];
  /** Absolute heights, one more than there are pieces. */
  readonly z: readonly Mm[];
  /** All round: found from inside the area instead of from the edge itself. */
  readonly round?: true;
  /** Only a height to start or arrive at, such as a landing: nothing stands along it. */
  readonly level?: true;
  /** How far beside the line it is still meant, such as half the thickness of a wall. */
  readonly half?: Mm;
}
declare module '../contracts' { interface AbilityMap { ledges: readonly Ledge[] } }

export const ledgeOf = (look: ModelView, el: Id, part: PartName | undefined): Ledge | null =>
  look.derive.of(el)?.placed.offers.ledges?.find(l => l.part === part) ?? null;
