/** Door schedule: one row per mark, size, and style, with a vector front elevation thumbnail. */
import type { ElementRecord, Id, ModelView, StoryRecord, StudySpec, StudyTable } from '../../contracts';
import { valueOf } from '../../core/edit/transform';
import { openingFront } from '../front';

const naturalMark = (a: string, b: string) => {
  const pa = /^([A-Za-z]*)(\d+)$/.exec(a), pb = /^([A-Za-z]*)(\d+)$/.exec(b);
  if (pa && pb && pa[1] === pb[1]) return Number(pa[2]) - Number(pb[2]);
  return a.localeCompare(b);
};

function run(look: ModelView): StudyTable {
  const mod = look.modules.get('door');
  const wDef = mod?.settings.find(d => d.key === 'width');
  const hDef = mod?.settings.find(d => d.key === 'height');
  const sDef = mod?.settings.find(d => d.key === 'style') ?? mod?.settings.find(d => d.key === 'leaf');
  const storyName = (id: Id) => (look.store.get(id) as StoryRecord | undefined)?.name ?? id;

  type Group = { mark: string; width: number; height: number; style: string; els: Id[]; stories: Set<string>; hinge?: 'start' | 'end' };
  const groups = new Map<string, Group>();
  for (const r of look.store.project.records.values()) {
    if (r.k !== 'door' || !('shape' in r) || look.store.element((r as ElementRecord).story)) continue;
    const el = r as ElementRecord;
    const mark = el.label ?? '';
    const width = Number(wDef ? valueOf(look.store, el, wDef) : el.set?.width ?? 900);
    const height = Number(hDef ? valueOf(look.store, el, hDef) : el.set?.height ?? 2100);
    const style = String(sDef ? valueOf(look.store, el, sDef) : el.set?.style ?? '');
    const key = `${mark}|${width}|${height}|${style}`;
    let g = groups.get(key);
    if (!g) {
      groups.set(key, g = { mark, width, height, style, els: [], stories: new Set(), hinge: el.set?.hinge === 'end' ? 'end' : 'start' });
    }
    g.els.push(el.id);
    g.stories.add(storyName(el.story));
  }

  const rows = [...groups.values()]
    .sort((a, b) => naturalMark(a.mark, b.mark) || a.width - b.width || a.height - b.height)
    .map(g => ({
      els: g.els,
      preview: openingFront(g.width, g.height, { double: /double|pair/i.test(g.style) || g.width >= 1500, swing: g.hinge }),
      cells: {
        preview: '',
        mark: g.mark,
        width: g.width,
        height: g.height,
        count: g.els.length,
        stories: [...g.stories].join(', '),
      },
    }));

  return {
    name: 'Door schedule',
    columns: [
      { key: 'preview', title: 'View', kind: 'preview' },
      { key: 'mark', title: 'Mark', editable: 'label' },
      { key: 'width', title: 'Width', unit: 'mm', editable: 'mm', settingKey: 'width' },
      { key: 'height', title: 'Height', unit: 'mm', editable: 'mm', settingKey: 'height' },
      { key: 'count', title: 'Count', unit: 'count' },
      { key: 'stories', title: 'Storeys' },
    ],
    rows,
  };
}

const spec: StudySpec = {
  name: 'Door schedule',
  version: 1,
  api: 1,
  settings: [],
  run: (look) => ({ issues: [], tables: [run(look)], overlay: [] }),
  commands: [],
};

export default spec;
