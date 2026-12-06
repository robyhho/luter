import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { NetworkError } from '@/api'
import type { Saved } from './saved'

/** loading: asking the server; offline: it couldn't be reached; failed: it answered with an error. */
export type LoadStatus = 'loading' | 'ready' | 'offline' | 'failed'

export interface SavedState<T> {
  saved: Saved<T> | null
  status: LoadStatus
  error: string
}

/**
 * Shows what was saved on the device at once, refreshes it from the server in the background, and again when the
 * phone comes back online. Pass stable functions: a new load or remember on each render refetches every time.
 */
export function useSaved<T>(
  load: () => Promise<T>,
  cached: () => Saved<T> | null,
  remember: (value: T, at?: Date) => Saved<T>,
) {
  const [state, setState] = useState<SavedState<T>>(() => ({ saved: cached(), status: 'loading', error: '' }))

  const refresh = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading', error: '' }))
    load().then(
      (value) => setState({ saved: remember(value), status: 'ready', error: '' }),
      (err) =>
        setState((s) => ({
          ...s,
          status: err instanceof NetworkError ? 'offline' : 'failed',
          error: err instanceof Error ? err.message : String(err),
        })),
    )
  }, [load, remember])

  useEffect(() => {
    refresh()
    addEventListener('online', refresh)
    return () => removeEventListener('online', refresh)
  }, [refresh])

  /** Changes what's shown and saved without asking the server, for an optimistic update. */
  const update = useCallback(
    (change: (value: T) => T) =>
      setState((s) => (s.saved ? { ...s, saved: remember(change(s.saved.value), new Date(s.saved.savedAt)) } : s)),
    [remember],
  )

  return { ...state, refresh, update }
}

function subscribe(onChange: () => void) {
  addEventListener('online', onChange)
  addEventListener('offline', onChange)
  return () => {
    removeEventListener('online', onChange)
    removeEventListener('offline', onChange)
  }
}

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
