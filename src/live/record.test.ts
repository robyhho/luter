import { describe, expect, it } from 'vitest'
import {
  MAX_LOOKUP_GLOSS,
  MAX_LOOKUP_PINYIN,
  MAX_LOOKUP_WORD,
  MAX_SESSION_LOOKUPS,
  MAX_SESSION_TURNS,
  MAX_TURN_TEXT,
} from '../../shared/api'
import { addLookups, buildSave, hasLearnerTurn, newRecord } from './record'
import type { Line } from './tutor'

const started = new Date('2026-12-05T10:00:00Z')
const ended = new Date('2026-12-05T10:08:00Z')

describe('newRecord', () => {
  it('starts a topic session with no target words until the plan arrives', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    expect(r).toEqual({
      id: 'abc',
      mode: 'topic',
      topicId: 'food',
      targetWordIds: [],
      startedAt: '2026-12-05T10:00:00.000Z',
      lookups: [],
    })
  })

  it('has no topic in topic mode when none was picked, rather than an empty one', () => {
    expect(newRecord({ id: 'abc', mode: 'topic', topicId: '', now: started }).topicId).toBeNull()
  })

  it('has no topic or targets in fluency mode', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: 'food', now: started })
    expect(r.topicId).toBeNull()
    expect(r.targetWordIds).toEqual([])
  })
})

describe('addLookups', () => {
  it('records each looked-up word with its pinyin and gloss', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    addLookups(r, 'tap', [{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }, { word: '饿' }], started)
    expect(r.lookups).toEqual([
      { word: '筷子', kind: 'tap', at: '2026-12-05T10:00:00.000Z', pinyin: 'kuài zi', gloss: 'chopsticks' },
      { word: '饿', kind: 'tap', at: '2026-12-05T10:00:00.000Z' },
    ])
  })

  it('records an English lemma with its Chinese gloss, which has no pinyin', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: '', now: started })
    addLookups(r, 'tap', [{ word: 'run', gloss: 'vi. 跑' }], started)
    expect(r.lookups).toEqual([{ word: 'run', kind: 'tap', at: '2026-12-05T10:00:00.000Z', gloss: 'vi. 跑' }])
  })

  it('records a word once per session, so tapping it again is no second penalty', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    addLookups(r, 'tap', [{ word: '饿' }], started)
    addLookups(r, 'tap', [{ word: '饿' }], ended)
    expect(r.lookups).toEqual([{ word: '饿', kind: 'tap', at: '2026-12-05T10:00:00.000Z' }])
  })

  it('keeps one explain when a word was both tapped and explained, in either order', () => {
    const tapFirst = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    addLookups(tapFirst, 'tap', [{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }], started)
    addLookups(tapFirst, 'explain', [{ word: '筷子' }], ended)
    expect(tapFirst.lookups).toEqual([
      { word: '筷子', kind: 'explain', at: '2026-12-05T10:08:00.000Z', pinyin: 'kuài zi', gloss: 'chopsticks' },
    ])

    const explainFirst = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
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
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    r.targetWordIds = [7, 9]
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
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    r.targetWordIds = [7, 9]
    const save = buildSave(r, lines, ended)
    addLookups(r, 'tap', [{ word: '饿' }], ended)
    expect(save.lookups).toEqual([])
  })
})

