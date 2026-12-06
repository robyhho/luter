import { afterEach, describe, expect, it, vi } from 'vitest'
import type { QuickReviewSave, SessionSave } from '../../shared/api'
import { HttpError, NetworkError, SignedOutError, saveQuickReview, saveSession } from '../api'
import { MAX_SEND_ATTEMPTS, Outbox, type KeyValueStore } from './outbox'
import { addLookups, buildSave, newRecord } from './record'

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

function save(id: string, turns = 1): SessionSave {
  return {
    id,
    mode: 'topic',
    topicId: 'food',
    targetWordIds: [],
    startedAt: '2026-12-05T10:00:00.000Z',
    endedAt: '2026-12-05T10:05:00.000Z',
    turns: Array.from({ length: turns }, () => ({ who: 'learner' as const, text: '我要面条' })),
    lookups: [],
  }
}

describe('Outbox', () => {
  it('keeps one entry per session id', () => {
    const box = new Outbox(memory())
    box.put(save('a'), false)
    box.put(save('a', 2), false)
    box.put(save('b'), true)
    expect(box.entries().map((e) => [e.save.id, e.save.turns.length, e.final])).toEqual([
      ['a', 2, false],
      ['b', 1, true],
    ])
  })

  it('never lets a partial record replace the final one', () => {
    const box = new Outbox(memory())
    box.put(save('a', 3), true)
    box.put(save('a', 1), false)
    expect(box.entries()).toEqual([{ save: save('a', 3), final: true, attempts: 0 }])
  })

  it('lets the final record replace a partial one', () => {
    const box = new Outbox(memory())
    box.put(save('a', 1), false)
    box.put(save('a', 3), true)
    expect(box.entries()).toEqual([{ save: save('a', 3), final: true, attempts: 0 }])
  })

  it('survives broken or blocked storage', () => {
    const broken = memory()
    broken.setItem('luter.outbox', 'not json')
    expect(new Outbox(broken).entries()).toEqual([])
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    const box = new Outbox(blocked)
    expect(() => box.put(save('a'), true)).not.toThrow()
    expect(box.entries()).toEqual([])
  })

  describe('send', () => {
    it('removes the entry once the save goes through', async () => {
      const box = new Outbox(memory())
      const send = vi.fn().mockResolvedValue(undefined)
      await expect(box.send(save('a'), send)).resolves.toBe(true)
      expect(send).toHaveBeenCalledWith(save('a'))
      expect(box.entries()).toEqual([])
    })

    it('keeps the final record when the save fails', async () => {
      const box = new Outbox(memory())
      box.put(save('a', 1), false) // left by pagehide
      await expect(box.send(save('a', 4), vi.fn().mockRejectedValue(new NetworkError()))).resolves.toBe(false)
      expect(box.entries()).toEqual([{ save: save('a', 4), final: true, attempts: 0 }])
    })

    it('sends a session even while it is held', async () => {
      const box = new Outbox(memory())
      box.hold('a')
      const send = vi.fn().mockResolvedValue(undefined)
      await expect(box.send(save('a'), send)).resolves.toBe(true)
      expect(send).toHaveBeenCalledOnce()
    })
  })

  describe('flush', () => {
    it('sends every waiting session in order and removes the ones that went through', async () => {
      const box = new Outbox(memory())
      box.put(save('a'), true)
      box.put(save('b'), false)
      box.put(save('c'), true)
      const send = vi.fn(async (s: SessionSave) => {
        if (s.id === 'b') throw new HttpError('Bad request', 400)
      })
      await expect(box.flush(send)).resolves.toBe(true)
      expect(send.mock.calls.map(([s]) => s.id)).toEqual(['a', 'b', 'c'])
      expect(box.entries().map((e) => [e.save.id, e.attempts])).toEqual([['b', 1]])
    })

    it('says when nothing went through', async () => {
      const box = new Outbox(memory())
      await expect(box.flush(vi.fn())).resolves.toBe(false)
      box.put(save('a'), true)
      await expect(box.flush(vi.fn().mockRejectedValue(new NetworkError()))).resolves.toBe(false)
    })

    it('gives up on a session the server keeps rejecting', async () => {
      const box = new Outbox(memory())
      box.put(save('a'), true)
      const send = vi.fn().mockRejectedValue(new HttpError('Bad request', 400))
      for (let i = 0; i < MAX_SEND_ATTEMPTS + 2; i++) await box.flush(send)
      expect(send).toHaveBeenCalledTimes(MAX_SEND_ATTEMPTS)
      expect(box.entries()).toEqual([])
    })

    it.each([
      ['offline', new NetworkError()],
      ['signed out', new SignedOutError()],
      ['timed out', new HttpError('Request timeout', 408)],
      ['rate limited', new HttpError('Too many requests', 429)],
      ['a server error', new HttpError('The server had a problem (500). Try again.', 500)],
      ['an unexpected error', new Error('boom')],
    ])('never gives up on a session while %s', async (_, err) => {
      const box = new Outbox(memory())
      box.put(save('a'), true)
      const send = vi.fn().mockRejectedValue(err)
      for (let i = 0; i < MAX_SEND_ATTEMPTS * 2; i++) await box.flush(send)
      expect(box.entries()).toEqual([{ save: save('a'), final: true, attempts: 0 }])
    })

    it('leaves held sessions alone, so a partial record of the live conversation is never sent', async () => {
      const box = new Outbox(memory())
      box.hold('live')
      box.put(save('live', 1), false)
      box.put(save('old'), false)
      const send = vi.fn().mockResolvedValue(undefined)
      await box.flush(send)
      expect(send.mock.calls.map(([s]) => s.id)).toEqual(['old'])
      expect(box.entries().map((e) => e.save.id)).toEqual(['live'])

      box.put(save('live', 3), true)
      await box.send(save('live', 3), send)
      expect(send).toHaveBeenLastCalledWith(save('live', 3))
      expect(box.entries()).toEqual([])
    })

    it('sends held sessions again once released', async () => {
      const box = new Outbox(memory())
      box.hold('a')
      box.put(save('a'), true)
      box.release('a')
      const send = vi.fn().mockResolvedValue(undefined)
      await box.flush(send)
      expect(send).toHaveBeenCalledOnce()
    })

    it('sends the latest record of a session, even one that changed during the flush', async () => {
      const box = new Outbox(memory())
      box.put(save('a'), true)
      box.put(save('b', 1), false)
      const send = vi.fn(async (s: SessionSave) => {
        if (s.id === 'a') box.put(save('b', 5), true)
      })
      await box.flush(send)
      expect(send.mock.calls.map(([s]) => [s.id, s.turns.length])).toEqual([
        ['a', 1],
        ['b', 5],
      ])
    })

    it('runs one flush at a time', async () => {
      const box = new Outbox(memory())
      box.put(save('a'), true)
      let finish = () => {}
      const send = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
      const first = box.flush(send)
      const second = box.flush(send)
      finish()
      await Promise.all([first, second])
      expect(send).toHaveBeenCalledOnce()
    })
  })
})

