import { describe, expect, it } from 'vitest'
import { sessionPrompt, topicById, topics } from './prompts'

describe('sessionPrompt', () => {
  it('builds the topic prompt around the chosen topic', () => {
    const family = topicById('family')
    const { system } = sessionPrompt('topic', family.id)
    expect(system).toContain(family.scene)
    expect(system).toContain(family.words)
    expect(system).toContain('Speak only Mandarin')
  })

  it('gives every topic its own scene', () => {
    const scenes = topics.map((t) => sessionPrompt('topic', t.id).system)
    expect(new Set(scenes).size).toBe(topics.length)
  })

  it('ignores the topic in fluency mode', () => {
    expect(sessionPrompt('fluency', 'food').system).toBe(sessionPrompt('fluency', 'family').system)
  })
})

describe('topicById', () => {
  it('falls back to the first topic for an unknown or stale id', () => {
    expect(topicById('not-a-topic')).toBe(topics[0])
    expect(topicById(null)).toBe(topics[0])
  })
})
