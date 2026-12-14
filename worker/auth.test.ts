import { describe, expect, it } from 'vitest'
import { codeWindow, newCode, readEmail, waitMessage } from './auth'

const at = (iso: string) => Date.parse(iso)

describe('codeWindow', () => {
  it('starts a window for a first code', () => {
    expect(codeWindow(null, at('2026-12-14T10:00:00.000Z'))).toEqual({ start: '2026-12-14T10:00:00.000Z', count: 1 })
  })

  it('makes a second request wait 30 seconds after the last code', () => {
    const prev = { sent_at: '2026-12-14T10:00:00.000Z', window_start: '2026-12-14T10:00:00.000Z', window_count: 1 }
    expect(codeWindow(prev, at('2026-12-14T10:00:10.000Z'))).toEqual({ waitSeconds: 20 })
  })

  it('counts codes within the hour', () => {
    const prev = { sent_at: '2026-12-14T10:10:00.000Z', window_start: '2026-12-14T10:00:00.000Z', window_count: 2 }
    expect(codeWindow(prev, at('2026-12-14T10:20:00.000Z'))).toEqual({ start: '2026-12-14T10:00:00.000Z', count: 3 })
  })

  it('refuses a sixth code in the hour until the window ends', () => {
    const prev = { sent_at: '2026-12-14T10:40:00.000Z', window_start: '2026-12-14T10:00:00.000Z', window_count: 5 }
    expect(codeWindow(prev, at('2026-12-14T10:50:00.000Z'))).toEqual({ waitSeconds: 600 })
  })

  it('starts a new window once the hour is over', () => {
    const prev = { sent_at: '2026-12-14T10:40:00.000Z', window_start: '2026-12-14T10:00:00.000Z', window_count: 5 }
    expect(codeWindow(prev, at('2026-12-14T11:00:00.000Z'))).toEqual({ start: '2026-12-14T11:00:00.000Z', count: 1 })
  })
})

describe('waitMessage', () => {
  it('gives seconds for a short wait and minutes for a long one', () => {
    expect(waitMessage(20)).toBe('Wait 20 seconds before asking for another code.')
    expect(waitMessage(601)).toBe('Too many codes for this email. Try again in 11 minutes.')
  })
})

describe('newCode', () => {
  it('is always six digits', () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^\d{6}$/)
  })
})

describe('readEmail', () => {
  it('trims and lowercases', () => {
    expect(readEmail('  Wei.Zhang@Example.ac.uk ')).toBe('wei.zhang@example.ac.uk')
  })

  it('refuses something that is not an email', () => {
    expect(() => readEmail('wei')).toThrow('Enter a valid email address')
    expect(() => readEmail('wei@gmail')).toThrow('Enter a valid email address')
    expect(() => readEmail('wei@gmail..com')).toThrow('Enter a valid email address')
    expect(() => readEmail(42)).toThrow('email must be a string')
  })
})
