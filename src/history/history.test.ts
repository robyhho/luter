import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionDetail, SessionSummary } from '../../shared/api'
import {
  MAX_SAVED_SESSIONS,
  cachedHistory,
  durationLabel,
  groupByDay,
  mergePage,
  rememberHistory,
  rememberSession,
  savedSession,
  sessionTitle,
  turnsLabel,
} from './history'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString()

const session = (id: string, startedAt: string, extra: Partial<SessionSummary> = {}): SessionSummary => ({
  id,
  mode: 'topic',
  topic: { id: 'food', label: 'Food' },
  startedAt,
  endedAt: startedAt,
  turnCount: 10,
  reviewTitle: null,
  ...extra,
})

describe('session labels', () => {
  it('names a session by its topic, its interview or as a chat', () => {
    expect(sessionTitle(session('a', at(6, 9)))).toBe('Food')
    expect(sessionTitle(session('a', at(6, 9), { topic: null }))).toBe('Mandarin conversation')
    expect(sessionTitle(session('a', at(6, 9), { mode: 'fluency', topic: null }))).toBe('Free chat')
    expect(sessionTitle(session('a', at(6, 9), { mode: 'fluency', topic: null, reviewTitle: 'Data analyst, senior' }))).toBe(
      'Interview: Data analyst, senior',
    )
  })

  it('rounds the length to whole minutes', () => {
    expect(durationLabel(at(6, 9), at(6, 9, 0))).toBe('under a minute')
    expect(durationLabel(at(6, 9), new Date(2026, 11, 6, 9, 0, 59).toISOString())).toBe('under a minute')
    expect(durationLabel(at(6, 9), new Date(2026, 11, 6, 9, 11, 40).toISOString())).toBe('12 min')
  })

  it('counts turns', () => {
    expect(turnsLabel(1)).toBe('1 turn')
    expect(turnsLabel(24)).toBe('24 turns')
  })
})

describe('groupByDay', () => {
  const now = new Date(2026, 11, 6, 20, 0)

  it('groups newest first under today, yesterday and then the date', () => {
    const groups = groupByDay(
      [session('a', at(6, 18)), session('b', at(6, 9)), session('c', at(5, 21)), session('d', at(3, 12))],
      now,
    )
    expect(groups.map((g) => [g.label, g.sessions.map((s) => s.id)])).toEqual([
      ['Today', ['a', 'b']],
      ['Yesterday', ['c']],
      ['Thursday 3 December', ['d']],
    ])
  })

  it('adds the year to days from another year', () => {
    expect(groupByDay([session('a', new Date(2025, 11, 30, 9).toISOString())], now)[0].label).toBe('Tuesday 30 December 2025')
  })
})

describe('mergePage', () => {
  it('adds the next page after the first, once each', () => {
    const merged = mergePage([session('a', at(6, 9)), session('b', at(5, 9))], [session('b', at(5, 9)), session('c', at(4, 9))])
    expect(merged.map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('saved history', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  })
  afterEach(() => store.clear())

  const detail = (id: string): SessionDetail => ({ ...session(id, at(6, 9)), turns: [], review: null })

  it('keeps the first page', () => {
    const saved = rememberHistory({ sessions: [session('a', at(6, 9))], nextBefore: null })
    expect(cachedHistory()).toEqual(saved)
  })

  it('ignores a page it does not recognise', () => {
    store.set('luter.history', JSON.stringify({ savedAt: at(6, 9), value: { sessions: 'no' } }))
    expect(cachedHistory()).toBeNull()
  })

  it('keeps opened sessions, the latest few', () => {
    for (let i = 0; i <= MAX_SAVED_SESSIONS; i++) rememberSession(detail(`s${i}`))
    expect(savedSession('s0')).toBeNull()
    expect(savedSession('s1')?.value.id).toBe('s1')
    expect(savedSession(`s${MAX_SAVED_SESSIONS}`)?.value.id).toBe(`s${MAX_SAVED_SESSIONS}`)
  })

  it('keeps a session reopened among the latest', () => {
    for (let i = 0; i < MAX_SAVED_SESSIONS; i++) rememberSession(detail(`s${i}`))
    rememberSession(detail('s0'))
    rememberSession(detail('new'))
    expect(savedSession('s0')).not.toBeNull()
    expect(savedSession('s1')).toBeNull()
  })
})
