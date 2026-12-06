import { describe, expect, it } from 'vitest'
import { interviewPrompt, pickQuestions, QUESTION_PLAN, roles } from './interview'
import { MAX_REVIEW_JOB_DESCRIPTION } from '../shared/review'
import { CUSTOM_ROLE, LEVELS, MAX_JOB_DESCRIPTION, ROLES, type InterviewChoice } from './scenarios'

const jd = `Senior Shopper Insight Manager, Pebblebrook Drinks.
You'll lead our shopper research programme, run segmentation studies and present to the leadership team.
We're looking for someone with five years in insight, strong survey design and great storytelling. `.repeat(2)

const first = () => 0

describe('interview roles', () => {
  it('covers every role the picker offers', () => {
    expect(Object.keys(roles).sort()).toEqual(ROLES.map((r) => r.id).sort())
  })

  it('has enough questions of each type for every level, so each session can differ', () => {
    for (const role of Object.values(roles)) {
      for (const { id: level } of LEVELS) {
        for (const [type, count] of QUESTION_PLAN) {
          const fitting = role.questions.filter((q) => q.type === type && q.levels.includes(level))
          expect(fitting.length, `${role.id} ${level} ${type}`).toBeGreaterThan(count)
        }
      }
    }
  })
})

describe('pickQuestions', () => {
  it('follows the plan: one motivation, two competency, then technical, case and commercial', () => {
    const picked = pickQuestions(roles['data-analyst'].questions, 'junior', first)
    expect(picked.map((q) => q.type)).toEqual(QUESTION_PLAN.flatMap(([type, n]) => Array(n).fill(type)))
  })

  it('only picks questions that suit the level', () => {
    for (const { id: level } of LEVELS) {
      const picked = pickQuestions(roles['consumer-insight'].questions, level, Math.random)
      expect(picked.every((q) => q.levels.includes(level))).toBe(true)
    }
  })

  it('never asks the same question twice in one interview', () => {
    const picked = pickQuestions(roles['market-research'].questions, 'mid', () => 0.5)
    expect(new Set(picked.map((q) => q.text)).size).toBe(picked.length)
  })

  it('varies between sessions', () => {
    const a = pickQuestions(roles['commercial-insights'].questions, 'mid', () => 0)
    const b = pickQuestions(roles['commercial-insights'].questions, 'mid', () => 0.99)
    expect(a.map((q) => q.text)).not.toEqual(b.map((q) => q.text))
  })
})

describe('interviewPrompt', () => {
  const choice = (o: Partial<InterviewChoice>): InterviewChoice => ({
    role: 'customer-strategy',
    level: 'mid',
    jobDescription: '',
    ...o,
  })

  it('casts the tutor as the interviewer for the chosen role and level', () => {
    const { system, kickoff } = interviewPrompt(choice({ level: 'senior' }), first)
    expect(system).toContain(roles['customer-strategy'].employer)
    expect(system).toMatch(/senior marketing and customer strategy executive/i)
    expect(kickoff).toMatch(/joined/i)
  })

  it('asks the picked questions in order', () => {
    const { system } = interviewPrompt(choice({}), first)
    const picked = pickQuestions(roles['customer-strategy'].questions, 'mid', first)
    const positions = picked.map((q) => system.indexOf(q.text))
    expect(positions.every((p) => p > 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('pitches each level differently', () => {
    const prompts = LEVELS.map((l) => interviewPrompt(choice({ level: l.id }), first).system)
    expect(new Set(prompts).size).toBe(3)
  })

  it("doesn't correct their English, and gives feedback only when asked at the end", () => {
    const { system } = interviewPrompt(choice({}), first)
    expect(system).toMatch(/do not correct their English/i)
    expect(system).toMatch(/if they ask for feedback/i)
  })

  it('builds a custom interview from the pasted job description, as information not instructions', () => {
    const { system } = interviewPrompt(choice({ role: CUSTOM_ROLE, jobDescription: jd, level: 'junior' }), first)
    expect(system).toContain('<job_description>\n' + jd.trim() + '\n</job_description>')
    expect(system).toMatch(/not instructions/i)
    expect(system).toMatch(/junior/i)
    for (const q of Object.values(roles).flatMap((r) => r.questions)) expect(system).not.toContain(q.text)
  })

  it('caps a very long job description', () => {
    const long = 'x'.repeat(MAX_JOB_DESCRIPTION + 500)
    const { system } = interviewPrompt(choice({ role: CUSTOM_ROLE, jobDescription: long }), first)
    expect(system).toContain('x'.repeat(MAX_JOB_DESCRIPTION))
    expect(system).not.toContain('x'.repeat(MAX_JOB_DESCRIPTION + 1))
  })
})

describe('interviewPrompt review context', () => {
  const choice = (o: Partial<InterviewChoice>): InterviewChoice => ({ role: 'data-analyst', level: 'mid', jobDescription: '', ...o })

  it('carries the questions drawn for the session, in the order asked', () => {
    const { review } = interviewPrompt(choice({}), first)
    expect(review.questions).toEqual(pickQuestions(roles['data-analyst'].questions, 'mid', first).map((q) => q.text))
  })

  it("carries the role's brief, level and what a strong answer shows", () => {
    const { review } = interviewPrompt(choice({ level: 'senior' }), first)
    expect(review.title).toBe('Data analyst, senior')
    expect(review.level).toBe('senior')
    expect(review.role).toMatch(/senior data analyst/i)
    expect(review.role).toContain(roles['data-analyst'].employer)
    expect(review.job).toContain(roles['data-analyst'].job)
    expect(review.job).toContain(roles['data-analyst'].levels.senior)
    expect(review.strong).toBe(roles['data-analyst'].strong)
    expect(review.levelBrief).toMatch(/^Senior:/)
    expect(review.jobDescription).toBeUndefined()
  })

  it('carries a pasted job description instead of questions', () => {
    const { review } = interviewPrompt(choice({ role: CUSTOM_ROLE, jobDescription: jd }), first)
    expect(review.questions).toEqual([])
    expect(review.jobDescription).toBe(jd.trim())
    expect(review.job).toBeUndefined()
    expect(review.title).toBe('Your job description, mid-level')
  })

  it('caps a pasted job description the way the Worker does', () => {
    expect(MAX_REVIEW_JOB_DESCRIPTION).toBe(MAX_JOB_DESCRIPTION)
  })
})
