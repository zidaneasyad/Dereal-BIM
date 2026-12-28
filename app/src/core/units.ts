import type { SettingKeys, UnitApi } from '../contracts';
import { mm, sum } from './num';

const factor = { mm: 1, cm: 10, m: 1000 } as const;
type Unit = SettingKeys['units.length'];

export const units: UnitApi = {
  show: (v, unit, decimals) => (v / factor[unit]).toFixed(decimals).replace(/^-(?=[0.]+$)/, ''),
  /** Numbers added or subtracted are lengths; a number after * or / is a plain factor. */
  parse(text, unit) {
    let bad = false;
    const t = text.replace(/\s+/g, '').toLowerCase().replace(/,/g, '.')
      .replace(/(^|[-+*/])([-+]?\d*\.?\d+)(mm|cm|m)?/g, (_, op: string, n: string, u?: Unit) => {
        if (op === '*' || op === '/') {
          bad ||= !!u;
          return op + n;
        }
        return op + Number(n) * factor[u ?? unit];
      });
    const v = bad ? null : sum(t);
    return v === null ? null : mm(v);
  },
};
