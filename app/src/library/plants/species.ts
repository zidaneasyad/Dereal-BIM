/** The plants there are. A species is a line of numbers; how it grows is in the file of its way. */
import type { Plant } from './grow';
import { branching } from './branching';
import { hanging } from './hanging';
import { paddle } from './paddle';
import { shrub } from './shrub';
import { tuft } from './tuft';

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
/** Against a wall or down from an edge, along a line of any length. Its size is height and length. */
export interface Hanging extends Common {
  /** down: strands from an edge. up: stems that cling to a wall. */
  readonly grows: 'down' | 'up';
  /** mm between strands or stems, and between leaves along them. */
  readonly gap: number; readonly step: number;
  readonly leaf: number; readonly wide: number;
}
/** Blades straight from the ground. */
export interface Tuft extends Common {
  readonly blades: readonly [number, number];
  /** Width of a blade and of the light band along its edge, mm. */
  readonly wide: number; readonly edge: number;
}
/** Big leaves on stalks in one flat fan, above a short trunk. */
export interface Paddle extends Common {
  readonly leaves: readonly [number, number];
  /** Trunk below the fan and its radius: shares of the height. */
  readonly clear: number; readonly girth: number;
  /** How far the outer leaves lean, in degrees. */
  readonly open: number;
  /** Width of a leaf as a share of the fan, and how torn it is, 0 to 1. */
  readonly wide: number; readonly torn: number;
}
export type Species = ({ readonly way: 'branching' } & Branching) | ({ readonly way: 'shrub' } & Shrub) | ({ readonly way: 'hanging' } & Hanging) | ({ readonly way: 'tuft' } & Tuft) | ({ readonly way: 'paddle' } & Paddle);

export const SPECIES: Record<string, Species> = {
  // Terminalia mantaly: straight thin trunk, level storeys of branches with air between them, small leaves in rosettes that stand on the twigs.
  'ketapang-kencana': { way: 'branching', name: 'Ketapang kencana', size: [7000, 5800], clear: 0.27, tier: 0.115, girth: 0.0095, whorl: [5, 3], taper: 0.62, fork: 48, step: 430, rosette: [5, 6], leaf: 165, stand: 0.75 },
  // Bougainvillea: thorny stems that throw themselves outwards, small leaves, clouds of pink bracts at the tips.
  bugenvil: { way: 'shrub', name: 'Bugenvil', size: [2000, 2200], stems: [6, 9], bow: 0.6, leaf: 120, bloom: 0.62 },
  // Tarlmounia elliptica: a curtain of thin strands down from a planter or a roof edge. Nearly no flowers.
  'lee-kuan-yew': { way: 'hanging', name: 'Lee kuan yew', size: [2600, 2000], grows: 'down', gap: 62, step: 120, leaf: 118, wide: 1.1 },
  // Ficus pumila: stems that cling to the wall and fork like a river, small leaves flat against it.
  dollar: { way: 'hanging', name: 'Dollar', size: [3000, 2600], grows: 'up', gap: 460, step: 135, leaf: 120, wide: 2 },
  // Dracaena trifasciata: stiff upright blades with a light edge and a sharp point.
  'lidah-mertua': { way: 'tuft', name: 'Lidah mertua', size: [800, 400], blades: [10, 15], wide: 66, edge: 7 },
  // Ravenala madagascariensis: one flat fan like an open hand, the leaves torn into strips.
  'pisang-kipas': { way: 'paddle', name: 'Pisang kipas', size: [7000, 5000], leaves: [13, 17], clear: 0.2, girth: 0.02, open: 72, wide: 0.15, torn: 0.75 },
};

/** Those drawn along a line. */
export const CLIMBERS = Object.keys(SPECIES).filter((k) => SPECIES[k]!.way === 'hanging');

export function grow(s: Species, height: number, crown: number, seed: number): Plant {
  return s.way === 'branching' ? branching(s, height, crown, seed) : s.way === 'shrub' ? shrub(s, height, crown, seed) : s.way === 'tuft' ? tuft(s, height, crown, seed) : s.way === 'paddle' ? paddle(s, height, crown, seed) : hanging(s, height, crown, seed);
}
