import type { EnglishProgress, InterviewSummary, MandarinProgress, ProgressEnglishItem, ProgressWord, SavedCard, TopicProgress, WordMarked } from '../shared/api'
import type { ItemKind } from '../shared/english'
import { effectiveStrength, type WordState } from '../shared/vocab'
import type { UserRow } from './access'
import { HttpError, bad, json, readJson } from './http'

/** Keeps the progress payload small enough to load in one go and filter on the phone. */
const MAX_ENGLISH_ITEMS = 500
const MAX_CARDS = 300
const MAX_INTERVIEWS = 100

interface TopicRow {
  id: string
  label: string
  known: number
  total: number
  known_words: number
  learning_words: number
  introduced_words: number
}

interface WordRow {
  id: number
  text: string
  pinyin: string
  gloss: string
  state: WordState
  strength: number
  last_seen_at: string
  seeded: number
  topic_ids: string
}

interface EnglishRow {
  id: number
  kind: ItemKind
  text: string
  said: string | null
  meaning: string | null
  first_at: string
  last_at: string
  times: number
}

interface CardRow {
  session_id: string
  turn: number
  said: string
  better: string
  reason: string
  idiom: string | null
  idiom_meaning: string | null
  verdict: 'agree' | 'disagree' | null
  ended_at: string
}

export async function getProgress(db: D1Database, user: UserRow): Promise<Response> {
  if (!user.mode) throw new HttpError(409, 'Finish setting up your profile first')
  return user.mode === 'topic' ? mandarinProgress(db, user) : englishProgress(db, user)
}

async function mandarinProgress(db: D1Database, user: UserRow): Promise<Response> {
  const [topicRows, wordRows] = await db.batch([
    db
      .prepare(
        `SELECT t.id, t.label,
           EXISTS (SELECT 1 FROM user_topics ut WHERE ut.user_id = ?1 AND ut.topic_id = t.id) AS known,
           COUNT(tw.word_id) AS total,
           COUNT(CASE uw.state WHEN 'known' THEN 1 END) AS known_words,
           COUNT(CASE uw.state WHEN 'learning' THEN 1 END) AS learning_words,
           COUNT(CASE uw.state WHEN 'introduced' THEN 1 END) AS introduced_words
         FROM topics t
         LEFT JOIN topic_words tw ON tw.topic_id = t.id
         LEFT JOIN user_words uw ON uw.word_id = tw.word_id AND uw.user_id = ?1
         WHERE t.hidden = 0
         GROUP BY t.id
         ORDER BY t.position`,
      )
      .bind(user.id),
    db
      .prepare(
        `SELECT w.id, w.text, w.pinyin, w.gloss, uw.state, uw.strength, uw.last_seen_at,
           EXISTS (SELECT 1 FROM topic_words tw WHERE tw.word_id = w.id) AS seeded,
           (SELECT json_group_array(tw.topic_id) FROM topic_words tw JOIN topics t ON t.id = tw.topic_id
            WHERE tw.word_id = w.id AND t.hidden = 0) AS topic_ids
         FROM user_words uw JOIN words w ON w.id = uw.word_id
         WHERE uw.user_id = ?
         ORDER BY uw.last_seen_at DESC`,
      )
      .bind(user.id),
  ])
  const now = new Date()
  const topics = (topicRows.results as TopicRow[]).map(
    (t): TopicProgress => ({
      id: t.id,
      label: t.label,
      known: Boolean(t.known),
      progress: { known: t.known_words, total: t.total },
      learning: t.learning_words,
      introduced: t.introduced_words,
    }),
  )
  const words = (wordRows.results as WordRow[]).map(
    (w): ProgressWord => ({
      id: w.id,
      text: w.text,
      // Same rule as the plan and the review: only seeded pinyin and glosses are trusted.
      pinyin: w.seeded ? w.pinyin : null,
      gloss: w.seeded ? w.gloss : null,
      state: w.state,
      strength: effectiveStrength({ state: w.state, strength: w.strength, lastSeenAt: w.last_seen_at }, now),
      lastSeenAt: w.last_seen_at,
      topicIds: JSON.parse(w.topic_ids) as string[],
    }),
  )
  return json({ mode: 'topic', topics, words } satisfies MandarinProgress)
}

async function englishProgress(db: D1Database, user: UserRow): Promise<Response> {
  const [itemRows, cardRows, interviewRows] = await db.batch([
    db
      .prepare(
        `SELECT id, kind, text, said, meaning, first_at, last_at, times FROM english_items
         WHERE user_id = ? ORDER BY last_at DESC LIMIT ?`,
      )
      .bind(user.id, MAX_ENGLISH_ITEMS),
    db
      .prepare(
        `SELECT fc.session_id, fc.turn, fc.said, fc.better, fc.reason, fc.idiom, fc.idiom_meaning, fc.verdict, s.ended_at
         FROM feedback_cards fc JOIN sessions s ON s.id = fc.session_id
         WHERE s.user_id = ? ORDER BY s.ended_at DESC, fc.turn LIMIT ?`,
      )
      .bind(user.id, MAX_CARDS),
    db
      .prepare(
        `SELECT session_id AS sessionId, title, created_at AS createdAt FROM interview_reviews
         WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .bind(user.id, MAX_INTERVIEWS),
  ])
  const items = (itemRows.results as EnglishRow[]).map(
    (i): ProgressEnglishItem => ({
      id: i.id,
      kind: i.kind,
      text: i.text,
      said: i.said,
      meaning: i.meaning,
      firstAt: i.first_at,
      lastAt: i.last_at,
      times: i.times,
    }),
  )
  const cards = (cardRows.results as CardRow[]).map((c) => {
    const card: SavedCard = { turn: c.turn, said: c.said, better: c.better, reason: c.reason }
    if (c.idiom && c.idiom_meaning) card.idiom = { text: c.idiom, meaning: c.idiom_meaning }
    if (c.verdict) card.verdict = c.verdict
    return { ...card, sessionId: c.session_id, at: c.ended_at }
  })
  const interviews = interviewRows.results as unknown as InterviewSummary[]
  return json({ mode: 'fluency', items, cards, interviews } satisfies EnglishProgress)
}

/**
 * Known puts the word at full strength, as onboarding does for a topic's core words, so it isn't due again for
 * weeks. Not known starts it again as introduced at no strength, like a word first looked up: it comes back
 * in the next review and conversation, and needs two days to become known again.
 */
export async function markWord(db: D1Database, user: UserRow, request: Request): Promise<Response> {
  const body = await readJson(request)
  const wordId = body.wordId
  if (!Number.isSafeInteger(wordId) || (wordId as number) < 1) bad('wordId must be a positive integer')
  if (typeof body.known !== 'boolean') bad('known must be true or false')
  const state: WordState = body.known ? 'known' : 'introduced'
  const strength = body.known ? 1 : 0
  const now = new Date().toISOString()
  const row = await db
    .prepare(
      `INSERT INTO user_words (user_id, word_id, state, strength, last_seen_at)
       SELECT ?1, id, ?3, ?4, ?5 FROM words WHERE id = ?2
       ON CONFLICT(user_id, word_id) DO UPDATE SET state = excluded.state, strength = excluded.strength,
         last_seen_at = excluded.last_seen_at
       RETURNING word_id`,
    )
    .bind(user.id, wordId, state, strength, now)
    .first<{ word_id: number }>()
  if (!row) throw new HttpError(404, 'Unknown word')
  return json({ id: row.word_id, state, strength, lastSeenAt: now } satisfies WordMarked)
}
