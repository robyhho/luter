import { SIGN_IN_CODE_MINUTES as CODE_MINUTES } from '../shared/api'
import { EMAIL, clearedCookie, cookieName, endSession, findOrCreateUser, isLocal, readCookie, sessionCookie, sha256, startSession } from './access'
import { sendEmail } from './email'
import type { Env } from './env'
import { HttpError, bad, json, readJson, str } from './http'

const MAX_ATTEMPTS = 5
const RESEND_AFTER_S = 30
/** Each code is an email from a daily-capped sender, so one address is slowed to a few an hour. */
const MAX_CODES_PER_HOUR = 5
const HOUR_MS = 3_600_000

export interface CodeHistory {
  sent_at: string
  window_start: string
  window_count: number
}

interface CodeRow extends CodeHistory {
  code_hash: string
  expires_at: string
  attempts: number
}

/** Whether another code may go to this address now, and the hourly window it counts in. */
export function codeWindow(prev: CodeHistory | null, now: number): { start: string; count: number } | { waitSeconds: number } {
  if (prev) {
    const sinceSent = now - Date.parse(prev.sent_at)
    if (sinceSent < RESEND_AFTER_S * 1000) return { waitSeconds: Math.ceil((RESEND_AFTER_S * 1000 - sinceSent) / 1000) }
    const windowEnd = Date.parse(prev.window_start) + HOUR_MS
    if (now < windowEnd) {
      if (prev.window_count >= MAX_CODES_PER_HOUR) return { waitSeconds: Math.ceil((windowEnd - now) / 1000) }
      return { start: prev.window_start, count: prev.window_count + 1 }
    }
  }
  return { start: new Date(now).toISOString(), count: 1 }
}

export function waitMessage(waitSeconds: number): string {
  if (waitSeconds <= 60) return `Wait ${waitSeconds} seconds before asking for another code.`
  return `Too many codes for this email. Try again in ${Math.ceil(waitSeconds / 60)} minutes.`
}

export function newCode(): string {
  // 2^32 isn't a multiple of a million, but the skew is under 0.03% per value.
  return (crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).toString().padStart(6, '0')
}

export function readEmail(v: unknown): string {
  const email = str(v, 'email', 254).trim().toLowerCase()
  // EMAIL alone takes `wei@gmail`; catching it here saves a send Resend would refuse.
  if (!EMAIL.test(email) || !/^[^.]+(\.[^.]+)+$/.test(email.slice(email.lastIndexOf('@') + 1))) bad('Enter a valid email address')
  return email
}

const codeHash = (email: string, code: string) => sha256(`${email}:${code}`)

export async function requestCode(env: Env, request: Request, url: URL): Promise<Response> {
  const email = readEmail((await readJson(request)).email)
  const now = Date.now()
  const nowIso = new Date(now).toISOString()
  // A row whose code and hourly window have both run out holds nothing a later request needs.
  await env.DB.prepare('DELETE FROM sign_in_codes WHERE expires_at <= ? AND window_start <= ?')
    .bind(nowIso, new Date(now - HOUR_MS).toISOString())
    .run()
  const prev = await env.DB.prepare(
    'SELECT code_hash, expires_at, attempts, sent_at, window_start, window_count FROM sign_in_codes WHERE email = ?',
  )
    .bind(email)
    .first<CodeRow>()
  const window = codeWindow(prev, now)
  if ('waitSeconds' in window) throw new HttpError(429, waitMessage(window.waitSeconds))

  const code = newCode()
  const next = [await codeHash(email, code), new Date(now + CODE_MINUTES * 60_000).toISOString(), nowIso, window.start, window.count]
  // Written only if the row is still as read, so two requests at once send one email, not two.
  const claimed = prev
    ? await env.DB.prepare(
        `UPDATE sign_in_codes SET code_hash = ?, expires_at = ?, attempts = 0, sent_at = ?, window_start = ?, window_count = ?
         WHERE email = ? AND sent_at = ? RETURNING email`,
      )
        .bind(...next, email, prev.sent_at)
        .first()
    : await env.DB.prepare(
        `INSERT INTO sign_in_codes (code_hash, expires_at, attempts, sent_at, window_start, window_count, email)
         VALUES (?, ?, 0, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING email`,
      )
        .bind(...next, email)
        .first()
  if (!claimed) throw new HttpError(429, waitMessage(RESEND_AFTER_S))

  try {
    await sendEmail(env, isLocal(url), {
      to: email,
      subject: `${code} is your Luter code`,
      text: `Your Luter sign-in code is ${code}\n\nIt works for ${CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
    })
  } catch (e) {
    // A code that never arrived mustn't replace one that did, or count towards the hourly limit.
    const undo = prev
      ? env.DB.prepare(
          `UPDATE sign_in_codes SET code_hash = ?, expires_at = ?, attempts = ?, sent_at = ?, window_start = ?, window_count = ?
           WHERE email = ? AND sent_at = ?`,
        ).bind(prev.code_hash, prev.expires_at, prev.attempts, prev.sent_at, prev.window_start, prev.window_count, email, nowIso)
      : env.DB.prepare('DELETE FROM sign_in_codes WHERE email = ? AND sent_at = ?').bind(email, nowIso)
    await undo.run().catch((err) => console.error('Could not undo the code', err))
    throw e
  }
  return json({ ok: true })
}

export async function verifyCode(env: Env, request: Request, url: URL): Promise<Response> {
  const body = await readJson(request)
  const email = readEmail(body.email)
  const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : ''
  if (!/^\d{6}$/.test(code)) bad('The code is 6 digits')
  // Counting the try before checking it means guesses sent in parallel can't get past the limit.
  const row = await env.DB.prepare(
    'UPDATE sign_in_codes SET attempts = attempts + 1 WHERE email = ? AND attempts < ? AND expires_at > ? RETURNING code_hash',
  )
    .bind(email, MAX_ATTEMPTS, new Date().toISOString())
    .first<{ code_hash: string }>()
  if (!row) bad('That code has expired or had too many tries. Ask for a new one.')
  if (row.code_hash !== (await codeHash(email, code))) bad("That code isn't right. Check the email and try again.")

  await env.DB.prepare('DELETE FROM sign_in_codes WHERE email = ?').bind(email).run()
  const user = await findOrCreateUser(env.DB, email)
  const token = await startSession(env.DB, user.id)
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(url, token) })
}

export async function signOut(env: Env, request: Request, url: URL): Promise<Response> {
  const token = readCookie(request.headers.get('cookie'), cookieName(url))
  if (token) await endSession(env.DB, token)
  return json({ ok: true }, 200, { 'set-cookie': clearedCookie(url) })
}
