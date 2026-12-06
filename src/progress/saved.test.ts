import { describe, expect, it } from 'vitest'
import { readSaved, savedOn, writeSaved } from './saved'

function memory() {
  const store = new Map<string, string>()
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  }
}

const isNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.every((n) => typeof n === 'number')

describe('saved values', () => {
  it('gives back what was written, with when', () => {
    const storage = memory()
    const at = new Date('2026-12-06T14:05:00Z')
    expect(writeSaved('k', [1, 2], at, storage)).toEqual({ savedAt: at.toISOString(), value: [1, 2] })
    expect(readSaved('k', isNumbers, storage)).toEqual({ savedAt: at.toISOString(), value: [1, 2] })
  })

  it('is empty when nothing was written', () => {
    expect(readSaved('k', isNumbers, memory())).toBeNull()
  })

  it('ignores what it cannot read or does not recognise', () => {
    const storage = memory()
    storage.store.set('k', '{"savedAt":')
    expect(readSaved('k', isNumbers, storage)).toBeNull()
    storage.store.set('k', '{"savedAt":"2026-12-06T14:05:00.000Z","value":["a"]}')
    expect(readSaved('k', isNumbers, storage)).toBeNull()
    storage.store.set('k', '{"value":[1]}')
    expect(readSaved('k', isNumbers, storage)).toBeNull()
  })

  it('still answers with the value when storage refuses it', () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(writeSaved('k', [1], new Date('2026-12-06T14:05:00Z'), full).value).toEqual([1])
  })
})

describe('savedOn', () => {
  const now = new Date(2026, 11, 6, 18, 0)

  it('says today or yesterday rather than a date', () => {
    expect(savedOn(new Date(2026, 11, 6, 14, 5).toISOString(), now)).toBe('today at 14:05')
    expect(savedOn(new Date(2026, 11, 5, 9, 30).toISOString(), now)).toBe('yesterday at 09:30')
  })

  it('names the day further back', () => {
    expect(savedOn(new Date(2026, 11, 1, 20, 0).toISOString(), now)).toBe('1 December at 20:00')
  })

  it('adds the year when it is not this one', () => {
    expect(savedOn(new Date(2025, 10, 30, 8, 0).toISOString(), now)).toBe('30 November 2025 at 08:00')
  })
})
