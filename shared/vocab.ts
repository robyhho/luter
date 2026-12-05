// Pure vocabulary logic shared by the Worker (session save, plan) and the browser (per-turn known share).

export type WordState = 'introduced' | 'learning' | 'known'

/** Strength at or above which a word counts as known. */
export const KNOWN_THRESHOLD = 0.8
/** Strength at or above which an introduced word counts as learning. */
export const LEARNING_THRESHOLD = 0.4
/** The learner said the word: strong evidence. */
export const USED_GAIN = 0.3
/** The tutor said the word and the learner replied: weak evidence. */
export const HEARD_GAIN = 0.1
/** A tap or Explain: the learner didn't know it. */
export const LOOKUP_PENALTY = 0.25
/** Caps how much one session's repeats can move a word, so a word said ten times in one chat isn't instantly known. */
export const MAX_COUNTED_PER_SESSION = 3
/** States one session can move a word up, so a word parroted many times in one chat needs a second session to become known. */
export const MAX_STATE_STEPS_PER_SESSION = 1
/** Days for a known word's strength to halve. Known words should fade over months, not weeks. */
export const KNOWN_HALF_LIFE_DAYS = 60
/** Days for an introduced or learning word's strength to halve. */
export const LEARNING_HALF_LIFE_DAYS = 7
/** Share of a topic's words known before new words come from a neighbouring topic. */
export const SOLID_TOPIC_SHARE = 0.8
export const NEW_WORDS_PER_SESSION = 3
export const REVIEW_WORDS_PER_SESSION = 3
/** A known word looked up within this many days still comes back for review. */
export const RECENT_LOOKUP_DAYS = 14

const DAY_MS = 86_400_000
const HAN_RUN = /\p{Script=Han}+/gu
const RANKED_STATES: readonly WordState[] = ['introduced', 'learning', 'known']
const STATE_RANK: Record<WordState, number> = { introduced: 0, learning: 1, known: 2 }

export interface Lexicon {
  has(word: string): boolean
  maxLength: number
}

export function makeLexicon(words: Iterable<string>): Lexicon {
  const set = new Set<string>()
  let maxLength = 0
  for (const w of words) {
    if (!w) continue
    set.add(w)
    maxLength = Math.max(maxLength, [...w].length)
  }
  return { has: (w) => set.has(w), maxLength }
}

export interface Token {
  text: string
  matched: boolean
}

/** Greedy longest match over each run of Chinese characters; characters with no match come out one at a time, unmatched. */
export function segment(text: string, lexicon: Lexicon): Token[] {
  const tokens: Token[] = []
  for (const [run] of text.matchAll(HAN_RUN)) {
    const chars = [...run]
    let i = 0
    while (i < chars.length) {
      let found = 0
      for (let len = Math.min(lexicon.maxLength, chars.length - i); len > 0; len--) {
        if (lexicon.has(chars.slice(i, i + len).join(''))) {
          found = len
          break
        }
      }
      if (found) {
        tokens.push({ text: chars.slice(i, i + found).join(''), matched: true })
        i += found
      } else {
        tokens.push({ text: chars[i], matched: false })
        i += 1
      }
    }
  }
  return tokens
}

export interface EvidenceTurn {
  who: 'learner' | 'tutor'
  text: string
}

export interface EvidenceLookup {
  word: string
  kind: 'tap' | 'explain'
}

export interface WordEvidence {
  /** Learner turns that used the word. */
  used: number
  /** Tutor turns with the word that the learner answered. */
  heardReplied: number
  /** Tutor turns with the word. */
  said: number
  lookups: number
}

const emptyEvidence = (): WordEvidence => ({ used: 0, heardReplied: 0, said: 0, lookups: 0 })

/** Evidence per word text from one session. Repeats within a turn count once. */
export function gatherEvidence(turns: EvidenceTurn[], lookups: EvidenceLookup[], lexicon: Lexicon): Map<string, WordEvidence> {
  const out = new Map<string, WordEvidence>()
  const get = (w: string) => {
    let e = out.get(w)
    if (!e) out.set(w, (e = emptyEvidence()))
    return e
  }
  turns.forEach((turn, i) => {
    const words = new Set(segment(turn.text, lexicon).filter((t) => t.matched).map((t) => t.text))
    const replied = turns[i + 1]?.who === 'learner'
    for (const w of words) {
      const e = get(w)
      if (turn.who === 'learner') e.used += 1
      else {
        e.said += 1
        if (replied) e.heardReplied += 1
      }
    }
  })
  for (const l of lookups) get(l.word).lookups += 1
  return out
}

export interface StrengthAt {
  state: WordState
  strength: number
  /** ISO timestamp the strength was last written. */
  lastSeenAt: string
}

export function effectiveStrength(p: StrengthAt, now: Date): number {
  const seen = Date.parse(p.lastSeenAt)
  if (Number.isNaN(seen)) return p.strength
  const days = Math.max(0, (now.getTime() - seen) / DAY_MS)
  const halfLife = p.state === 'known' ? KNOWN_HALF_LIFE_DAYS : LEARNING_HALF_LIFE_DAYS
  return p.strength * 0.5 ** (days / halfLife)
}

