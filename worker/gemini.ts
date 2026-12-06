import { LANGUAGES } from '../shared/api'
import {
  FEEDBACK_SCHEMA,
  FEEDBACK_SYSTEM,
  MAX_CARD_TEXT,
  MAX_FEEDBACK_GIVEN,
  MAX_FEEDBACK_TURN,
  feedbackPrompt,
  readCard,
  type FeedbackResponse,
} from '../shared/feedback'
import type { Env } from './env'
import { bad, json, list, oneOf, optStr, readJson, str } from './http'

const TOKEN_URL = 'https://generativelanguage.googleapis.com/v1alpha/auth_tokens'
const TOKEN_LIFETIME_MS = 30 * 60_000 // how long a session can run on one token
const NEW_SESSION_WINDOW_MS = 60_000 // the session must start within this

/** Cheap text model for the translation line and feedback cards. Models are renamed often, so it lives here only. */
const LITE_MODEL = 'gemini-flash-lite-latest'
const TRANSLATE_TIMEOUT_MS = 15_000
const FEEDBACK_TIMEOUT_MS = 20_000
const MAX_TRANSLATE_TEXT = 3000
const LANGUAGE_NAMES = { zh: 'Mandarin Chinese (simplified characters)', en: 'English' } as const

/** Mints a one-use, short-lived Gemini Live token. The API key never leaves the Worker. */
export async function mintToken(env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 500)
  const now = Date.now()
  let r: Response
  try {
    r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + TOKEN_LIFETIME_MS).toISOString(),
        newSessionExpireTime: new Date(now + NEW_SESSION_WINDOW_MS).toISOString(),
      }),
    })
  } catch {
    return json({ error: 'Could not reach Gemini to get a token' }, 502)
  }
  const body = (await r.json().catch(() => ({}))) as { name?: string; error?: { status?: string } }
  if (!r.ok || !body.name) {
    const reason = body.error?.status ? `, ${body.error.status}` : ''
    return json({ error: `Gemini refused the token request (${r.status}${reason})` }, 502)
  }
  return json({ token: body.name })
}

export async function translate(env: Env, request: Request): Promise<Response> {
  const body = await readJson(request)
  const text = str(body.text, 'text', MAX_TRANSLATE_TEXT)
  const from = oneOf(body.from, LANGUAGES, 'from')
  const to = oneOf(body.to, LANGUAGES, 'to')
  if (from === to) bad('from and to must differ')
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 500)

  const out = await generate(env, LITE_MODEL, TRANSLATE_TIMEOUT_MS, {
    systemInstruction: {
      parts: [{ text: `Translate the text from ${LANGUAGE_NAMES[from]} into ${LANGUAGE_NAMES[to]} naturally, and return only the translation.` }],
    },
    contents: [{ role: 'user', parts: [{ text }] }],
  })
  if ('error' in out) return json({ error: `Gemini could not translate (${out.error})` }, 502)
  return json({ translation: out.text })
}

/** Reviews one learner turn for a feedback card. Most turns get none. */
export async function feedback(env: Env, request: Request): Promise<Response> {
  const body = await readJson(request)
  const learner = str(body.learner, 'learner', MAX_FEEDBACK_TURN)
  const tutor = optStr(body.tutor, 'tutor', MAX_FEEDBACK_TURN) ?? ''
  const given = list(body.given ?? [], 'given', MAX_FEEDBACK_GIVEN).map((g, i) => str(g, `given[${i}]`, MAX_CARD_TEXT))
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not set on the Worker' }, 500)

  const out = await generate(env, LITE_MODEL, FEEDBACK_TIMEOUT_MS, {
    systemInstruction: { parts: [{ text: FEEDBACK_SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: feedbackPrompt({ tutor, learner, given }) }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: FEEDBACK_SCHEMA, temperature: 0.2 },
  })
  if ('error' in out) return json({ error: `Gemini could not review the turn (${out.error})` }, 502)
  return json({ card: readCard(parseJson(out.text), learner) } satisfies FeedbackResponse)
}

/** One generateContent call with the Worker's key. The text of the first candidate, or why there isn't one. */
export async function generate(
  env: Env,
  model: string,
  timeoutMs: number,
  body: unknown,
): Promise<{ text: string } | { error: string; status?: number }> {
  let r: Response
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    return { error: 'unreachable or timed out' }
  }
  const out = (await r.json().catch(() => ({}))) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
    error?: { status?: string }
  }
  const text = out.candidates?.[0]?.content?.parts
    ?.filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('')
    .trim()
  if (!r.ok || !text) return { error: `${r.status}${out.error?.status ? `, ${out.error.status}` : ''}`, status: r.status }
  return { text }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
