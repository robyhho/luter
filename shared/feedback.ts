// Feedback cards in fluency mode: one learner turn reviewed by a cheap text model in the background.
// Shared so the Worker's prompt and checks and the browser's save caps can't drift apart.

/** POST /api/feedback */
export interface FeedbackRequest {
  /** The tutor's turn before the learner's, for context. Empty at the start of a conversation. */
  tutor: string
  learner: string
  /** Better versions already given this session, so the same correction isn't made twice. */
  given: string[]
}

export interface FeedbackCard {
  /** The learner's own words, the shortest stretch that holds the problem. */
  said: string
  /** The same stretch in natural British English. */
  better: string
  /** Why, in one short sentence of Mandarin. */
  reason: string
  /** An idiom the better version uses, with its meaning in Mandarin. */
  idiom?: { text: string; meaning: string }
}

export interface FeedbackResponse {
  card: FeedbackCard | null
}

export const MAX_FEEDBACK_TURN = 3000
export const MAX_FEEDBACK_GIVEN = 20
export const MAX_CARD_TEXT = 500
export const MAX_CARD_REASON = 300
export const MAX_IDIOM = 80
export const MAX_IDIOM_MEANING = 120

/** Turns this short ("Yeah, sure.") hold nothing worth a card, so they aren't sent. */
const MIN_REVIEW_WORDS = 4

export function worthReviewing(text: string): boolean {
  return (text.match(/[A-Za-z]+(?:['’][A-Za-z]+)?/g)?.length ?? 0) >= MIN_REVIEW_WORDS
}

export const FEEDBACK_SYSTEM = `You review one spoken turn by a working-level English learner whose first language is Mandarin, during a practice conversation in British English. You are strict: most turns need no card, and a ten minute conversation should produce only a handful.

The learner's words come from automatic speech transcription, which loses punctuation, adds or drops filler words and sometimes mishears. Never flag punctuation, capitals, filler words (um, er, like, you know), false starts, repetitions, self-corrections, or anything that could be a transcription slip.

Flag only something a fluent British colleague would clearly notice and that is worth learning:
- a grammar mistake (tense, agreement, articles, prepositions, word order) that sounds wrong, not merely informal
- a wrong or unnatural word choice or collocation
- a phrase that is understandable but clearly non-native, where a natural alternative is common

Do not flag acceptable alternatives, style preferences, American spellings or words, casual but natural speech, or a missing article or preposition that native speakers also drop in speech. If you are in doubt, set worthCorrecting to false.

When something is worth correcting, pick the single most useful fix:
- said: the shortest stretch of the learner's exact words that contains the problem, copied exactly.
- better: that same stretch rewritten in natural British English, keeping their meaning, not a whole new sentence.
- reason: one short sentence in simplified Chinese explaining why, plainly, without praise or apology.
- idiom and idiomMeaning: only if "better" uses an idiom or fixed expression worth learning, give it and its meaning in simplified Chinese. Otherwise leave both empty.`

export function feedbackPrompt({ tutor, learner, given }: FeedbackRequest): string {
  return [
    tutor ? `The tutor said (context only, do not review this):\n<tutor>${tutor}</tutor>` : 'This is the start of the conversation.',
    `The learner replied (review this):\n<learner>${learner}</learner>`,
    given.length ? `Already corrected earlier in this conversation, do not repeat these:\n${given.map((g) => `- ${g}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Gemini's structured output schema for one review. worthCorrecting comes first so the model decides that first. */
export const FEEDBACK_SCHEMA = {
  type: 'OBJECT',
  properties: {
    worthCorrecting: { type: 'BOOLEAN' },
    said: { type: 'STRING' },
    better: { type: 'STRING' },
    reason: { type: 'STRING' },
    idiom: { type: 'STRING' },
    idiomMeaning: { type: 'STRING' },
  },
  required: ['worthCorrecting'],
  propertyOrdering: ['worthCorrecting', 'said', 'better', 'reason', 'idiom', 'idiomMeaning'],
}

const HAN = /\p{Script=Han}/u
const comparable = (s: string) =>
  s
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** The model's JSON as a card, or null when it found nothing or broke the rules: a card must quote the learner. */
export function readCard(raw: unknown, learner: string): FeedbackCard | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (r.worthCorrecting !== true) return null
  const said = text(r.said, MAX_CARD_TEXT)
  const better = text(r.better, MAX_CARD_TEXT)
  const reason = text(r.reason, MAX_CARD_REASON)
  if (!said || !better || !HAN.test(reason)) return null
  if (!comparable(learner).includes(comparable(said)) || comparable(said) === comparable(better)) return null
  const idiom = text(r.idiom, MAX_IDIOM)
  const meaning = text(r.idiomMeaning, MAX_IDIOM_MEANING)
  const usesIdiom = idiom && meaning && comparable(better).includes(comparable(idiom))
  return { said, better, reason, ...(usesIdiom ? { idiom: { text: idiom, meaning } } : {}) }
}
