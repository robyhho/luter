import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react'
import type { SessionSummary } from '../../shared/api'
import { getSessionDetail, HttpError } from '@/api'
import { Message, MessageAvatar, MessageContent } from '@/components/ui/message'
import { clock } from '@/progress/saved'
import { SavedNotice } from '@/progress/saved-notice'
import { Tabs, panelId, tabId } from '@/progress/tabs'
import { useSaved } from '@/progress/use-saved'
import { ReviewBody } from '@/review/review-body'
import { dayLabel, durationLabel, rememberSession, savedSession, sessionTitle, turnsLabel } from './history'

const PinyinText = lazy(() => import('./pinyin-text'))

type View = 'review' | 'transcript'

/**
 * One past conversation: its transcript, and its written review for an interview that has one. Render it with
 * key={id}: the saved copy is read once, when it mounts.
 */
export function SessionView({
  id,
  title,
  preview,
  initialView,
}: {
  id: string
  /** Shown until the session loads. */
  title: string
  /** What the history list already knows, so the header fills in at once. */
  preview?: SessionSummary
  /** Which part an interview opens on. */
  initialView: View
}) {
  const load = useCallback(
    () =>
      getSessionDetail(id).catch((err: unknown) => {
        // An interview's review is saved as soon as it's written, but the conversation itself goes through the
        // outbox, so the review can be listed before its conversation has reached the server.
        if (err instanceof HttpError && err.status === 404)
          throw new HttpError("This conversation hasn't finished saving yet. Try again in a minute.", 404)
        throw err
      }),
    [id],
  )
  const cached = useCallback(() => savedSession(id), [id])
  const detail = useSaved(load, cached, rememberSession)
  const [view, setView] = useState<View>(initialView)
  const heading = useRef<HTMLHeadingElement>(null)
  const base = useId()
  const session = detail.saved?.value ?? preview

  // Moves focus off the row that opened this, which is now hidden, so a screen reader starts at the top.
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  const review = detail.saved?.value.review
  const turns = detail.saved?.value.turns
  const mandarin = session?.mode === 'topic'

  return (
    <div className="space-y-4">
      <div className="space-y-0.5">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
          {session ? sessionTitle(session) : title}
        </h2>
        {session && (
          <p className="text-sm text-muted-foreground">
            {dayLabel(new Date(session.startedAt))}, {clock(new Date(session.startedAt))},{' '}
            {durationLabel(session.startedAt, session.endedAt)}, {turnsLabel(session.turnCount)}
          </p>
        )}
      </div>

      <SavedNotice state={detail} what="this conversation" onRetry={detail.refresh} />

      {review && (
        <Tabs<View>
          base={base}
          label="Show"
          value={view}
          options={[
            { value: 'review', label: 'Review' },
            { value: 'transcript', label: 'Transcript' },
          ]}
          onChange={setView}
        />
      )}

      {review && (
        <div role="tabpanel" id={panelId(base, 'review')} aria-labelledby={tabId(base, 'review')} hidden={view !== 'review'}>
          <ReviewBody review={review.review} />
        </div>
      )}

      {turns && (
        <div
          role={review ? 'tabpanel' : undefined}
          id={panelId(base, 'transcript')}
          aria-labelledby={review ? tabId(base, 'transcript') : undefined}
          hidden={Boolean(review) && view !== 'transcript'}
        >
          {turns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transcript was saved for this conversation.</p>
          ) : (
            turns.map((t, i) => (
              <Message key={i} from={t.who === 'learner' ? 'user' : 'assistant'} className="py-2">
                <MessageContent className="text-base leading-relaxed">
                  {mandarin ? (
                    <Suspense fallback={<p>{t.text}</p>}>
                      <PinyinText text={t.text} />
                    </Suspense>
                  ) : (
                    <p>{t.text}</p>
                  )}
                  {t.who === 'tutor' && t.translation && <Translation text={t.translation} />}
                </MessageContent>
                {t.who === 'tutor' && <MessageAvatar src="/mascot-head.webp" name="Tutor" className="ring-0" />}
              </Message>
            ))
          )}
        </div>
      )}
    </div>
  )
}

/** Hidden until asked for, as in a live conversation, so rereading is still listening practice first. */
function Translation({ text }: { text: string }) {
  const [shown, setShown] = useState(false)
  if (shown) return <p className="text-sm text-muted-foreground">{text}</p>
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="-my-2 min-h-10 self-start rounded-md text-left text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      Show translation
    </button>
  )
}
