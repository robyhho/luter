import { describe, expect, it } from 'vitest'
import { learnerReaction, moodFor, mouthFor, settle } from './mood'

describe('moodFor', () => {
  it('lets a reaction win over what the session is doing', () => {
    expect(moodFor('speaking', 'happy')).toBe('happy')
    expect(moodFor('listening', 'confused')).toBe('confused')
  })

  it('maps the session phase to a mood', () => {
    expect(moodFor('idle', null)).toBe('idle')
    expect(moodFor('connecting', null)).toBe('connecting')
    expect(moodFor('reconnecting', null)).toBe('connecting')
    expect(moodFor('listening', null)).toBe('listening')
    expect(moodFor('speaking', null)).toBe('talking')
    expect(moodFor('ready', null)).toBe('idle')
    expect(moodFor('paused', null)).toBe('idle')
    expect(moodFor('error', null)).toBe('idle')
  })
})

describe('settle', () => {
  it('thinks once the learner has spoken and gone quiet', () => {
    expect(settle('listening', true, 900)).toBe('thinking')
    expect(settle('idle', true, 900)).toBe('thinking') // hold to talk, after letting go
  })

  it('keeps listening while the learner is still talking or has said nothing yet', () => {
    expect(settle('listening', true, 200)).toBe('listening')
    expect(settle('listening', false, 5000)).toBe('listening')
  })

  it('leaves other moods alone', () => {
    expect(settle('talking', true, 5000)).toBe('talking')
    expect(settle('happy', true, 5000)).toBe('happy')
  })
})

describe('mouthFor', () => {
  it('opens wider as the voice gets louder', () => {
    expect(mouthFor(0.02, 'closed')).toBe('closed')
    expect(mouthFor(0.2, 'closed')).toBe('small')
    expect(mouthFor(0.6, 'closed')).toBe('wide')
  })

  it("doesn't flutter around a threshold", () => {
    expect(mouthFor(0.1, 'small')).toBe('small')
    expect(mouthFor(0.35, 'wide')).toBe('wide')
    expect(mouthFor(0.05, 'small')).toBe('closed')
  })
})

describe('learnerReaction', () => {
  it('is happy when the learner uses a new word', () => {
    expect(learnerReaction('我很喜欢苹果', ['苹果', '香蕉'], 'topic')).toBe('happy')
  })

  it('is confused when the learner falls back to English in Mandarin practice', () => {
    expect(learnerReaction("Sorry, I don't know how to say that", ['苹果'], 'topic')).toBe('confused')
  })

  it('stays quiet otherwise', () => {
    expect(learnerReaction('我很好', ['苹果'], 'topic')).toBeNull()
    expect(learnerReaction('ok', [], 'topic')).toBeNull()
    expect(learnerReaction('I think the meeting went well', [], 'fluency')).toBeNull()
  })
})
