// Quick review: which cards a two minute review shows, and what each "Got it" or "Not yet" does to them.
// Mandarin words keep to the state and strength model in vocab.ts; English items, which have no strength,
// get a gap that grows with each "Got it".
import { WORD_DIRECTIONS, type ReviewOutcome, type WordDirection } from './api'
import {
  KNOWN_THRESHOLD,
  LEARNING_THRESHOLD,
  applyEvidence,
  effectiveStrength,
  type StrengthAt,
  type WordEvidence,
  type WordProgress,
  type WordState,
} from './vocab'

/** About two minutes at ten to fifteen seconds a card. */
export const REVIEW_CARDS = 10
/** Each word is practised in both directions, so it takes two cards. */
export const REVIEW_WORDS = REVIEW_CARDS / WORD_DIRECTIONS.length
/** Gap after an English item's first "Got it", or after a "Not yet". */
export const FIRST_INTERVAL_DAYS = 1
/** Each "Got it" on a due English item multiplies its gap by this: 1, 2.5, 6 and 16 days, then 39. */
export const INTERVAL_GROWTH = 2.5

const DAY_MS = 86_400_000

/**
 * A word is due once decay takes it below the floor of its state, the point where it's weaker than its state
 * claims. A stronger word takes longer to get there, and a known word's slower decay stretches the gap again.
 * Introduced words have no floor: they haven't been recalled yet, so they come in among the weakest instead
 * and don't count against the recall rate on due cards.
 */
const DUE_BELOW: Record<WordState, number> = { introduced: 0, learning: LEARNING_THRESHOLD, known: KNOWN_THRESHOLD }

export function isWordDue(w: StrengthAt, now: Date): boolean {
  return effectiveStrength(w, now) < DUE_BELOW[w.state]
}

export interface Picked {
  id: number
  due: boolean
}

/** Due words first, the furthest below their floor first, then the weakest of the rest. */
export function pickReviewWords(words: (StrengthAt & { id: number })[], now: Date, limit = REVIEW_WORDS): Picked[] {
  const scored = words.map((w) => {
    const s = effectiveStrength(w, now)
    const due = s < DUE_BELOW[w.state]
    return { id: w.id, due, rank: due ? s / DUE_BELOW[w.state] : s }
  })
  return scored
    .sort((a, b) => Number(b.due) - Number(a.due) || a.rank - b.rank)
    .slice(0, limit)
    .map(({ id, due }) => ({ id, due }))
}

/**
 * One review's answers on a word as session evidence: saying the word is use, recalling what it means on
 * hearing it is hearing and replying, and "Not yet" counts like a lookup. Each direction counts once.
 */
function reviewEvidence(results: { direction: WordDirection; outcome: ReviewOutcome }[]): WordEvidence {
  const outcome = new Map<WordDirection, ReviewOutcome>()
  for (const r of results) if (outcome.get(r.direction) !== 'not_yet') outcome.set(r.direction, r.outcome)
  const hear = outcome.get('hear_meaning')
  const say = outcome.get('meaning_say')
  return {
    used: Number(say === 'got'),
    heardReplied: Number(hear === 'got'),
    said: Number(hear !== undefined),
    lookups: Number(hear === 'not_yet') + Number(say === 'not_yet'),
  }
}

const utcDay = (iso: string) => iso.slice(0, 10)

/**
 * A whole review counts as one session for decision 25, so a word moves up one state at most. On top of that a
 * word never becomes known on the same day as its last evidence, so a session and a review, or two reviews,
 * on one day can't take a word from introduced to known. Days are UTC.
 */
export function applyWordReview(
  prev: WordProgress,
  results: { direction: WordDirection; outcome: ReviewOutcome }[],
  now: Date,
): WordProgress {
  const next = applyEvidence(prev, reviewEvidence(results), false, now) ?? prev
  if (next.state === 'known' && prev.state !== 'known' && utcDay(prev.lastSeenAt) === utcDay(now.toISOString()))
    return { ...next, state: 'learning' }
  return next
}

export interface EnglishSchedule {
  /** Null until the first "Got it" or "Not yet". */
  intervalDays: number | null
  dueAt: string | null
}

export interface ScheduledEnglishItem extends EnglishSchedule {
  id: number
  lastAt: string
}

/** Only items reviewed before can be due; new ones come in among the weakest, like introduced words. */
export function isEnglishDue(item: EnglishSchedule, now: Date): boolean {
  return item.dueAt !== null && Date.parse(item.dueAt) <= now.getTime()
}

/** Due items first, most overdue first, then never-reviewed items newest first, then the shortest gaps. */
export function pickEnglishItems(items: ScheduledEnglishItem[], now: Date, limit = REVIEW_CARDS): Picked[] {
  const due = items.filter((i) => isEnglishDue(i, now)).sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!))
  const fresh = items.filter((i) => i.dueAt === null).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
  const waiting = items
    .filter((i) => i.dueAt !== null && !isEnglishDue(i, now))
    .sort((a, b) => a.intervalDays! - b.intervalDays! || Date.parse(a.dueAt!) - Date.parse(b.dueAt!))
  return [...due.map((i) => ({ id: i.id, due: true })), ...[...fresh, ...waiting].map((i) => ({ id: i.id, due: false }))].slice(0, limit)
}

/**
 * The item's new schedule after a review, or null to leave it. A "Got it" before the item is due changes
 * nothing, so reviewing the same few items several times in a day doesn't stretch their gaps.
 */
export function scheduleEnglish(item: EnglishSchedule, outcome: ReviewOutcome, now: Date): EnglishSchedule | null {
  let intervalDays: number
  if (outcome === 'not_yet') intervalDays = FIRST_INTERVAL_DAYS
  else if (item.dueAt === null || item.intervalDays === null) intervalDays = FIRST_INTERVAL_DAYS
  else if (isEnglishDue(item, now)) intervalDays = item.intervalDays * INTERVAL_GROWTH
  else return null
  return { intervalDays, dueAt: new Date(now.getTime() + intervalDays * DAY_MS).toISOString() }
}
