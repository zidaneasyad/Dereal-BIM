/** Opening: an empty hole in a wall. */
import type { ModuleSpec, SettingDef } from '../../contracts';
import { buildIn, drawIn, gapItem, openingCommands, openingTools, placeIn, sizeSettings, spotIn, typeMark } from '../../core/edit/openings';
import { localOf } from '../../core/edit/holes';

const KIND = 'opening';
const settings: readonly SettingDef[] = [...sizeSettings(1000, 2100, 0), { key: 'toTop', type: 'yes-no', initial: false, group: 'shape' }];
const base = { kind: KIND, name: 'Opening', idPrefix: 'o', labelPrefix: 'L', defaultLayer: 'l-lubang', settings };
const spec: ModuleSpec = {
  ...base, version: 1, api: 1, base: 'hole', shapeRule: {}, offers: [], typeMark: typeMark(KIND, settings, base.labelPrefix),
  place: (el, ask) => placeIn(el, spotIn(el, ask)),
  build(el, placed, _joined, ask) { const { offers: _, ...built } = buildIn(el, spotIn(el, ask, placed), []); return { ...built, offers: {} }; },
  plan(el, placed, _joined, cut, ask) {
    const s = spotIn(el, ask, placed), l = localOf(s.line, s.span, 0);
    // Dashed: the wall that goes on above it.
    return drawIn(el, s, placed.hole!.fits, cut.z, () => [gapItem(s, 'm-plester'), ...(s.z[1] < s.hostZ[1] - 1 ? [{ t: 'line', pieces: [l.along(s.t[0]), l.along(s.t[1])], pen: 'above' } as const] : [])]);
  },
  commands: openingCommands(base), tools: openingTools(KIND, false),
};
export default spec;
