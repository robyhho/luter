import { describe, expect, it } from 'vitest'
import type { SessionPlan } from '../../shared/api'
import { DriftWatch, driftVocabulary, summariseDrift } from './drift'

const vocab = new Set(['我', '你', '吃', '什么', '米饭', '茶', '要', '喝', '好', '吗'])
const known = '你要吃什么米饭' // 你 要 吃 什么 米饭: all known
const mostly = '你要吃什么米饭茶好吗我渴' // 10 known, 渴 unknown: 10/11 ≈ 0.91
// Topic words split as whole words even when unknown, so 饺子 counts once.
const lowish = '你要吃什么米饭茶饺子面条' // 6 known, 饺子 面条 unknown: 0.75
const veryLow = '你要饺子包子面条' // 2 known, 3 unknown: 0.4

function watch() {
  return new DriftWatch(vocab)
}

describe('DriftWatch', () => {
  it('measures each tutor turn', () => {
    expect(watch().check(known).share).toBe(1)
    expect(watch().check(lowish).share).toBe(0.75)
  })

  it('nudges once on a very low turn', () => {
    expect(watch().check(veryLow).nudge).toBe(true)
  })

  it('nudges after two low turns in a row, not one', () => {
    const w = watch()
    expect(w.check(lowish).nudge).toBe(false)
    expect(w.check(lowish).nudge).toBe(true)
  })

  it('needs the low turns to be consecutive', () => {
    const w = watch()
    expect(w.check(lowish).nudge).toBe(false)
    expect(w.check(known).nudge).toBe(false)
    expect(w.check(lowish).nudge).toBe(false)
  })

  it('leaves turns that are fine alone', () => {
    const w = watch()
    for (let i = 0; i < 5; i++) expect(w.check(mostly).nudge).toBe(false)
  })

  it('ignores turns with too few Chinese words to judge, like an English explanation', () => {
    const w = watch()
    const r = w.check('It means dumplings, like 饺子.')
    expect(r.share).toBe(0)
    expect(r.nudge).toBe(false)
    expect(w.check(lowish).nudge).toBe(false) // the short turn didn't count towards the streak
  })

  it('has no share for a turn with no Chinese', () => {
    expect(watch().check('Hello!').share).toBeNull()
  })

  it('nudges at most once every three tutor turns', () => {
    const w = watch()
    expect(w.check(veryLow).nudge).toBe(true)
    expect(w.check(veryLow).nudge).toBe(false)
    expect(w.check(veryLow).nudge).toBe(false)
    expect(w.check(veryLow).nudge).toBe(true)
  })

  it('measures a turn again when more of its text arrives, as the same turn', () => {
    const w = watch()
    expect(w.check(lowish, 1).nudge).toBe(false)
    expect(w.check(lowish + '米饭', 1).nudge).toBe(false) // not a second low turn in a row
    expect(w.check(known, 2).nudge).toBe(false)
  })

  it('nudges when the rest of a turn makes it too hard', () => {
    const w = watch()
    expect(w.check(known, 1).nudge).toBe(false)
    expect(w.check(veryLow, 1).nudge).toBe(true)
  })

  it('never nudges twice for one turn', () => {
    const w = watch()
    expect(w.check(veryLow, 1).nudge).toBe(true)
    expect(w.check(veryLow + '饺子', 1).nudge).toBe(false)
    expect(w.check(known, 1).nudge).toBe(false)
    expect(w.check(veryLow, 2).nudge).toBe(false) // still inside the gap after the nudge
  })

  it('counts words the learner looked up as known from then on', () => {
    const w = watch()
    w.learn('饺子')
    w.learn('面条')
    expect(w.check(lowish).share).toBe(1)
  })
})

describe('driftVocabulary', () => {
  it('takes the learning and known words, plus the review and new words', () => {
    const plan: SessionPlan = {
      topic: { id: 'food', label: 'Ordering food' },
      knownTopicIds: ['food'],
      vocabulary: [
        { text: '米饭', state: 'known' },
        { text: '茶', state: 'learning' },
        { text: '榴莲', state: 'introduced' },
        { text: '筷子', state: 'introduced' },
      ],
      leanOn: [{ id: 1, text: '米饭', pinyin: 'mǐ fàn', gloss: 'rice' }],
      review: [{ id: 2, text: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }],
      newWords: [{ id: 3, text: '饿', pinyin: 'è', gloss: 'hungry' }],
    }
    expect([...driftVocabulary(plan, 'food')].sort()).toEqual(['米饭', '茶', '筷子', '饿'].sort())
  })

  it('without a plan, uses basics and the topic core words', () => {
    const v = driftVocabulary(null, 'food')
    expect(v.has('米饭')).toBe(true)
    expect(v.has('我')).toBe(true)
    expect(v.has('筷子')).toBe(false) // a stretch word
  })
})

describe('summariseDrift', () => {
  it('averages the measured turns and counts nudges', () => {
    expect(summariseDrift([1, null, 0.8], 2)).toEqual({ average: 0.9, nudges: 2 })
    expect(summariseDrift([null], 0)).toEqual({ average: null, nudges: 0 })
  })
})
