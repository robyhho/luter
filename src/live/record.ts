import {
  MAX_LOOKUP_GLOSS,
  MAX_LOOKUP_PINYIN,
  MAX_LOOKUP_WORD,
  MAX_SESSION_CARDS,
  MAX_SESSION_LOOKUPS,
  MAX_SESSION_TURNS,
  MAX_TURN_TEXT,
  type Mode,
  type SessionSave,
} from '../../shared/api'
import type { Line } from './tutor'

/** What's known about a conversation apart from its transcript, from the moment it starts. */
export interface SessionRecord {
  id: string
  mode: Mode
  topicId: string | null
  targetWordIds: number[]
  startedAt: string
  lookups: SessionSave['lookups']
  /** Fluency mode: ids of the items from earlier sessions this conversation's prompt carried. */
  resurfaced?: number[]
}

/** A word the learner looked up, with what the dictionary said about it when it had an entry. */
export interface LookedUp {
  word: string
  pinyin?: string
  gloss?: string
}

/** Target words are added once the plan arrives, after the conversation has started. */
export function newRecord(o: { id: string; mode: Mode; topicId: string; now: Date }): SessionRecord {
  return {
    id: o.id,
    mode: o.mode,
    topicId: o.mode === 'topic' && o.topicId ? o.topicId : null,
    targetWordIds: [],
    startedAt: o.now.toISOString(),
    lookups: [],
  }
}

/** One lookup per word: a tap then Explain on the same word is one sign the learner doesn't know it, not two. */
export function addLookups(record: SessionRecord, kind: 'tap' | 'explain', words: LookedUp[], now: Date): void {
  const at = now.toISOString()
  for (const { word, pinyin, gloss } of words) {
    const i = record.lookups.findIndex((l) => l.word === word)
    // English words have a Chinese gloss and no pinyin.
    const lookup = { word, kind, at, ...(pinyin && gloss ? { pinyin, gloss } : gloss && !pinyin ? { gloss } : {}) }
    if (i < 0) record.lookups.push(lookup)
    else if (kind === 'explain' && record.lookups[i].kind === 'tap') record.lookups[i] = { ...record.lookups[i], ...lookup }
  }
}

/** Within the server's caps, keeping the latest turns and lookups, so a long session is trimmed rather than refused. */
export function buildSave(record: SessionRecord, lines: Line[], endedAt: Date): SessionSave {
  const kept = lines.filter((l) => l.text.trim()).slice(-MAX_SESSION_TURNS)
  const cards = kept
    .flatMap((l, turn) => (l.feedback ? [{ ...l.feedback, turn, ...(l.verdict ? { verdict: l.verdict } : {}) }] : []))
    .slice(-MAX_SESSION_CARDS)
  return {
    ...record,
    endedAt: endedAt.toISOString(),
    turns: kept.map((l) => ({
      who: l.who === 'you' ? 'learner' : 'tutor',
      text: l.text.trim().slice(0, MAX_TURN_TEXT),
      ...(typeof l.translation === 'string' ? { translation: l.translation.slice(0, MAX_TURN_TEXT) } : {}),
      ...(typeof l.knownShare === 'number' ? { knownShare: l.knownShare } : {}),
    })),
    lookups: record.lookups
      .filter((l) => l.word.length <= MAX_LOOKUP_WORD)
      .slice(-MAX_SESSION_LOOKUPS)
      .map(({ pinyin, gloss, ...l }) => {
        // The server only adds a new Chinese word with both; cut pinyin would be wrong, a cut gloss is still useful.
        if (!gloss || (pinyin && pinyin.length > MAX_LOOKUP_PINYIN)) return l
        return { ...l, ...(pinyin ? { pinyin } : {}), gloss: gloss.slice(0, MAX_LOOKUP_GLOSS) }
      }),
    ...(cards.length ? { cards } : {}),
  }
}

export function hasLearnerTurn(save: SessionSave): boolean {
  return save.turns.some((t) => t.who === 'learner')
}
