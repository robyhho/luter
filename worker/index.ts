import { findOrCreateUser, identify, type UserRow } from './access'
import type { Env } from './env'
import { feedback, mintToken, translate } from './gemini'
import { getHistory, getSessionDetail } from './history'
import { HttpError, assertSameOrigin, json } from './http'
import { getFluencyPlan, getPlan } from './plan'
import { getMe, getTopics, putProfile } from './profile'
import { getProgress, markWord } from './progress'
import { getQuickReview, saveQuickReview } from './quick-review'
import { reviewInterview } from './review'
import { saveSession } from './sessions'

interface Context {
  request: Request
  env: Env
  url: URL
  user: () => Promise<UserRow>
}

type Handler = (c: Context) => Promise<Response>

const routes: Record<string, Partial<Record<string, Handler>>> = {
  // Needs no user row, so a database problem can't stop a conversation from starting.
  '/api/token': { POST: ({ env }) => mintToken(env) },
  '/api/translate': { POST: ({ env, request }) => translate(env, request) },
  '/api/feedback': { POST: ({ env, request }) => feedback(env, request) },
  '/api/me': { GET: async ({ env, user }) => getMe(env.DB, await user()) },
  '/api/profile': { PUT: async ({ env, user, request }) => putProfile(env.DB, await user(), request) },
  '/api/topics': { GET: async ({ env, user }) => getTopics(env.DB, await user()) },
  '/api/plan': { GET: async ({ env, user, url }) => getPlan(env.DB, await user(), url) },
  '/api/fluency-plan': { GET: async ({ env, user }) => getFluencyPlan(env.DB, await user()) },
  '/api/sessions': { POST: async ({ env, user, request }) => saveSession(env.DB, await user(), request) },
  '/api/review': { POST: async ({ env, user, request }) => reviewInterview(env, await user(), request) },
  '/api/quick-review': {
    GET: async ({ env, user }) => getQuickReview(env.DB, await user()),
    POST: async ({ env, user, request }) => saveQuickReview(env.DB, await user(), request),
  },
  '/api/progress': { GET: async ({ env, user }) => getProgress(env.DB, await user()) },
  '/api/word-state': { PUT: async ({ env, user, request }) => markWord(env.DB, await user(), request) },
  '/api/history': { GET: async ({ env, user, url }) => getHistory(env.DB, await user(), url) },
  '/api/history/session': { GET: async ({ env, user, url }) => getSessionDetail(env.DB, await user(), url) },
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)

    const route = routes[url.pathname]
    if (!route) return json({ error: 'Not found' }, 404)
    const handler = route[request.method]
    if (!handler) return json({ error: `Use ${Object.keys(route).join(', ')}` }, 405, { allow: Object.keys(route).join(', ') })

    const identity = await identify(request, env, url)
    if ('error' in identity) return json({ error: identity.error }, 401)

    let user: Promise<UserRow> | undefined
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') assertSameOrigin(request, url)
      return await handler({ request, env, url, user: () => (user ??= findOrCreateUser(env.DB, identity.email)) })
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      console.error(e)
      return json({ error: 'Something went wrong on the server' }, 500)
    }
  },
} satisfies ExportedHandler<Env>
