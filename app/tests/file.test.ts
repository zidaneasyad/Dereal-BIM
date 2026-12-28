import { expect, test } from 'vitest';
import doc from '../../design/architecture.md?raw';
import { format } from '../src/file/format';
import { emptyProject } from '../src/library/start';

const sample = /\*\*Sample[\s\S]*?```json\r?\n([\s\S]*?)```/.exec(doc)![1]!.replace(/\r/g, '');
const open = (text: string) => {
  const r = format.read(text, new Map());
  if (!r.ok) throw new Error(r.reason);
  return r;
};

test('the sample opens and saves to the same text', () => {
  const r = open(sample);
  expect(r.project.records.size).toBe(18);
  expect(r.project.keptLines).toEqual([]);
  expect(format.write(r.project)).toBe(sample);
});

test('unknown lines and keys survive; other shapes and records round-trip', () => {
  const extra = [
    '{"k":"door","id":"o9","story":"s1","in":"w1","hold":"start","dist":100,"links":{"see":"w2:face.in"}}',
    '{"k":"slab","id":"x10","story":"s1","area":[[0,0],[1,0],[1,1]],"holes":[{"pts":[[0,0]]}],"on":"w1:face.in","future":1}',
    '{"k":"view","id":"v1","name":"D","order":1,"view":"plan","story":"s1","combo":"b-arsitektur","style":"st-ded","scale":100,"centre":[0,0],"mmPerPixel":10}',
  ];
  const junk = ['{"k":"thing","id":"t1"}', 'not json'];
  const text = sample + extra.join('\n') + '\n' + junk.join('\n') + '\n';
  const r = open(text);
  expect(r.project.keptLines).toEqual(junk);
  const out = format.write(r.project);
  for (const line of [...extra, ...junk]) expect(out).toContain(line + '\n');
  expect(format.write(open(out).project)).toBe(out);
});

test('zip and unzip; a new project round-trips', async () => {
  const text = format.write(emptyProject('Baru'));
  expect(format.write(open(text).project)).toBe(text);
  expect(await format.unzip(await format.zip(text))).toBe(text);
});
