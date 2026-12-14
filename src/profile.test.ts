import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Me, TopicSummary } from '../shared/api'
import { COLLAPSED_TOPICS, belongsToSomeoneElse, cachedProfile, defaultTopic, forgetLocalData, orderTopics, pickerTopics, profileFor, rememberProfile } from './profile'

const topic = (id: string, known = false): TopicSummary => ({ id, label: id, known, progress: { known: 0, total: 20 } })

describe('orderTopics', () => {
  it('puts known topics first and keeps the server order inside each group', () => {
    const ordered = orderTopics([topic('a'), topic('b', true), topic('c'), topic('d', true)])
    expect(ordered.map((t) => t.id)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe('defaultTopic', () => {
  const topics = orderTopics([topic('food'), topic('family', true), topic('work', true)])

  it('keeps the last topic picked if it still exists', () => {
    expect(defaultTopic(topics, 'food')).toBe('food')
  })

  it('falls back to the first known topic', () => {
    expect(defaultTopic(topics, 'gone')).toBe('family')
    expect(defaultTopic(topics, null)).toBe('family')
  })

  it('falls back to the first topic when none is known', () => {
    expect(defaultTopic([topic('food'), topic('family')], null)).toBe('food')
  })

  it('has nothing to pick from an empty list', () => {
    expect(defaultTopic([], 'food')).toBeNull()
  })
})

describe('pickerTopics', () => {
  const ten = Array.from({ length: 10 }, (_, i) => topic(`t${i}`, i < 2))

  it('shows only the known topics when collapsed', () => {
    expect(pickerTopics(orderTopics(ten), 't0', false).map((t) => t.id)).toEqual(['t0', 't1'])
  })

  it('keeps the selected topic visible even when it is not known', () => {
    expect(pickerTopics(orderTopics(ten), 't7', false).map((t) => t.id)).toEqual(['t0', 't1', 't7'])
  })

  it('shows a few topics to start from when none is known', () => {
    const none = ten.map((t) => ({ ...t, known: false }))
    expect(pickerTopics(none, 't0', false)).toHaveLength(COLLAPSED_TOPICS)
  })

  it('caps a long known list so the main button stays in reach', () => {
    const all = ten.map((t) => ({ ...t, known: true }))
    expect(pickerTopics(all, 't9', false).map((t) => t.id)).toEqual(['t0', 't1', 't2', 't3', 't9'])
  })

  it('shows everything when expanded', () => {
    expect(pickerTopics(orderTopics(ten), 't0', true)).toHaveLength(10)
  })
})

describe('profileFor', () => {
  it('pairs Mandarin with English help and topic conversations', () => {
    expect(profileFor('zh')).toEqual({ targetLanguage: 'zh', supportLanguage: 'en', mode: 'topic' })
  })

  it('pairs English with Mandarin help and free chat', () => {
    expect(profileFor('en')).toEqual({ targetLanguage: 'en', supportLanguage: 'zh', mode: 'fluency' })
  })
})

describe('cached profile', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  })
  afterEach(() => store.clear())

  const me: Me = { email: 'a@b.c', profile: profileFor('zh'), knownTopicIds: ['food'] }

  it('gives back what was remembered', () => {
    rememberProfile(me, [topic('food', true)])
    expect(cachedProfile()).toEqual({ me, topics: [topic('food', true)] })
  })

  it('is empty on a first visit', () => {
    expect(cachedProfile()).toBeNull()
  })

  it('ignores a cache it cannot read', () => {
    store.set('luter.profile', '{"me":')
    expect(cachedProfile()).toBeNull()
    store.set('luter.profile', '{"me":{"email":"x"}}')
    expect(cachedProfile()).toBeNull()
  })
})

describe('forgetLocalData', () => {
  it("removes Luter's keys and leaves other sites' alone", () => {
    const store = new Map([
      ['luter.profile', '{}'],
      ['luter.outbox', '[]'],
      ['luter.topic', 'food'],
      ['other', 'kept'],
    ])
    const storage = {
      get length() {
        return store.size
      },
      key: (i: number) => [...store.keys()][i] ?? null,
      removeItem: (k: string) => void store.delete(k),
    } as Storage
    forgetLocalData(storage)
    expect([...store.keys()]).toEqual(['other'])
  })
})

describe('belongsToSomeoneElse', () => {
  it('keeps local data for the same learner, whatever the casing', () => {
    expect(belongsToSomeoneElse('Wei@Example.ac.uk', 'wei@example.ac.uk')).toBe(false)
  })

  it('clears it for another learner', () => {
    expect(belongsToSomeoneElse('a@b.c', 'wei@example.ac.uk')).toBe(true)
  })

  it('clears it when there is no cached profile to say whose it is', () => {
    expect(belongsToSomeoneElse(undefined, 'wei@example.ac.uk')).toBe(true)
  })
})
