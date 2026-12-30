/** Web Worker wrapper for pure hidden-line calculation so layouts stay responsive on large models. */
import { computeHidden, type HiddenCamera, type HiddenDrawing, type HiddenOptions, type HiddenSolid } from './hidden';

export interface HiddenRequest {
  readonly id: number;
  readonly solids: readonly HiddenSolid[];
  readonly camera: HiddenCamera;
  readonly options?: HiddenOptions;
}

export interface HiddenResponse {
  readonly id: number;
  readonly drawing: HiddenDrawing;
}

self.onmessage = (e: MessageEvent<HiddenRequest>) => {
  const { id, solids, camera, options } = e.data;
  const drawing = computeHidden(solids, camera, options);
  (self as unknown as Worker).postMessage({ id, drawing } satisfies HiddenResponse);
};
