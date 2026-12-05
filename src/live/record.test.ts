import { describe, expect, it } from 'vitest'
import { MAX_SESSION_TURNS, MAX_TURN_TEXT, type SessionPlan } from '../../shared/api'
import { addLookups, buildSave, hasLearnerTurn, newRecord } from './record'
import type { Line } from './tutor'

const plan = {
  newWords: [
    { id: 7, text: '饿', pinyin: 'è', gloss: 'hungry' },
    { id: 9, text: '渴', pinyin: 'kě', gloss: 'thirsty' },
  ],
} as SessionPlan

const started = new Date('2026-12-05T10:00:00Z')
const ended = new Date('2026-12-05T10:08:00Z')

describe('newRecord', () => {
  it('takes the target words from the plan', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    expect(r).toEqual({
      id: 'abc',
      mode: 'topic',
      topicId: 'food',
      targetWordIds: [7, 9],
      startedAt: '2026-12-05T10:00:00.000Z',
      lookups: [],
    })
  })

  it('has no topic or targets in fluency mode', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: 'food', plan: null, now: started })
    expect(r.topicId).toBeNull()
    expect(r.targetWordIds).toEqual([])
  })
})

describe('addLookups', () => {
  it('records each looked-up word with its pinyin and gloss', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    addLookups(r, 'tap', [{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }, { word: '饿' }], started)
    expect(r.lookups).toEqual([
      { word: '筷子', kind: 'tap', at: '2026-12-05T10:00:00.000Z', pinyin: 'kuài zi', gloss: 'chopsticks' },
      { word: '饿', kind: 'tap', at: '2026-12-05T10:00:00.000Z' },
    ])
  })

  it('records a word once per session, so tapping it again is no second penalty', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    addLookups(r, 'tap', [{ word: '饿' }], started)
    addLookups(r, 'tap', [{ word: '饿' }], ended)
    expect(r.lookups).toEqual([{ word: '饿', kind: 'tap', at: '2026-12-05T10:00:00.000Z' }])
  })

  it('keeps one explain when a word was both tapped and explained, in either order', () => {
    const tapFirst = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    addLookups(tapFirst, 'tap', [{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }], started)
    addLookups(tapFirst, 'explain', [{ word: '筷子' }], ended)
    expect(tapFirst.lookups).toEqual([
      { word: '筷子', kind: 'explain', at: '2026-12-05T10:08:00.000Z', pinyin: 'kuài zi', gloss: 'chopsticks' },
    ])

    const explainFirst = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    addLookups(explainFirst, 'explain', [{ word: '筷子' }], started)
    addLookups(explainFirst, 'tap', [{ word: '筷子' }], ended)
    expect(explainFirst.lookups).toEqual([{ word: '筷子', kind: 'explain', at: '2026-12-05T10:00:00.000Z' }])
  })
})

describe('buildSave', () => {
  const lines: Line[] = [
    { id: 1, who: 'tutor', text: '你好！你想吃什么？', knownShare: 1, translation: 'Hello! What would you like to eat?' },
    { id: 2, who: 'you', text: '我要面条。' },
    { id: 3, who: 'tutor', text: '好的。', knownShare: 0.5, translation: null },
    { id: 4, who: 'tutor', text: '  ' },
  ]

  it('saves the turns in order with their known share and translation, skipping empty lines', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    const save = buildSave(r, lines, ended)
    expect(save).toEqual({
      id: 'abc',
      mode: 'topic',
      topicId: 'food',
      targetWordIds: [7, 9],
      startedAt: '2026-12-05T10:00:00.000Z',
      endedAt: '2026-12-05T10:08:00.000Z',
      turns: [
        { who: 'tutor', text: '你好！你想吃什么？', knownShare: 1, translation: 'Hello! What would you like to eat?' },
        { who: 'learner', text: '我要面条。' },
        { who: 'tutor', text: '好的。', knownShare: 0.5 },
      ],
      lookups: [],
    })
  })

  it('copies the lookups so a later tap cannot change a save already built', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    const save = buildSave(r, lines, ended)
    addLookups(r, 'tap', [{ word: '饿' }], ended)
    expect(save.lookups).toEqual([])
  })
})

describe('buildSave within the server caps', () => {
  it('keeps only the latest turns', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    const many: Line[] = Array.from({ length: MAX_SESSION_TURNS + 3 }, (_, i) => ({ id: i, who: 'you', text: `第${i}` }))
    const turns = buildSave(r, many, ended).turns
    expect(turns).toHaveLength(MAX_SESSION_TURNS)
    expect(turns[0].text).toBe('第3')
    expect(turns.at(-1)?.text).toBe(`第${MAX_SESSION_TURNS + 2}`)
  })

  it('cuts over-long text and translations', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    const long = '好'.repeat(MAX_TURN_TEXT + 10)
    const [turn] = buildSave(r, [{ id: 1, who: 'tutor', text: long, translation: 'x'.repeat(MAX_TURN_TEXT + 1) }], ended).turns
    expect(turn.text).toHaveLength(MAX_TURN_TEXT)
    expect(turn.translation).toHaveLength(MAX_TURN_TEXT)
  })
})

describe('hasLearnerTurn', () => {
  it('is true only once the learner has said something', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', plan, now: started })
    expect(hasLearnerTurn(buildSave(r, [{ id: 1, who: 'tutor', text: '你好' }], ended))).toBe(false)
    expect(hasLearnerTurn(buildSave(r, [{ id: 1, who: 'you', text: '你好' }], ended))).toBe(true)
  })
})
