import { useEffect, useRef } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ReviewBody } from './review-body'
import type { ReviewState } from './use-review'

/** The written review after an interview, a tall bottom sheet that scrolls. Loaded lazily, only after an interview. */
export default function ReviewSheet({
  state,
  onRetry,
  onRetryInterview,
  onClose,
}: {
  state: ReviewState
  onRetry(): void
  onRetryInterview(): void
  onClose(): void
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    // Opening focuses the first question, which would scroll past the verdict.
    dialog.scrollTop = 0
  }, [])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="review-sheet-title"
      className="mx-auto mt-auto mb-0 h-[92dvh] max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/30 open:motion-safe:animate-in open:motion-safe:slide-in-from-bottom open:motion-safe:duration-200"
    >
      <div className="flex min-h-full flex-col px-4 pt-3">
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />
        <div className="mt-3 space-y-0.5">
          <h2 id="review-sheet-title" className="text-lg font-semibold">
            Interview review
          </h2>
          <p className="text-sm text-muted-foreground">{state.title}</p>
        </div>

        <div className="flex-1 py-4" aria-live="polite">
          {state.status === 'loading' && (
            <div role="status" className="flex flex-col items-center gap-3 pt-16 text-center">
              <img src="/mascot.webp" alt="" className="size-24 motion-safe:animate-pulse" />
              <p className="text-base font-medium">Reading your answers…</p>
              <p className="max-w-xs text-sm text-muted-foreground">
                This takes about half a minute. You can close this and open it again from the main screen.
              </p>
            </div>
          )}
          {state.status === 'error' && (
            <div role="alert" className="flex flex-col items-center gap-3 pt-16 text-center">
              <img src="/mascot.webp" alt="" className="size-24" />
              <p className="text-base font-medium">Couldn't write your review</p>
              <p className="max-w-xs text-sm text-muted-foreground">{state.error}</p>
            </div>
          )}
          {state.status === 'done' && (
            <ReviewBody review={state.review} />
          )}
        </div>

        <div className="sticky bottom-0 -mx-4 border-t bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          {state.status === 'error' ? (
            <Button className="h-12 w-full rounded-full text-base" onClick={onRetry}>
              Try again
            </Button>
          ) : state.status === 'done' ? (
            <div className="flex gap-2">
              <Button className="h-12 flex-1 rounded-full text-base" variant="outline" onClick={onClose}>
                Done
              </Button>
              <Button className="h-12 flex-1 rounded-full text-base" onClick={onRetryInterview}>
                <RotateCcw className="size-4" aria-hidden />
                Retry interview
              </Button>
            </div>
          ) : (
            <Button className="h-12 w-full rounded-full text-base" variant="outline" onClick={onClose}>
              Close for now
            </Button>
          )}
        </div>
      </div>
    </dialog>
  )
}
