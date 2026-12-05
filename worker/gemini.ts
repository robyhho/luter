import { LANGUAGES } from '../shared/api'
import type { Env } from './env'
import { bad, json, oneOf, readJson, str } from './http'

const TOKEN_URL = 'https://generativelanguage.googleapis.com/v1alpha/auth_tokens'
const TOKEN_LIFETIME_MS = 30 * 60_000 // how long a session can run on one token
const NEW_SESSION_WINDOW_MS = 60_000 // the session must start within this

/** Cheap text model for the translation line. Models are renamed often, so it lives here only. */
const TRANSLATE_MODEL = 'gemini-flash-lite-latest'
const TRANSLATE_URL = `https://generativelanguage.googleapis.com/v1beta/models/${TRANSLATE_MODEL}:generateContent`
const TRANSLATE_TIMEOUT_MS = 15_000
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

  let r: Response
  try {
    r = await fetch(TRANSLATE_URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: `Translate the text from ${LANGUAGE_NAMES[from]} into ${LANGUAGE_NAMES[to]} naturally, and return only the translation.` }],
        },
        contents: [{ role: 'user', parts: [{ text }] }],
      }),
      signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
    })
  } catch {
    return json({ error: 'Could not reach Gemini to translate' }, 502)
  }
  const out = (await r.json().catch(() => ({}))) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
    error?: { status?: string }
  }
  const translation = out.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim()
  if (!r.ok || !translation) {
    const reason = out.error?.status ? `, ${out.error.status}` : ''
    return json({ error: `Gemini could not translate (${r.status}${reason})` }, 502)
  }
  return json({ translation })
}
