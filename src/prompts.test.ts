import { describe, expect, it } from 'vitest'
import type { SessionPlan } from '../shared/api'
import { topics as allTopics } from '../shared/topics'
import { sessionPrompt, topicById, topics } from './prompts'

const plan: SessionPlan = {
  topic: { id: 'food', label: 'Ordering food' },
  knownTopicIds: ['food'],
  vocabulary: [],
  leanOn: [
    { id: 1, text: '米饭', pinyin: 'mǐ fàn', gloss: 'rice' },
    { id: 2, text: '茶', pinyin: 'chá', gloss: 'tea' },
  ],
  review: [{ id: 3, text: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }],
  newWords: [
    { id: 4, text: '饿', pinyin: 'è', gloss: 'to be hungry' },
    { id: 5, text: '渴', pinyin: 'kě', gloss: 'thirsty' },
  ],
}

describe('sessionPrompt', () => {
  it('builds the topic prompt around the chosen topic', () => {
    const family = topicById('family')
    const { system } = sessionPrompt('topic', family.id, null)
    expect(system).toContain(family.scene)
    expect(system).toContain(family.opening)
    expect(system).toContain('Speak only Mandarin')
  })

  it('gives every visible topic its own scene', () => {
    expect(topics).toHaveLength(10)
    const scenes = topics.map((t) => sessionPrompt('topic', t.id, null).system)
    expect(new Set(scenes).size).toBe(topics.length)
  })

  it('takes its topics from the shared topic list, without basics', () => {
    expect(topics.map((t) => t.id)).toEqual(allTopics.filter((t) => !t.hidden).map((t) => t.id))
  })

  it('leans on the words the plan says the learner knows', () => {
    const { system } = sessionPrompt('topic', 'food', plan)
    expect(system).toContain('米饭, 茶')
  })

  it('introduces each new word once with pinyin and a short English hint, then reuses it', () => {
    const { system } = sessionPrompt('topic', 'food', plan)
    expect(system).toContain('饿 (è): to be hungry')
    expect(system).toContain('渴 (kě): thirsty')
    expect(system).toMatch(/once/i)
    expect(system).toMatch(/reuse/i)
  })

  it('brings back the review words', () => {
    const { system } = sessionPrompt('topic', 'food', plan)
    expect(system).toContain('筷子 (kuài zi): chopsticks')
  })

  it('drifts into the stretch topic when the new words come from a neighbour', () => {
    const stretching = sessionPrompt('topic', 'food', { ...plan, stretchTopic: { id: 'shopping', label: 'Shopping' } })
    expect(stretching.system).toMatch(/drift gently towards shopping/i)
    expect(sessionPrompt('topic', 'food', plan).system).not.toMatch(/drift gently/i)
  })

  it('leaves out sections the plan has nothing for', () => {
    const { system } = sessionPrompt('topic', 'food', { ...plan, review: [], newWords: [] })
    expect(system).not.toMatch(/new words/i)
    expect(system).not.toMatch(/bring back/i)
  })

  it('without a plan, leans on the topic core words', () => {
    const { system } = sessionPrompt('topic', 'food', null)
    const core = topicById('food').words.filter((w) => w.core).map((w) => w.text)
    expect(system).toContain(core.slice(0, 5).join(', '))
    expect(system).not.toMatch(/new words/i)
  })

  it('with a plan that has nothing to lean on, says the learner knows only the basics', () => {
    const { system } = sessionPrompt('topic', 'food', { ...plan, leanOn: [] })
    const core = topicById('food').words.filter((w) => w.core).map((w) => w.text)
    expect(system).not.toContain(core.slice(0, 5).join(', '))
    expect(system).not.toMatch(/from this topic they know/i)
    expect(system).toMatch(/only the everyday basics/i)
    expect(system).toContain('饿 (è): to be hungry')
  })

  it('shows only the hanzi of words with no trusted pinyin or gloss', () => {
    const { system } = sessionPrompt('topic', 'food', {
      ...plan,
      review: [{ id: 6, text: '榴莲', pinyin: null, gloss: null }],
      newWords: [{ id: 7, text: '辣', pinyin: null, gloss: null }, ...plan.newWords],
    })
    expect(system).toMatch(/^- 榴莲$/m)
    expect(system).toMatch(/^- 辣$/m)
    expect(system).not.toContain('null')
    expect(system).toContain('"饿 means to be hungry"')
  })

  it('gives no example hint when no new word has a gloss', () => {
    const { system } = sessionPrompt('topic', 'food', { ...plan, newWords: [{ id: 7, text: '辣', pinyin: null, gloss: null }] })
    expect(system).toMatch(/^- 辣$/m)
    expect(system).not.toContain('null')
    expect(system).not.toContain('for example')
  })

  it('gives the learner the Mandarin to repeat when they speak English', () => {
    const { system } = sessionPrompt('topic', 'food', plan)
    expect(system).toMatch(/speak English.*short Mandarin.*say it after you/is)
  })

  it('has a short simplify nudge for topic mode', () => {
    expect(sessionPrompt('topic', 'food', plan).simplify).toMatch(/simpler/i)
  })

  it('ignores the topic and plan in fluency mode', () => {
    expect(sessionPrompt('fluency', 'food', plan).system).toBe(sessionPrompt('fluency', 'family', null).system)
  })
})

describe('topicById', () => {
  it('falls back to the first topic for an unknown or stale id', () => {
    expect(topicById('not-a-topic')).toBe(topics[0])
    expect(topicById(null)).toBe(topics[0])
    expect(topicById('basics')).toBe(topics[0])
  })
})
