// One quick review from first card to summary, kept as plain data so it can be saved however far it got.
import type { QuickReview, QuickReviewItem, QuickReviewResult, QuickReviewSave, ReviewOutcome } from '../../shared/api'

export interface Run {
  id: string
  startedAt: string
  cards: QuickReviewItem[]
  index: number
  /** The answer is showing, so the learner can mark it. */
  revealed: boolean
  /** When the current card came up. */
  shownAt: string
  results: QuickReviewResult[]
}

export function startRun(cards: QuickReviewItem[], id: string, now: Date): Run {
  const at = now.toISOString()
  return { id, startedAt: at, cards, index: 0, revealed: false, shownAt: at, results: [] }
}

export const isFinished = (run: Run) => run.index >= run.cards.length

export const reveal = (run: Run): Run => (isFinished(run) ? run : { ...run, revealed: true })

/** Marking needs the answer on screen first: retrieval, not rereading. */
export function answer(run: Run, outcome: ReviewOutcome, now: Date): Run {
  if (!run.revealed || isFinished(run)) return run
  const card = run.cards[run.index]
  const at = now.toISOString()
  const result: QuickReviewResult = {
    kind: card.kind,
    id: card.id,
    direction: card.direction,
    outcome,
    due: card.due,
    shownAt: run.shownAt,
    answeredAt: at,
  }
  return { ...run, index: run.index + 1, revealed: false, shownAt: at, results: [...run.results, result] }
}

export const progressText = (run: Run) => `${Math.min(run.index + 1, run.cards.length)} of ${run.cards.length}`

/** Null when nothing was answered, which isn't worth a save. */
export function runSave(run: Run, now: Date): QuickReviewSave | null {
  if (run.results.length === 0) return null
  return { id: run.id, startedAt: run.startedAt, endedAt: now.toISOString(), results: run.results }
}

// No promise about when the next review falls: the browser doesn't have the strengths that decide it.
export function summary(run: Run) {
  const answered = run.results.length
  const got = run.results.filter((r) => r.outcome === 'got').length
  return {
    got,
    answered,
    title: got === answered ? `All ${answered} got it` : `${got} of ${answered} got it`,
    detail: got === answered ? '' : 'The ones marked Not yet come back sooner.',
  }
}

const key = (i: { kind: string; id: number }) => `${i.kind}:${i.id}`

/**
 * A review the server doesn't have yet already changed those words, so they're left out rather than shown again
 * from a review loaded before it. Both cards of a word go, as the server takes them as one piece of evidence.
 */
export function withoutPending(review: QuickReview, pending: QuickReviewSave[]): QuickReview {
  const answered = new Map<string, boolean>()
  for (const r of pending.flatMap((p) => p.results)) answered.set(key(r), (answered.get(key(r)) ?? false) || r.due)
  if (answered.size === 0) return review
  const dueAnswered = [...answered.values()].filter(Boolean).length
  return {
    items: review.items.filter((i) => !answered.has(key(i))),
    dueCount: Math.max(0, review.dueCount - dueAnswered),
  }
}

export interface FillDeps {
  pinyin(text: string): string
  /** The word's meaning from the device's dictionary, or null when it has no entry. */
  meaning(text: string): Promise<string | null>
}

/**
 * Words added from a lookup come without pinyin or a meaning, since the server only trusts seeded ones; they're
 * filled from the device, and a word the dictionary doesn't know is left out rather than shown with no answer.
 */
export async function fillWords(items: QuickReviewItem[], deps: FillDeps): Promise<QuickReviewItem[]> {
  // Both cards of a word ask at once, so the lookup is shared as a promise.
  const meanings = new Map<string, Promise<string | null>>()
  const filled = await Promise.all(
    items.map(async (item) => {
      if (item.kind !== 'word' || (item.pinyin !== null && item.gloss !== null)) return item
      if (!meanings.has(item.text)) meanings.set(item.text, deps.meaning(item.text).catch(() => null))
      const gloss = item.gloss ?? (await meanings.get(item.text)!)
      return gloss === null ? null : { ...item, pinyin: item.pinyin ?? deps.pinyin(item.text), gloss }
    }),
  )
  return filled.filter((i): i is QuickReviewItem => i !== null)
}
