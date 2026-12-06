import {
  ENGLISH_DIRECTIONS,
  MAX_QUICK_REVIEW_RESULTS,
  REVIEW_OUTCOMES,
  WORD_DIRECTIONS,
  type EnglishDirection,
  type EnglishReviewItem,
  type QuickReview,
  type QuickReviewResult,
  type ReviewOutcome,
  type WordDirection,
  type WordReviewItem,
} from '../shared/api'
import type { ItemKind } from '../shared/english'
import {
  applyWordReview,
  isEnglishDue,
  isWordDue,
  pickEnglishItems,
  pickReviewWords,
  scheduleEnglish,
  type EnglishSchedule,
} from '../shared/quick-review'
import type { WordProgress, WordState } from '../shared/vocab'
import type { UserRow } from './access'
import { HttpError, UUID, bad, isRecord, isoDate, json, list, oneOf, readJson, str } from './http'

interface WordRow {
  id: number
  text: string
  pinyin: string
  gloss: string
  state: WordState
  strength: number
  last_seen_at: string
  seen_count: number
  used_count: number
  lookup_count: number
  seeded: number
}

interface EnglishRow {
  id: number
  kind: ItemKind
  text: string
  said: string | null
  meaning: string | null
  last_at: string
  review_interval_days: number | null
  review_due_at: string | null
}

const wordRowsQuery = (db: D1Database, userId: number) =>
  db
    .prepare(
      `SELECT w.id, w.text, w.pinyin, w.gloss, uw.state, uw.strength, uw.last_seen_at, uw.seen_count, uw.used_count,
         uw.lookup_count, EXISTS (SELECT 1 FROM topic_words tw WHERE tw.word_id = w.id) AS seeded
       FROM user_words uw JOIN words w ON w.id = uw.word_id
       WHERE uw.user_id = ?`,
    )
    .bind(userId)

const englishRowsQuery = (db: D1Database, userId: number) =>
  db
    .prepare(
      `SELECT id, kind, text, said, meaning, last_at, review_interval_days, review_due_at
       FROM english_items WHERE user_id = ?`,
    )
    .bind(userId)

const strengthAt = (r: WordRow) => ({ state: r.state, strength: r.strength, lastSeenAt: r.last_seen_at })
const englishSchedule = (r: EnglishRow): EnglishSchedule => ({ intervalDays: r.review_interval_days, dueAt: r.review_due_at })
// A phrase needs what was said to be shown, and a word or idiom its meaning to be checked against.
const reviewable = (r: EnglishRow) => (r.kind === 'phrase' ? r.said !== null : r.meaning !== null)

function requireMode(user: UserRow) {
  if (!user.mode) throw new HttpError(409, 'Finish setting up your profile first')
  return user.mode
}

export async function getQuickReview(db: D1Database, user: UserRow): Promise<Response> {
  const now = new Date()
  if (requireMode(user) === 'topic') {
    const { results } = await wordRowsQuery(db, user.id).all<WordRow>()
    const byId = new Map(results.map((r) => [r.id, r]))
    const picked = pickReviewWords(
      results.map((r) => ({ id: r.id, ...strengthAt(r) })),
      now,
    )
    const card = (p: { id: number; due: boolean }, direction: WordDirection): WordReviewItem => {
      const r = byId.get(p.id)!
      // Same rule as the plan: lookup-added words carry whatever pinyin and gloss the first browser to look them up sent.
      return { kind: 'word', id: r.id, direction, text: r.text, pinyin: r.seeded ? r.pinyin : null, gloss: r.seeded ? r.gloss : null, state: r.state, due: p.due }
    }
    // Every word is heard first, then said, so the recall of a word's meaning isn't straight after seeing it.
    const items = [...picked.map((p) => card(p, 'hear_meaning')), ...picked.map((p) => card(p, 'meaning_say'))]
    const dueCount = results.filter((r) => isWordDue(strengthAt(r), now)).length
    return json({ items, dueCount } satisfies QuickReview)
  }

  const { results } = await englishRowsQuery(db, user.id).all<EnglishRow>()
  const usable = results.filter(reviewable)
  const byId = new Map(usable.map((r) => [r.id, r]))
  const picked = pickEnglishItems(
    usable.map((r) => ({ id: r.id, lastAt: r.last_at, ...englishSchedule(r) })),
    now,
  )
  const items = picked.map((p): EnglishReviewItem => {
    const r = byId.get(p.id)!
    return {
      kind: 'english',
      id: r.id,
      itemKind: r.kind,
      direction: r.kind === 'phrase' ? 'said_better' : 'text_meaning',
      text: r.text,
      said: r.said,
      meaning: r.meaning,
      due: p.due,
    }
  })
  const dueCount = usable.filter((r) => isEnglishDue(englishSchedule(r), now)).length
  return json({ items, dueCount } satisfies QuickReview)
}

function parseSave(body: Record<string, unknown>) {
  const id = str(body.id, 'id', 36)
  if (!UUID.test(id)) bad('id must be a UUID')
  const startedAt = isoDate(body.startedAt, 'startedAt')
  const endedAt = isoDate(body.endedAt, 'endedAt')
  const results: QuickReviewResult[] = list(body.results, 'results', MAX_QUICK_REVIEW_RESULTS).map((r, i) => {
    if (!isRecord(r)) bad(`results[${i}] must be an object`)
    const kind = oneOf(r.kind, ['word', 'english'] as const, `results[${i}].kind`)
    if (!Number.isSafeInteger(r.id) || (r.id as number) < 1) bad(`results[${i}].id must be a positive integer`)
    if (typeof r.due !== 'boolean') bad(`results[${i}].due must be true or false`)
    return {
      kind,
      id: r.id as number,
      direction: oneOf<WordDirection | EnglishDirection>(r.direction, kind === 'word' ? WORD_DIRECTIONS : ENGLISH_DIRECTIONS, `results[${i}].direction`),
      outcome: oneOf(r.outcome, REVIEW_OUTCOMES, `results[${i}].outcome`),
      due: r.due,
      shownAt: isoDate(r.shownAt, `results[${i}].shownAt`),
      answeredAt: isoDate(r.answeredAt, `results[${i}].answeredAt`),
    }
  })
  return { id, startedAt, endedAt, results }
}

