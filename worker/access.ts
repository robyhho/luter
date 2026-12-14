import type { Language, Mode } from '../shared/api'
import type { Env } from './env'
import { bad } from './http'

const DEV_USER_HEADER = 'x-luter-dev-user'
export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/

const DAY_MS = 86_400_000
const SESSION_DAYS = 60
/** Renewing only past halfway keeps it to about one write and one new cookie a month for a daily learner. */
const RENEW_BELOW_DAYS = 30

export interface UserRow {
  id: number
  email: string
  target_language: Language | null
  support_language: Language | null
  mode: Mode | null
  onboarded_at: string | null
}

const USER_COLUMNS = ['id', 'email', 'target_language', 'support_language', 'mode', 'onboarded_at']

/** Cloudflare only routes requests for the Worker's own hostnames here, so this is only true in `npm run dev`. */
export const isLocal = (url: URL) => url.hostname === 'localhost' || url.hostname === '127.0.0.1'

export interface Identity {
  user: UserRow
  /** Set when the session was renewed, so the browser keeps it for another full term. */
  setCookie?: string
}

/** Finds the signed-in user from the session cookie, which only the server can set. */
export async function identify(request: Request, env: Env, url: URL): Promise<Identity | null> {
  if (isLocal(url)) {
    const devUser = request.headers.get(DEV_USER_HEADER)?.trim()
    if (devUser) {
      if (!EMAIL.test(devUser)) bad(`${DEV_USER_HEADER} must be an email`)
      return { user: await findOrCreateUser(env.DB, devUser.toLowerCase()) }
    }
  }
  const token = readCookie(request.headers.get('cookie'), cookieName(url))
  if (!token) return null
  const tokenHash = await sha256(token)
  const row = await env.DB.prepare(
    `SELECT s.expires_at AS session_expires_at, ${USER_COLUMNS.map((c) => `u.${c}`).join(', ')}
     FROM sign_in_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(tokenHash, new Date().toISOString())
    .first<UserRow & { session_expires_at: string }>()
  if (!row) return null
  const { session_expires_at, ...user } = row
  if (Date.parse(session_expires_at) - Date.now() > RENEW_BELOW_DAYS * DAY_MS) return { user }
  await env.DB.prepare('UPDATE sign_in_sessions SET expires_at = ? WHERE token_hash = ?').bind(sessionExpiry(), tokenHash).run()
  return { user, setCookie: sessionCookie(url, token) }
}

export async function startSession(db: D1Database, userId: number): Promise<string> {
  const token = randomToken()
  const now = new Date().toISOString()
  await db.batch([
    db.prepare('DELETE FROM sign_in_sessions WHERE user_id = ? AND expires_at <= ?').bind(userId, now),
    db
      .prepare('INSERT INTO sign_in_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256(token), userId, sessionExpiry(), now),
  ])
  return token
}

export async function endSession(db: D1Database, token: string): Promise<void> {
  await db.prepare('DELETE FROM sign_in_sessions WHERE token_hash = ?').bind(await sha256(token)).run()
}

const sessionExpiry = () => new Date(Date.now() + SESSION_DAYS * DAY_MS).toISOString()

/** `__Host-` makes the browser refuse the cookie from any other subdomain or path; it needs Secure, so plain-http localhost drops it. */
export const cookieName = (url: URL) => (isLocal(url) ? 'luter_session' : '__Host-luter_session')

export function sessionCookie(url: URL, token: string, maxAgeSeconds = (SESSION_DAYS * DAY_MS) / 1000): string {
  const secure = isLocal(url) ? '' : '; Secure'
  return `${cookieName(url)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`
}

export const clearedCookie = (url: URL) => sessionCookie(url, '', 0)

export function readCookie(header: string | null, name: string): string | null {
  for (const part of header?.split(';') ?? []) {
    const eq = part.indexOf('=')
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim() || null
  }
  return null
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export async function findOrCreateUser(db: D1Database, email: string): Promise<UserRow> {
  const columns = USER_COLUMNS.join(', ')
  const found = await db.prepare(`SELECT ${columns} FROM users WHERE email = ?`).bind(email).first<UserRow>()
  if (found) return found
  // The no-op update makes RETURNING give back the row a concurrent first request created.
  const row = await db
    .prepare(`INSERT INTO users (email) VALUES (?) ON CONFLICT(email) DO UPDATE SET email = users.email RETURNING ${columns}`)
    .bind(email)
    .first<UserRow>()
  if (!row) throw new Error('Could not load the user')
  return row
}
