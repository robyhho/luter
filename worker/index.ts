import { identify, type UserRow } from './access'
import { requestCode, signOut, verifyCode } from './auth'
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
type PublicHandler = (c: Omit<Context, 'user'>) => Promise<Response>

/** The only routes that answer without a signed-in user. */
const publicRoutes: Record<string, Partial<Record<string, PublicHandler>>> = {
  '/api/auth/code': { POST: ({ env, request, url }) => requestCode(env, request, url) },
  '/api/auth/verify': { POST: ({ env, request, url }) => verifyCode(env, request, url) },
  '/api/auth/sign-out': { POST: ({ env, request, url }) => signOut(env, request, url) },
}

const routes: Record<string, Partial<Record<string, Handler>>> = {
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

    const publicRoute = publicRoutes[url.pathname]
    const route = publicRoute ?? routes[url.pathname]
    if (!route) return json({ error: 'Not found' }, 404)
    const handler = route[request.method]
    if (!handler) return json({ error: `Use ${Object.keys(route).join(', ')}` }, 405, { allow: Object.keys(route).join(', ') })

    let renewedCookie: string | undefined
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') assertSameOrigin(request, url)
      if (publicRoute) return await (handler as PublicHandler)({ request, env, url })

      const identity = await identify(request, env, url)
      if (!identity) return json({ error: 'Not signed in' }, 401)
      // Kept outside the handler's result: identify has already moved the expiry on, so an error response must carry the cookie too.
      renewedCookie = identity.setCookie
      return withCookie(await (handler as Handler)({ request, env, url, user: async () => identity.user }), renewedCookie)
    } catch (e) {
      if (e instanceof HttpError) return withCookie(json({ error: e.message }, e.status), renewedCookie)
      console.error(e)
      return withCookie(json({ error: 'Something went wrong on the server' }, 500), renewedCookie)
    }
  },
} satisfies ExportedHandler<Env>

function withCookie(response: Response, cookie: string | undefined): Response {
  if (!cookie) return response
  const copy = new Response(response.body, response)
  copy.headers.append('set-cookie', cookie)
  return copy
}
