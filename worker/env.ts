export interface Env {
  ASSETS: Fetcher
  DB: D1Database
  GEMINI_API_KEY: string
  /** Unset in local dev, where sign-in codes are printed instead of sent. */
  RESEND_API_KEY?: string
  EMAIL_FROM: string // e.g. Luter <codes@send.example.com>
}
