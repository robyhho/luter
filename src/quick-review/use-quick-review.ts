import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Mode } from '../../shared/api'
import { getQuickReview } from '../api'
import { reviewOutbox } from '../live/outbox'
import { cachedQuickReview, rememberQuickReview, type SavedReview } from './cache'
import { withoutPending } from './queue'

/**
 * The cards a quick review would show now: the server's, or the last ones saved on the device when it can't be
 * reached, less any answered in a review that hasn't reached the server yet. Loaded again when version changes.
 */
export function useQuickReview(mode: Mode, version: number) {
  const [saved, setSaved] = useState<SavedReview | null>(() => cachedQuickReview(mode))
  const [failed, setFailed] = useState(false)
  const [pendingVersion, setPendingVersion] = useState(0)

  useEffect(() => {
    let current = true
    getQuickReview().then(
      (review) => {
        // The server answers for the learner's mode now, which a cached profile can still have wrong for a moment.
        if (!current || review.items.some((i) => (i.kind === 'word') !== (mode === 'topic'))) return
        setSaved(rememberQuickReview(mode, review))
        setFailed(false)
      },
      (err) => {
        if (!current) return
        console.warn('[luter] quick review', err)
        setFailed(true)
        setSaved((prev) => (prev?.mode === mode ? prev : cachedQuickReview(mode)))
      },
    )
    return () => {
      current = false
    }
  }, [mode, version])

  const forMode = saved?.mode === mode ? saved : null
  const review = useMemo(
    () => forMode && withoutPending(forMode.review, reviewOutbox.entries().map((e) => e.save)),
    // pendingVersion: the outbox lives in localStorage, so a review written to it says so by bumping this.
    [forMode, pendingVersion],
  )
  const pendingChanged = useCallback(() => setPendingVersion((v) => v + 1), [])

  return { review, offline: failed && forMode !== null, pendingChanged }
}
