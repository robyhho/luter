import { describe, expect, it } from 'vitest'
import type { SavedCard } from './api'
import { trackedItems } from './english'

const card: SavedCard = { turn: 1, said: 'discussed about', better: 'discussed', reason: '直接接宾语' }

describe('trackedItems', () => {
  it('tracks looked-up English words by lemma, with their Chinese meaning', () => {
    expect(trackedItems([{ word: 'Run', gloss: 'vi. 跑' }], [])).toEqual([{ kind: 'word', text: 'run', meaning: 'vi. 跑' }])
  })

  it('skips lookups that are not English words', () => {
    expect(trackedItems([{ word: '饺子', gloss: 'dumplings' }, { word: 'x1', gloss: '?' }], [])).toEqual([])
  })

  it("skips words the dictionary doesn't know, such as names and transcription slips", () => {
    expect(trackedItems([{ word: 'brightwave' }, { word: 'sam', gloss: null }], [])).toEqual([])
  })

  it('tracks corrected phrases with what was said, and idioms on their own', () => {
    const idiom = { ...card, better: 'went over it with a fine-tooth comb', idiom: { text: 'with a fine-tooth comb', meaning: '仔细地' } }
    expect(trackedItems([], [card, idiom])).toEqual([
      { kind: 'phrase', text: 'discussed', said: 'discussed about', meaning: '直接接宾语' },
      { kind: 'phrase', text: 'went over it with a fine-tooth comb', said: 'discussed about', meaning: '直接接宾语' },
      { kind: 'idiom', text: 'with a fine-tooth comb', meaning: '仔细地' },
    ])
  })

  it("leaves out cards the learner disagreed with, so they don't come back", () => {
    expect(trackedItems([], [{ ...card, verdict: 'disagree' }])).toEqual([])
    expect(trackedItems([], [{ ...card, verdict: 'agree' }])).toHaveLength(1)
  })

  it('counts each item once per session', () => {
    const lookups = [{ word: 'run' }, { word: 'Run', gloss: '跑' }]
    expect(trackedItems(lookups, [card, { ...card, turn: 3 }])).toHaveLength(2)
  })
})