const ownerQuery = (db: D1Database, reviewId: string) => db.prepare('SELECT user_id FROM quick_reviews WHERE id = ?').bind(reviewId)

function duplicate(ownerId: number, user: UserRow): Response {
  if (ownerId !== user.id) throw new HttpError(409, 'Review id is already in use')
  return json({ saved: false })
}

/**
 * Saves a review and feeds it back: Mandarin answers become evidence on the learner's words, one session's worth
 * per review, and English answers move each item's next review.
 */
export async function saveQuickReview(db: D1Database, user: UserRow, request: Request): Promise<Response> {
  const r = parseSave(await readJson(request))
  const [existing, wordRows, englishRows] = await db.batch([ownerQuery(db, r.id), wordRowsQuery(db, user.id), englishRowsQuery(db, user.id)])
  const owner = existing.results[0] as { user_id: number } | undefined
  if (owner) return duplicate(owner.user_id, user)

  const words = new Map((wordRows.results as WordRow[]).map((w) => [w.id, w]))
  const english = new Map((englishRows.results as EnglishRow[]).map((e) => [e.id, e]))
  const results = r.results.filter((x) => (x.kind === 'word' ? words.has(x.id) : english.has(x.id)))
  // An answer saved offline counts from when the review ended, never from the future.
  const at = new Date(Math.min(Date.parse(r.endedAt), Date.now()))

  const wordAnswers = new Map<number, { direction: WordDirection; outcome: ReviewOutcome }[]>()
  const englishAnswers = new Map<number, ReviewOutcome[]>()
  for (const x of results) {
    if (x.kind === 'word') wordAnswers.set(x.id, [...(wordAnswers.get(x.id) ?? []), { direction: x.direction as WordDirection, outcome: x.outcome }])
    else englishAnswers.set(x.id, [...(englishAnswers.get(x.id) ?? []), x.outcome])
  }

  const wordUpdates = [...wordAnswers].map(([id, answers]) => {
    const row = words.get(id)!
    const prev: WordProgress = { ...strengthAt(row), seenCount: row.seen_count, usedCount: row.used_count, lookupCount: row.lookup_count }
    return { id, ...applyWordReview(prev, answers, at) }
  })
  const englishUpdates = [...englishAnswers].flatMap(([id, outcomes]) => {
    const next = scheduleEnglish(englishSchedule(english.get(id)!), outcomes.includes('not_yet') ? 'not_yet' : 'got', at)
    return next ? [{ id, ...next }] : []
  })

  const statements = [
    db
      .prepare('INSERT INTO quick_reviews (id, user_id, started_at, ended_at) VALUES (?, ?, ?, ?)')
      .bind(r.id, user.id, r.startedAt, r.endedAt),
  ]
  if (results.length)
    statements.push(
      db
        .prepare(
          `INSERT INTO quick_review_results (review_id, position, word_id, english_item_id, direction, outcome, due, shown_at, answered_at)
           SELECT ?1, key, value ->> '$.wordId', value ->> '$.englishItemId', value ->> '$.direction', value ->> '$.outcome',
             value ->> '$.due', value ->> '$.shownAt', value ->> '$.answeredAt'
           FROM json_each(?2)`,
        )
        .bind(
          r.id,
          JSON.stringify(
            results.map((x) => ({
              wordId: x.kind === 'word' ? x.id : null,
              englishItemId: x.kind === 'english' ? x.id : null,
              direction: x.direction,
              outcome: x.outcome,
              due: x.due ? 1 : 0,
              shownAt: x.shownAt,
              answeredAt: x.answeredAt,
            })),
          ),
        ),
    )
  if (wordUpdates.length)
    statements.push(
      db
        .prepare(
          `UPDATE user_words SET state = j.value ->> '$.state', strength = j.value ->> '$.strength',
             last_seen_at = j.value ->> '$.lastSeenAt', seen_count = j.value ->> '$.seenCount',
             used_count = j.value ->> '$.usedCount', lookup_count = j.value ->> '$.lookupCount'
           FROM json_each(?2) j
           WHERE user_words.user_id = ?1 AND user_words.word_id = j.value ->> '$.id'`,
        )
        .bind(user.id, JSON.stringify(wordUpdates)),
    )
  if (englishUpdates.length)
    statements.push(
      db
        .prepare(
          `UPDATE english_items SET review_interval_days = j.value ->> '$.intervalDays', review_due_at = j.value ->> '$.dueAt'
           FROM json_each(?2) j
           WHERE english_items.user_id = ?1 AND english_items.id = j.value ->> '$.id'`,
        )
        .bind(user.id, JSON.stringify(englishUpdates)),
    )

  try {
    await db.batch(statements)
  } catch (e) {
    // A concurrent retry of the same save got there first; the batch rolled back as a whole.
    const raced = await ownerQuery(db, r.id).first<{ user_id: number }>()
    if (raced) return duplicate(raced.user_id, user)
    throw e
  }
  return json({ saved: true })
}
