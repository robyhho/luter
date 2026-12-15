export interface Env {
  ASSETS: Fetcher
  DB: D1Database
  GEMINI_API_KEY: string
  ACCESS_TEAM_DOMAIN: string // e.g. https://<team>.cloudflareaccess.com
  ACCESS_AUD: string // Access application audience tag
}