export function stateFor(strength: number): WordState {
  if (strength >= KNOWN_THRESHOLD) return 'known'
  if (strength >= LEARNING_THRESHOLD) return 'learning'
  return 'introduced'
}

export interface WordProgress extends StrengthAt {
  seenCount: number
  usedCount: number
  lookupCount: number
}

/**
 * The learner's progress on one word after a session, or null if the word stays unseen.
 * `prev` is null for a word with no row. A word only gets a row once the learner used it,
 * looked it up, or the tutor said it as one of the session's target words.
 */
export function applyEvidence(prev: WordProgress | null, ev: WordEvidence, isTarget: boolean, now: Date): WordProgress | null {
  if (!ev.used && !ev.said && !ev.lookups) return prev
  if (!prev && !ev.used && !ev.lookups && !(isTarget && ev.said)) return null

  const cap = (n: number) => Math.min(n, MAX_COUNTED_PER_SESSION)
  const base = prev ? effectiveStrength(prev, now) : 0
  const delta = USED_GAIN * cap(ev.used) + HEARD_GAIN * cap(ev.heardReplied) - LOOKUP_PENALTY * cap(ev.lookups)
  const strength = Math.min(1, Math.max(0, base + delta))

  let state = stateFor(strength)
  const highest = STATE_RANK[prev?.state ?? 'introduced'] + MAX_STATE_STEPS_PER_SESSION
  if (STATE_RANK[state] > highest) state = RANKED_STATES[highest]
  // Time alone never demotes a word; only a lookup shows the learner lost it.
  if (prev && !ev.lookups && STATE_RANK[prev.state] > STATE_RANK[state]) state = prev.state

  return {
    state,
    strength,
    lastSeenAt: now.toISOString(),
    seenCount: (prev?.seenCount ?? 0) + ev.said,
    usedCount: (prev?.usedCount ?? 0) + ev.used,
    lookupCount: (prev?.lookupCount ?? 0) + ev.lookups,
  }
}

export interface ReviewCandidate extends StrengthAt {
  wordId: number
  lastLookupAt: string | null
}

/**
 * Weak words to bring back: lowest decayed strength among introduced and learning words, known words that have
 * faded below the known threshold, and known words looked up recently.
 */
export function pickReviewWords(candidates: ReviewCandidate[], now: Date, limit = REVIEW_WORDS_PER_SESSION): number[] {
  const recent = now.getTime() - RECENT_LOOKUP_DAYS * DAY_MS
  return candidates
    .map((c) => ({ c, id: c.wordId, s: effectiveStrength(c, now) }))
    .filter(
      ({ c, s }) =>
        c.state !== 'known' || s < KNOWN_THRESHOLD || (c.lastLookupAt !== null && Date.parse(c.lastLookupAt) >= recent),
    )
    .sort((a, b) => a.s - b.s)
    .slice(0, limit)
    .map((c) => c.id)
}

export interface TopicWordRef {
  id: number
  core: boolean
  hsk: number | null
}

export interface TopicWordSet {
  id: string
  words: TopicWordRef[]
}

function unseenInOrder(topic: TopicWordSet, states: ReadonlyMap<number, WordState>): number[] {
  return topic.words
    .filter((w) => !states.has(w.id))
    .sort((a, b) => Number(b.core) - Number(a.core) || (a.hsk ?? Infinity) - (b.hsk ?? Infinity))
    .map((w) => w.id)
}

/**
 * New words for a session: unseen words of the topic (core before stretch, lower HSK first) until the topic is
 * solid or has nothing unseen, then from the first neighbour that still has unseen words.
 * `states` holds the learner's state for every word they have a row for.
 */
export function pickNewWords(
  topic: TopicWordSet,
  neighbours: TopicWordSet[],
  states: ReadonlyMap<number, WordState>,
  count = NEW_WORDS_PER_SESSION,
): { wordIds: number[]; fromTopicId: string } {
  const own = unseenInOrder(topic, states)
  const known = topic.words.filter((w) => states.get(w.id) === 'known').length
  const solid = topic.words.length > 0 && known / topic.words.length >= SOLID_TOPIC_SHARE
  if (own.length && !solid) return { wordIds: own.slice(0, count), fromTopicId: topic.id }
  for (const n of neighbours) {
    const ids = unseenInOrder(n, states)
    if (ids.length) return { wordIds: ids.slice(0, count), fromTopicId: n.id }
  }
  return { wordIds: own.slice(0, count), fromTopicId: topic.id }
}

/**
 * Share of a text's Chinese words that are in the learner's vocabulary, null when it has none.
 * Pass a bigger lexicon (for example the dictionary) to split unknown words properly; by default it
 * segments with the vocabulary alone, so unknown words count once per character.
 */
export function knownShare(
  text: string,
  vocabulary: ReadonlySet<string>,
  lexicon: Lexicon = makeLexicon(vocabulary),
): { share: number | null; total: number; unknown: string[] } {
  const tokens = segment(text, lexicon)
  const unknown = new Set<string>()
  let known = 0
  for (const t of tokens) {
    if (vocabulary.has(t.text)) known += 1
    else unknown.add(t.text)
  }
  return { share: tokens.length ? known / tokens.length : null, total: tokens.length, unknown: [...unknown] }
}
