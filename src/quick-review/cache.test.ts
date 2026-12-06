import { describe, expect, it } from 'vitest'
import type { QuickReview } from '../../shared/api'
import { cachedQuickReview, rememberQuickReview } from './cache'

function memory() {
  const data = new Map<string, string>()
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

const review: QuickReview = {
  items: [{ kind: 'word', id: 1, direction: 'hear_meaning', text: '茶', pinyin: 'chá', gloss: 'tea', state: 'learning', due: true }],
  dueCount: 1,
}
const at = new Date('2026-12-06T09:00:00.000Z')

describe('the quick review cache', () => {
  it('gives back the last review for the same way of practising, with when it was loaded', () => {
    const store = memory()
    expect(rememberQuickReview('topic', review, at, store)).toEqual({ mode: 'topic', savedAt: at.toISOString(), review })
    expect(cachedQuickReview('topic', store)).toEqual({ mode: 'topic', savedAt: at.toISOString(), review })
  })

  it("never hands one mode's cards to the other", () => {
    const store = memory()
    rememberQuickReview('topic', review, at, store)
    expect(cachedQuickReview('fluency', store)).toBeNull()
  })

  it('survives missing, broken or blocked storage', () => {
    const store = memory()
    expect(cachedQuickReview('topic', store)).toBeNull()
    store.setItem('luter.quickReview', '{"mode":"topic","savedAt":"x","review":{"items":"no"}}')
    expect(cachedQuickReview('topic', store)).toBeNull()
    store.setItem('luter.quickReview', 'not json')
    expect(cachedQuickReview('topic', store)).toBeNull()
    const blocked = {
      getItem: (): string | null => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(cachedQuickReview('topic', blocked)).toBeNull()
    expect(rememberQuickReview('topic', review, at, blocked).review).toBe(review)
  })
})
