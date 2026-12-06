import type { SessionDetail, SessionHistory, SessionSummary } from '../../shared/api'
import { daysAgo, readSaved, writeSaved, type Saved } from '../progress/saved'

export function sessionTitle(s: SessionSummary): string {
  if (s.reviewTitle) return `Interview: ${s.reviewTitle}`
  if (s.mode === 'fluency') return 'Free chat'
  return s.topic?.label ?? 'Mandarin conversation'
}

export function durationLabel(startedAt: string, endedAt: string): string {
  const ms = Date.parse(endedAt) - Date.parse(startedAt)
  return ms < 60_000 ? 'under a minute' : `${Math.round(ms / 60_000)} min`
}

export const turnsLabel = (n: number) => `${n} ${n === 1 ? 'turn' : 'turns'}`

export function dayLabel(date: Date, now = new Date()): string {
  const ago = daysAgo(date, now)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return date
    .toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    })
    .replace(',', '')
}

export interface DayGroup {
  label: string
  sessions: SessionSummary[]
}

/** Sessions come newest first, so each day's are already together. */
export function groupByDay(sessions: SessionSummary[], now = new Date()): DayGroup[] {
  const groups: DayGroup[] = []
  for (const s of sessions) {
    const label = dayLabel(new Date(s.startedAt), now)
    const last = groups[groups.length - 1]
    if (last?.label === label) last.sessions.push(s)
    else groups.push({ label, sessions: [s] })
  }
  return groups
}

/** A session saved between two page loads can arrive on both pages. */
export function mergePage(shown: SessionSummary[], next: SessionSummary[]): SessionSummary[] {
  const ids = new Set(shown.map((s) => s.id))
  return [...shown, ...next.filter((s) => !ids.has(s.id))]
}

const HISTORY_KEY = 'luter.history'
const SESSIONS_KEY = 'luter.history.sessions'
/** Enough to reread the last few sessions offline without filling storage with transcripts. */
export const MAX_SAVED_SESSIONS = 10

const isHistory = (v: unknown): v is SessionHistory =>
  typeof v === 'object' && v !== null && Array.isArray((v as SessionHistory).sessions)

export const cachedHistory = () => readSaved(HISTORY_KEY, isHistory)

/** Only the first page: later pages are a tap away when online and rarely wanted offline. */
export const rememberHistory = (history: SessionHistory) => writeSaved(HISTORY_KEY, history)

const isDetails = (v: unknown): v is Saved<SessionDetail>[] =>
  Array.isArray(v) && v.every((d) => typeof d?.savedAt === 'string' && typeof d?.value?.id === 'string' && Array.isArray(d.value.turns))

function savedSessions(): Saved<SessionDetail>[] {
  return readSaved(SESSIONS_KEY, isDetails)?.value ?? []
}

export function savedSession(id: string): Saved<SessionDetail> | null {
  return savedSessions().find((d) => d.value.id === id) ?? null
}

export function rememberSession(detail: SessionDetail): Saved<SessionDetail> {
  const saved = { savedAt: new Date().toISOString(), value: detail }
  const rest = savedSessions().filter((d) => d.value.id !== detail.id)
  writeSaved(SESSIONS_KEY, [saved, ...rest].slice(0, MAX_SAVED_SESSIONS))
  return saved
}
