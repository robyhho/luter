import { describe, expect, it } from 'vitest'
import {
  FIRST_INTERVAL_DAYS,
  INTERVAL_GROWTH,
  REVIEW_CARDS,
  REVIEW_WORDS,
  applyWordReview,
  isEnglishDue,
  isWordDue,
  pickEnglishItems,
  pickReviewWords,
  scheduleEnglish,
  type ScheduledEnglishItem,
} from './quick-review'
import { KNOWN_HALF_LIFE_DAYS, KNOWN_THRESHOLD, LEARNING_HALF_LIFE_DAYS, LEARNING_THRESHOLD, type WordProgress } from './vocab'

const DAY = 86_400_000
const now = new Date('2026-12-10T12:00:00Z')
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY).toISOString()
const daysOn = (d: number) => new Date(now.getTime() + d * DAY).toISOString()
const at = (d: number) => new Date(now.getTime() + d * DAY)

describe('isWordDue', () => {
  it('never makes an introduced word due: it has not been recalled yet, so it comes in as one of the weakest', () => {
    expect(isWordDue({ state: 'introduced', strength: 0, lastSeenAt: daysAgo(100) }, now)).toBe(false)
  })

  it('is due once decay takes a word below the floor of its state', () => {
    expect(isWordDue({ state: 'learning', strength: 0.6, lastSeenAt: now.toISOString() }, now)).toBe(false)
    expect(isWordDue({ state: 'learning', strength: LEARNING_THRESHOLD * 2, lastSeenAt: daysAgo(LEARNING_HALF_LIFE_DAYS + 0.1) }, now)).toBe(true)
    expect(isWordDue({ state: 'known', strength: 1, lastSeenAt: daysAgo(KNOWN_HALF_LIFE_DAYS / 2) }, now)).toBe(true)
  })

  it('leaves longer gaps as strength and state rise', () => {
    const dueAfter = (state: 'learning' | 'known', strength: number) => {
      let d = 0
      while (!isWordDue({ state, strength, lastSeenAt: now.toISOString() }, at(d))) d += 0.25
      return d
    }
    const gaps = [dueAfter('learning', 0.5), dueAfter('learning', 0.7), dueAfter('learning', 1), dueAfter('known', 0.9), dueAfter('known', 1)]
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b))
    expect(new Set(gaps).size).toBe(gaps.length)
    expect(gaps[0]).toBeGreaterThan(1)
    expect(gaps[4]).toBeGreaterThan(14)
  })
})

describe('pickReviewWords', () => {
  it('puts due words first, the furthest below their floor first, then the weakest', () => {
    const picked = pickReviewWords(
      [
        { id: 1, state: 'known', strength: 1, lastSeenAt: now.toISOString() },
        { id: 2, state: 'introduced', strength: 0.1, lastSeenAt: now.toISOString() },
        { id: 3, state: 'learning', strength: 0.5, lastSeenAt: daysAgo(14) },
        { id: 4, state: 'known', strength: 1, lastSeenAt: daysAgo(KNOWN_HALF_LIFE_DAYS) },
        { id: 5, state: 'learning', strength: 0.6, lastSeenAt: now.toISOString() },
      ],
      now,
    )
    expect(picked).toEqual([
      { id: 3, due: true },
      { id: 4, due: true },
      { id: 2, due: false },
      { id: 5, due: false },
      { id: 1, due: false },
    ])
  })

  it('takes enough words for ten cards, two per word', () => {
    const words = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, state: 'introduced' as const, strength: i / 100, lastSeenAt: now.toISOString() }))
    expect(pickReviewWords(words, now)).toHaveLength(REVIEW_WORDS)
    expect(REVIEW_WORDS * 2).toBe(REVIEW_CARDS)
  })
})

