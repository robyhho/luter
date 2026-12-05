import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpError, NOT_SIGNED_IN, NetworkError, SignedOutError, getMe, putProfile } from './api'

function respond(body: unknown, init: { status?: number; type?: ResponseType } = {}) {
  return vi.fn<(url: string, init: RequestInit & { body: string }) => Promise<Response>>(async () => {
    const r = new Response(body === undefined ? null : JSON.stringify(body), { status: init.status ?? 200 })
    if (init.type) Object.defineProperty(r, 'type', { value: init.type })
    return r
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('api', () => {
  it('returns the body and never follows redirects', async () => {
    const fetch = respond({ email: 'a@b.c', profile: null, knownTopicIds: [] })
    vi.stubGlobal('fetch', fetch)
    await expect(getMe()).resolves.toEqual({ email: 'a@b.c', profile: null, knownTopicIds: [] })
    expect(fetch).toHaveBeenCalledWith('/api/me', expect.objectContaining({ redirect: 'manual' }))
  })

  it('sends JSON for writes', async () => {
    const fetch = respond({ email: 'a@b.c', profile: null, knownTopicIds: [] })
    vi.stubGlobal('fetch', fetch)
    await putProfile({ targetLanguage: 'zh', supportLanguage: 'en', mode: 'topic', knownTopicIds: ['food'] })
    const [, init] = fetch.mock.calls[0]
    expect(init).toMatchObject({ method: 'PUT', headers: { 'content-type': 'application/json' } })
    expect(JSON.parse(init.body)).toEqual({ targetLanguage: 'zh', supportLanguage: 'en', mode: 'topic', knownTopicIds: ['food'] })
  })

  it('asks to sign in again when Access redirects to its login page', async () => {
    vi.stubGlobal('fetch', respond(undefined, { status: 200, type: 'opaqueredirect' }))
    await expect(getMe()).rejects.toThrow(NOT_SIGNED_IN)
    await expect(getMe()).rejects.toBeInstanceOf(SignedOutError)
  })

  it('asks to sign in again on 401', async () => {
    vi.stubGlobal('fetch', respond({ error: 'Missing Access token' }, { status: 401 }))
    await expect(getMe()).rejects.toThrow(NOT_SIGNED_IN)
    await expect(getMe()).rejects.toBeInstanceOf(SignedOutError)
  })

  it('passes on the server error', async () => {
    vi.stubGlobal('fetch', respond({ error: 'Unknown topic: zzz' }, { status: 400 }))
    await expect(getMe()).rejects.toThrow('Unknown topic: zzz')
    await expect(getMe()).rejects.toMatchObject({ status: 400 })
    await expect(getMe()).rejects.toBeInstanceOf(HttpError)
  })

  it('says so when the server sends no JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Bad gateway', { status: 502 })))
    await expect(getMe()).rejects.toThrow('The server had a problem (502). Try again.')
    await expect(getMe()).rejects.toMatchObject({ status: 502 })
  })

  it('says so when the network is down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(getMe()).rejects.toThrow('Could not reach the server. Check your connection.')
    await expect(getMe()).rejects.toBeInstanceOf(NetworkError)
  })
})
