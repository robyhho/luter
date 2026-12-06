import { useEffect, useRef } from 'react'
import type { Verdict } from '../../shared/api'
import type { Line } from '@/live/tutor'
import { Button } from '@/components/ui/button'
import FeedbackCard from './feedback-card'

/** End of session summary of the feedback cards, a bottom sheet. Loaded lazily, only after a session with cards. */
export default function FeedbackSheet({
  lines,
  canRate,
  onRate,
  onClose,
}: {
  lines: Line[]
  canRate: boolean
  onRate(lineId: number, verdict: Verdict | undefined): void
  onClose(): void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cards = lines.filter((l) => l.feedback)
  const rated = cards.filter((l) => l.verdict).length

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="feedback-sheet-title"
      className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/30 open:motion-safe:animate-in open:motion-safe:slide-in-from-bottom open:motion-safe:duration-200"
    >
      <div className="space-y-4 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="mx-auto h-1 w-10 rounded-full bg-border" aria-hidden />
        <div className="space-y-1">
          <h2 id="feedback-sheet-title" className="text-lg font-semibold">
            {cards.length === 1 ? 'One thing to try next time' : `${cards.length} things to try next time`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {canRate
              ? "Agree or disagree with each one. Ones you disagree with won't come back in later sessions."
              : `Saved. You rated ${rated} of ${cards.length}.`}
          </p>
        </div>
        <ul className="space-y-2">
          {cards.map((l) => (
            <li key={l.id}>
              <FeedbackCard card={l.feedback!} verdict={l.verdict} canRate={canRate} onRate={(v) => onRate(l.id, v)} />
            </li>
          ))}
        </ul>
        <Button className="h-12 w-full rounded-full text-base" onClick={onClose}>
          Done
        </Button>
      </div>
    </dialog>
  )
}
