import { describe, expect, it } from 'vitest'
import { BASICS_TOPIC_ID, topics } from './topics'

const visible = topics.filter((t) => !t.hidden)

describe('topics', () => {
  it('has ten visible topics and exactly one hidden one, basics', () => {
    expect(visible).toHaveLength(10)
    const hidden = topics.filter((t) => t.hidden)
    expect(hidden.map((t) => t.id)).toEqual([BASICS_TOPIC_ID])
  })

  it('has unique topic ids', () => {
    expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length)
  })

  it.each(visible.map((t) => [t.id, t] as const))('%s has 20 to 40 core and 8 to 15 stretch words', (_id, topic) => {
    const core = topic.words.filter((w) => w.core).length
    const stretch = topic.words.length - core
    expect(core).toBeGreaterThanOrEqual(20)
    expect(core).toBeLessThanOrEqual(40)
    expect(stretch).toBeGreaterThanOrEqual(8)
    expect(stretch).toBeLessThanOrEqual(15)
  })

  it.each(topics.map((t) => [t.id, t] as const))('%s lists no word twice', (_id, topic) => {
    const texts = topic.words.map((w) => w.text)
    const repeated = texts.filter((text, i) => texts.indexOf(text) !== i)
    expect(repeated).toEqual([])
  })

  it('points neighbours at real topics, symmetrically, never at itself or basics', () => {
    const ids = new Set(topics.map((t) => t.id))
    for (const topic of topics) {
      for (const n of topic.neighbours) {
        expect(ids.has(n), `${topic.id} -> ${n}`).toBe(true)
        expect(n).not.toBe(topic.id)
        expect(n).not.toBe(BASICS_TOPIC_ID)
        expect(topics.find((t) => t.id === n)!.neighbours, `${n} -> ${topic.id}`).toContain(topic.id)
      }
    }
  })

  it('gives every word an HSK level, with stretch words at 2 or 3', () => {
    for (const topic of topics) {
      for (const w of topic.words) {
        expect(w.hsk, `${topic.id}: ${w.text}`).not.toBeNull()
        if (!w.core) expect([2, 3], `${topic.id}: ${w.text}`).toContain(w.hsk)
      }
    }
  })

  it('keeps basics all core', () => {
    const basics = topics.find((t) => t.id === BASICS_TOPIC_ID)!
    expect(basics.words.every((w) => w.core)).toBe(true)
  })
})
