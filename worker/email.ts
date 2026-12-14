import type { Env } from './env'
import { HttpError } from './http'

const SEND_TIMEOUT_MS = 10_000

/** Problems with the key or the account, so trying again never helps. A validation_error with a 400 or 422 is a bad address instead, checked first. */
const PERMANENT_ERRORS = ['validation_error', 'missing_api_key', 'restricted_api_key', 'suspended_api_key']

export interface Email {
  to: string
  subject: string
  text: string
}

/** Sends through Resend. On localhost without a key it prints the email instead, so sign-in works in `npm run dev`. */
export async function sendEmail(env: Env, local: boolean, email: Email): Promise<void> {
  if (!env.RESEND_API_KEY) {
    if (!local) throw new HttpError(503, 'Email is not set up on this server')
    console.log(`Email to ${email.to}: ${email.subject}\n${email.text}`)
    return
  }
  let r: Response
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email.to], subject: email.subject, text: email.text }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
  } catch {
    throw new HttpError(502, "Couldn't send the email. Try again in a minute.")
  }
  if (r.ok) return
  const error = (await r.json().catch(() => null)) as { name?: unknown } | null
  const name = typeof error?.name === 'string' ? error.name : undefined
  // The free plan's caps; saying so beats a code that never arrives.
  if (name === 'daily_quota_exceeded') throw new HttpError(503, 'Luter has sent all the emails it can for today. Try again tomorrow.')
  if (name === 'monthly_quota_exceeded') throw new HttpError(503, 'Luter has sent all the emails it can this month. Try again later.')
  console.error('Resend refused the email', r.status, name)
  if (name === 'validation_error' && (r.status === 400 || r.status === 422)) throw new HttpError(400, 'Check the email address and try again.')
  if (name && PERMANENT_ERRORS.includes(name)) throw new HttpError(503, "Sign-in emails aren't working right now.")
  throw new HttpError(502, "Couldn't send the email. Try again in a minute.")
}
