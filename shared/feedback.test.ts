import { describe, expect, it } from 'vitest'
import { MAX_CARD_TEXT, feedbackPrompt, readCard, worthReviewing } from './feedback'

const learner = 'Yesterday I have went to the meeting and we discussed about the budget.'

describe('worthReviewing', () => {
  it('skips short replies that leave nothing to correct', () => {
    expect(worthReviewing('Yeah, sure.')).toBe(false)
    expect(worthReviewing('OK thank you')).toBe(false)
  })

  it('reviews a turn with a few words in it', () => {
    expect(worthReviewing('I think we should wait')).toBe(true)
  })
})

describe('readCard', () => {
  const card = {
    worthCorrecting: true,
    said: 'we discussed about the budget',
    better: 'we discussed the budget',
    reason: '“discuss” 后面直接接宾语，不用 about。',
  }

  it('keeps a card that quotes the learner and explains in Mandarin', () => {
    expect(readCard(card, learner)).toEqual({ said: card.said, better: card.better, reason: card.reason })
  })

  it('returns nothing when the model found nothing worth correcting', () => {
    expect(readCard({ ...card, worthCorrecting: false }, learner)).toBeNull()
    expect(readCard({ worthCorrecting: false }, learner)).toBeNull()
  })

  it('rejects malformed output', () => {
    expect(readCard(null, learner)).toBeNull()
    expect(readCard('{}', learner)).toBeNull()
    expect(readCard({ ...card, better: '' }, learner)).toBeNull()
  })

  it("rejects a quote that isn't what the learner said, ignoring case and punctuation", () => {
    expect(readCard({ ...card, said: 'We discussed about the budget.' }, learner)).not.toBeNull()
    expect(readCard({ ...card, said: 'we talked about money' }, learner)).toBeNull()
  })

  it('rejects a "better" version that only changes punctuation or case', () => {
    expect(readCard({ ...card, better: 'We discussed about the budget!' }, learner)).toBeNull()
  })

  it('rejects a reason not written in Chinese', () => {
    expect(readCard({ ...card, reason: 'Discuss takes a direct object.' }, learner)).toBeNull()
  })

  it('keeps an idiom only when the better version uses it and it has a meaning', () => {
    const idiom = { ...card, better: 'we went over the budget with a fine-tooth comb', idiom: 'with a fine-tooth comb', idiomMeaning: '仔细地' }
    expect(readCard(idiom, learner)?.idiom).toEqual({ text: 'with a fine-tooth comb', meaning: '仔细地' })
    expect(readCard({ ...idiom, idiom: 'over the moon' }, learner)?.idiom).toBeUndefined()
    expect(readCard({ ...idiom, idiomMeaning: '' }, learner)?.idiom).toBeUndefined()
  })

  it('cuts over-long text to the save caps', () => {
    const long = 'x'.repeat(MAX_CARD_TEXT + 50)
    const out = readCard({ ...card, better: long }, learner)
    expect(out?.better).toHaveLength(MAX_CARD_TEXT)
  })
})

describe('feedbackPrompt', () => {
  it('gives the tutor turn as context and asks about the learner turn only', () => {
    const p = feedbackPrompt({ tutor: 'How was the meeting?', learner, given: [] })
    expect(p).toContain('How was the meeting?')
    expect(p).toContain(learner)
  })

  it('lists corrections already given so they are not repeated', () => {
    expect(feedbackPrompt({ tutor: '', learner, given: ['we discussed the budget'] })).toContain('we discussed the budget')
  })
})
