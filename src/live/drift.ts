import type { SessionPlan } from '../../shared/api'
import { BASICS_TOPIC_ID, topics } from '../../shared/topics'
import { knownShare, makeLexicon, type Lexicon } from '../../shared/vocab'

// PHASETWO.md aims for about 95% of tutor words known. A single turn below 85% is normal when a new word
// comes in with its context, so it takes two in a row; below 70% the turn alone is too hard to follow.
/** Known share below which a tutor turn counts as low. */
export const DRIFT_LOW_SHARE = 0.85
/** Low turns in a row before a nudge. */
export const DRIFT_LOW_STREAK = 2
/** Known share below which one turn is enough for a nudge. */
export const DRIFT_VERY_LOW_SHARE = 0.7
/** Turns with fewer Chinese words than this are too short to judge, such as an English explanation. */
export const DRIFT_MIN_WORDS = 4
/** Tutor turns between nudges, so the tutor has time to adjust before being told again. */
export const DRIFT_NUDGE_GAP = 3

// Every topic word, known or not, so an unknown word like 饺子 counts once rather than once per character.
const topicLexiconWords = topics.flatMap((t) => t.words.map((w) => w.text))

/**
 * The words a tutor turn is measured against: what the learner is learning or knows, plus the words this
 * session brings in. An introduced word has only been met, often just looked up, so it doesn't count as known.
 */
export function driftVocabulary(plan: SessionPlan | null, topicId: string): Set<string> {
  if (!plan) {
    const core = topics
      .filter((t) => t.id === BASICS_TOPIC_ID || t.id === topicId)
      .flatMap((t) => t.words.filter((w) => w.core).map((w) => w.text))
    return new Set(core)
  }
  return new Set([
    ...plan.vocabulary.filter((w) => w.state === 'learning' || w.state === 'known').map((w) => w.text),
    ...[...plan.review, ...plan.newWords].map((w) => w.text),
  ])
}

export interface DriftCheck {
  /** Share of the turn's Chinese words the learner knows, null when it has none. */
  share: number | null
  nudge: boolean
}

/** Decides, tutor turn by tutor turn, when the tutor has drifted above the learner's level. */
export class DriftWatch {
  private vocabulary: Set<string>
  private lexicon: Lexicon
  private turn = 0
  private lowStreak = 0
  private lastNudge = -Infinity
  /** The last turn checked and the state before it, so late text for that turn replaces its measurement. */
  private last?: { key: unknown; turn: number; lowStreak: number; lastNudge: number; nudged: boolean }

  constructor(vocabulary: Iterable<string>) {
    this.vocabulary = new Set(vocabulary)
    this.lexicon = makeLexicon([...this.vocabulary, ...topicLexiconWords])
  }

  /** A word the learner looked up is one the tutor may now use. */
  learn(word: string): void {
    this.vocabulary.add(word)
    this.lexicon = makeLexicon([...this.vocabulary, ...topicLexiconWords])
  }

  /** Checking the same key as the last check measures that turn again instead of counting a new one. */
  check(text: string, key?: unknown): DriftCheck {
    const again = key !== undefined && this.last?.key === key ? this.last : undefined
    if (again) ({ turn: this.turn, lowStreak: this.lowStreak, lastNudge: this.lastNudge } = again)
    this.last = { key, turn: this.turn, lowStreak: this.lowStreak, lastNudge: this.lastNudge, nudged: again?.nudged ?? false }
    this.turn += 1

    const { share, total } = knownShare(text, this.vocabulary, this.lexicon)
    let nudge = false
    if (share !== null && total >= DRIFT_MIN_WORDS) {
      this.lowStreak = share < DRIFT_LOW_SHARE ? this.lowStreak + 1 : 0
      const tooHard = share < DRIFT_VERY_LOW_SHARE || this.lowStreak >= DRIFT_LOW_STREAK
      nudge = tooHard && this.turn - this.lastNudge >= DRIFT_NUDGE_GAP
    }
    // A nudge already sent for this turn stands, and isn't sent again.
    if (nudge || this.last.nudged) {
      this.lastNudge = this.turn
      this.lowStreak = 0
      nudge = !this.last.nudged
      this.last.nudged = true
    }
    return { share, nudge }
  }
}

export interface DriftSummary {
  /** Mean known share over the measured tutor turns. */
  average: number | null
  nudges: number
}

export function summariseDrift(shares: (number | null | undefined)[], nudges: number): DriftSummary {
  const measured = shares.filter((s): s is number => typeof s === 'number')
  return {
    average: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null,
    nudges,
  }
}
