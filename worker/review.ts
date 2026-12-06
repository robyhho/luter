import {
  MAX_REVIEW_FIELD,
  MAX_REVIEW_JOB_DESCRIPTION,
  MAX_REVIEW_QUESTIONS,
  MAX_REVIEW_TRANSCRIPT,
  MAX_REVIEW_TURNS,
  REVIEW_SCHEMA,
  REVIEW_SYSTEM,
  readReview,
  reviewPrompt,
  type ReviewRequest,
} from '../shared/review'
import type { UserRow } from './access'
import type { Env } from './env'
import { generate, parseJson } from './gemini'
import { bad, isRecord, json, list, oneOf, optStr, readJson, str } from './http'

/**
 * A stronger model than the turn-by-turn one: the review is read closely and is worth the wait. Checked 6 Dec 2026:
 * gemini-flash-latest took over 90 seconds and gemini-3.8-flash kept answering 503 on the free tier, while
 * gemini-4-hydrogen, Google's free tier pick for harder text work, wrote a sound review in about 30 seconds.
 * There's no -latest alias for it yet. Models are renamed often, so the name lives here only.
 */
const REVIEW_MODEL = 'gemini-4-hydrogen'
const REVIEW_TIMEOUT_MS = 90_000
const RETRY_AFTER_MS = 3000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function parseRequest(body: Record<string, unknown>): ReviewRequest {
  const sessionId = str(body.sessionId, 'sessionId', 36)
  if (!UUID.test(sessionId)) bad('sessionId must be a UUID')
  const turns = list(body.turns, 'turns', MAX_REVIEW_TURNS).map((t, i) => {
    if (!isRecord(t)) bad(`turns[${i}] must be an object`)
    return { who: oneOf(t.who, ['learner', 'tutor'] as const, `turns[${i}].who`), text: str(t.text, `turns[${i}].text`, MAX_REVIEW_FIELD) }
  })
  if (turns.reduce((n, t) => n + t.text.length, 0) > MAX_REVIEW_TRANSCRIPT) bad('The transcript is too long to review')
  if (!turns.some((t) => t.who === 'learner')) bad('There are no answers to review')
  return {
    sessionId,
    title: str(body.title, 'title', 200),
    level: str(body.level, 'level', 40),
    levelBrief: str(body.levelBrief, 'levelBrief', MAX_REVIEW_FIELD),
    role: str(body.role, 'role', 400),
    job: optStr(body.job, 'job', MAX_REVIEW_FIELD) ?? undefined,
    strong: str(body.strong, 'strong', MAX_REVIEW_FIELD),
    questions: list(body.questions ?? [], 'questions', MAX_REVIEW_QUESTIONS).map((q, i) => str(q, `questions[${i}]`, 1000)),
    jobDescription: optStr(body.jobDescription, 'jobDescription', MAX_REVIEW_JOB_DESCRIPTION) ?? undefined,
    turns,
  }
}

/** Writes the review of an interview and keeps it with the session. The pasted job description isn't kept. */
export async function reviewInterview(env: Env, user: UserRow, request: Request): Promise<Response> {
  const r = parseRequest(await readJson(request))
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 500)

  const body = {
    systemInstruction: { parts: [{ text: REVIEW_SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: reviewPrompt(r) }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: REVIEW_SCHEMA },
  }
  let out = await generate(env, REVIEW_MODEL, REVIEW_TIMEOUT_MS, body)
  // The free tier often answers "overloaded" for a moment; one quiet retry saves the learner a tap.
  if ('error' in out && out.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS))
    out = await generate(env, REVIEW_MODEL, REVIEW_TIMEOUT_MS, body)
  }
  if ('error' in out) return json({ error: `Gemini could not write the review (${out.error})` }, 502)
  const review = readReview(parseJson(out.text))
  if (!review) return json({ error: 'Gemini wrote a review we could not read' }, 502)

  await env.DB.prepare(
    `INSERT INTO interview_reviews (session_id, user_id, title, model, review, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id, user_id) DO UPDATE SET title = excluded.title, model = excluded.model,
       review = excluded.review, created_at = excluded.created_at`,
  )
    .bind(r.sessionId, user.id, r.title, REVIEW_MODEL, JSON.stringify(review), new Date().toISOString())
    .run()
  return json(review)
}
