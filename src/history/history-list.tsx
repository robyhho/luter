import { useState } from 'react'
import { ChevronRight, LoaderCircle } from 'lucide-react'
import type { SessionHistory, SessionSummary } from '../../shared/api'
import { getHistory, NetworkError } from '@/api'
import { Button } from '@/components/ui/button'
import { clock } from '@/progress/saved'
import { SavedNotice } from '@/progress/saved-notice'
import { useSaved } from '@/progress/use-saved'
import { cachedHistory, durationLabel, groupByDay, mergePage, rememberHistory, sessionTitle, turnsLabel } from './history'

const firstPage = () => getHistory()

/** Past conversations, newest first, a page at a time. The first page opens offline from what was last loaded. */
export function HistoryList({ onOpen }: { onOpen(session: SessionSummary): void }) {
  const first = useSaved(firstPage, cachedHistory, rememberHistory)
  const [more, setMore] = useState<SessionHistory | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState('')

  if (!first.saved) return <SavedNotice state={first} what="your conversations" onRetry={first.refresh} />

  const sessions = mergePage(first.saved.value.sessions, more?.sessions ?? [])
  const nextBefore = more ? more.nextBefore : first.saved.value.nextBefore

  function loadMore() {
    if (!nextBefore) return
    setLoadingMore(true)
    setMoreError('')
    getHistory(nextBefore).then(
      (page) => setMore((m) => ({ sessions: mergePage(m?.sessions ?? [], page.sessions), nextBefore: page.nextBefore })),
      (err) =>
        setMoreError(
          err instanceof NetworkError
            ? "You're offline. Older conversations load when you're back online."
            : err instanceof Error
              ? err.message
              : String(err),
        ),
    ).finally(() => setLoadingMore(false))
  }

  return (
    <div className="space-y-6">
      <SavedNotice state={first} what="your conversations" onRetry={first.refresh} />
      {sessions.length === 0 ? (
        <div className="flex flex-col items-center gap-3 pt-12 text-center">
          <img src="/mascot.webp" alt="" className="size-20" />
          <p className="text-base font-medium">No conversations yet</p>
          <p className="max-w-xs text-sm text-muted-foreground">Each conversation shows up here once it's saved, transcript and all.</p>
        </div>
      ) : (
        groupByDay(sessions).map((day) => (
          <section key={day.label} className="space-y-2" aria-label={day.label}>
            <h3 className="text-sm font-medium">{day.label}</h3>
            <ul className="divide-y rounded-xl border">
              {day.sessions.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(s)}
                    className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium">{sessionTitle(s)}</span>
                      <span className="block text-sm text-muted-foreground">
                        {clock(new Date(s.startedAt))}, {durationLabel(s.startedAt, s.endedAt)}, {turnsLabel(s.turnCount)}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {nextBefore && (
        <div className="space-y-2">
          <Button variant="outline" className="h-11 w-full text-base" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? <LoaderCircle className="size-5 animate-spin" aria-label="Loading" /> : 'Load more'}
          </Button>
          {moreError && (
            <p role="alert" className="text-center text-sm text-muted-foreground">
              {moreError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
