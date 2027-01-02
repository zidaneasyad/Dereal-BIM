export interface DxfPoint { readonly x: number; readonly y: number; readonly z?: number }
/** An entity as the file has it. Which fields there are depends on the type. */
export type DxfEntity = { readonly type: string } & { readonly [field: string]: any };
export function readDxfModel(text: string): {
  readonly header: { readonly [name: string]: any };
  readonly blocks: readonly { readonly name: string; readonly record?: string; readonly base?: DxfPoint; readonly entities: readonly DxfEntity[] }[];
  readonly report: { readonly unknown: { readonly [name: string]: number } };
};
