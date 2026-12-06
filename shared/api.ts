// Request and response bodies of the Worker's /api routes, shared so the browser and the Worker can't drift apart.
import type { FeedbackCard } from './feedback'
import type { WordState } from './vocab'

export const LANGUAGES = ['zh', 'en'] as const
export type Language = (typeof LANGUAGES)[number]
export const MODES = ['topic', 'fluency'] as const
export type Mode = (typeof MODES)[number]

export interface Profile {
  targetLanguage: Language
  supportLanguage: Language
  mode: Mode
}

/** GET /api/me, and the response of PUT /api/profile. */
export interface Me {
  email: string
  /** Null until onboarding. */
  profile: Profile | null
  /** Visible topics only; basics is never listed. */
  knownTopicIds: string[]
}

/** PUT /api/profile. Topics are only ever added, never removed. */
export interface ProfileUpdate extends Profile {
  knownTopicIds?: string[]
}

/** GET /api/topics, in picker order. */
export interface TopicSummary {
  id: string
  label: string
  known: boolean
  progress: { known: number; total: number }
}

export interface PlanWord {
  id: number
  text: string
  /** Null for words added from a learner's lookup: only seeded pinyin and glosses are trusted into a prompt. */
  pinyin: string | null
  gloss: string | null
}

/** GET /api/plan?topic=<id> */
export interface SessionPlan {
  topic: { id: string; label: string }
  vocabulary: { text: string; state: WordState }[]
  leanOn: PlanWord[]
  review: PlanWord[]
  newWords: PlanWord[]
  /** Set when newWords came from a neighbouring topic. */
  stretchTopic?: { id: string; label: string }
}

/** Most turns one session save may carry; the browser trims to this rather than have the save refused. */
export const MAX_SESSION_TURNS = 1000
/** Most characters in one turn's text or translation. */
export const MAX_TURN_TEXT = 4000
/** Most words one session save may record as looked up. */
export const MAX_SESSION_LOOKUPS = 300
/** Most characters in a looked-up word, its pinyin and its gloss. */
export const MAX_LOOKUP_WORD = 64
export const MAX_LOOKUP_PINYIN = 100
export const MAX_LOOKUP_GLOSS = 300

/** Most feedback cards one session save may carry; the browser keeps the latest. */
export const MAX_SESSION_CARDS = 60

export type Verdict = 'agree' | 'disagree'

/** A feedback card as saved: the learner turn it's about, by position in turns, and whether they agreed. */
export interface SavedCard extends FeedbackCard {
  turn: number
  verdict?: Verdict
}

/** POST /api/sessions. Idempotent on id. */
export interface SessionSave {
  id: string
  mode: Mode
  topicId: string | null
  targetWordIds: number[]
  startedAt: string
  endedAt: string
  turns: { who: 'learner' | 'tutor'; text: string; translation?: string; knownShare?: number }[]
  lookups: { word: string; kind: 'tap' | 'explain'; at: string; pinyin?: string; gloss?: string }[]
  /** Fluency mode only. */
  cards?: SavedCard[]
  /** Fluency mode: ids of the tracked items this session's prompt carried. */
  resurfaced?: number[]
}

/** saved is false when this id was already saved. */
export interface SessionSaved {
  saved: boolean
}

/** POST /api/translate */
export interface TranslateRequest {
  text: string
  from: Language
  to: Language
}

export interface TranslateResponse {
  translation: string
}

/** Every non-2xx response. */
export interface ApiError {
  error: string
}
