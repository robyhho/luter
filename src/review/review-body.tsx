import { useId, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { InterviewReview, ReviewedQuestion } from '../../shared/review'

/** The written interview review itself, shared by the sheet after an interview and by session history. */
export function ReviewBody({ review }: { review: InterviewReview }) {
  const id = useId()
  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby={`${id}-overall`}>
        <h3 id={`${id}-overall`} className="text-sm font-medium">
          Overall
        </h3>
        <Points label="Went well" points={review.strengths} />
        <Points label="To work on" points={review.workOn} />
      </section>
      <section className="space-y-2" aria-labelledby={`${id}-questions`}>
        <h3 id={`${id}-questions`} className="text-sm font-medium">
          Question by question
        </h3>
        {review.questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">The interview ended before any questions were answered.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Each stronger answer keeps your own examples. Fill in anything in [brackets] with your real details.
            </p>
            {review.questions.map((q, i) => (
              <Question key={i} number={i + 1} question={q} />
            ))}
          </>
        )}
      </section>
    </div>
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
