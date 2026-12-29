/** Helpers for reading storeys in order, their types, cut planes, and trace targets. */
import type { Cut, Id, Store, StoryRecord, StoryType } from '../contracts';
import { STORY_DEFAULTS, STORY_TYPES } from '../library/start';

export function sortedStories(store: Pick<Store, 'project'>): StoryRecord[] {
  const out: StoryRecord[] = [];
  for (const r of store.project.records.values()) if (r.k === 'story') out.push(r as StoryRecord);
  return out.sort((a, b) => a.level - b.level || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const storyTypeOf = (s: Pick<StoryRecord, 'type'>): StoryType => s.type ?? STORY_TYPES[1]!;

export function storyAbove(store: Pick<Store, 'project'>, id: Id): StoryRecord | null {
  const list = sortedStories(store), i = list.findIndex((s) => s.id === id);
  return i >= 0 && i + 1 < list.length ? list[i + 1]! : null;
}

export function storyBelow(store: Pick<Store, 'project'>, id: Id): StoryRecord | null {
  const list = sortedStories(store), i = list.findIndex((s) => s.id === id);
  return i > 0 ? list[i - 1]! : null;
}

export function cutOfStory(s: StoryRecord): Cut {
  const preset = STORY_DEFAULTS[storyTypeOf(s)];
  if (preset.mode === 'top') return { z: s.level + s.height, mode: 'top' };
  return { z: s.level + (s.cut ?? preset.cut ?? s.height), mode: preset.mode };
}

export function storyComboOf(s: StoryRecord, store: Pick<Store, 'project'>): Id | undefined {
  if (s.combo && store.project.records.get(s.combo)?.k === 'combo') return s.combo;
  const d = STORY_DEFAULTS[storyTypeOf(s)].combo;
  return store.project.records.get(d)?.k === 'combo' ? d : undefined;
}

export function resolveTrace(store: Pick<Store, 'project'>, storyId: Id, override?: Id | 'below' | 'above' | 'off'): Id | null {
  const s = store.project.records.get(storyId);
  if (s?.k !== 'story') return null;
  const pick = override ?? (s as StoryRecord).trace ?? STORY_DEFAULTS[storyTypeOf(s as StoryRecord)].trace;
  if (!pick || pick === 'off') return null;
  if (pick === 'below') return storyBelow(store, storyId)?.id ?? null;
  if (pick === 'above') return storyAbove(store, storyId)?.id ?? null;
  const target = store.project.records.get(pick);
  return target?.k === 'story' && target.id !== storyId ? target.id : null;
}
