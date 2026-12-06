import type { Mode, QuickReview } from '../../shared/api'

const KEY = 'luter.quickReview'

interface Storage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** The last quick review loaded, so a review can start with no signal. */
export interface SavedReview {
  mode: Mode
  savedAt: string
  review: QuickReview
}

/** A learner who switched what they practise has the other mode's cards saved, which aren't theirs to review now. */
export function cachedQuickReview(mode: Mode, storage: Storage = localStorage): SavedReview | null {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? 'null') as Partial<SavedReview> | null
    if (parsed?.mode !== mode || typeof parsed.savedAt !== 'string') return null
    if (!Array.isArray(parsed.review?.items) || typeof parsed.review.dueCount !== 'number') return null
    return parsed as SavedReview
  } catch {
    return null
  }
}

export function rememberQuickReview(mode: Mode, review: QuickReview, now = new Date(), storage: Storage = localStorage): SavedReview {
  const saved = { mode, savedAt: now.toISOString(), review }
  try {
    storage.setItem(KEY, JSON.stringify(saved))
  } catch {
    // Storage blocked or full: only an offline review misses out.
  }
  return saved
}
