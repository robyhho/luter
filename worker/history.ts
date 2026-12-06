import type { Mode, SessionDetail, SessionHistory, SessionSummary } from '../shared/api'
import type { InterviewReview } from '../shared/review'
import type { UserRow } from './access'
import { HttpError, UUID, bad, isoDate, json, str } from './http'

const PAGE_SIZE = 30

interface SummaryRow {
  id: string
  mode: Mode
  topic_id: string | null
  topic_label: string | null
  started_at: string
  ended_at: string
  turn_count: number
  review_title: string | null
}

const SUMMARY_SELECT = `SELECT s.id, s.mode, s.topic_id, t.label AS topic_label, s.started_at, s.ended_at,
    (SELECT COUNT(*) FROM turns tu WHERE tu.session_id = s.id) AS turn_count,
    r.title AS review_title
  FROM sessions s
  LEFT JOIN topics t ON t.id = s.topic_id
  LEFT JOIN interview_reviews r ON r.session_id = s.id AND r.user_id = s.user_id`

const summary = (r: SummaryRow): SessionSummary => ({
  id: r.id,
  mode: r.mode,
  topic: r.topic_id && r.topic_label ? { id: r.topic_id, label: r.topic_label } : null,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  turnCount: r.turn_count,
  reviewTitle: r.review_title,
})

export async function getHistory(db: D1Database, user: UserRow, url: URL): Promise<Response> {
  const beforeParam = url.searchParams.get('before')
  const before = beforeParam === null ? null : isoDate(beforeParam, 'before')
  // One extra row says whether there's another page.
  const { results } = await db
    .prepare(`${SUMMARY_SELECT} WHERE s.user_id = ?1 AND (?2 IS NULL OR s.ended_at < ?2) ORDER BY s.ended_at DESC LIMIT ?3`)
    .bind(user.id, before, PAGE_SIZE + 1)
    .all<SummaryRow>()
  const page = results.slice(0, PAGE_SIZE).map(summary)
  return json({
    sessions: page,
    nextBefore: results.length > PAGE_SIZE ? page[page.length - 1].endedAt : null,
  } satisfies SessionHistory)
}

export async function getSessionDetail(db: D1Database, user: UserRow, url: URL): Promise<Response> {
  const id = str(url.searchParams.get('id') ?? '', 'id', 36)
  if (!UUID.test(id)) bad('id must be a UUID')
  const [sessionRows, turnRows, reviewRows] = await db.batch([
    db.prepare(`${SUMMARY_SELECT} WHERE s.id = ?1 AND s.user_id = ?2`).bind(id, user.id),
    db.prepare('SELECT who, text, translation FROM turns WHERE session_id = ? ORDER BY position').bind(id),
    db.prepare('SELECT title, review, created_at FROM interview_reviews WHERE session_id = ? AND user_id = ?').bind(id, user.id),
  ])
  const row = sessionRows.results[0] as SummaryRow | undefined
  if (!row) throw new HttpError(404, 'Unknown session')
  const review = reviewRows.results[0] as { title: string; review: string; created_at: string } | undefined
  return json({
    ...summary(row),
    turns: turnRows.results as SessionDetail['turns'],
    review: review ? { title: review.title, createdAt: review.created_at, review: JSON.parse(review.review) as InterviewReview } : null,
  } satisfies SessionDetail)
}
