import { useCallback, useEffect, useRef, useState } from 'react'
import type { InterviewReview, ReviewRequest } from '../../shared/review'
import { reviewInterview } from '../api'
import type { ReviewBrief } from '../interview'
import type { Line } from '../live/tutor'
import { forgetReview, pendingReview, rememberPending, rememberReview, rememberedReview, reviewRequest } from './review'

export type ReviewState =
  | { title: string; status: 'loading' }
  | { title: string; status: 'error'; error: string }
  | { title: string; status: 'done'; review: InterviewReview }

/** The written review of the last interview: asked for when it ends, kept until the next conversation starts. */
export function useInterviewReview() {
  const [kept] = useState(rememberedReview)
  // A review still being written when the page last closed is asked for again.
  const [resume] = useState(() => (kept ? null : pendingReview()))
  const [state, setState] = useState<ReviewState | null>(() =>
    kept ? { ...kept, status: 'done' } : resume && { title: resume.title, status: 'loading' },
  )
  const [open, setOpen] = useState(false)
  const pending = useRef<ReviewRequest | null>(null)

  const run = useCallback((request: ReviewRequest) => {
    pending.current = request
    rememberPending(request)
    setState({ title: request.title, status: 'loading' })
    reviewInterview(request).then(
      (review) => {
        if (pending.current !== request) return
        setState({ title: request.title, status: 'done', review })
        rememberReview({ title: request.title, review })
      },
      (err) => {
        if (pending.current !== request) return
        setState({ title: request.title, status: 'error', error: err instanceof Error ? err.message : String(err) })
      },
    )
  }, [])

  useEffect(() => {
    if (resume) run(resume)
  }, [resume, run])

  const begin = useCallback(
    (sessionId: string, brief: ReviewBrief, lines: Line[]) => {
      run(reviewRequest(sessionId, brief, lines))
      setOpen(true)
    },
    [run],
  )

  const retry = useCallback(() => pending.current && run(pending.current), [run])

  const clear = useCallback(() => {
    pending.current = null
    setState(null)
    setOpen(false)
    forgetReview()
  }, [])

  return { state, open, setOpen, begin, retry, clear }
}
