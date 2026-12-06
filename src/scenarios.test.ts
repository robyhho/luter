import { describe, expect, it } from 'vitest'
import {
  CUSTOM_ROLE,
  MAX_JOB_DESCRIPTION,
  defaultInterview,
  parseInterview,
  personalityById,
  resolvePersonality,
  scenarioById,
  setupLabel,
} from './scenarios'

const jd = 'Insight Manager at a drinks company, leading shopper research and presenting to the board. '.repeat(4)

describe('parseInterview', () => {
  it('falls back to the defaults for nothing, broken JSON or unknown values', () => {
    expect(parseInterview(null)).toEqual(defaultInterview)
    expect(parseInterview('{not json')).toEqual(defaultInterview)
    expect(parseInterview('null')).toEqual(defaultInterview)
    expect(parseInterview(JSON.stringify({ role: 'astronaut', level: 'chief' }))).toEqual(defaultInterview)
  })

  it('keeps a valid role and level', () => {
    expect(parseInterview(JSON.stringify({ role: 'data-analyst', level: 'senior' }))).toEqual({
      role: 'data-analyst',
      level: 'senior',
      jobDescription: '',
    })
  })

  it('keeps a custom role only with enough job description to interview from', () => {
    expect(parseInterview(JSON.stringify({ role: CUSTOM_ROLE, level: 'junior', jobDescription: jd })).role).toBe(CUSTOM_ROLE)
    const short = parseInterview(JSON.stringify({ role: CUSTOM_ROLE, level: 'junior', jobDescription: 'Analyst' }))
    expect(short.role).toBe(defaultInterview.role)
    expect(short.jobDescription).toBe('Analyst')
  })

  it('caps the job description', () => {
    const long = 'x'.repeat(MAX_JOB_DESCRIPTION + 10)
    expect(parseInterview(JSON.stringify({ jobDescription: long })).jobDescription).toHaveLength(MAX_JOB_DESCRIPTION)
  })
})

describe('setupLabel', () => {
  it('names the scenario, and for an interview the role and level', () => {
    expect(setupLabel({ scenario: 'phone', interview: defaultInterview })).toBe('Phone call')
    expect(setupLabel({ scenario: 'interview', interview: { role: 'data-analyst', level: 'mid', jobDescription: '' } })).toBe(
      'Interview · Data analyst, mid-level',
    )
    expect(setupLabel({ scenario: 'interview', interview: { role: CUSTOM_ROLE, level: 'senior', jobDescription: jd } })).toBe(
      'Interview · Your job description, senior',
    )
  })
})

describe('scenarioById', () => {
  it('falls back to small talk for an unknown or missing id', () => {
    expect(scenarioById('karaoke').id).toBe('small-talk')
    expect(scenarioById(null).id).toBe('small-talk')
  })
})

describe('resolvePersonality', () => {
  it('keeps a chosen personality', () => {
    expect(resolvePersonality('introvert', () => 0.99)).toBe('introvert')
    expect(resolvePersonality('normal', () => 0)).toBe('normal')
  })

  it('settles random on one of the three types', () => {
    expect(resolvePersonality('random', () => 0)).toBe('introvert')
    expect(resolvePersonality('random', () => 0.5)).toBe('normal')
    expect(resolvePersonality('random', () => 0.99)).toBe('extravert')
  })
})

describe('personalityById', () => {
  it('falls back to normal for an unknown or missing id', () => {
    expect(personalityById('grumpy')).toBe('normal')
    expect(personalityById(null)).toBe('normal')
    expect(personalityById('random')).toBe('random')
  })
})
