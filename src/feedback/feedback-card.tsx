import type { ReactNode } from 'react'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import type { Verdict } from '../../shared/api'
import type { FeedbackCard as Card } from '../../shared/feedback'
import { cn } from '@/lib/utils'

export interface FeedbackCardProps {
  card: Card
  verdict?: Verdict
  /** False once the session is saved: the verdict shows but can't change. */
  canRate: boolean
  onRate(verdict: Verdict | undefined): void
  className?: string
}

/** A more natural way to say part of a learner turn, with the reason in Mandarin. Loaded lazily. */
export default function FeedbackCard({ card, verdict, canRate, onRate, className }: FeedbackCardProps) {
  const rate = (v: Verdict) => onRate(verdict === v ? undefined : v)
  return (
    <section aria-label="Suggestion" className={cn('rounded-xl border bg-card px-3.5 py-2.5 text-sm', className)}>
      <p className="text-muted-foreground">
        <span className="sr-only">You said: </span>
        {card.said}
      </p>
      <p className="text-base font-medium">
        <span className="sr-only">More natural: </span>
        {card.better}
      </p>
      <p lang="zh-CN" className="mt-0.5 text-muted-foreground">
        {card.reason}
      </p>
      {card.idiom && (
        <p className="mt-0.5 text-muted-foreground">
          <span className="font-medium text-foreground">{card.idiom.text}</span>: <span lang="zh-CN">{card.idiom.meaning}</span>
        </p>
      )}
      <div role="group" aria-label="Is this right?" className="-mr-2 -mb-1 flex justify-end">
        <RateButton label="Agree" pressed={verdict === 'agree'} disabled={!canRate} onClick={() => rate('agree')}>
          <ThumbsUp className="size-4" />
        </RateButton>
        <RateButton label="Disagree" pressed={verdict === 'disagree'} disabled={!canRate} onClick={() => rate('disagree')}>
          <ThumbsDown className="size-4" />
        </RateButton>
      </div>
    </section>
  )
}

function RateButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  pressed: boolean
  disabled: boolean
  onClick(): void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 aria-pressed:bg-muted aria-pressed:text-foreground aria-pressed:disabled:opacity-100 aria-pressed:[&_svg]:fill-current"
    >
      {children}
    </button>
  )
}
