import { describe, expect, it } from 'vitest'
import {
  KNOWN_HALF_LIFE_DAYS,
  KNOWN_THRESHOLD,
  LEARNING_HALF_LIFE_DAYS,
  LEARNING_THRESHOLD,
  LOOKUP_PENALTY,
  NEW_WORDS_PER_SESSION,
  REVIEW_WORDS_PER_SESSION,
  SOLID_TOPIC_SHARE,
  applyEvidence,
  effectiveStrength,
  gatherEvidence,
  knownShare,
  makeLexicon,
  pickNewWords,
  pickReviewWords,
  segment,
  stateFor,
  type WordProgress,
  type WordState,
} from './vocab'

const DAY = 86_400_000
const now = new Date('2026-12-01T12:00:00Z')
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY).toISOString()

describe('segment', () => {
  const lexicon = makeLexicon(['米饭', '米', '饭', '我', '要', '一碗', '多少钱', '多少'])

  it('takes the longest match in each run of Chinese characters', () => {
    expect(segment('我要一碗米饭', lexicon)).toEqual([
      { text: '我', matched: true },
      { text: '要', matched: true },
      { text: '一碗', matched: true },
      { text: '米饭', matched: true },
    ])
  })

  it('prefers 多少钱 over 多少', () => {
    expect(segment('多少钱？', lexicon).map((t) => t.text)).toEqual(['多少钱'])
  })

  it('splits unknown characters into single unmatched tokens and ignores non-Chinese text', () => {
    expect(segment('OK, 我吃饭 now', lexicon)).toEqual([
      { text: '我', matched: true },
      { text: '吃', matched: false },
      { text: '饭', matched: true },
    ])
  })

  it('does not match across punctuation', () => {
    expect(segment('米，饭', lexicon).map((t) => t.text)).toEqual(['米', '饭'])
  })

  it('returns nothing for text with no Chinese', () => {
    expect(segment('Hello there', lexicon)).toEqual([])
  })
})

describe('gatherEvidence', () => {
  const lexicon = makeLexicon(['米饭', '茶', '要', '好吃', '面条'])

  it('counts learner use, tutor words the learner replied to, and lookups', () => {
    const ev = gatherEvidence(
      [
        { who: 'tutor', text: '你要米饭还是面条？' },
        { who: 'learner', text: '我要米饭。' },
        { who: 'tutor', text: '好吃！要茶吗？' },
      ],
      [{ word: '面条', kind: 'tap' }, { word: '面条', kind: 'explain' }],
      lexicon,
    )
    expect(ev.get('米饭')).toEqual({ used: 1, heardReplied: 1, said: 1, lookups: 0 })
    expect(ev.get('要')).toEqual({ used: 1, heardReplied: 1, said: 2, lookups: 0 })
    expect(ev.get('面条')).toEqual({ used: 0, heardReplied: 1, said: 1, lookups: 2 })
    // The last tutor turn got no reply, so it counts as said but not heard and replied.
    expect(ev.get('茶')).toEqual({ used: 0, heardReplied: 0, said: 1, lookups: 0 })
    expect(ev.get('好吃')).toEqual({ used: 0, heardReplied: 0, said: 1, lookups: 0 })
  })

  it('counts a word once per turn', () => {
    const ev = gatherEvidence([{ who: 'learner', text: '米饭，米饭，米饭' }], [], lexicon)
    expect(ev.get('米饭')?.used).toBe(1)
  })

  it('records lookups of words outside the lexicon', () => {
    const ev = gatherEvidence([], [{ word: '咖啡', kind: 'tap' }], lexicon)
    expect(ev.get('咖啡')).toEqual({ used: 0, heardReplied: 0, said: 0, lookups: 1 })
  })
})

