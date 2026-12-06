import { describe, expect, it } from 'vitest'
import { MAX_FEEDBACK_GIVEN, MAX_FEEDBACK_TURN, type FeedbackCard, type FeedbackRequest } from '../../shared/feedback'
import { FeedbackQueue, readyForReview } from './feedback'
import type { Line } from './tutor'

const lines: Line[] = [
  { id: 1, who: 'tutor', text: 'How was your weekend?', done: true },
  { id: 2, who: 'you', text: 'It was good, I have went to the cinema.' },
  { id: 3, who: 'tutor', text: 'Oh nice, what did you see?' },
  { id: 4, who: 'you', text: 'Yeah, a film.' },
  { id: 5, who: 'tutor', text: 'Which one?' },
  { id: 6, who: 'you', text: 'A horror film which was very scary for me' },
]

const card: FeedbackCard = { said: 'I have went', better: 'I went', reason: '过去时' }

describe('readyForReview', () => {
  it('takes learner lines the tutor has answered, with the tutor turn before each as context', () => {
    expect(readyForReview(lines, new Set(), false)).toEqual([
      { lineId: 2, tutor: 'How was your weekend?', learner: 'It was good, I have went to the cinema.' },
      { lineId: 4, tutor: 'Oh nice, what did you see?', learner: 'Yeah, a film.' },
    ])
  })

  it('takes the last learner line too once the conversation is over', () => {
    expect(readyForReview(lines, new Set([2, 4]), true).map((r) => r.lineId)).toEqual([6])
  })

  it('has no context for a learner line before the tutor spoke', () => {
    const first: Line[] = [{ id: 1, who: 'you', text: 'Hello there, can you hear me?' }, { id: 2, who: 'tutor', text: 'Yes!' }]
    expect(readyForReview(first, new Set(), false)).toEqual([{ lineId: 1, tutor: '', learner: 'Hello there, can you hear me?' }])
  })
})

describe('FeedbackQueue', () => {
  it('reviews each worthwhile learner line once and skips short replies', async () => {
    const sent: FeedbackRequest[] = []
    const results: [number, FeedbackCard | null][] = []
    const q = new FeedbackQueue(
      async (r) => {
        sent.push(r)
        return r.learner.includes('went') ? card : null
      },
      (id, c) => results.push([id, c]),
    )
    q.update(lines, false)
    q.update(lines, false)
    q.update(lines, true)
    await q.idle()
    expect(sent.map((r) => r.learner)).toEqual([lines[1].text, lines[5].text])
    expect(results).toEqual([
      [2, card],
      [6, null],
    ])
  })

  it('tells the model which corrections it already gave', async () => {
    const sent: FeedbackRequest[] = []
    const q = new FeedbackQueue(
      async (r) => {
        sent.push(r)
        return card
      },
      () => {},
    )
    q.update(lines, true)
    await q.idle()
    expect(sent[0].given).toEqual([])
    expect(sent[1].given).toEqual(['I went'])
  })

  it('gives a failed review no card and carries on', async () => {
    const results: [number, FeedbackCard | null][] = []
    const q = new FeedbackQueue(
      async (r) => {
        if (r.learner.includes('went')) throw new Error('offline')
        return card
      },
      (id, c) => results.push([id, c]),
    )
    q.update(lines, true)
    await q.idle()
    expect(results).toEqual([
      [2, null],
      [6, card],
    ])
  })

  it("stays within the Worker's caps in a long session", async () => {
    const sent: FeedbackRequest[] = []
    let n = 0
    const q = new FeedbackQueue(
      async (r) => {
        sent.push(r)
        return { ...card, better: `better ${n++}` }
      },
      () => {},
    )
    const long = 'word '.repeat(MAX_FEEDBACK_TURN)
    const many: Line[] = Array.from({ length: 2 * (MAX_FEEDBACK_GIVEN + 2) }, (_, i) => ({
      id: i,
      who: i % 2 ? 'you' : 'tutor',
      text: i === 0 ? long : i === 1 ? long : `I has went to the shop ${i}`,
    }))
    q.update(many, true)
    await q.idle()
    expect(Math.max(...sent.map((r) => r.given.length))).toBe(MAX_FEEDBACK_GIVEN)
    expect(sent.at(-1)!.given.at(-1)).toBe(`better ${sent.length - 2}`)
    expect(sent[0].learner).toHaveLength(MAX_FEEDBACK_TURN)
    expect(sent[0].tutor).toHaveLength(MAX_FEEDBACK_TURN)
  })
})
