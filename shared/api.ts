// Request and response bodies of the Worker's /api routes, shared so the browser and the Worker can't drift apart.
import type { ItemKind } from './english'
import type { FeedbackCard } from './feedback'
import type { InterviewReview } from './review'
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

/** How long an emailed sign-in code works. */
export const SIGN_IN_CODE_MINUTES = 10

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

/** Mandarin: hear the word and recall its meaning, or see the meaning and say the word. */
export const WORD_DIRECTIONS = ['hear_meaning', 'meaning_say'] as const
export type WordDirection = (typeof WORD_DIRECTIONS)[number]
/** English: see what was said and recall the better version (phrases), or see a word or idiom and recall its meaning. */
export const ENGLISH_DIRECTIONS = ['said_better', 'text_meaning'] as const
export type EnglishDirection = (typeof ENGLISH_DIRECTIONS)[number]
export const REVIEW_OUTCOMES = ['got', 'not_yet'] as const
/** "Got it" or "Not yet". */
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number]

/** One quick review card for a Mandarin word. Each word comes as two cards, one per direction. */
export interface WordReviewItem {
  kind: 'word'
  /** The word's id. */
  id: number
  direction: WordDirection
  text: string
  /** Null for words added from a lookup, whose stored pinyin and gloss came from a browser: take them from the device's CC-CEDICT. */
  pinyin: string | null
  gloss: string | null
  state: WordState
  /** Whether the word was due when the review was made. Send it back with the result. */
  due: boolean
}

/** One quick review card for a tracked English item. */
export interface EnglishReviewItem {
  kind: 'english'
  /** The tracked item's id. */
  id: number
  itemKind: ItemKind
  /** said_better for phrases; text_meaning for words and idioms. */
  direction: EnglishDirection
  /** Phrases: the better version, which is the answer. Words and idioms: what's shown. */
  text: string
  /** Phrases: what the learner said, which is what's shown. Null otherwise. */
  said: string | null
  /** In Mandarin. Words and idioms: the answer. Phrases: why the better version is better. */
  meaning: string | null
  due: boolean
}

export type QuickReviewItem = WordReviewItem | EnglishReviewItem

/** GET /api/quick-review: up to ten cards, due first, then the weakest. Mandarin for topic mode, English for fluency mode. */
export interface QuickReview {
  items: QuickReviewItem[]
  /** Words (Mandarin) or items (English) due now, which can be more than one review shows. Zero means nothing is due. */
  dueCount: number
}

/** Most results one quick review save may carry. */
export const MAX_QUICK_REVIEW_RESULTS = 40

/** The learner's answer to one card. */
export interface QuickReviewResult {
  kind: 'word' | 'english'
  id: number
  direction: WordDirection | EnglishDirection
  outcome: ReviewOutcome
  /** The card's due flag from GET /api/quick-review, kept so the share of due cards marked "Got it" can be read later. */
  due: boolean
  shownAt: string
  answeredAt: string
}

/**
 * POST /api/quick-review. Idempotent on id, a uuid the browser makes, like a session save. Answers on items the
 * learner no longer has are dropped rather than refused. The answer is a SessionSaved.
 */
export interface QuickReviewSave {
  id: string
  startedAt: string
  endedAt: string
  results: QuickReviewResult[]
}

/** PUT /api/word-state: mark a Mandarin word known or not known by hand. */
export interface WordMark {
  wordId: number
  known: boolean
}

/** The response of PUT /api/word-state. */
export interface WordMarked {
  id: number
  state: WordState
  strength: number
  lastSeenAt: string
}

/** A visible topic with how many of its words the learner has in each state; the rest are unseen. */
export interface TopicProgress extends TopicSummary {
  learning: number
  introduced: number
}

/** One word the learner has met. */
export interface ProgressWord {
  id: number
  text: string
  /** Null for words added from a lookup, as in a review item. */
  pinyin: string | null
  gloss: string | null
  state: WordState
  /** Strength now, after decay, from 0 to 1. */
  strength: number
  lastSeenAt: string
  /** Visible topics the word belongs to, for filtering. Empty for basics and words added from a lookup. */
  topicIds: string[]
}

/** GET /api/progress for topic mode. */
export interface MandarinProgress {
  mode: 'topic'
  /** In picker order. */
  topics: TopicProgress[]
  /** Most recently seen first. */
  words: ProgressWord[]
}

/** A tracked English item: a looked-up word, a corrected phrase or an idiom. */
export interface ProgressEnglishItem {
  id: number
  kind: ItemKind
  /** Words: the lemma. Phrases: the better version. Idioms: the idiom. */
  text: string
  /** Phrases: what the learner said. */
  said: string | null
  /** In Mandarin. */
  meaning: string | null
  firstAt: string
  lastAt: string
  /** Sessions it was looked up or corrected in. */
  times: number
}

/** A saved feedback card with the session it came from. */
export interface ProgressCard extends SavedCard {
  sessionId: string
  /** When the session ended. */
  at: string
}

/** An interview's written review, listed without its content: open the session for that. */
export interface InterviewSummary {
  sessionId: string
  title: string
  createdAt: string
}

/** GET /api/progress for fluency mode. Each list is newest first and capped. */
export interface EnglishProgress {
  mode: 'fluency'
  items: ProgressEnglishItem[]
  cards: ProgressCard[]
  interviews: InterviewSummary[]
}

/** GET /api/progress, shaped by the learner's mode. */
export type Progress = MandarinProgress | EnglishProgress

/** One past session in the history list. */
export interface SessionSummary {
  id: string
  mode: Mode
  /** Topic mode only. Fluency sessions don't store their scenario. */
  topic: { id: string; label: string } | null
  startedAt: string
  endedAt: string
  /** Learner and tutor turns together. */
  turnCount: number
  /** The written review's title, for an interview that has one, e.g. "Data analyst, mid-level". */
  reviewTitle: string | null
}

/** GET /api/history?before=<endedAt>: newest first, a page at a time. */
export interface SessionHistory {
  sessions: SessionSummary[]
  /** Pass as before to get the next page; null on the last page. */
  nextBefore: string | null
}

/** GET /api/history/session?id=<uuid> */
export interface SessionDetail extends SessionSummary {
  turns: { who: 'learner' | 'tutor'; text: string; translation: string | null }[]
  /** Interviews with a written review. */
  review: { title: string; createdAt: string; review: InterviewReview } | null
}

/** Every non-2xx response. */
export interface ApiError {
  error: string
}
