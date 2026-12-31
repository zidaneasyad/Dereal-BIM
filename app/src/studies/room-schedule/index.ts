/** Room schedule: name, number, storey, area (m²), perimeter (m), and floor finish, always up to date from zone quantities. */
import type { ElementRecord, Id, ModelView, StoryRecord, StudySpec, StudyTable } from '../../contracts';

function run(look: ModelView): StudyTable {
  const storyName = (id: Id) => (look.store.get(id) as StoryRecord | undefined)?.name ?? id;
  const rows = [];
  for (const r of look.store.project.records.values()) {
    if (r.k !== 'zone' || !('shape' in r) || look.store.element((r as ElementRecord).story)) continue;
    const el = r as ElementRecord;
    const q = look.derive.of(el.id)?.built.quantities ?? [];
    const area = q.find(x => x.key === 'area')?.value ?? 0;
    const perim = q.find(x => x.key === 'perimeter')?.value ?? 0;
    rows.push({
      els: [el.id],
      cells: {
        number: String(el.set?.number ?? el.label ?? ''),
        name: String(el.set?.name ?? ''),
        story: storyName(el.story),
        area,
        perimeter: perim,
        finish: String(el.set?.finish ?? ''),
      },
    });
  }
  rows.sort((a, b) => String(a.cells.number).localeCompare(String(b.cells.number)) || String(a.cells.name).localeCompare(String(b.cells.name)));

  return {
    name: 'Room schedule',
    columns: [
      { key: 'number', title: 'Number', editable: 'text', settingKey: 'number' },
      { key: 'name', title: 'Name', editable: 'text', settingKey: 'name' },
      { key: 'story', title: 'Storey' },
      { key: 'area', title: 'Area', unit: 'm2', format: 'm2' },
      { key: 'perimeter', title: 'Perimeter', unit: 'mm', format: 'm' },
      { key: 'finish', title: 'Floor finish', editable: 'text', settingKey: 'finish' },
    ],
    rows,
  };
}

const spec: StudySpec = {
  name: 'Room schedule',
  version: 1,
  api: 1,
  settings: [],
  run: (look) => ({ issues: [], tables: [run(look)], overlay: [] }),
  commands: [],
};

export default spec;
