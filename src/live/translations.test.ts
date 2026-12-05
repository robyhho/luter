import { describe, expect, it, vi } from 'vitest'
import { TranslationQueue } from './translations'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('TranslationQueue', () => {
  it('translates one line at a time, in order', async () => {
    const first = deferred<string>()
    const translate = vi.fn((text: string) => (text === 'a' ? first.promise : Promise.resolve(text.toUpperCase())))
    const results: [number, string | null][] = []
    const queue = new TranslationQueue(translate, (id, t) => results.push([id, t]))
    queue.add(1, 'a')
    queue.add(2, 'b')
    await Promise.resolve()
    expect(translate).toHaveBeenCalledTimes(1)
    first.resolve('A')
    await queue.idle()
    expect(translate).toHaveBeenCalledTimes(2)
    expect(results).toEqual([
      [1, 'A'],
      [2, 'B'],
    ])
  })

  it('reports a failed line as null and carries on', async () => {
    const translate = vi.fn((text: string) => (text === 'a' ? Promise.reject(new Error('down')) : Promise.resolve('B')))
    const results: [number, string | null][] = []
    const queue = new TranslationQueue(translate, (id, t) => results.push([id, t]))
    queue.add(1, 'a')
    queue.add(2, 'b')
    await queue.idle()
    expect(results).toEqual([
      [1, null],
      [2, 'B'],
    ])
  })

  it('is idle straight away with nothing queued', async () => {
    await expect(new TranslationQueue(vi.fn(), vi.fn()).idle()).resolves.toBeUndefined()
  })
})
