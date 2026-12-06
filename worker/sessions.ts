import {
  MAX_LOOKUP_GLOSS,
  MAX_LOOKUP_PINYIN,
  MAX_LOOKUP_WORD,
  MAX_SESSION_CARDS,
  MAX_SESSION_LOOKUPS,
  MAX_SESSION_TURNS,
  MAX_TURN_TEXT,
  MODES,
  type SavedCard,
} from '../shared/api'
import { MAX_SESSION_RESURFACED, trackedItems } from '../shared/english'
import { MAX_CARD_REASON, MAX_CARD_TEXT, MAX_IDIOM, MAX_IDIOM_MEANING } from '../shared/feedback'
import { applyEvidence, gatherEvidence, makeLexicon, type WordProgress, type WordState } from '../shared/vocab'
import type { UserRow } from './access'
import { HttpError, MAX_TOPIC_ID, bad, isRecord, isoDate, json, list, oneOf, optStr, readJson, str } from './http'

const MAX_TARGET_WORDS = 10
// Lookup-added words are shared by every learner, so keep what one browser can write into them short.
const MAX_STORED_WORD = 16
const MAX_STORED_PINYIN = 60
const MAX_STORED_GLOSS = 120
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ALL_HAN = /^\p{Script=Han}+$/u

interface Turn {
  who: 'learner' | 'tutor'
  text: string
  translation: string | null
  knownShare: number | null
}

interface Lookup {
  word: string
  kind: 'tap' | 'explain'
  at: string
  pinyin: string | null
  gloss: string | null
}

function parseSave(body: Record<string, unknown>) {
  const id = str(body.id, 'id', 36)
  if (!UUID.test(id)) bad('id must be a UUID')
  const mode = oneOf(body.mode, MODES, 'mode')
  const topicId = body.topicId === null || body.topicId === undefined ? null : str(body.topicId, 'topicId', MAX_TOPIC_ID)
  const targetWordIds = list(body.targetWordIds ?? [], 'targetWordIds', MAX_TARGET_WORDS).map((v, i) => {
    if (!Number.isSafeInteger(v) || (v as number) < 1) bad(`targetWordIds[${i}] must be a positive integer`)
    return v as number
  })
  const startedAt = isoDate(body.startedAt, 'startedAt')
  const endedAt = isoDate(body.endedAt, 'endedAt')
  const turns: Turn[] = list(body.turns, 'turns', MAX_SESSION_TURNS).map((t, i) => {
    if (!isRecord(t)) bad(`turns[${i}] must be an object`)
    const knownShare = t.knownShare ?? null
    if (knownShare !== null && (typeof knownShare !== 'number' || !(knownShare >= 0 && knownShare <= 1)))
      bad(`turns[${i}].knownShare must be a number from 0 to 1`)
    return {
      who: oneOf(t.who, ['learner', 'tutor'] as const, `turns[${i}].who`),
      text: str(t.text, `turns[${i}].text`, MAX_TURN_TEXT, 0),
      translation: optStr(t.translation, `turns[${i}].translation`, MAX_TURN_TEXT),
      knownShare: knownShare as number | null,
    }
  })
  const lookups: Lookup[] = list(body.lookups ?? [], 'lookups', MAX_SESSION_LOOKUPS).map((l, i) => {
    if (!isRecord(l)) bad(`lookups[${i}] must be an object`)
    return {
      word: str(l.word, `lookups[${i}].word`, MAX_LOOKUP_WORD),
      kind: oneOf(l.kind, ['tap', 'explain'] as const, `lookups[${i}].kind`),
      at: isoDate(l.at, `lookups[${i}].at`),
      pinyin: optStr(l.pinyin, `lookups[${i}].pinyin`, MAX_LOOKUP_PINYIN),
      gloss: optStr(l.gloss, `lookups[${i}].gloss`, MAX_LOOKUP_GLOSS),
    }
  })
  const seen = new Set<number>()
  const cards: SavedCard[] = list(body.cards ?? [], 'cards', MAX_SESSION_CARDS).map((c, i) => {
    if (!isRecord(c)) bad(`cards[${i}] must be an object`)
    const turn = c.turn
    if (!Number.isSafeInteger(turn) || turns[turn as number]?.who !== 'learner' || seen.has(turn as number))
      bad(`cards[${i}].turn must be the position of a learner turn with no other card`)
    seen.add(turn as number)
    const idiom = c.idiom === undefined || c.idiom === null ? undefined : isRecord(c.idiom) ? c.idiom : bad(`cards[${i}].idiom must be an object`)
    return {
      turn: turn as number,
      said: str(c.said, `cards[${i}].said`, MAX_CARD_TEXT),
      better: str(c.better, `cards[${i}].better`, MAX_CARD_TEXT),
      reason: str(c.reason, `cards[${i}].reason`, MAX_CARD_REASON),
      ...(idiom
        ? { idiom: { text: str(idiom.text, `cards[${i}].idiom.text`, MAX_IDIOM), meaning: str(idiom.meaning, `cards[${i}].idiom.meaning`, MAX_IDIOM_MEANING) } }
        : {}),
      ...(c.verdict === undefined || c.verdict === null ? {} : { verdict: oneOf(c.verdict, ['agree', 'disagree'] as const, `cards[${i}].verdict`) }),
    }
  })
  const resurfaced = list(body.resurfaced ?? [], 'resurfaced', MAX_SESSION_RESURFACED).map((v, i) => {
    if (!Number.isSafeInteger(v) || (v as number) < 1) bad(`resurfaced[${i}] must be a positive integer`)
    return v as number
  })
  return { id, mode, topicId, targetWordIds, startedAt, endedAt, turns, lookups, cards, resurfaced }
}

