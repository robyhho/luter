import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { EnglishProgress as Progress, InterviewSummary, ProgressCard } from '../../shared/api'
import FeedbackCard from '@/feedback/feedback-card'
import { dayLabel } from '@/history/history'
import { englishGroups } from './progress'

export function EnglishProgress({
  progress,
  onOpenInterview,
}: {
  progress: Progress
  onOpenInterview(interview: InterviewSummary): void
}) {
  const { words, phrases, idioms } = englishGroups(progress.items)
  const { cards, interviews } = progress

  if (!progress.items.length && !cards.length && !interviews.length) {
    return (
      <div className="flex flex-col items-center gap-3 pt-12 text-center">
        <img src="/mascot.webp" alt="" className="size-20" />
        <p className="text-base font-medium">Nothing here yet</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          Words you look up, phrases your tutor suggests and interview reviews show up here after a conversation.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <Group title="Words you looked up" count={words.length} empty="Tap a word in a conversation to look it up.">
        <ul className="divide-y">
          {words.map((i) => (
            <li key={i.id} className="py-2.5">
              <p className="text-base font-medium">{i.text}</p>
              {i.meaning && (
                <p lang="zh-CN" className="text-sm text-muted-foreground">
                  {i.meaning}
                </p>
              )}
              {i.times > 1 && <p className="text-xs text-muted-foreground">Looked up in {i.times} conversations</p>}
            </li>
          ))}
        </ul>
      </Group>

      <Group title="Better ways to say it" count={phrases.length} empty="Phrases your tutor suggests show up here.">
        <ul className="divide-y">
          {phrases.map((i) => (
            <li key={i.id} className="py-2.5">
              {i.said && (
                <p className="text-sm text-muted-foreground">
                  <span className="sr-only">You said: </span>
                  {i.said}
                </p>
              )}
              <p className="text-base font-medium">
                <span className="sr-only">More natural: </span>
                {i.text}
              </p>
              {i.meaning && (
                <p lang="zh-CN" className="text-sm text-muted-foreground">
                  {i.meaning}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Group>

      <Group title="Idioms" count={idioms.length} empty="Idioms your tutor suggests show up here.">
        <ul className="divide-y">
          {idioms.map((i) => (
            <li key={i.id} className="py-2.5">
              <p className="text-base font-medium">{i.text}</p>
              {i.meaning && (
                <p lang="zh-CN" className="text-sm text-muted-foreground">
                  {i.meaning}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Group>

      <Group title="Feedback cards" count={cards.length} empty="Suggestions from your conversations show up here.">
        <Cards cards={cards} />
      </Group>

      <Group title="Interview reviews" count={interviews.length} empty="Finish a mock interview to get a written review.">
        <ul className="-mx-1">
          {interviews.map((r) => (
            <li key={r.sessionId}>
              <button
                type="button"
                onClick={() => onOpenInterview(r)}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg px-1 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-medium">{r.title}</span>
                  <span className="block text-sm text-muted-foreground">{dayLabel(new Date(r.createdAt))}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  )
}

/** Cards as they were saved: read only, with the verdict given at the time. */
function Cards({ cards }: { cards: ProgressCard[] }) {
  const days: { label: string; cards: ProgressCard[] }[] = []
  for (const c of cards) {
    const label = dayLabel(new Date(c.at))
    const last = days[days.length - 1]
    if (last?.label === label) last.cards.push(c)
    else days.push({ label, cards: [c] })
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Thumbs show whether you agreed at the time.</p>
      {days.map((d) => (
        <div key={d.label} className="space-y-2">
          <p className="text-sm font-medium">{d.label}</p>
          <ul className="space-y-2">
            {d.cards.map((c) => (
              <li key={`${c.sessionId}-${c.turn}`}>
                <FeedbackCard card={c} verdict={c.verdict} canRate={false} onRate={() => {}} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function Group({ title, count, empty, children }: { title: string; count: number; empty: string; children: ReactNode }) {
  return (
    <details className="group rounded-xl border">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex-1 text-base font-medium">{title}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-3.5 pb-3.5">{count ? children : <p className="text-sm text-muted-foreground">{empty}</p>}</div>
    </details>
  )
}
