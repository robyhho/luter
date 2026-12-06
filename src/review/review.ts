import { MAX_REVIEW_FIELD, MAX_REVIEW_TRANSCRIPT, MAX_REVIEW_TURNS, readReview, type InterviewReview, type ReviewRequest } from '../../shared/review'
import type { ReviewBrief } from '../interview'
import type { Line } from '../live/tutor'

/** What the review is about, with the transcript cut to the Worker's caps from the end: the questions come first. */
export function reviewRequest(sessionId: string, brief: ReviewBrief, lines: Line[]): ReviewRequest {
  const turns: ReviewRequest['turns'] = []
  let total = 0
  for (const l of lines) {
    const text = l.text.trim().slice(0, MAX_REVIEW_FIELD)
    if (!text) continue
    if (turns.length === MAX_REVIEW_TURNS || total + text.length > MAX_REVIEW_TRANSCRIPT) break
    turns.push({ who: l.who === 'you' ? 'learner' : 'tutor', text })
    total += text.length
  }
  return { ...brief, sessionId, turns }
}

export interface FinishedReview {
  title: string
  review: InterviewReview
}

interface Storage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const KEY = 'luter.review'

// The learner may read the review in pieces between other apps, and iOS can reload the page in between.
export function rememberReview(finished: FinishedReview, storage: Storage = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(finished))
  } catch {
    // Only lost if the page reloads.
  }
}

export function rememberedReview(storage: Storage = localStorage): FinishedReview | null {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? 'null') as Partial<FinishedReview> | null
    const review = readReview(parsed?.review)
    return typeof parsed?.title === 'string' && review ? { title: parsed.title, review } : null
  } catch {
    return null
  }
}

export function forgetReview(storage: Storage = localStorage): void {
  try {
    storage.removeItem(KEY)
  } catch {
    // Nothing to forget.
  }
}
