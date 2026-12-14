import type {
  ApiError,
  Language,
  Me,
  ProfileUpdate,
  Progress,
  QuickReview,
  QuickReviewSave,
  SessionDetail,
  SessionHistory,
  SessionPlan,
  SessionSave,
  SessionSaved,
  TopicSummary,
  TranslateRequest,
  TranslateResponse,
  WordMark,
  WordMarked,
} from '../shared/api'
import type { FluencyPlan } from '../shared/english'
import type { FeedbackRequest, FeedbackResponse } from '../shared/feedback'
import type { InterviewReview, ReviewRequest } from '../shared/review'

export const NOT_SIGNED_IN = "You've been signed out. Close and reopen Luter to sign in again."

/** The request never reached the server. */
export class NetworkError extends Error {
  constructor() {
    super('Could not reach the server. Check your connection.')
  }
}

/** The session cookie expired, was signed out or is missing. */
export class SignedOutError extends Error {
  constructor() {
    super(NOT_SIGNED_IN)
  }
}

/** The server answered with an error, or with no JSON. */
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, {
      ...init,
      headers: init.body ? { 'content-type': 'application/json' } : undefined,
    })
  } catch {
    throw new NetworkError()
  }
  if (r.status === 401) throw new SignedOutError()
  const body = (await r.json().catch(() => null)) as (T & Partial<ApiError>) | null
  if (!r.ok || body === null) throw new HttpError(body?.error ?? `The server had a problem (${r.status}). Try again.`, r.status)
  return body
}

const send = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) })

/** Emails a 6-digit code. The same code signs up a new learner and signs in a returning one. */
export const requestSignInCode = (email: string) => request<{ ok: true }>('/api/auth/code', send('POST', { email }))

/** Sets the session cookie when the code is right. */
export const verifySignInCode = (email: string, code: string) =>
  request<{ ok: true }>('/api/auth/verify', send('POST', { email, code }))

export const signOut = () => request<{ ok: true }>('/api/auth/sign-out', { method: 'POST' })

export const getMe = () => request<Me>('/api/me')

export const putProfile = (update: ProfileUpdate) => request<Me>('/api/profile', send('PUT', update))

export const getTopics = () => request<TopicSummary[]>('/api/topics')

export const getPlan = (topicId: string) => request<SessionPlan>(`/api/plan?topic=${encodeURIComponent(topicId)}`)

export const getFluencyPlan = () => request<FluencyPlan>('/api/fluency-plan')

export const saveSession = (session: SessionSave) => request<SessionSaved>('/api/sessions', send('POST', session))

export const translate = (text: string, from: Language, to: Language) =>
  request<TranslateResponse>('/api/translate', send('POST', { text, from, to } satisfies TranslateRequest))

export const reviewTurn = (r: FeedbackRequest) => request<FeedbackResponse>('/api/feedback', send('POST', r))

export const reviewInterview = (r: ReviewRequest) => request<InterviewReview>('/api/review', send('POST', r))

export const getQuickReview = () => request<QuickReview>('/api/quick-review')

/** Idempotent on the review's id, so the outbox can retry it. */
export const saveQuickReview = (review: QuickReviewSave) => request<SessionSaved>('/api/quick-review', send('POST', review))

export const getProgress = () => request<Progress>('/api/progress')

export const markWord = (wordId: number, known: boolean) =>
  request<WordMarked>('/api/word-state', send('PUT', { wordId, known } satisfies WordMark))

/** Newest first; pass the last page's nextBefore for the next one. */
export const getHistory = (before?: string) =>
  request<SessionHistory>(before ? `/api/history?before=${encodeURIComponent(before)}` : '/api/history')

export const getSessionDetail = (id: string) => request<SessionDetail>(`/api/history/session?id=${encodeURIComponent(id)}`)

/** A one-use Gemini Live token. The API key never reaches the browser. */
export const fetchLiveToken = async () => (await request<{ token: string }>('/api/token', { method: 'POST' })).token