describe('applyWordReview', () => {
  const progress = (p: Partial<WordProgress>): WordProgress => ({
    state: 'learning',
    strength: 0.5,
    lastSeenAt: daysAgo(2),
    seenCount: 1,
    usedCount: 0,
    lookupCount: 0,
    ...p,
  })
  const both = [
    { direction: 'hear_meaning' as const, outcome: 'got' as const },
    { direction: 'meaning_say' as const, outcome: 'got' as const },
  ]

  it('strengthens a word recalled in both directions, saying it more than hearing it', () => {
    const prev = progress({ lastSeenAt: now.toISOString() })
    const heard = applyWordReview(prev, [both[0]], now)
    const said = applyWordReview(prev, [both[1]], now)
    expect(heard.strength).toBeGreaterThan(0.5)
    expect(said.strength).toBeGreaterThan(heard.strength)
    expect(applyWordReview(prev, both, now).strength).toBeGreaterThan(said.strength)
    expect(said.lastSeenAt).toBe(now.toISOString())
  })

  it('treats "Not yet" as negative evidence, which can drop a known word to learning', () => {
    const next = applyWordReview(progress({ state: 'known', strength: KNOWN_THRESHOLD }), [{ direction: 'hear_meaning', outcome: 'not_yet' }], now)
    expect(next.strength).toBeLessThan(KNOWN_THRESHOLD)
    expect(next.state).toBe('learning')
  })

  it('moves a word up one state per review at most', () => {
    expect(applyWordReview(progress({ state: 'introduced', strength: 0.6 }), both, now).state).toBe('learning')
  })

  it('counts each direction once however often it was answered', () => {
    const prev = progress({ lastSeenAt: now.toISOString() })
    expect(applyWordReview(prev, [both[1], both[1], both[1]], now).strength).toBe(applyWordReview(prev, [both[1]], now).strength)
  })

  it('never makes a word known on the same day as its last evidence, so known takes two separate days', () => {
    const today = progress({ strength: 0.7, lastSeenAt: new Date(now.getTime() - 3_600_000).toISOString() })
    const first = applyWordReview(today, both, now)
    expect(first.strength).toBeGreaterThanOrEqual(KNOWN_THRESHOLD)
    expect(first.state).toBe('learning')
    expect(applyWordReview(first, both, at(1)).state).toBe('known')
  })

  it('makes a learning word known when its last evidence was on an earlier day', () => {
    expect(applyWordReview(progress({ strength: 0.75, lastSeenAt: daysAgo(1) }), both, now).state).toBe('known')
  })
})

describe('English scheduling', () => {
  const item = (p: Partial<ScheduledEnglishItem> & { id: number }): ScheduledEnglishItem => ({
    lastAt: daysAgo(1),
    intervalDays: null,
    dueAt: null,
    ...p,
  })

  it('makes an item due only once it has been scheduled and its day has come', () => {
    expect(isEnglishDue(item({ id: 1 }), now)).toBe(false)
    expect(isEnglishDue(item({ id: 1, intervalDays: 1, dueAt: daysOn(1) }), now)).toBe(false)
    expect(isEnglishDue(item({ id: 1, intervalDays: 1, dueAt: daysAgo(0.5) }), now)).toBe(true)
  })

  it('puts due items first, most overdue first, then never-reviewed items newest first, then the shortest gaps', () => {
    const picked = pickEnglishItems(
      [
        item({ id: 1, intervalDays: 6.25, dueAt: daysOn(3) }),
        item({ id: 2, intervalDays: 1, dueAt: daysAgo(1) }),
        item({ id: 3, lastAt: daysAgo(5) }),
        item({ id: 4, intervalDays: 2.5, dueAt: daysAgo(3) }),
        item({ id: 5, lastAt: daysAgo(1) }),
        item({ id: 6, intervalDays: 2.5, dueAt: daysOn(1) }),
      ],
      now,
    )
    expect(picked).toEqual([
      { id: 4, due: true },
      { id: 2, due: true },
      { id: 5, due: false },
      { id: 3, due: false },
      { id: 6, due: false },
      { id: 1, due: false },
    ])
  })

  it('shows at most ten items', () => {
    const items = Array.from({ length: 15 }, (_, i) => item({ id: i + 1 }))
    expect(pickEnglishItems(items, now)).toHaveLength(REVIEW_CARDS)
  })

  it('grows the gap after each "Got it" on a due item', () => {
    const first = scheduleEnglish(item({ id: 1 }), 'got', now)!
    expect(first).toEqual({ intervalDays: FIRST_INTERVAL_DAYS, dueAt: daysOn(FIRST_INTERVAL_DAYS) })
    const second = scheduleEnglish(item({ id: 1, ...first }), 'got', at(FIRST_INTERVAL_DAYS))!
    expect(second.intervalDays).toBe(FIRST_INTERVAL_DAYS * INTERVAL_GROWTH)
    const third = scheduleEnglish(item({ id: 1, ...second }), 'got', new Date(second.dueAt!))!
    expect(third.intervalDays).toBe(FIRST_INTERVAL_DAYS * INTERVAL_GROWTH ** 2)
  })

  it('leaves the schedule alone after "Got it" on an item that was not due yet, so extra reviews in a day do not stretch it', () => {
    expect(scheduleEnglish(item({ id: 1, intervalDays: 2.5, dueAt: daysOn(2) }), 'got', now)).toBeNull()
  })

  it('starts the gap again after "Not yet"', () => {
    expect(scheduleEnglish(item({ id: 1, intervalDays: 6.25, dueAt: daysAgo(1) }), 'not_yet', now)).toEqual({
      intervalDays: FIRST_INTERVAL_DAYS,
      dueAt: daysOn(FIRST_INTERVAL_DAYS),
    })
    expect(scheduleEnglish(item({ id: 1, intervalDays: 6.25, dueAt: daysOn(3) }), 'not_yet', now)?.intervalDays).toBe(FIRST_INTERVAL_DAYS)
  })
})