describe('effectiveStrength', () => {
  it('halves learning strength after the learning half-life', () => {
    const p = { state: 'learning' as const, strength: 0.6, lastSeenAt: daysAgo(LEARNING_HALF_LIFE_DAYS) }
    expect(effectiveStrength(p, now)).toBeCloseTo(0.3)
  })

  it('decays known words more slowly', () => {
    const p = { state: 'known' as const, strength: 1, lastSeenAt: daysAgo(KNOWN_HALF_LIFE_DAYS) }
    expect(effectiveStrength(p, now)).toBeCloseTo(0.5)
    expect(KNOWN_HALF_LIFE_DAYS).toBeGreaterThan(LEARNING_HALF_LIFE_DAYS)
  })

  it('does not grow for a future timestamp', () => {
    const p = { state: 'learning' as const, strength: 0.6, lastSeenAt: new Date(now.getTime() + DAY).toISOString() }
    expect(effectiveStrength(p, now)).toBe(0.6)
  })
})

describe('stateFor', () => {
  it('maps strength to state at the thresholds', () => {
    expect(stateFor(KNOWN_THRESHOLD)).toBe('known')
    expect(stateFor(KNOWN_THRESHOLD - 0.01)).toBe('learning')
    expect(stateFor(LEARNING_THRESHOLD)).toBe('learning')
    expect(stateFor(LEARNING_THRESHOLD - 0.01)).toBe('introduced')
  })
})

describe('applyEvidence', () => {
  const none = { used: 0, heardReplied: 0, said: 0, lookups: 0 }
  const progress = (p: Partial<WordProgress>): WordProgress => ({
    state: 'learning',
    strength: 0.5,
    lastSeenAt: now.toISOString(),
    seenCount: 1,
    usedCount: 0,
    lookupCount: 0,
    ...p,
  })

  it('leaves an unseen word unseen when the tutor only mentioned it in passing', () => {
    expect(applyEvidence(null, { ...none, said: 1, heardReplied: 1 }, false, now)).toBeNull()
  })

  it('introduces a target word the tutor said', () => {
    const next = applyEvidence(null, { ...none, said: 1 }, true, now)
    expect(next?.state).toBe('introduced')
    expect(next?.seenCount).toBe(1)
    expect(next?.lastSeenAt).toBe(now.toISOString())
  })

  it('does not introduce a target word the tutor never said', () => {
    expect(applyEvidence(null, none, true, now)).toBeNull()
  })

  it('creates a row for an unseen word the learner used', () => {
    const next = applyEvidence(null, { ...none, used: 1 }, false, now)
    expect(next?.usedCount).toBe(1)
    expect(next?.strength).toBeGreaterThan(0)
  })

  it('creates an introduced row for an unseen word that was looked up', () => {
    const next = applyEvidence(null, { ...none, lookups: 1 }, false, now)
    expect(next).toMatchObject({ state: 'introduced', strength: 0, lookupCount: 1 })
  })

  it('strengthens more from use than from hearing', () => {
    const used = applyEvidence(progress({}), { ...none, used: 1 }, false, now)!
    const heard = applyEvidence(progress({}), { ...none, said: 1, heardReplied: 1 }, false, now)!
    expect(used.strength).toBeGreaterThan(heard.strength)
    expect(heard.strength).toBeGreaterThan(0.5)
  })

  it('takes a new word no further than learning in one session, however often it was said', () => {
    const next = applyEvidence(null, { ...none, used: 10, said: 10, heardReplied: 10 }, true, now)
    expect(next?.state).toBe('learning')
  })

  it('moves an introduced word up one state per session at most', () => {
    const next = applyEvidence(progress({ state: 'introduced', strength: 0.3 }), { ...none, used: 3, heardReplied: 3, said: 3 }, false, now)
    expect(next?.state).toBe('learning')
  })

  it('needs a second session to make a parroted new word known', () => {
    const parrot = { ...none, used: 3, said: 3, heardReplied: 3 }
    const first = applyEvidence(null, parrot, true, now)!
    expect(first.state).toBe('learning')
    expect(applyEvidence(first, { ...none, used: 1 }, false, new Date(now.getTime() + DAY))?.state).toBe('known')
  })

  it('moves a learning word to known once strength crosses the threshold', () => {
    const next = applyEvidence(progress({ strength: KNOWN_THRESHOLD - 0.05 }), { ...none, used: 1 }, false, now)
    expect(next?.state).toBe('known')
  })

  it('weakens a word on lookup and can drop known back to learning', () => {
    const next = applyEvidence(progress({ state: 'known', strength: KNOWN_THRESHOLD }), { ...none, lookups: 1 }, false, now)
    expect(next?.strength).toBeCloseTo(KNOWN_THRESHOLD - LOOKUP_PENALTY)
    expect(next?.state).toBe('learning')
    expect(next?.lookupCount).toBe(1)
  })

  it('never demotes without a lookup, even when strength has decayed', () => {
    const old = progress({ state: 'known', strength: 1, lastSeenAt: daysAgo(KNOWN_HALF_LIFE_DAYS * 2) })
    expect(applyEvidence(old, { ...none, said: 1 }, false, now)?.state).toBe('known')
  })

  it('starts from the decayed strength', () => {
    const old = progress({ strength: 0.6, lastSeenAt: daysAgo(LEARNING_HALF_LIFE_DAYS) })
    const next = applyEvidence(old, { ...none, said: 1 }, false, now)!
    expect(next.strength).toBeCloseTo(0.3)
  })

  it('keeps strength between 0 and 1', () => {
    expect(applyEvidence(progress({ strength: 0.99 }), { ...none, used: 5 }, false, now)?.strength).toBe(1)
    expect(applyEvidence(progress({ strength: 0.1 }), { ...none, lookups: 5 }, false, now)?.strength).toBe(0)
  })

  it('returns the row unchanged when there is no evidence', () => {
    const p = progress({ lastSeenAt: daysAgo(3) })
    expect(applyEvidence(p, none, false, now)).toBe(p)
  })

  it('adds up the counts', () => {
    const next = applyEvidence(progress({ seenCount: 2, usedCount: 1, lookupCount: 1 }), { used: 2, heardReplied: 1, said: 3, lookups: 1 }, false, now)
    expect(next).toMatchObject({ seenCount: 5, usedCount: 3, lookupCount: 2 })
  })
})

