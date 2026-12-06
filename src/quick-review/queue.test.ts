import { describe, expect, it } from 'vitest'
import type { EnglishReviewItem, QuickReview, QuickReviewSave, WordReviewItem } from '../../shared/api'
import { answer, fillWords, isFinished, progressText, reveal, runSave, startRun, summary, withoutPending } from './queue'

function word(id: number, direction: WordReviewItem['direction'], extra: Partial<WordReviewItem> = {}): WordReviewItem {
  return { kind: 'word', id, direction, text: '茶', pinyin: 'chá', gloss: 'tea', state: 'learning', due: true, ...extra }
}

const phrase: EnglishReviewItem = {
  kind: 'english',
  id: 7,
  itemKind: 'phrase',
  direction: 'said_better',
  text: 'I look forward to meeting you',
  said: 'I look forward to meet you',
  meaning: '“look forward to” 后面接动名词',
  due: false,
}

const t0 = new Date('2026-12-06T09:00:00.000Z')
const at = (s: number) => new Date(t0.getTime() + s * 1000)

describe('a review run', () => {
  const cards = [word(1, 'hear_meaning'), word(1, 'meaning_say'), phrase]

  it('shows each card hidden first, then its answer, then moves on with the outcome', () => {
    let run = startRun(cards, 'r1', t0)
    expect(run).toMatchObject({ index: 0, revealed: false, results: [] })
    expect(progressText(run)).toBe('1 of 3')
    run = reveal(run)
    expect(run.revealed).toBe(true)
    run = answer(run, 'got', at(8))
    expect(run).toMatchObject({ index: 1, revealed: false })
    expect(progressText(run)).toBe('2 of 3')
    expect(run.results).toEqual([
      { kind: 'word', id: 1, direction: 'hear_meaning', outcome: 'got', due: true, shownAt: t0.toISOString(), answeredAt: at(8).toISOString() },
    ])
    run = answer(reveal(run), 'not_yet', at(20))
    run = answer(reveal(run), 'got', at(30))
    expect(isFinished(run)).toBe(true)
    expect(run.results.map((r) => [r.kind, r.id, r.direction, r.outcome, r.due, r.shownAt])).toEqual([
      ['word', 1, 'hear_meaning', 'got', true, t0.toISOString()],
      ['word', 1, 'meaning_say', 'not_yet', true, at(8).toISOString()],
      ['english', 7, 'said_better', 'got', false, at(20).toISOString()],
    ])
    expect(summary(run)).toEqual({ got: 2, answered: 3, title: '2 of 3 got it', detail: 'The ones marked Not yet come back sooner.' })
  })

  it('ignores an answer before the card is revealed or after the last card', () => {
    const run = startRun(cards.slice(0, 1), 'r1', t0)
    expect(answer(run, 'got', at(1))).toBe(run)
    const done = answer(reveal(run), 'got', at(2))
    expect(answer(reveal(done), 'got', at(3))).toBe(done)
  })

  it('saves what was answered, and nothing when nothing was', () => {
    const run = startRun(cards, 'r1', t0)
    expect(runSave(run, at(5))).toBeNull()
    const once = answer(reveal(run), 'got', at(6))
    expect(runSave(once, at(9))).toEqual({
      id: 'r1',
      startedAt: t0.toISOString(),
      endedAt: at(9).toISOString(),
      results: once.results,
    } satisfies QuickReviewSave)
  })

  it('sums up a clean sweep without the Not yet line', () => {
    let run = startRun(cards.slice(0, 2), 'r1', t0)
    run = answer(reveal(run), 'got', at(1))
    run = answer(reveal(run), 'got', at(2))
    expect(summary(run)).toEqual({ got: 2, answered: 2, title: 'All 2 got it', detail: '' })
  })
})

describe('withoutPending', () => {
  const review: QuickReview = {
    items: [word(1, 'hear_meaning'), word(2, 'hear_meaning', { due: false }), word(1, 'meaning_say'), word(2, 'meaning_say', { due: false }), phrase],
    dueCount: 3,
  }
  const pending = (results: Pick<QuickReviewSave['results'][number], 'kind' | 'id' | 'due'>[]): QuickReviewSave => ({
    id: 'p',
    startedAt: t0.toISOString(),
    endedAt: t0.toISOString(),
    results: results.map((r) => ({ ...r, direction: 'hear_meaning', outcome: 'got', shownAt: t0.toISOString(), answeredAt: t0.toISOString() })),
  })

  it('leaves the review alone with nothing waiting to send', () => {
    expect(withoutPending(review, [])).toBe(review)
  })

  it('drops both cards of a word answered in an unsent review, and counts it out of the due ones', () => {
    expect(withoutPending(review, [pending([{ kind: 'word', id: 1, due: true }])])).toEqual({
      items: [word(2, 'hear_meaning', { due: false }), word(2, 'meaning_say', { due: false }), phrase],
      dueCount: 2,
    })
  })

  it('keeps a word and an English item that share an id apart, and never counts below zero', () => {
    const left = withoutPending({ items: review.items, dueCount: 0 }, [pending([{ kind: 'english', id: 2, due: true }])])
    expect(left.items).toEqual(review.items)
    expect(left.dueCount).toBe(0)
  })

  it('counts a word answered in two unsent reviews once', () => {
    const one = pending([{ kind: 'word', id: 1, due: true }])
    expect(withoutPending(review, [one, { ...one, id: 'q' }]).dueCount).toBe(2)
  })
})

describe('fillWords', () => {
  const lookupAdded = word(5, 'hear_meaning', { text: '火锅', pinyin: null, gloss: null })
  const meanings: Record<string, string> = { 火锅: 'hotpot' }
  const deps = {
    pinyin: (text: string) => (text === '火锅' ? 'huǒ guō' : 'x'),
    meaning: async (text: string) => meanings[text] ?? null,
  }

  it('fills a lookup-added word from the device, leaving seeded words as they are', async () => {
    const seeded = word(1, 'hear_meaning')
    expect(await fillWords([seeded, lookupAdded, phrase], deps)).toEqual([
      seeded,
      { ...lookupAdded, pinyin: 'huǒ guō', gloss: 'hotpot' },
      phrase,
    ])
  })

  it('skips a card the dictionary has no entry for, or when the dictionary will not open', async () => {
    const unknown = word(6, 'meaning_say', { text: '某某', pinyin: null, gloss: null })
    expect(await fillWords([unknown], deps)).toEqual([])
    const broken = { ...deps, meaning: async () => Promise.reject(new Error('offline')) }
    expect(await fillWords([lookupAdded, phrase], broken)).toEqual([phrase])
  })

  it('needs no dictionary when every word is seeded', async () => {
    const never = {
      pinyin: () => {
        throw new Error('not needed')
      },
      meaning: () => Promise.reject(new Error('not needed')),
    }
    expect(await fillWords([word(1, 'hear_meaning'), phrase], never)).toEqual([word(1, 'hear_meaning'), phrase])
  })
})
