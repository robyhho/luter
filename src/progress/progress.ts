import type { Mode, MandarinProgress, Progress, ProgressEnglishItem, ProgressWord, TopicProgress, WordMarked } from '../../shared/api'
import type { WordState } from '../../shared/vocab'
import { readSaved, writeSaved, type Saved } from './saved'

export const STATE_LABEL: Record<WordState, string> = { introduced: 'New', learning: 'Learning', known: 'Known' }

export function topicLine(t: TopicProgress): string {
  return `${t.progress.known} of ${t.progress.total} ${t.progress.total === 1 ? 'word' : 'words'} known`
}

export function topicCounts(t: TopicProgress): string {
  return [t.learning && `${t.learning} learning`, t.introduced && `${t.introduced} new`].filter(Boolean).join(', ')
}

/** Topics the learner can handle or has met words from, and the rest, which only matter once they're begun. */
export function splitTopics(topics: TopicProgress[]) {
  const begun = (t: TopicProgress) => t.known || t.progress.known + t.learning + t.introduced > 0
  return { started: topics.filter(begun), notStarted: topics.filter((t) => !begun(t)) }
}

/** 'all', 'other' for words outside any visible topic, or a topic id. */
export type WordFilter = string

export interface WordFilterOption {
  value: WordFilter
  label: string
  count: number
}

export function filterWords(words: ProgressWord[], filter: WordFilter): ProgressWord[] {
  if (filter === 'all') return words
  if (filter === 'other') return words.filter((w) => w.topicIds.length === 0)
  return words.filter((w) => w.topicIds.includes(filter))
}

/** Only filters that show something, so no choice leads to an empty list. */
export function wordFilters(topics: TopicProgress[], words: ProgressWord[]): WordFilterOption[] {
  const byTopic = topics
    .map((t) => ({ value: t.id, label: t.label, count: filterWords(words, t.id).length }))
    .filter((f) => f.count > 0)
  const other = filterWords(words, 'other').length
  return [
    { value: 'all', label: 'All words', count: words.length },
    ...byTopic,
    ...(other ? [{ value: 'other', label: 'Everyday and looked up', count: other }] : []),
  ]
}

function shift(t: TopicProgress, state: WordState, by: number): TopicProgress {
  if (state === 'known') return { ...t, progress: { ...t.progress, known: t.progress.known + by } }
  return { ...t, [state]: t[state] + by }
}

/** Progress as the server will have it after a mark, without reloading it; the word keeps its place in the list. */
export function applyMark(progress: MandarinProgress, marked: WordMarked): MandarinProgress {
  const before = progress.words.find((w) => w.id === marked.id)
  if (!before) return progress
  return {
    ...progress,
    words: progress.words.map((w) =>
      w.id === marked.id ? { ...w, state: marked.state, strength: marked.strength, lastSeenAt: marked.lastSeenAt } : w,
    ),
    topics: progress.topics.map((t) =>
      before.topicIds.includes(t.id) && before.state !== marked.state
        ? shift(shift(t, before.state, -1), marked.state, 1)
        : t,
    ),
  }
}

export function englishGroups(items: ProgressEnglishItem[]) {
  return {
    words: items.filter((i) => i.kind === 'word'),
    phrases: items.filter((i) => i.kind === 'phrase'),
    idioms: items.filter((i) => i.kind === 'idiom'),
  }
}

const KEY = 'luter.progress'

function isProgress(v: unknown): v is Progress {
  if (typeof v !== 'object' || v === null) return false
  const p = v as Record<string, unknown>
  if (p.mode === 'topic') return Array.isArray(p.topics) && Array.isArray(p.words)
  if (p.mode === 'fluency') return Array.isArray(p.items) && Array.isArray(p.cards) && Array.isArray(p.interviews)
  return false
}

/** A learner who switched what they practise has the other mode's progress saved; that's not theirs to show now. */
export function cachedProgress(mode: Mode): Saved<Progress> | null {
  const saved = readSaved(KEY, isProgress)
  return saved?.value.mode === mode ? saved : null
}

/** at: when it was loaded, kept through a word marked since, so an offline note still dates the rest. */
export function rememberProgress(progress: Progress, at = new Date()): Saved<Progress> {
  return writeSaved(KEY, progress, at)
}
