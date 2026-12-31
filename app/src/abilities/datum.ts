import type { Id, Mm, Piece } from '../contracts';

/** A reference datum line (such as a structural axis) shown across storeys, sections, elevations, and 3D views. */
export interface DatumLine {
  readonly piece: Piece;
  readonly label: string;
  /** Bubble diameter on paper in mm. */
  readonly bubble: Mm;
  readonly bubbles: 'start' | 'end' | 'both';
  /** Where bubbles appear on upright lines in sections and elevations. */
  readonly secBubbles: 'top' | 'bottom' | 'both';
  readonly onStories: 'all' | 'own' | readonly Id[];
}

export const datumOnStory = (d: DatumLine, ownStory: Id, targetStory: Id): boolean =>
  d.onStories === 'all' || targetStory === ownStory || (d.onStories !== 'own' && d.onStories.includes(targetStory));

declare module '../contracts' {
  interface AbilityMap { datum: DatumLine }
}
