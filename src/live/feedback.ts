import { MAX_FEEDBACK_GIVEN, MAX_FEEDBACK_TURN, worthReviewing, type FeedbackCard, type FeedbackRequest } from '../../shared/feedback'
import type { Line } from './tutor'

export interface PendingReview {
  lineId: number
  tutor: string
  learner: string
}

/** Learner lines whose text is complete: the tutor has answered them, or the conversation is over. */
export function readyForReview(lines: Line[], reviewed: Set<number>, ended: boolean): PendingReview[] {
  const out: PendingReview[] = []
  let tutor = ''
  lines.forEach((line, i) => {
    if (line.who === 'tutor') tutor = line.text.trim()
    else if (!reviewed.has(line.id) && (ended || lines.slice(i + 1).some((l) => l.who === 'tutor')))
      out.push({ lineId: line.id, tutor, learner: line.text.trim() })
  })
  return out
}

/**
 * Reviews learner turns in the background, one at a time so each knows the corrections before it.
 * Never touches the audio: results only patch the transcript.
 */
export class FeedbackQueue {
  private tail: Promise<void> = Promise.resolve()
  private reviewed = new Set<number>()
  private given: string[] = []

  constructor(
    private review: (request: FeedbackRequest) => Promise<FeedbackCard | null>,
    private onResult: (lineId: number, card: FeedbackCard | null) => void,
  ) {}

  update(lines: Line[], ended: boolean): void {
    for (const r of readyForReview(lines, this.reviewed, ended)) {
      this.reviewed.add(r.lineId)
      if (!worthReviewing(r.learner)) continue
      this.tail = this.tail.then(async () => {
        let card: FeedbackCard | null = null
        try {
          // Cut to the Worker's caps, which would refuse the whole review: the tutor's question is at the end of its turn.
          card = await this.review({
            tutor: r.tutor.slice(-MAX_FEEDBACK_TURN),
            learner: r.learner.slice(0, MAX_FEEDBACK_TURN),
            given: this.given.slice(-MAX_FEEDBACK_GIVEN),
          })
        } catch (err) {
          console.warn('[luter] feedback failed', err)
        }
        if (card) this.given.push(card.better)
        this.onResult(r.lineId, card)
      })
    }
  }

  /** Resolves once every queued turn has its result. */
  idle(): Promise<void> {
    return this.tail
  }
}
