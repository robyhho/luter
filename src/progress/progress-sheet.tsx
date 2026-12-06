import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { InterviewSummary, Mode, SessionSummary } from '../../shared/api'
import { getProgress } from '@/api'
import { Button } from '@/components/ui/button'
import { HistoryList } from '@/history/history-list'
import { sessionTitle } from '@/history/history'
import { SessionView } from '@/history/session-view'
import { EnglishProgress } from './english-progress'
import { MandarinProgress } from './mandarin-progress'
import { cachedProgress, rememberProgress } from './progress'
import { SavedNotice } from './saved-notice'
import { Tabs, panelId, tabId } from './tabs'
import { useOnline, useSaved } from './use-saved'

export type ProgressTab = 'progress' | 'history'

export interface ProgressSheetProps {
  /** The learner's mode, to pick the progress saved on the device before the server answers. */
  mode: Mode
  initialTab?: ProgressTab
  onClose(): void
}

interface Opened {
  id: string
  title: string
  preview?: SessionSummary
  view: 'review' | 'transcript'
}

const TAB_BASE = 'progress-sheet'
const TABS: { value: ProgressTab; label: string }[] = [
  { value: 'progress', label: 'Progress' },
  { value: 'history', label: 'History' },
]

/**
 * What the learner knows and what they've done, a tall bottom sheet with two tabs. Opening a past conversation
 * or an interview review shows it in place, with Back. Mount it to open it. Loaded lazily.
 */
export default function ProgressSheet({ mode, initialTab = 'progress', onClose }: ProgressSheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<ProgressTab>(initialTab)
  // A tab loads the first time it's shown, then stays mounted so switching back keeps its place and data.
  const [visited, setVisited] = useState<Set<ProgressTab>>(() => new Set([initialTab]))
  const [opened, setOpened] = useState<Opened | null>(null)
  const opener = useRef<{ element: Element | null; scrollTop: number } | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    dialog.scrollTop = 0
  }, [])

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (opened) {
      dialog.scrollTop = 0
      return
    }
    const back = opener.current
    if (!back) return
    opener.current = null
    dialog.scrollTop = back.scrollTop
    if (back.element instanceof HTMLElement && back.element.isConnected) back.element.focus({ preventScroll: true })
  }, [opened])

  function changeTab(next: ProgressTab) {
    setTab(next)
    setVisited((v) => (v.has(next) ? v : new Set(v).add(next)))
    if (ref.current) ref.current.scrollTop = 0
  }

  function open(session: Opened) {
    opener.current = { element: document.activeElement, scrollTop: ref.current?.scrollTop ?? 0 }
    setOpened(session)
  }

  const openInterview = (r: InterviewSummary) => open({ id: r.sessionId, title: `Interview: ${r.title}`, view: 'review' })

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label={opened ? opened.title : 'Progress and history'}
      className="mx-auto mt-auto mb-0 h-[92dvh] max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/30 open:motion-safe:animate-in open:motion-safe:slide-in-from-bottom open:motion-safe:duration-200"
    >
      <div className="flex min-h-full flex-col">
        <div className="sticky top-0 z-10 space-y-3 bg-background px-4 pt-3 pb-3">
          <div className="mx-auto h-1 w-10 rounded-full bg-border" aria-hidden />
          {!opened && <Tabs base={TAB_BASE} label="Show" value={tab} options={TABS} onChange={changeTab} />}
        </div>

        <div className="flex-1 px-4 pb-6">
          <div
            role="tabpanel"
            id={panelId(TAB_BASE, 'progress')}
            aria-labelledby={tabId(TAB_BASE, 'progress')}
            hidden={Boolean(opened) || tab !== 'progress'}
          >
            {visited.has('progress') && <ProgressPanel mode={mode} onOpenInterview={openInterview} />}
          </div>
          <div
            role="tabpanel"
            id={panelId(TAB_BASE, 'history')}
            aria-labelledby={tabId(TAB_BASE, 'history')}
            hidden={Boolean(opened) || tab !== 'history'}
          >
            {visited.has('history') && (
              <HistoryList onOpen={(s) => open({ id: s.id, title: sessionTitle(s), preview: s, view: 'transcript' })} />
            )}
          </div>
          {opened && (
            <SessionView key={opened.id} id={opened.id} title={opened.title} preview={opened.preview} initialView={opened.view} />
          )}
        </div>

        <div className="sticky bottom-0 border-t bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          {opened ? (
            <Button variant="outline" className="h-12 w-full rounded-full text-base" onClick={() => setOpened(null)}>
              Back to {tab === 'progress' ? 'progress' : 'history'}
            </Button>
          ) : (
            <Button className="h-12 w-full rounded-full text-base" onClick={onClose}>
              Done
            </Button>
          )}
        </div>
      </div>
    </dialog>
  )
}

function ProgressPanel({ mode, onOpenInterview }: { mode: Mode; onOpenInterview(interview: InterviewSummary): void }) {
  const cached = useCallback(() => cachedProgress(mode), [mode])
  const state = useSaved(getProgress, cached, rememberProgress)
  const online = useOnline() && state.status !== 'offline'

  if (!state.saved) return <SavedNotice state={state} what="your progress" onRetry={state.refresh} />
  const progress = state.saved.value
  return (
    <div className="space-y-4">
      <SavedNotice state={state} what="your progress" onRetry={state.refresh} />
      {progress.mode === 'topic' ? (
        <MandarinProgress
          progress={progress}
          online={online}
          onChange={(change) => state.update((p) => (p.mode === 'topic' ? change(p) : p))}
        />
      ) : (
        <EnglishProgress progress={progress} onOpenInterview={onOpenInterview} />
      )}
    </div>
  )
}
