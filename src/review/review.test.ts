import { describe, expect, it } from 'vitest'
import { MAX_REVIEW_FIELD, MAX_REVIEW_TRANSCRIPT, MAX_REVIEW_TURNS } from '../../shared/review'
import type { ReviewBrief } from '../interview'
import type { Line } from '../live/tutor'
import { forgetReview, pendingReview, rememberPending, rememberReview, rememberedReview, reviewRequest } from './review'

const brief: ReviewBrief = {
  title: 'Data analyst, mid-level',
  level: 'mid-level',
  levelBrief: 'Mid-level.',
  role: 'a mid-level data analyst',
  strong: 'numbers in results',
  questions: ['Why us?'],
}

describe('reviewRequest', () => {
  it('sends the brief and the transcript by speaker, without empty lines', () => {
    const lines: Line[] = [
      { id: 1, who: 'tutor', text: ' Why us? ' },
      { id: 2, who: 'you', text: '  ' },
      { id: 3, who: 'you', text: 'Because I like energy.' },
    ]
    expect(reviewRequest('id-1', brief, lines)).toEqual({
      ...brief,
      sessionId: 'id-1',
      turns: [
        { who: 'tutor', text: 'Why us?' },
        { who: 'learner', text: 'Because I like energy.' },
      ],
    })
  })

  it('stays within the caps, keeping the start of the interview where the questions are', () => {
    const long = 'x'.repeat(MAX_REVIEW_FIELD + 10)
    const lines: Line[] = Array.from({ length: MAX_REVIEW_TURNS + 5 }, (_, i) => ({ id: i, who: i % 2 ? 'you' : 'tutor', text: long }))
    const { turns } = reviewRequest('id-1', brief, lines)
    expect(turns[0].text).toHaveLength(MAX_REVIEW_FIELD)
    expect(turns.length).toBeLessThanOrEqual(MAX_REVIEW_TURNS)
    expect(turns.reduce((n, t) => n + t.text.length, 0)).toBeLessThanOrEqual(MAX_REVIEW_TRANSCRIPT)
  })
})

describe('remembered review', () => {
  const store = new Map<string, string>()
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
  const review = { questions: [], strengths: ['a'], workOn: ['b'] }

  it('keeps the last review until it is forgotten', () => {
    rememberReview({ title: 'Data analyst, mid-level', review }, storage)
    expect(rememberedReview(storage)).toEqual({ title: 'Data analyst, mid-level', review })
    forgetReview(storage)
    expect(rememberedReview(storage)).toBeNull()
  })

  it('ignores something unreadable', () => {
    store.set('luter.review', '{"title":1}')
    expect(rememberedReview(storage)).toBeNull()
  })

  it('keeps the request while the review is being written, until the review arrives', () => {
    const request = reviewRequest('id-1', brief, [{ id: 1, who: 'you', text: 'Because I like energy.' }])
    rememberPending(request, storage)
    expect(pendingReview(storage)).toEqual(request)
    rememberReview({ title: request.title, review }, storage)
    expect(pendingReview(storage)).toBeNull()
  })

  it('forgets a pending request along with the review', () => {
    rememberPending(reviewRequest('id-1', brief, [{ id: 1, who: 'you', text: 'Hi.' }]), storage)
    forgetReview(storage)
    expect(pendingReview(storage)).toBeNull()
  })
})
