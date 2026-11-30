import { afterEach, describe, expect, it, vi } from 'vitest'
import { IdleWatch, describeFailure, isQuotaRefusal, parseDuration, resumeSeed } from './session'

describe('isQuotaRefusal', () => {
  it.each([
    'Gemini refused the token request (429, RESOURCE_EXHAUSTED)',
    'You exceeded your current quota, please check your plan',
    'Rate limit reached for requests',
  ])('spots %s', (text) => {
    expect(isQuotaRefusal(text)).toBe(true)
  })

  it('ignores other failures', () => {
    expect(isQuotaRefusal('Could not reach the server. Check your connection.')).toBe(false)
    expect(isQuotaRefusal('')).toBe(false)
  })
})

describe('describeFailure', () => {
  it('says the free tier is out when the server refuses on quota', () => {
    expect(describeFailure({ code: 1011, reason: 'RESOURCE_EXHAUSTED: quota exceeded', everLive: false })).toMatch(
      /free tier/i,
    )
  })

  it('says the free tier is out when the token request is refused on quota', () => {
    expect(describeFailure({ message: 'Gemini refused the token request (429, RESOURCE_EXHAUSTED)' })).toMatch(
      /free tier/i,
    )
  })

  it('hints at the model or quota when a session never started and gave no reason', () => {
    const text = describeFailure({ code: 1006, reason: '', everLive: false })
    expect(text).toContain('1006')
    expect(text).toMatch(/never connected/i)
  })

  it('keeps the code and reason for any other close', () => {
    expect(describeFailure({ code: 1008, reason: 'Policy violation', everLive: true })).toBe(
      'Connection closed (1008: Policy violation)',
    )
  })

  it('passes other error messages through', () => {
    expect(describeFailure({ message: 'Not signed in. Close and reopen the app to sign in again.' })).toBe(
      'Not signed in. Close and reopen the app to sign in again.',
    )
  })
})

describe('parseDuration', () => {
  it('reads protobuf duration strings as milliseconds', () => {
    expect(parseDuration('12s')).toBe(12_000)
    expect(parseDuration('1.5s')).toBe(1_500)
  })

  it('returns undefined for anything else', () => {
    expect(parseDuration(undefined)).toBeUndefined()
    expect(parseDuration('soon')).toBeUndefined()
  })
})

describe('resumeSeed', () => {
  const lines = [
    { id: 1, who: 'tutor' as const, text: '你好！你想吃什么？' },
    { id: 2, who: 'you' as const, text: '我要面条。' },
    { id: 3, who: 'tutor' as const, text: '好的。你想喝什么？' },
  ]

  it('includes the last turns in order, labelled by speaker', () => {
    const seed = resumeSeed(lines, 2)
    expect(seed).not.toContain('你想吃什么')
    expect(seed.indexOf('Learner: 我要面条。')).toBeGreaterThan(-1)
    expect(seed.indexOf('You: 好的。你想喝什么？')).toBeGreaterThan(seed.indexOf('Learner: 我要面条。'))
  })

  it('tells the tutor not to greet again', () => {
    expect(resumeSeed(lines, 6)).toMatch(/do not greet/i)
  })

  it('shortens very long turns', () => {
    const long = [{ id: 1, who: 'you' as const, text: 'a'.repeat(1000) }]
    expect(resumeSeed(long, 6).length).toBeLessThan(800)
  })

  it('still asks the tutor to carry on when there is no transcript', () => {
    expect(resumeSeed([], 6)).toMatch(/do not greet/i)
  })
})

describe('IdleWatch', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires once after the timeout with no activity', () => {
    vi.useFakeTimers()
    const onIdle = vi.fn()
    const watch = new IdleWatch(60_000, onIdle, () => Date.now())
    watch.start()
    vi.advanceTimersByTime(59_000)
    expect(onIdle).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2_000)
    expect(onIdle).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(120_000)
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('waits again after activity', () => {
    vi.useFakeTimers()
    const onIdle = vi.fn()
    const watch = new IdleWatch(60_000, onIdle, () => Date.now())
    watch.start()
    vi.advanceTimersByTime(50_000)
    watch.touch()
    vi.advanceTimersByTime(50_000)
    expect(onIdle).not.toHaveBeenCalled()
    vi.advanceTimersByTime(11_000)
    expect(onIdle).toHaveBeenCalledTimes(1)
  })

  it('never fires once stopped', () => {
    vi.useFakeTimers()
    const onIdle = vi.fn()
    const watch = new IdleWatch(60_000, onIdle, () => Date.now())
    watch.start()
    watch.stop()
    vi.advanceTimersByTime(120_000)
    expect(onIdle).not.toHaveBeenCalled()
  })
})
