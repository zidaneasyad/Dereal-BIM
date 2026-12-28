import type { Mm, Region } from '../../contracts';
export interface Underside { heightAt(x: Mm, y: Mm): Mm | null }
export interface Room { readonly region: Region; readonly name: string; readonly floor: Mm; readonly height: Mm }
declare module '../../contracts' { interface AbilityMap { underside: Underside; room: Room } }