describe('buildSave within the server caps', () => {
  it('keeps only the latest turns', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    const many: Line[] = Array.from({ length: MAX_SESSION_TURNS + 3 }, (_, i) => ({ id: i, who: 'you', text: `第${i}` }))
    const turns = buildSave(r, many, ended).turns
    expect(turns).toHaveLength(MAX_SESSION_TURNS)
    expect(turns[0].text).toBe('第3')
    expect(turns.at(-1)?.text).toBe(`第${MAX_SESSION_TURNS + 2}`)
  })

  it('cuts over-long text and translations', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    const long = '好'.repeat(MAX_TURN_TEXT + 10)
    const [turn] = buildSave(r, [{ id: 1, who: 'tutor', text: long, translation: 'x'.repeat(MAX_TURN_TEXT + 1) }], ended).turns
    expect(turn.text).toHaveLength(MAX_TURN_TEXT)
    expect(turn.translation).toHaveLength(MAX_TURN_TEXT)
  })

  it('keeps only the latest lookups', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    addLookups(r, 'tap', Array.from({ length: MAX_SESSION_LOOKUPS + 2 }, (_, i) => ({ word: `词${i}` })), started)
    const lookups = buildSave(r, [], ended).lookups
    expect(lookups).toHaveLength(MAX_SESSION_LOOKUPS)
    expect(lookups[0].word).toBe('词2')
  })

  it('leaves out over-long words, and dictionary text that would not fit', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    addLookups(
      r,
      'tap',
      [
        { word: 'a'.repeat(MAX_LOOKUP_WORD + 1) },
        { word: '长', pinyin: 'cháng '.repeat(MAX_LOOKUP_PINYIN), gloss: 'long' },
        { word: '短', pinyin: 'duǎn', gloss: 'x'.repeat(MAX_LOOKUP_GLOSS + 1) },
      ],
      started,
    )
    expect(buildSave(r, [], ended).lookups).toEqual([
      { word: '长', kind: 'tap', at: '2026-12-05T10:00:00.000Z' },
      { word: '短', kind: 'tap', at: '2026-12-05T10:00:00.000Z', pinyin: 'duǎn', gloss: 'x'.repeat(MAX_LOOKUP_GLOSS) },
    ])
  })
})

describe('buildSave with feedback cards', () => {
  const card = { said: 'I have went', better: 'I went', reason: '过去时' }
  const lines: Line[] = [
    { id: 1, who: 'tutor', text: 'How was your weekend?' },
    { id: 2, who: 'you', text: '  ' },
    { id: 3, who: 'you', text: 'I have went to the cinema.', feedback: card, verdict: 'agree' },
    { id: 4, who: 'tutor', text: 'Nice!' },
    { id: 5, who: 'you', text: 'It was a great film to be honest.', feedback: null },
  ]

  it('saves each card with the position of its learner turn and the verdict', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: '', now: started })
    expect(buildSave(r, lines, ended).cards).toEqual([{ ...card, turn: 1, verdict: 'agree' }])
  })

  it('leaves out cards on turns trimmed off a long session', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: '', now: started })
    const long: Line[] = [...lines, ...Array.from({ length: MAX_SESSION_TURNS }, (_, i) => ({ id: 100 + i, who: 'tutor' as const, text: 'Mm.' }))]
    expect(buildSave(r, long, ended).cards).toBeUndefined()
  })

  it('has no cards field when there are none, as in topic mode', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: '', now: started })
    expect(buildSave(r, lines.slice(0, 2), ended)).not.toHaveProperty('cards')
  })
})

describe('buildSave for English lookups', () => {
  it('keeps a gloss without pinyin, cut to fit', () => {
    const r = newRecord({ id: 'abc', mode: 'fluency', topicId: '', now: started })
    addLookups(r, 'tap', [{ word: 'run', gloss: '跑'.repeat(MAX_LOOKUP_GLOSS + 1) }], started)
    expect(buildSave(r, [], ended).lookups).toEqual([
      { word: 'run', kind: 'tap', at: '2026-12-05T10:00:00.000Z', gloss: '跑'.repeat(MAX_LOOKUP_GLOSS) },
    ])
  })
})

describe('hasLearnerTurn', () => {
  it('is true only once the learner has said something', () => {
    const r = newRecord({ id: 'abc', mode: 'topic', topicId: 'food', now: started })
    expect(hasLearnerTurn(buildSave(r, [{ id: 1, who: 'tutor', text: '你好' }], ended))).toBe(false)
    expect(hasLearnerTurn(buildSave(r, [{ id: 1, who: 'you', text: '你好' }], ended))).toBe(true)
  })
})
