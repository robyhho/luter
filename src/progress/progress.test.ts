import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EnglishProgress, MandarinProgress, ProgressEnglishItem, ProgressWord, TopicProgress } from '../../shared/api'
import {
  applyMark,
  cachedProgress,
  englishGroups,
  filterWords,
  rememberProgress,
  splitTopics,
  topicCounts,
  topicLine,
  wordFilters,
} from './progress'

const topic = (id: string, known: number, learning = 0, introduced = 0, total = 20, started = false): TopicProgress => ({
  id,
  label: id[0].toUpperCase() + id.slice(1),
  known: started,
  progress: { known, total },
  learning,
  introduced,
})

const word = (id: number, state: ProgressWord['state'], topicIds: string[] = []): ProgressWord => ({
  id,
  text: `字${id}`,
  pinyin: null,
  gloss: null,
  state,
  strength: state === 'known' ? 1 : 0.2,
  lastSeenAt: '2026-12-01T10:00:00.000Z',
  topicIds,
})

describe('topic lines', () => {
  it('says how many words are known, in words', () => {
    expect(topicLine(topic('food', 18, 0, 0, 24))).toBe('18 of 24 words known')
    expect(topicLine(topic('food', 1, 0, 0, 1))).toBe('1 of 1 word known')
  })

  it('counts what is on the way', () => {
    expect(topicCounts(topic('food', 0, 3, 2))).toBe('3 learning, 2 new')
    expect(topicCounts(topic('food', 0, 0, 1))).toBe('1 new')
    expect(topicCounts(topic('food', 5))).toBe('')
  })
})

describe('splitTopics', () => {
  it('keeps topics the learner has begun apart from the rest, in order', () => {
    const { started, notStarted } = splitTopics([
      topic('food', 0),
      topic('family', 0, 0, 0, 20, true),
      topic('travel', 0, 0, 1),
      topic('work', 0),
    ])
    expect(started.map((t) => t.id)).toEqual(['family', 'travel'])
    expect(notStarted.map((t) => t.id)).toEqual(['food', 'work'])
  })
})

describe('word filters', () => {
  const topics = [topic('food', 1), topic('family', 0), topic('travel', 0)]
  const words = [word(1, 'known', ['food']), word(2, 'learning', ['food', 'travel']), word(3, 'introduced')]

  it('offers all words, each topic with words, and the words without a topic', () => {
    expect(wordFilters(topics, words)).toEqual([
      { value: 'all', label: 'All words', count: 3 },
      { value: 'food', label: 'Food', count: 2 },
      { value: 'travel', label: 'Travel', count: 1 },
      { value: 'other', label: 'Everyday and looked up', count: 1 },
    ])
  })

  it('leaves out the other group when every word has a topic', () => {
    expect(wordFilters(topics, words.slice(0, 2)).map((f) => f.value)).toEqual(['all', 'food', 'travel'])
  })

  it('filters by topic, by no topic, or not at all', () => {
    expect(filterWords(words, 'all').map((w) => w.id)).toEqual([1, 2, 3])
    expect(filterWords(words, 'travel').map((w) => w.id)).toEqual([2])
    expect(filterWords(words, 'other').map((w) => w.id)).toEqual([3])
  })
})

describe('applyMark', () => {
  const progress: MandarinProgress = {
    mode: 'topic',
    topics: [topic('food', 1, 1, 0), topic('travel', 0, 1, 0)],
    words: [word(1, 'known', ['food']), word(2, 'learning', ['food', 'travel']), word(3, 'introduced')],
  }

  it('changes the word and moves it between counts in each of its topics', () => {
    const marked = applyMark(progress, { id: 2, state: 'known', strength: 1, lastSeenAt: '2026-12-06T12:00:00.000Z' })
    expect(marked.words[1]).toMatchObject({ id: 2, state: 'known', strength: 1, lastSeenAt: '2026-12-06T12:00:00.000Z' })
    expect(marked.topics[0]).toMatchObject({ progress: { known: 2, total: 20 }, learning: 0 })
    expect(marked.topics[1]).toMatchObject({ progress: { known: 1, total: 20 }, learning: 0 })
  })

  it('keeps the word where it was in the list', () => {
    const marked = applyMark(progress, { id: 1, state: 'introduced', strength: 0, lastSeenAt: '2026-12-06T12:00:00.000Z' })
    expect(marked.words.map((w) => w.id)).toEqual([1, 2, 3])
    expect(marked.topics[0]).toMatchObject({ progress: { known: 0 }, learning: 1, introduced: 1 })
  })

  it('leaves progress alone for a word it does not have', () => {
    expect(applyMark(progress, { id: 99, state: 'known', strength: 1, lastSeenAt: '' })).toBe(progress)
  })
})

describe('englishGroups', () => {
  const item = (id: number, kind: ProgressEnglishItem['kind']): ProgressEnglishItem => ({
    id,
    kind,
    text: `t${id}`,
    said: null,
    meaning: null,
    firstAt: '',
    lastAt: '',
    times: 1,
  })

  it('splits items by kind and keeps their order', () => {
    const groups = englishGroups([item(1, 'phrase'), item(2, 'word'), item(3, 'idiom'), item(4, 'word')])
    expect(groups.words.map((i) => i.id)).toEqual([2, 4])
    expect(groups.phrases.map((i) => i.id)).toEqual([1])
    expect(groups.idioms.map((i) => i.id)).toEqual([3])
  })
})

describe('cached progress', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  })
  afterEach(() => store.clear())

  const english: EnglishProgress = { mode: 'fluency', items: [], cards: [], interviews: [] }

  it('gives back the last progress for the same mode', () => {
    const saved = rememberProgress(english)
    expect(cachedProgress('fluency')).toEqual(saved)
  })

  it('ignores progress saved for the other mode', () => {
    rememberProgress(english)
    expect(cachedProgress('topic')).toBeNull()
  })

  it('ignores progress it does not recognise', () => {
    store.set('luter.progress', JSON.stringify({ savedAt: '2026-12-06T12:00:00.000Z', value: { mode: 'topic', topics: [] } }))
    expect(cachedProgress('topic')).toBeNull()
  })
})