describe('pickReviewWords', () => {
  it('picks the weakest introduced or learning words, plus known words looked up recently', () => {
    const picked = pickReviewWords(
      [
        { wordId: 1, state: 'learning', strength: 0.6, lastSeenAt: now.toISOString(), lastLookupAt: null },
        { wordId: 2, state: 'introduced', strength: 0.1, lastSeenAt: now.toISOString(), lastLookupAt: null },
        { wordId: 3, state: 'known', strength: 0.9, lastSeenAt: now.toISOString(), lastLookupAt: null },
        { wordId: 4, state: 'known', strength: 0.85, lastSeenAt: now.toISOString(), lastLookupAt: daysAgo(1) },
        { wordId: 5, state: 'learning', strength: 0.5, lastSeenAt: daysAgo(30), lastLookupAt: null },
      ],
      now,
    )
    expect(picked).toEqual([5, 2, 1])
    expect(picked.length).toBe(REVIEW_WORDS_PER_SESSION)
  })

  it('brings back a known word whose decayed strength fell below the known threshold', () => {
    const picked = pickReviewWords(
      [
        { wordId: 3, state: 'known', strength: 0.9, lastSeenAt: now.toISOString(), lastLookupAt: null },
        { wordId: 6, state: 'known', strength: 1, lastSeenAt: daysAgo(KNOWN_HALF_LIFE_DAYS), lastLookupAt: null },
      ],
      now,
    )
    expect(picked).toEqual([6])
  })

  it('includes a known word looked up recently when there is room', () => {
    const picked = pickReviewWords(
      [
        { wordId: 3, state: 'known', strength: 0.9, lastSeenAt: now.toISOString(), lastLookupAt: daysAgo(60) },
        { wordId: 4, state: 'known', strength: 0.85, lastSeenAt: now.toISOString(), lastLookupAt: daysAgo(1) },
      ],
      now,
    )
    expect(picked).toEqual([4])
  })
})

