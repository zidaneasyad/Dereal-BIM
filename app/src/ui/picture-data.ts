/** Pure, DOM-free picture data builder for wall/door/window visual properties. Imported only by lazy ui/picture.tsx and tests. */
import type { CompositeRecord, DeriveApi, ElementRecord, Id, Json, PictureSpec, PlanItem, ResolvedElement, Store } from '../contracts';
import { openingFront } from '../studies/front';

export interface PictureTarget {
  readonly kind: string;
  readonly spec: { readonly picture?: PictureSpec };
  readonly els: readonly ElementRecord[];
  readonly all: readonly ResolvedElement[];
}

export interface PictureDimData {
  readonly key: string;
  readonly value: number | null;
  readonly text: string;
  readonly readOnly: boolean;
  readonly fromFloor: boolean;
  readonly axis: 'x' | 'y';
  readonly side: 'top' | 'bottom' | 'left' | 'right';
}

export interface PictureData {
  readonly views: readonly ('section' | 'front' | 'plan')[];
  readonly dims: readonly PictureDimData[];
  /** Shared composite when all selected share one type, or null when various. */
  readonly composite: CompositeRecord | null;
  readonly thickness: number | null;
  readonly refLine: string | null;
  readonly frontItems: readonly PlanItem[];
  readonly frontWidth: number;
  readonly frontHeight: number;
  readonly frontSill: number;
  readonly planItems: readonly PlanItem[];
  readonly planAngle: number;
  readonly hinge: 'start' | 'end' | null;
  readonly side: 'left' | 'right' | null;
  readonly leaf: string | null;
  readonly panelType: string | null;
  readonly various: boolean;
}

const commonOf = <T>(list: readonly T[]): T | null =>
  list.length && list.every(v => v === list[0]) ? list[0]! : null;

const thickOf = (c: CompositeRecord) => c.skins.reduce((n, s) => n + s.t, 0);

/** Computes all geometry and shared/various values for the panel picture in < 0.2 ms. */
export function buildPictureData(store: Store, derive: DeriveApi, t: PictureTarget): PictureData | null {
  const pic = t.spec.picture;
  if (!pic || !t.all.length) return null;

  const types = [...new Set(t.all.map(r => r.type).filter((x): x is Id => !!x))];
  const comps = types.map(id => store.get(id) as CompositeRecord | undefined).filter((c): c is CompositeRecord => c?.k === 'composite');
  const composite = comps.length === 1 && types.length === 1 ? comps[0]! : null;
  const thicknesses = t.all.map(r => {
    const c = r.type ? (store.get(r.type) as CompositeRecord | undefined) : undefined;
    return c?.k === 'composite' ? thickOf(c) : 100;
  });
  const thickness = commonOf(thicknesses);

  const valOf = (key: string): Json | null => {
    if (key === 'thickness') return thickness;
    return commonOf(t.all.map(r => r.set[key] ?? null));
  };

  const dims: PictureDimData[] = pic.dims.map(d => {
    const v = valOf(d.key);
    const num = typeof v === 'number' ? v : null;
    return {
      key: d.key,
      value: num,
      text: num === null ? 'Various' : String(Math.round(num)),
      readOnly: !!d.readOnly,
      fromFloor: !!d.fromFloor,
      axis: d.axis,
      side: d.side,
    };
  });

  const refLine = commonOf(t.all.map(r => String(r.set.refLine ?? 'outside')));
  const hinge = commonOf(t.all.map(r => (r.set.hinge === 'end' ? 'end' : 'start') as 'start' | 'end'));
  const side = commonOf(t.all.map(r => (r.set.side === 'left' ? 'left' : 'right') as 'left' | 'right'));
  const leaf = commonOf(t.all.map(r => (r.set.leaf !== undefined ? String(r.set.leaf) : null)));
  const panelType = commonOf(t.all.map(r => (r.set.panelType !== undefined ? String(r.set.panelType) : null)));

  let frontItems: readonly PlanItem[] = [];
  let frontWidth = 900, frontHeight = 2100, frontSill = 0;
  if (pic.views.includes('front')) {
    const first = t.all[0]!;
    frontWidth = Number(valOf('width') ?? first.set.width ?? 900);
    frontHeight = Number(valOf('height') ?? first.set.height ?? 1200);
    frontSill = Number(valOf('sill') ?? first.set.sill ?? 0);
    const fw = Number(first.set.frameWidth ?? 0) || 55;
    const isWindow = first.set.panels !== undefined || first.set.panelType !== undefined;
    frontItems = openingFront(frontWidth, frontHeight, {
      sill: isWindow,
      frame: fw,
      bars: String(isWindow ? first.set.bars ?? 'none' : first.set.glazing ?? 'solid'),
      leaf: leaf ?? (first.set.leaf ? String(first.set.leaf) : undefined),
      swing: hinge ?? (first.set.hinge === 'end' ? 'end' : 'start'),
      panes: Number(first.set.panels ?? 2),
      panelType: panelType ?? (first.set.panelType ? String(first.set.panelType) : 'casement'),
    });
  }

  let planItems: readonly PlanItem[] = [];
  let planAngle = 0;
  if (pic.views.includes('plan') && t.els.length) {
    const el = t.els[0]!;
    planItems = derive.of(el.id)?.plans[0]?.items ?? [];
    if (el.shape.base === 'hole') {
      const host = store.element(el.shape.host);
      if (host?.shape.base === 'path' && host.shape.pts.length >= 2) {
        const a = host.shape.pts[0]!, b = host.shape.pts[1]!;
        planAngle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      }
    }
  }

  return {
    views: pic.views,
    dims,
    composite,
    thickness,
    refLine,
    frontItems,
    frontWidth,
    frontHeight,
    frontSill,
    planItems,
    planAngle,
    hinge,
    side,
    leaf,
    panelType,
    various: dims.some(d => d.value === null) || (!composite && pic.views.includes('section')),
  };
}
