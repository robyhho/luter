import { LANGUAGES, MODES, type Me, type TopicSummary } from '../shared/api'
import { BASICS_TOPIC_ID } from '../shared/topics'
import type { UserRow } from './access'
import { MAX_TOPIC_ID, bad, json, list, oneOf, readJson, str } from './http'

const knownTopicsQuery = (db: D1Database, userId: number) =>
  db
    .prepare(
      `SELECT ut.topic_id AS id FROM user_topics ut JOIN topics t ON t.id = ut.topic_id
       WHERE ut.user_id = ? AND t.hidden = 0 ORDER BY t.position`,
    )
    .bind(userId)

function meBody(user: UserRow, knownTopics: { id: string }[]): Me {
  const profile =
    user.onboarded_at && user.target_language && user.support_language && user.mode
      ? { targetLanguage: user.target_language, supportLanguage: user.support_language, mode: user.mode }
      : null
  return { email: user.email, profile, knownTopicIds: knownTopics.map((t) => t.id) }
}

export async function getMe(db: D1Database, user: UserRow): Promise<Response> {
  const { results } = await knownTopicsQuery(db, user.id).all<{ id: string }>()
  return json(meBody(user, results))
}

export async function putProfile(db: D1Database, user: UserRow, request: Request): Promise<Response> {
  const body = await readJson(request)
  const targetLanguage = oneOf(body.targetLanguage, LANGUAGES, 'targetLanguage')
  const supportLanguage = oneOf(body.supportLanguage, LANGUAGES, 'supportLanguage')
  const mode = oneOf(body.mode, MODES, 'mode')
  if (targetLanguage === supportLanguage) bad('targetLanguage and supportLanguage must differ')
  const given =
    body.knownTopicIds === undefined
      ? undefined
      : list(body.knownTopicIds, 'knownTopicIds', 50).map((id, i) => str(id, `knownTopicIds[${i}]`, MAX_TOPIC_ID))

  const [topicResult, mineResult] = await db.batch([
    db.prepare('SELECT id, hidden FROM topics'),
    db.prepare('SELECT topic_id FROM user_topics WHERE user_id = ?').bind(user.id),
  ])
  const topicRows = topicResult.results as { id: string; hidden: number }[]
  const visible = new Set(topicRows.filter((t) => !t.hidden).map((t) => t.id))
  const unknown = given?.filter((id) => !visible.has(id)) ?? []
  if (unknown.length) bad(`Unknown topic: ${unknown.join(', ')}`)

  const now = new Date().toISOString()
  const statements = [
    db
      .prepare(
        `UPDATE users SET target_language = ?, support_language = ?, mode = ?, onboarded_at = COALESCE(onboarded_at, ?)
         WHERE id = ?`,
      )
      .bind(targetLanguage, supportLanguage, mode, now, user.id),
  ]

  if (!user.onboarded_at || given) {
    const already = new Set((mineResult.results as { topic_id: string }[]).map((r) => r.topic_id))
    const wanted = [...new Set([BASICS_TOPIC_ID, ...(given ?? [])])]
    // Only topics new to this learner reset their core words to known, so re-saving the profile never wipes progress.
    const added = wanted.filter((id) => topicRows.some((t) => t.id === id) && !already.has(id))
    if (added.length) {
      const ids = JSON.stringify(added)
      statements.push(
        db
          .prepare(
            `INSERT INTO user_topics (user_id, topic_id, known_since)
             SELECT ?1, value, ?2 FROM json_each(?3) WHERE true ON CONFLICT DO NOTHING`,
          )
          .bind(user.id, now, ids),
        db
          .prepare(
            `INSERT INTO user_words (user_id, word_id, state, strength, last_seen_at)
             SELECT ?1, word_id, 'known', 1, ?2 FROM topic_words
             WHERE core = 1 AND topic_id IN (SELECT value FROM json_each(?3))
             ON CONFLICT(user_id, word_id) DO UPDATE SET state = 'known', strength = 1, last_seen_at = excluded.last_seen_at`,
          )
          .bind(user.id, now, ids),
      )
    }
  }

  // Read inside the write batch so the answer includes the topics just added.
  const written = await db.batch([...statements, knownTopicsQuery(db, user.id)])
  const updated = { ...user, target_language: targetLanguage, support_language: supportLanguage, mode, onboarded_at: user.onboarded_at ?? now }
  return json(meBody(updated, written[written.length - 1].results as { id: string }[]))
}

export async function getTopics(db: D1Database, user: UserRow): Promise<Response> {
  const { results } = await db
    .prepare(
      `SELECT t.id, t.label,
         EXISTS (SELECT 1 FROM user_topics ut WHERE ut.user_id = ?1 AND ut.topic_id = t.id) AS known,
         COUNT(tw.word_id) AS total,
         COUNT(uw.word_id) AS known_words
       FROM topics t
       LEFT JOIN topic_words tw ON tw.topic_id = t.id
       LEFT JOIN user_words uw ON uw.word_id = tw.word_id AND uw.user_id = ?1 AND uw.state = 'known'
       WHERE t.hidden = 0
       GROUP BY t.id
       ORDER BY t.position`,
    )
    .bind(user.id)
    .all<{ id: string; label: string; known: number; total: number; known_words: number }>()
  return json(
    results.map((t): TopicSummary => ({ id: t.id, label: t.label, known: Boolean(t.known), progress: { known: t.known_words, total: t.total } })),
  )
}
