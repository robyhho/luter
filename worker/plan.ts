import type { PlanWord, SessionPlan } from '../shared/api'
import { MAX_RESURFACE, type FluencyPlan, type ResurfaceItem } from '../shared/english'
import { BASICS_TOPIC_ID } from '../shared/topics'
import { effectiveStrength, pickNewWords, pickReviewWords, type TopicWordSet, type WordState } from '../shared/vocab'
import type { UserRow } from './access'
import { HttpError, MAX_TOPIC_ID, json, str } from './http'

/** Keeps the system prompt short enough for the Live model to follow. */
const MAX_LEAN_ON = 40

interface UserWordRow extends PlanWord {
  state: WordState
  strength: number
  last_seen_at: string
  last_lookup_at: string | null
  seeded: number
}

interface TopicWordRow extends PlanWord {
  topic_id: string
  core: number
  hsk: number | null
}

const planWord = (w: PlanWord): PlanWord => ({ id: w.id, text: w.text, pinyin: w.pinyin, gloss: w.gloss })
// Words outside the seed carry pinyin and gloss from whichever learner looked them up first; keep that text out of other learners' prompts.
const userPlanWord = (w: UserWordRow): PlanWord => (w.seeded ? planWord(w) : { id: w.id, text: w.text, pinyin: null, gloss: null })

export async function getPlan(db: D1Database, user: UserRow, url: URL): Promise<Response> {
  const topicId = str(url.searchParams.get('topic') ?? '', 'topic', MAX_TOPIC_ID)
  const [topics, userWords, basics, topicWords, neighbours] = await db.batch([
    db.prepare('SELECT id, label FROM topics WHERE id = ? AND hidden = 0').bind(topicId),
    db
      .prepare(
        `SELECT w.id, w.text, w.pinyin, w.gloss, uw.state, uw.strength, uw.last_seen_at,
           EXISTS (SELECT 1 FROM topic_words tw WHERE tw.word_id = w.id) AS seeded,
           (SELECT MAX(l.at) FROM lookups l JOIN sessions s ON s.id = l.session_id
            WHERE s.user_id = ?1 AND l.word_id = uw.word_id) AS last_lookup_at
         FROM user_words uw JOIN words w ON w.id = uw.word_id
         WHERE uw.user_id = ?1`,
      )
      .bind(user.id),
    db.prepare('SELECT w.text FROM topic_words tw JOIN words w ON w.id = tw.word_id WHERE tw.topic_id = ?').bind(BASICS_TOPIC_ID),
    db
      .prepare(
        `SELECT tw.topic_id, tw.core, w.id, w.text, w.pinyin, w.gloss, w.hsk
         FROM topic_words tw JOIN words w ON w.id = tw.word_id
         WHERE tw.topic_id = ?1 OR tw.topic_id IN (SELECT neighbour_id FROM topic_neighbours WHERE topic_id = ?1)`,
      )
      .bind(topicId),
    db
      .prepare(
        `SELECT t.id, t.label FROM topic_neighbours n JOIN topics t ON t.id = n.neighbour_id
         WHERE n.topic_id = ? AND t.hidden = 0 ORDER BY t.position`,
      )
      .bind(topicId),
  ])
  const topic = topics.results[0] as { id: string; label: string } | undefined
  if (!topic) throw new HttpError(404, 'Unknown topic')
  const mine = userWords.results as UserWordRow[]
  const pool = topicWords.results as TopicWordRow[]
  const neighbourTopics = neighbours.results as { id: string; label: string }[]
  const now = new Date()

  const states = new Map(mine.map((w) => [w.id, w.state]))
  const vocabulary = new Map<string, WordState>(mine.map((w) => [w.text, w.state]))
  for (const { text } of basics.results as { text: string }[]) if (!vocabulary.has(text)) vocabulary.set(text, 'known')

  const ownIds = new Set(pool.filter((w) => w.topic_id === topic.id).map((w) => w.id))
  const leanOn = mine
    .filter((w) => w.state === 'known' && ownIds.has(w.id))
    .map((w) => ({ w, s: effectiveStrength({ state: w.state, strength: w.strength, lastSeenAt: w.last_seen_at }, now) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, MAX_LEAN_ON)
    .map(({ w }) => userPlanWord(w))

  const byId = new Map(mine.map((w) => [w.id, w]))
  const review = pickReviewWords(
    mine.map((w) => ({ wordId: w.id, state: w.state, strength: w.strength, lastSeenAt: w.last_seen_at, lastLookupAt: w.last_lookup_at })),
    now,
  ).map((id) => userPlanWord(byId.get(id)!))

  const wordSet = (id: string): TopicWordSet => ({
    id,
    words: pool.filter((w) => w.topic_id === id).map((w) => ({ id: w.id, core: Boolean(w.core), hsk: w.hsk })),
  })
  const picked = pickNewWords(
    wordSet(topic.id),
    neighbourTopics.map((n) => wordSet(n.id)),
    states,
  )
  const poolById = new Map(pool.map((w) => [w.id, w]))
  const newWords = picked.wordIds.map((id) => planWord(poolById.get(id)!))
  const stretch = picked.fromTopicId !== topic.id && newWords.length ? neighbourTopics.find((n) => n.id === picked.fromTopicId) : undefined

  return json({
    topic,
    vocabulary: [...vocabulary].map(([text, state]) => ({ text, state })),
    leanOn,
    review,
    newWords,
    ...(stretch ? { stretchTopic: stretch } : {}),
  } satisfies SessionPlan)
}

/** GET /api/fluency-plan: a few things from earlier sessions to work back in, least recently resurfaced first. */
export async function getFluencyPlan(db: D1Database, user: UserRow): Promise<Response> {
  const { results } = await db
    .prepare(
      `SELECT id, kind, text, said FROM english_items WHERE user_id = ?
       ORDER BY resurfaced_at IS NOT NULL, resurfaced_at, last_at DESC LIMIT ?`,
    )
    .bind(user.id, MAX_RESURFACE)
    .all<ResurfaceItem>()
  return json({ items: results } satisfies FluencyPlan)
}
