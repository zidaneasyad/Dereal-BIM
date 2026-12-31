import { expect, test } from 'vitest';
import type { ToolSpec } from '../src/contracts';
import { findModules } from '../src/core/module/find';
import { modifyTools } from '../src/core/tool/modify';
import { hasIcon, methodIcon } from '../src/ui/icons';

test('T47: every tool with more than one way has an icon for every mode', () => {
  const groups = new Map<string, ToolSpec[]>();
  const add = (key: string, spec: ToolSpec) => {
    const list = groups.get(key);
    if (list) list.push(spec);
    else groups.set(key, [spec]);
  };
  for (const mod of findModules()) {
    for (const t of mod.tools) add(t.id.split('.')[0]!, t);
  }
  for (const t of modifyTools) {
    if (t.command) add(t.command, t);
  }
  const missing: string[] = [];
  let multiCount = 0;
  for (const [group, specs] of groups) {
    if (specs.length < 2) continue;
    multiCount++;
    for (const s of specs) {
      const icon = methodIcon(s);
      if (!icon) missing.push(`${group}: ${s.id} (mode=${s.mode ?? ''}) has no mapped icon`);
      else if (!hasIcon(icon)) missing.push(`${group}: ${s.id} maps to missing icon "${icon}"`);
    }
  }
  expect(multiCount).toBeGreaterThanOrEqual(15);
  expect(missing).toEqual([]);
});
