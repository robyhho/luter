import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Language, Mode } from '../shared/api'
import type { Env } from './env'

const LOCAL_DEV_EMAIL = 'local@luter.test'
const DEV_USER_HEADER = 'x-luter-dev-user'
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined

/**
 * Cloudflare Access already blocks anyone not on the allow list before the
 * request gets here. This checks the Access JWT as well, so the API stays
 * closed if Access is ever switched off by mistake, and takes the email only
 * from the verified token, never from a header or body the client controls.
 */
export async function identify(request: Request, env: Env, url: URL): Promise<{ email: string } | { error: string }> {
  // Cloudflare only routes requests for the Worker's own hostnames here, so this is only true in `npm run dev`.
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    const devUser = request.headers.get(DEV_USER_HEADER)?.trim()
    if (!devUser) return { email: LOCAL_DEV_EMAIL }
    return EMAIL.test(devUser) ? { email: devUser.toLowerCase() } : { error: `${DEV_USER_HEADER} must be an email` }
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return { error: 'Access is not configured on this Worker' }
  const jwt = request.headers.get('cf-access-jwt-assertion')
  if (!jwt) return { error: 'Not signed in' }
  const issuer = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, '')
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
  let payload
  try {
    ;({ payload } = await jwtVerify(jwt, jwks, { issuer, audience: env.ACCESS_AUD }))
  } catch {
    return { error: 'Sign-in expired' }
  }
  // Service tokens pass Access without an email; they have no profile to load.
  if (typeof payload.email !== 'string' || !EMAIL.test(payload.email)) return { error: 'Sign-in has no email' }
  return { email: payload.email.toLowerCase() }
}

export interface UserRow {
  id: number
  email: string
  target_language: Language | null
  support_language: Language | null
  mode: Mode | null
  onboarded_at: string | null
}

const USER_COLUMNS = 'id, email, target_language, support_language, mode, onboarded_at'

export async function findOrCreateUser(db: D1Database, email: string): Promise<UserRow> {
  const found = await db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`).bind(email).first<UserRow>()
  if (found) return found
  // The no-op update makes RETURNING give back the row a concurrent first request created.
  const row = await db
    .prepare(`INSERT INTO users (email) VALUES (?) ON CONFLICT(email) DO UPDATE SET email = users.email RETURNING ${USER_COLUMNS}`)
    .bind(email)
    .first<UserRow>()
  if (!row) throw new Error('Could not load the user')
  return row
}
