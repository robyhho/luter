import { describe, expect, it } from 'vitest'
import { englishKey, lookedUpEnglish, lookupEnglish, parse } from './ecdict'

const file = `# ECDICT, MIT
see\tsi:\tvt. 看见；查看|vi. 看\tseen,saw,seeing,sees
run\trʌn\tn. 跑；赛跑|vi. 跑；奔跑\tran,running,runs
running\t'rʌniŋ\ta. 流动的；连续的\trunnings
saw\tsɒ:\tn. 锯子\tsawing,saws
ballpark\t'bɔl.pɑ:k\tn. 可变通范围\t
`

const words = parse(file)
const get = async (w: string) => words.get(w) ?? []

describe('parse', () => {
  it('reads each headword with its phonetic and meanings', () => {
    expect(words.get('ballpark')).toEqual([{ word: 'ballpark', phonetic: "'bɔl.pɑ:k", meanings: ['n. 可变通范围'] }])
  })

  it('files every word form under its lemma, so "ran" and "running" find "run"', () => {
    expect(words.get('ran')?.map((e) => e.word)).toEqual(['run'])
    expect(words.get('runs')?.map((e) => e.word)).toEqual(['run'])
  })

  it('keeps a form that is a word in its own right, more common reading first', () => {
    expect(words.get('running')?.map((e) => e.word)).toEqual(['run', 'running'])
    expect(words.get('saw')?.map((e) => e.word)).toEqual(['see', 'saw'])
  })

  it('skips the header comment', () => {
    expect([...words.keys()].some((k) => k.startsWith('#'))).toBe(false)
  })
})

describe('englishKey', () => {
  it('lower-cases and drops punctuation and curly apostrophes', () => {
    expect(englishKey('Running,')).toBe('running')
    expect(englishKey('don’t')).toBe("don't")
  })
})

describe('lookupEnglish', () => {
  it('finds a capitalised word at the start of a sentence', async () => {
    expect((await lookupEnglish('Ran', get)).entries.map((e) => e.word)).toEqual(['run'])
  })

  it("drops a possessive 's the dictionary doesn't have", async () => {
    expect((await lookupEnglish('ballpark’s', get)).entries.map((e) => e.word)).toEqual(['ballpark'])
  })

  it('returns no entries for an unknown word', async () => {
    expect(await lookupEnglish('Zorblax', get)).toEqual({ text: 'zorblax', entries: [] })
  })
})

describe('lookedUpEnglish', () => {
  it('records the lemma with its first meanings as the gloss', async () => {
    expect(lookedUpEnglish(await lookupEnglish('running', get))).toEqual([{ word: 'run', gloss: 'n. 跑；赛跑; vi. 跑；奔跑' }])
  })

  it('records the word alone when the dictionary has nothing', async () => {
    expect(lookedUpEnglish(await lookupEnglish('Zorblax', get))).toEqual([{ word: 'zorblax' }])
  })
})