interface ProgressRow {
  text: string
  state: WordState
  strength: number
  last_seen_at: string
  seen_count: number
  used_count: number
  lookup_count: number
}

export async function saveSession(db: D1Database, user: UserRow, request: Request): Promise<Response> {
  const s = parseSave(await readJson(request))

  const reads = [ownerQuery(db, s.id), db.prepare('SELECT 1 FROM topics WHERE id = ?').bind(s.topicId)]
  // Fluency mode practises English, so there are no Chinese words to track.
  if (s.mode === 'topic') reads.push(db.prepare('SELECT id, text FROM words'))
  const [existing, topic, words] = await db.batch(reads)
  const owner = existing.results[0] as { user_id: number } | undefined
  if (owner) return duplicate(owner.user_id, user)
  if (s.topicId && !topic.results.length) bad('Unknown topicId')

  const statements = [
    db
      .prepare(
        `INSERT INTO sessions (id, user_id, mode, topic_id, target_word_ids, started_at, ended_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(s.id, user.id, s.mode, s.topicId, JSON.stringify(s.targetWordIds), s.startedAt, s.endedAt),
    // One statement for all turns: D1 counts each statement in a batch against the per-request query limit.
    db
      .prepare(
        `INSERT INTO turns (session_id, position, who, text, translation, known_share)
         SELECT ?1, key, value ->> '$.who', value ->> '$.text', value ->> '$.translation', value ->> '$.knownShare'
         FROM json_each(?2)`,
      )
      .bind(s.id, JSON.stringify(s.turns)),
  ]

  if (s.cards.length)
    statements.push(
      db
        .prepare(
          `INSERT INTO feedback_cards (session_id, turn, said, better, reason, idiom, idiom_meaning, verdict)
           SELECT ?1, value ->> '$.turn', value ->> '$.said', value ->> '$.better', value ->> '$.reason',
             value ->> '$.idiom.text', value ->> '$.idiom.meaning', value ->> '$.verdict'
           FROM json_each(?2)`,
        )
        .bind(s.id, JSON.stringify(s.cards)),
    )

  if (s.mode === 'fluency') statements.push(...englishStatements(db, user, s))

  if (words) statements.push(...(await vocabularyStatements(db, user, s, words.results as { id: number; text: string }[])))

  try {
    await db.batch(statements)
  } catch (e) {
    // A concurrent retry of the same save got there first; the batch rolled back as a whole.
    const raced = await ownerQuery(db, s.id).first<{ user_id: number }>()
    if (raced) return duplicate(raced.user_id, user)
    throw e
  }
  return json({ saved: true })
}

const ownerQuery = (db: D1Database, sessionId: string) => db.prepare('SELECT user_id FROM sessions WHERE id = ?').bind(sessionId)

function duplicate(ownerId: number, user: UserRow): Response {
  if (ownerId !== user.id) throw new HttpError(409, 'Session id is already in use')
  return json({ saved: false })
}

async function vocabularyStatements(
  db: D1Database,
  user: UserRow,
  s: ReturnType<typeof parseSave>,
  words: { id: number; text: string }[],
): Promise<D1PreparedStatement[]> {
  const known = new Set(words.map((w) => w.text))

  // A word that isn't in the lexicon can only be added with the pinyin and gloss the browser took from CC-CEDICT.
  const lookups = s.lookups.filter(
    (l) => ALL_HAN.test(l.word) && [...l.word].length <= MAX_STORED_WORD && (known.has(l.word) || (l.pinyin && l.gloss)),
  )
  const added = new Map<string, { text: string; pinyin: string; gloss: string }>()
  const clip = (v: string, max: number) => [...v].slice(0, max).join('')
  for (const l of lookups)
    if (!known.has(l.word))
      added.set(l.word, { text: l.word, pinyin: clip(l.pinyin!, MAX_STORED_PINYIN), gloss: clip(l.gloss!, MAX_STORED_GLOSS) })

  const lexicon = makeLexicon([...known, ...added.keys()])
  const evidence = gatherEvidence(s.turns, lookups, lexicon)
  const idToText = new Map(words.map((w) => [w.id, w.text]))
  const targets = new Set(s.targetWordIds.map((id) => idToText.get(id)).filter((t) => t !== undefined))

  const { results: prevRows } = await db
    .prepare(
      `SELECT w.text, uw.state, uw.strength, uw.last_seen_at, uw.seen_count, uw.used_count, uw.lookup_count
       FROM user_words uw JOIN words w ON w.id = uw.word_id
       WHERE uw.user_id = ? AND w.text IN (SELECT value FROM json_each(?))`,
    )
    .bind(user.id, JSON.stringify([...evidence.keys()]))
    .all<ProgressRow>()
  const prev = new Map<string, WordProgress>(
    prevRows.map((r) => [
      r.text,
      {
        state: r.state,
        strength: r.strength,
        lastSeenAt: r.last_seen_at,
        seenCount: r.seen_count,
        usedCount: r.used_count,
        lookupCount: r.lookup_count,
      },
    ]),
  )

  const now = new Date()
  const updates: (WordProgress & { text: string })[] = []
  for (const [text, ev] of evidence) {
    const before = prev.get(text) ?? null
    const after = applyEvidence(before, ev, targets.has(text), now)
    if (after && after !== before) updates.push({ text, ...after })
  }

  const out: D1PreparedStatement[] = []
  if (added.size)
    out.push(
      db
        .prepare(
          `INSERT INTO words (text, pinyin, gloss)
           SELECT value ->> '$.text', value ->> '$.pinyin', value ->> '$.gloss' FROM json_each(?)
           WHERE true ON CONFLICT(text) DO NOTHING`,
        )
        .bind(JSON.stringify([...added.values()])),
    )
  if (lookups.length)
    out.push(
      db
        .prepare(
          `INSERT INTO lookups (session_id, word_id, kind, at)
           SELECT ?1, w.id, j.value ->> '$.kind', j.value ->> '$.at'
           FROM json_each(?2) j JOIN words w ON w.text = j.value ->> '$.word'`,
        )
        .bind(s.id, JSON.stringify(lookups.map(({ word, kind, at }) => ({ word, kind, at })))),
    )
  if (updates.length)
    out.push(
      db
        .prepare(
          `INSERT INTO user_words (user_id, word_id, state, strength, last_seen_at, seen_count, used_count, lookup_count)
           SELECT ?1, w.id, j.value ->> '$.state', j.value ->> '$.strength', j.value ->> '$.lastSeenAt',
             j.value ->> '$.seenCount', j.value ->> '$.usedCount', j.value ->> '$.lookupCount'
           FROM json_each(?2) j JOIN words w ON w.text = j.value ->> '$.text'
           WHERE true
           ON CONFLICT(user_id, word_id) DO UPDATE SET state = excluded.state, strength = excluded.strength,
             last_seen_at = excluded.last_seen_at, seen_count = excluded.seen_count,
             used_count = excluded.used_count, lookup_count = excluded.lookup_count`,
        )
        .bind(user.id, JSON.stringify(updates)),
    )
  return out
}

/**
 * Marks the items this session's prompt carried, then adds what it looked up or corrected. An item that comes
 * up again goes back to the front of the queue, even if it was just resurfaced: it hasn't stuck yet.
 */
function englishStatements(db: D1Database, user: UserRow, s: ReturnType<typeof parseSave>): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = []
  if (s.resurfaced.length)
    out.push(
      db
        .prepare(
          `UPDATE english_items SET resurfaced_at = ?1, resurfaced_count = resurfaced_count + 1
           WHERE user_id = ?2 AND id IN (SELECT value FROM json_each(?3))`,
        )
        .bind(s.endedAt, user.id, JSON.stringify(s.resurfaced)),
    )
  const items = trackedItems(s.lookups, s.cards)
  if (items.length)
    out.push(
      db
        .prepare(
          `INSERT INTO english_items (user_id, kind, text, said, meaning, first_at, last_at)
           SELECT ?1, value ->> '$.kind', value ->> '$.text', value ->> '$.said', value ->> '$.meaning', ?2, ?2
           FROM json_each(?3) WHERE true
           ON CONFLICT(user_id, kind, text) DO UPDATE SET said = coalesce(excluded.said, said),
             meaning = coalesce(excluded.meaning, meaning), last_at = excluded.last_at, times = times + 1,
             resurfaced_at = NULL`,
        )
        .bind(user.id, s.endedAt, JSON.stringify(items)),
    )
  return out
}