describe('saving a conversation', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts the record the tutor builds to /api/sessions, and keeps it if the post fails', async () => {
    const record = newRecord({ id: '0b7e3f5a-3c1d-4e2f-9a8b-1c2d3e4f5a6b', mode: 'topic', topicId: 'food', now: new Date('2026-12-05T10:00:00Z') })
    record.targetWordIds = [41]
    addLookups(record, 'tap', [{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }], new Date('2026-12-05T10:01:00Z'))
    addLookups(record, 'explain', [{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }], new Date('2026-12-05T10:01:05Z'))
    const save = buildSave(
      record,
      [
        { id: 1, who: 'tutor', text: '你好！你饿吗？', done: true, knownShare: 0.8, translation: 'Hello! Are you hungry?' },
        { id: 2, who: 'you', text: '我很饿。' },
      ],
      new Date('2026-12-05T10:05:00Z'),
    )

    const box = new Outbox(memory())
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(new Response('{"saved":true}'))
    vi.stubGlobal('fetch', fetch)

    await expect(box.send(save, saveSession)).resolves.toBe(false)
    expect(box.entries()).toHaveLength(1)
    await box.flush(saveSession)
    expect(box.entries()).toEqual([])

    const [url, init] = fetch.mock.calls[1]
    expect(url).toBe('/api/sessions')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      id: '0b7e3f5a-3c1d-4e2f-9a8b-1c2d3e4f5a6b',
      mode: 'topic',
      topicId: 'food',
      targetWordIds: [41],
      startedAt: '2026-12-05T10:00:00.000Z',
      endedAt: '2026-12-05T10:05:00.000Z',
      turns: [
        { who: 'tutor', text: '你好！你饿吗？', knownShare: 0.8, translation: 'Hello! Are you hungry?' },
        { who: 'learner', text: '我很饿。' },
      ],
      lookups: [{ word: '筷子', kind: 'explain', at: '2026-12-05T10:01:05.000Z', pinyin: 'kuài zi', gloss: 'chopsticks' }],
    })
  })
})

describe('saving a quick review', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps reviews apart from sessions, posts them to /api/quick-review and retries until the server has them', async () => {
    const store = memory()
    const sessions = new Outbox(store)
    const reviews = new Outbox<QuickReviewSave>(store, 'luter.reviewOutbox')
    const review: QuickReviewSave = {
      id: '1c2d3e4f-5a6b-4e2f-9a8b-0b7e3f5a3c1d',
      startedAt: '2026-12-06T09:00:00.000Z',
      endedAt: '2026-12-06T09:02:00.000Z',
      results: [
        { kind: 'word', id: 3, direction: 'hear_meaning', outcome: 'got', due: true, shownAt: '2026-12-06T09:00:00.000Z', answeredAt: '2026-12-06T09:00:09.000Z' },
      ],
    }
    sessions.put(save('a'), true)
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(new Response('{"saved":true}'))
    vi.stubGlobal('fetch', fetch)

    await expect(reviews.send(review, saveQuickReview)).resolves.toBe(false)
    expect(reviews.entries()).toEqual([{ save: review, final: true, attempts: 0 }])
    expect(sessions.entries().map((e) => e.save.id)).toEqual(['a'])

    await expect(reviews.flush(saveQuickReview)).resolves.toBe(true)
    expect(reviews.entries()).toEqual([])
    expect(sessions.entries().map((e) => e.save.id)).toEqual(['a'])
    expect(fetch.mock.calls[1][0]).toBe('/api/quick-review')
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(review)
  })
})
