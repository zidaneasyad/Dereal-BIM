/** Reusable Web Worker for heavy look calculations (hidden-line + cast shadows) so layouts stay responsive. */
import type { DrawShadow, Mm, Region, Solid } from '../contracts';
import { computeHidden, type HiddenCamera, type HiddenDrawing, type HiddenOptions, type HiddenSolid } from './hidden';
import { faceShadows, planShadows, type P3, type ShadowReceiver } from './shadow';

export type LookRequest =
  | {
      readonly kind: 'hidden';
      readonly id: number;
      readonly solids: readonly HiddenSolid[];
      readonly camera: HiddenCamera;
      readonly options?: HiddenOptions;
      readonly shadow?: DrawShadow;
    }
  | {
      readonly kind: 'planShadow';
      readonly id: number;
      readonly solids: readonly Solid[];
      readonly groundZ: Mm;
      readonly shadow: DrawShadow;
      readonly rooms?: readonly Region[];
    };

export type LookResponse =
  | {
      readonly kind: 'hidden';
      readonly id: number;
      readonly drawing: HiddenDrawing;
      readonly shadows?: readonly (readonly [number, readonly (readonly (readonly P3[])[])[]])[];
    }
  | {
      readonly kind: 'planShadow';
      readonly id: number;
      readonly regions: readonly Region[];
    };

self.onmessage = (e: MessageEvent<LookRequest>) => {
  const msg = e.data;
  if (msg.kind === 'hidden') {
    const drawing = computeHidden(msg.solids, msg.camera, msg.options);
    let shadows: (readonly [number, readonly (readonly (readonly P3[])[])[]])[] | undefined;
    if (msg.shadow?.on) {
      const receivers: ShadowReceiver[] = [];
      drawing.faces.forEach((f, idx) => {
        if (!f.cut && f.rings3) receivers.push({ id: idx, n: f.normal, rings3: f.rings3 });
      });
      if (receivers.length) {
        const flatSolids = msg.solids.flatMap(s => s.solids);
        const map = faceShadows(flatSolids, receivers, msg.shadow);
        shadows = [...map.entries()];
      }
    }
    (self as unknown as Worker).postMessage({ kind: 'hidden', id: msg.id, drawing, ...(shadows && { shadows }) } satisfies LookResponse);
    return;
  }
  const regions = planShadows(msg.solids, msg.groundZ, msg.shadow, msg.rooms);
  (self as unknown as Worker).postMessage({ kind: 'planShadow', id: msg.id, regions } satisfies LookResponse);
};
