import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ReviewedQuestion } from '../../shared/review'
import { Button } from '@/components/ui/button'
import type { ReviewState } from './use-review'

/** The written review after an interview, a tall bottom sheet that scrolls. Loaded lazily, only after an interview. */
export default function ReviewSheet({ state, onRetry, onClose }: { state: ReviewState; onRetry(): void; onClose(): void }) {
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
              <img src="/mascot.png" alt="" className="size-24 motion-safe:animate-pulse" />
              <p className="text-base font-medium">Reading your answers…</p>
              <p className="max-w-xs text-sm text-muted-foreground">
                This takes about half a minute. You can close this and open it again from the main screen.
              </p>
            </div>
          )}
          {state.status === 'error' && (
            <div role="alert" className="flex flex-col items-center gap-3 pt-16 text-center">
              <img src="/mascot.png" alt="" className="size-24" />
              <p className="text-base font-medium">Couldn't write your review</p>
              <p className="max-w-xs text-sm text-muted-foreground">{state.error}</p>
            </div>
          )}
          {state.status === 'done' && (
            <div className="space-y-6">
              <section className="space-y-3" aria-labelledby="review-overall">
                <h3 id="review-overall" className="text-sm font-medium">
                  Overall
                </h3>
                <Points label="Went well" points={state.review.strengths} />
                <Points label="To work on" points={state.review.workOn} />
              </section>
              <section className="space-y-2" aria-labelledby="review-questions">
                <h3 id="review-questions" className="text-sm font-medium">
                  Question by question
                </h3>
                {state.review.questions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">The interview ended before any questions were answered.</p>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Each stronger answer keeps your own examples. Fill in anything in [brackets] with your real details.
                    </p>
                    {state.review.questions.map((q, i) => (
                      <Question key={i} number={i + 1} question={q} />
                    ))}
                  </>
                )}
              </section>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 -mx-4 border-t bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          {state.status === 'error' ? (
            <Button className="h-12 w-full rounded-full text-base" onClick={onRetry}>
              Try again
            </Button>
          ) : (
            <Button className="h-12 w-full rounded-full text-base" variant={state.status === 'done' ? 'default' : 'outline'} onClick={onClose}>
              {state.status === 'done' ? 'Done' : 'Close for now'}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  )
}

function Points({ label, points }: { label: string; points: string[] }) {
  return (
    <div className="rounded-xl bg-muted px-3.5 py-3">
      <p className="text-sm font-medium">{label}</p>
      <ul lang="zh-CN" className="mt-1 list-disc space-y-1 pl-5 text-base">
        {points.map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ul>
    </div>
  )
}

function Question({ number, question: q }: { number: number; question: ReviewedQuestion }) {
  return (
    <details className="group rounded-xl border">
      <summary className="flex min-h-14 cursor-pointer list-none items-start gap-3 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="pt-0.5 text-sm text-muted-foreground tabular-nums">{number}</span>
        <span className="flex-1 text-base font-medium">{q.question}</span>
        <ChevronDown className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 px-3.5 pb-3.5">
        <Part label="What they were looking for">
          <p lang="zh-CN">{q.lookingFor}</p>
        </Part>
        <Part label="What you said">
          <p lang="zh-CN">{q.answerSummary}</p>
        </Part>
        <Part label="A stronger answer">
          <p className="rounded-lg bg-muted px-3 py-2.5 leading-relaxed">
            <Placeholders text={q.improved} />
          </p>
        </Part>
        {q.notes.length > 0 && (
          <Part label="Language notes">
            <ul lang="zh-CN" className="list-disc space-y-1 pl-5">
              {q.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </Part>
        )}
      </div>
    </details>
  )
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1 text-base">
      <p className="text-sm text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}

/** Shows "[a number]" and the like so they stand out as gaps to fill, not part of the answer. */
function Placeholders({ text }: { text: string }) {
  return text.split(/(\[[^\]]+\])/).map((part, i) =>
    /^\[[^\]]+\]$/.test(part) ? (
      <span key={i} className="rounded bg-background px-1 font-medium text-primary">
        {part}
      </span>
    ) : (
      part
    ),
  )
}
