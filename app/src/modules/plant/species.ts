/** The plants there are. A species is a line of numbers; how it grows is in the file of its way. */
import type { Plant } from './grow';
import { branching } from './branching';
import { hanging } from './hanging';
import { shrub } from './shrub';

interface Common {
  readonly name: string;
  /** Usual height and crown. Of a plant on a wall or an edge: height and width. */
  readonly size: readonly [height: number, crown: number];
}
/** Branches in storeys. Shares are of the height or of half the crown. */
export interface Branching extends Common {
  /** Trunk without branches, distance between the storeys of branches, radius of the trunk: shares of the height. */
  readonly clear: number; readonly tier: number; readonly girth: number;
  /** Branches in the lowest and in the highest storey. */
  readonly whorl: readonly [number, number];
  /** 1 = the crown narrows evenly to the top, less = it stays wide for longer. */
  readonly taper: number;
  /** Angle at which twigs leave, in degrees, and mm between them. */
  readonly fork: number; readonly step: number;
  /** Leaves in one rosette, their length, and how steeply they stand. */
  readonly rosette: readonly [number, number]; readonly leaf: number; readonly stand: number;
}
/** Several stems from the foot that rise and bow over, with leaves outside and flowers at the tips. */
export interface Shrub extends Common {
  readonly stems: readonly [number, number];
  /** How far the stems bow over: 0 = straight up, 1 = the tips hang. */
  readonly bow: number;
  readonly leaf: number;
  /** Share of the tips that flower, 0 to 1, and the colour that lies on the ground below. */
  readonly bloom: number;
}
/** Against a wall or down from an edge. */
export interface Hanging extends Common {
  /** down: strands from an edge. up: stems that cling to a wall. */
  readonly grows: 'down' | 'up';
  /** mm between strands or stems, and between leaves along them. */
  readonly gap: number; readonly step: number;
  readonly leaf: number; readonly wide: number;
}
export type Species = ({ readonly way: 'branching' } & Branching) | ({ readonly way: 'shrub' } & Shrub) | ({ readonly way: 'hanging' } & Hanging);

export const SPECIES: Record<string, Species> = {
  // Terminalia mantaly: straight thin trunk, level storeys of branches with air between them, small leaves in rosettes that stand on the twigs.
  'ketapang-kencana': { way: 'branching', name: 'Ketapang kencana', size: [7000, 5800], clear: 0.27, tier: 0.115, girth: 0.0095, whorl: [5, 3], taper: 0.62, fork: 48, step: 430, rosette: [5, 6], leaf: 165, stand: 0.75 },
  // Bougainvillea: thorny stems that throw themselves outwards, small leaves, clouds of pink bracts at the tips.
  bugenvil: { way: 'shrub', name: 'Bugenvil', size: [2000, 2200], stems: [6, 9], bow: 0.6, leaf: 120, bloom: 0.62 },
  // Tarlmounia elliptica: a curtain of thin strands down from a planter or a roof edge. Nearly no flowers.
  'lee-kuan-yew': { way: 'hanging', name: 'Lee kuan yew', size: [2600, 2000], grows: 'down', gap: 52, step: 105, leaf: 105, wide: 1.1 },
  // Ficus pumila: stems that cling to the wall and fork like a river, small leaves flat against it.
  dollar: { way: 'hanging', name: 'Dollar', size: [3000, 2600], grows: 'up', gap: 360, step: 125, leaf: 105, wide: 2 },
};

export function grow(s: Species, height: number, crown: number, seed: number): Plant {
  return s.way === 'branching' ? branching(s, height, crown, seed) : s.way === 'shrub' ? shrub(s, height, crown, seed) : hanging(s, height, crown, seed);
}
