// What fluency mode remembers about a learner's English: words they looked up, phrases they were corrected on
// and idioms from those corrections. A few come back in later sessions' prompts.
import type { SavedCard } from './api'

export type ItemKind = 'word' | 'phrase' | 'idiom'

export interface TrackedItem {
  kind: ItemKind
  /** Words: the lemma. Phrases: the better version. Idioms: the idiom. */
  text: string
  /** Phrases: what the learner said. */
  said?: string
  /** In Mandarin: the dictionary gloss, the card's reason or the idiom's meaning. */
  meaning?: string
}

/** One item for the next session's prompt. */
export interface ResurfaceItem {
  id: number
  kind: ItemKind
  text: string
  said: string | null
}

/** GET /api/fluency-plan */
export interface FluencyPlan {
  items: ResurfaceItem[]
}

/** Enough to work in naturally over ten minutes without the conversation turning into a drill. */
export const MAX_RESURFACE = 5
/** Most item ids one session save may mark as resurfaced. */
export const MAX_SESSION_RESURFACED = 10

const ENGLISH_WORD = /^[a-z]+(?:['-][a-z]+)*$/
const MAX_WORD = 40

/**
 * The items one session adds or brings up again. A card the learner disagreed with isn't kept, nor a word the
 * dictionary doesn't know: that's usually a name or a transcription slip.
 */
export function trackedItems(lookups: { word: string; gloss?: string | null }[], cards: SavedCard[]): TrackedItem[] {
  const items = new Map<string, TrackedItem>()
  const add = (item: TrackedItem) => items.has(`${item.kind}:${item.text}`) || items.set(`${item.kind}:${item.text}`, item)
  for (const l of lookups) {
    const word = l.word.toLowerCase()
    if (l.gloss && word.length <= MAX_WORD && ENGLISH_WORD.test(word)) add({ kind: 'word', text: word, meaning: l.gloss })
  }
  for (const c of cards) {
    if (c.verdict === 'disagree') continue
    add({ kind: 'phrase', text: c.better, said: c.said, meaning: c.reason })
    if (c.idiom) add({ kind: 'idiom', text: c.idiom.text, meaning: c.idiom.meaning })
  }
  return [...items.values()]
}