describe('pickNewWords', () => {
  const topic = {
    id: 'food',
    words: [
      { id: 10, core: false, hsk: 2 },
      { id: 11, core: true, hsk: 2 },
      { id: 12, core: true, hsk: 1 },
      { id: 13, core: true, hsk: null },
      { id: 14, core: true, hsk: 1 },
    ],
  }
  const shopping = { id: 'shopping', words: [{ id: 20, core: true, hsk: 1 }, { id: 21, core: false, hsk: 3 }] }
  const travel = { id: 'travel', words: [{ id: 30, core: true, hsk: 1 }] }

  it('takes unseen topic words, core before stretch and lower HSK first', () => {
    const picked = pickNewWords(topic, [shopping], new Map([[14, 'known']]))
    expect(picked).toEqual({ wordIds: [12, 11, 13], fromTopicId: 'food' })
    expect(picked.wordIds.length).toBe(NEW_WORDS_PER_SESSION)
  })

  it('moves to a neighbour once the topic is solid', () => {
    const known = new Map(topic.words.slice(0, 4).map((w) => [w.id, 'known' as const]))
    expect(4 / 5).toBeGreaterThanOrEqual(SOLID_TOPIC_SHARE)
    expect(pickNewWords(topic, [shopping], known)).toEqual({ wordIds: [20, 21], fromTopicId: 'shopping' })
  })

  it('skips neighbours with nothing left', () => {
    const known = new Map<number, WordState>(topic.words.slice(0, 4).map((w) => [w.id, 'known']))
    known.set(20, 'learning').set(21, 'introduced')
    expect(pickNewWords(topic, [shopping, travel], known)).toEqual({ wordIds: [30], fromTopicId: 'travel' })
  })

  it('falls back to the topic when no neighbour has unseen words', () => {
    const known = new Map(topic.words.slice(0, 4).map((w) => [w.id, 'known' as const]))
    expect(pickNewWords(topic, [], known)).toEqual({ wordIds: [14], fromTopicId: 'food' })
  })

  it('goes to a neighbour when the topic has no unseen words but is not solid', () => {
    const seen = new Map(topic.words.map((w) => [w.id, 'learning' as const]))
    expect(pickNewWords(topic, [shopping], seen).fromTopicId).toBe('shopping')
  })

  it('returns nothing when every word has been seen', () => {
    const seen = new Map(topic.words.map((w) => [w.id, 'introduced' as const]))
    expect(pickNewWords(topic, [], seen)).toEqual({ wordIds: [], fromTopicId: 'food' })
  })
})

describe('knownShare', () => {
  it('is the share of Chinese words inside the vocabulary', () => {
    const vocab = new Set(['我', '要', '米饭'])
    expect(knownShare('我要米饭和茶。', vocab)).toEqual({ share: 3 / 5, total: 5, unknown: ['和', '茶'] })
  })

  it('segments with a bigger lexicon when given one', () => {
    const vocab = new Set(['我', '要'])
    const lexicon = makeLexicon(['我', '要', '咖啡'])
    expect(knownShare('我要咖啡', vocab, lexicon)).toEqual({ share: 2 / 3, total: 3, unknown: ['咖啡'] })
  })

  it('is null when the text has no Chinese', () => {
    expect(knownShare('Hello!', new Set(['我']))).toEqual({ share: null, total: 0, unknown: [] })
  })

  it('lists each unknown word once', () => {
    expect(knownShare('茶茶', new Set<string>()).unknown).toEqual(['茶'])
  })
})
