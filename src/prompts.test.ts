import { describe, expect, it } from 'vitest'
import type { SessionPlan } from '../shared/api'
import { topics as allTopics } from '../shared/topics'
import { fluencyScene, sessionPrompt, topicById, topics } from './prompts'
import { SCENARIOS, defaultInterview } from './scenarios'

const plan: SessionPlan = {
  topic: { id: 'food', label: 'Ordering food' },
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

  it('asks for noticeably slower speech with pauses only when slower is on, keeping the content rules', () => {
    const normal = sessionPrompt('topic', 'food', plan).system
    const slower = sessionPrompt('topic', 'food', plan, undefined, true).system
    expect(normal).not.toMatch(/noticeably slower/)
    expect(slower).toMatch(/noticeably slower/)
    expect(slower).toMatch(/pause between phrases/)
    expect(slower).toMatch(/Change only your pace/)
    expect(slower.startsWith(normal.split('\n\nNew words')[0])).toBe(true)
  })

  it('never slows an English session down', () => {
    const scene = { system: 'You are Sam.', kickoff: '(Start.)' }
    expect(sessionPrompt('fluency', '', null, scene, true).system).toBe('You are Sam.')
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

  it('explains a word in fluency mode briefly in Mandarin, then carries on in English', () => {
    const explain = sessionPrompt('fluency', '', null).explain('ballpark')
    expect(explain).toContain('"ballpark"')
    expect(explain).toMatch(/Mandarin/)
    expect(explain).toMatch(/carry on in English/i)
  })

  it('ignores the topic and plan in fluency mode', () => {
    expect(sessionPrompt('fluency', 'food', plan).system).toBe(sessionPrompt('fluency', 'family', null).system)
  })

  it('gives every fluency scenario its own scene and opening', async () => {
    const prompts = await Promise.all(
      SCENARIOS.map(async (sc) => sessionPrompt('fluency', '', null, await fluencyScene({ scenario: sc.id, interview: defaultInterview, personality: 'normal' }))),
    )
    expect(new Set(prompts.map((p) => p.system)).size).toBe(SCENARIOS.length)
    expect(new Set(prompts.map((p) => p.kickoff)).size).toBe(SCENARIOS.length)
    for (const p of prompts) expect(p.system).toMatch(/British English/)
  })

  it('starts fluency mode with small talk when no scenario is given', async () => {
    const smallTalk = await fluencyScene({ scenario: 'small-talk', interview: defaultInterview, personality: 'normal' })
    expect(await fluencyScene(undefined)).toBe(smallTalk)
    expect(sessionPrompt('fluency', '', null).system).toBe(smallTalk.system)
  })

  it('runs the interview scenario as an interview for the chosen role', async () => {
    const scene = await fluencyScene({
      scenario: 'interview',
      interview: { role: 'data-analyst', level: 'junior', jobDescription: '' },
      personality: 'normal',
    })
    expect(sessionPrompt('fluency', '', null, scene).system).toMatch(/junior data analyst/i)
  })

  it('plays the chosen personality in every scenario, with an interviewer version for interviews', async () => {
    const scene = (scenario: (typeof SCENARIOS)[number]['id'], personality: 'introvert' | 'normal' | 'extravert') =>
      fluencyScene({ scenario, interview: defaultInterview, personality })
    const normal = await scene('meeting', 'normal')
    const introvert = await scene('meeting', 'introvert')
    const extravert = await scene('meeting', 'extravert')
    expect(introvert.system.startsWith(normal.system)).toBe(true)
    expect(introvert.system).toMatch(/you are an introvert/i)
    expect(extravert.system).toMatch(/you are an extravert/i)
    expect(normal.system).not.toMatch(/your personality/i)
    expect(introvert.kickoff).toBe(normal.kickoff)
    expect((await scene('interview', 'introvert')).system).toMatch(/introverted interviewer/i)
    expect((await scene('interview', 'extravert')).system).toMatch(/extraverted interviewer/i)
    expect((await scene('interview', 'normal')).system).not.toMatch(/your personality/i)
  })
})

describe('topicById', () => {
  it('falls back to the first topic for an unknown or stale id', () => {
    expect(topicById('not-a-topic')).toBe(topics[0])
    expect(topicById(null)).toBe(topics[0])
    expect(topicById('basics')).toBe(topics[0])
  })
})

describe('fluencyScene with items from earlier sessions', () => {
  const setup = (scenario: (typeof SCENARIOS)[number]['id']) => ({ scenario, interview: defaultInterview, personality: 'normal' as const })
  const items = [
    { id: 1, kind: 'word' as const, text: 'ballpark', said: null },
    { id: 2, kind: 'phrase' as const, text: 'I went to', said: 'I have went to' },
    { id: 3, kind: 'idiom' as const, text: 'with a fine-tooth comb', said: null },
  ]

  it('asks the tutor to work them back in naturally, without quizzing', async () => {
    const { system } = await fluencyScene(setup('small-talk'), items)
    expect(system).toContain('"ballpark"')
    expect(system).toContain('"I have went to"')
    expect(system).toContain('"I went to"')
    expect(system).toContain('"with a fine-tooth comb"')
    expect(system).toMatch(/naturally/)
    expect(system).toMatch(/never quiz/i)
  })

  it('leaves interviews as they are', async () => {
    const a = await fluencyScene(setup('interview'), items)
    expect(a.system).not.toContain('ballpark')
  })

  it('adds nothing when there are no items', async () => {
    expect((await fluencyScene(setup('meeting'), [])).system).toBe((await fluencyScene(setup('meeting'))).system)
  })
})
