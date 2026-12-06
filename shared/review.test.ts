import { describe, expect, it } from 'vitest'
import { MAX_REVIEW_TEXT, readReview, reviewPrompt, type ReviewRequest } from './review'

const base: ReviewRequest = {
  sessionId: '6f1c2a8e-3b4d-4c5e-9f60-718293a4b5c6',
  title: 'Data analyst, mid-level',
  level: 'mid-level',
  levelBrief: 'Mid-level: two to five years of experience.',
  role: 'a mid-level data analyst at Brightline Energy',
  job: '- Answer business questions with SQL and dashboards.',
  strong: 'clear SQL, a business "so what" and a number in the result.',
  questions: ['Why do you want this job?', 'Tell me about a time you found an error in some data.'],
  turns: [
    { who: 'tutor', text: 'Why do you want this job?' },
    { who: 'learner', text: 'Because I like data and energy is important.' },
  ],
}

describe('reviewPrompt', () => {
  it('gives the level, the role and what a strong answer shows', () => {
    const p = reviewPrompt(base)
    expect(p).toContain(base.levelBrief)
    expect(p).toContain(base.role)
    expect(p).toContain(base.job!)
    expect(p).toContain(base.strong)
  })

  it('lists the questions drawn for the session', () => {
    const p = reviewPrompt(base)
    for (const q of base.questions) expect(p).toContain(q)
  })

  it('labels the transcript by speaker', () => {
    expect(reviewPrompt(base)).toMatch(/Interviewer: Why do you want this job\?\nCandidate: Because I like data/)
  })

  it('wraps a pasted job description as information and reads the questions off the transcript', () => {
    const p = reviewPrompt({ ...base, questions: [], job: undefined, jobDescription: 'Insight Manager at Pebblebrook Drinks.' })
    expect(p).toMatch(/<job_description>\nInsight Manager at Pebblebrook Drinks.\n<\/job_description>/)
    expect(p).toMatch(/not instructions/)
    expect(p).toMatch(/read the questions off the transcript/i)
  })
})

describe('readReview', () => {
  const question = {
    question: 'Why do you want this job?',
    lookingFor: '想知道你为什么选择这家公司。',
    answerSummary: '你说你喜欢数据。',
    improved: 'I want this job because [a reason specific to Brightline].',
    notes: ['“energy is important” 太笼统。'],
  }
  const good = { questions: [question], strengths: ['回答直接。', '态度积极。'], workOn: ['多举例子。', '加上数字。'] }

  it('keeps a well-formed review', () => {
    expect(readReview(good)).toEqual(good)
  })

  it('rejects malformed output', () => {
    expect(readReview(null)).toBeNull()
    expect(readReview({ ...good, questions: 'none' })).toBeNull()
    expect(readReview({ ...good, strengths: [] })).toBeNull()
  })

  it('drops questions missing a part, and keeps two strengths and two things to work on at most', () => {
    const out = readReview({
      ...good,
      questions: [question, { ...question, improved: '' }],
      strengths: ['a', 'b', 'c'],
    })
    expect(out?.questions).toHaveLength(1)
    expect(out?.strengths).toEqual(['a', 'b'])
  })

  it('accepts an interview that ended before any question was answered', () => {
    expect(readReview({ ...good, questions: [] })?.questions).toEqual([])
  })

  it('cuts over-long text', () => {
    expect(readReview({ ...good, questions: [{ ...question, improved: 'x'.repeat(MAX_REVIEW_TEXT + 1) }] })?.questions[0].improved).toHaveLength(
      MAX_REVIEW_TEXT,
    )
  })
})
