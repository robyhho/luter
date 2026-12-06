import { CloudOff, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { savedOn } from './saved'
import type { SavedState } from './use-saved'

/**
 * Says in words where what's on screen came from when it isn't fresh from the server, or why nothing is there.
 * what finishes "Loading …" and "Couldn't load …", e.g. "your progress".
 */
export function SavedNotice({ state, what, onRetry }: { state: SavedState<unknown>; what: string; onRetry(): void }) {
  const { saved, status, error } = state

  if (!saved) {
    if (status === 'loading' || status === 'ready') {
      return (
        <div role="status" className="flex flex-col items-center gap-3 pt-16 text-center text-muted-foreground">
          <LoaderCircle className="size-6 animate-spin" aria-hidden />
          <p className="text-base">Loading {what}…</p>
        </div>
      )
    }
    return (
      <div role="alert" className="flex flex-col items-center gap-3 pt-12 text-center">
        <img src="/mascot.webp" alt="" className="size-20" />
        <p className="text-base font-medium">{status === 'offline' ? "You're offline" : `Couldn't load ${what}`}</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {status === 'offline'
            ? `Nothing's saved on this phone yet. Connect once and ${what} will open offline after that.`
            : error}
        </p>
        <Button variant="outline" className="h-11 px-5 text-base" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  if (status !== 'offline' && status !== 'failed') return null
  const when = savedOn(saved.savedAt)
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl bg-muted px-3.5 py-3 text-sm">
      <CloudOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <p className="flex-1">
        {status === 'offline' ? `Offline. Showing what was saved ${when}.` : `Couldn't refresh: ${sentence(error)} Showing what was saved ${when}.`}
      </p>
      {status === 'failed' && (
        <Button variant="ghost" className="-my-2 -mr-2 h-10 px-3 text-sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

/** Server messages don't all end in a full stop, and another sentence follows this one. */
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)
