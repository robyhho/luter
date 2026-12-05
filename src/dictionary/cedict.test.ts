import { describe, expect, it } from 'vitest'
import { lookedUp, lookupWord, parse, readable, tidyMeaning, type Entry } from './cedict'

const sample = [
  '# CC-CEDICT, licensed CC BY-SA 4.0',
  '了\tle5\t(completed action marker)/(modal particle)',
  '了\tliao3\tto finish',
  '你好\tni3 hao3\thello; hi',
  '吃\tchi1\tto eat',
  '饭\tfan4\tcooked rice/meal',
  '',
].join('\n')

describe('parse', () => {
  it('groups readings of the same word and skips the header', () => {
    const words = parse(sample)
    expect(words.size).toBe(4)
    expect(words.get('了')).toEqual([
      { pinyin: 'le5', meanings: ['(completed action marker)', '(modal particle)'] },
      { pinyin: 'liao3', meanings: ['to finish'] },
    ])
  })
})

describe('lookupWord', () => {
  const words = parse(sample)
  const get = async (w: string): Promise<Entry[]> => words.get(w) ?? []

  it('finds a whole word', async () => {
    expect(await lookupWord('你好', get)).toEqual([{ text: '你好', entries: words.get('你好') }])
  })

  it('falls back to each character when the segmenter made a word the dictionary lacks', async () => {
    expect(await lookupWord('吃饭', get)).toEqual([
      { text: '吃', entries: words.get('吃') },
      { text: '饭', entries: words.get('饭') },
    ])
  })

  it('returns nothing found for an unknown single character', async () => {
    expect(await lookupWord('龘', get)).toEqual([{ text: '龘', entries: [] }])
  })
})

describe('tidyMeaning', () => {
  it('shows cross-references in simplified characters with tone marks', () => {
    expect(tidyMeaning('CL:家[jia1],個|个[ge4]')).toBe('measure word: 家 (jiā), 个 (gè)')
    expect(tidyMeaning('variant of 瞭|了[liao3]')).toBe('variant of 了 (liǎo)')
  })

  it('leaves plain meanings alone', () => {
    expect(tidyMeaning('cooked rice')).toBe('cooked rice')
  })
})

describe('readable', () => {
  it('turns tone numbers into marks and drops the neutral tone', () => {
    expect(readable('ni3 hao3')).toBe('nǐ hǎo')
    expect(readable('xian1 sheng5')).toBe('xiān sheng')
    expect(readable('nü3 er2')).toBe('nǚ ér')
  })
})

describe('lookedUp', () => {
  it('gives each word its first reading, with tone marks and a short gloss', () => {
    const result = lookedUp([
      {
        text: '筷子',
        entries: [{ pinyin: 'kuai4 zi5', meanings: ['chopsticks', 'CL:對|对[dui4],根[gen1],把[ba3],雙|双[shuang1]'] }],
      },
    ])
    expect(result).toEqual([{ word: '筷子', pinyin: 'kuài zi', gloss: 'chopsticks' }])
  })

  it('keeps at most three meanings', () => {
    const [w] = lookedUp([{ text: '打', entries: [{ pinyin: 'da3', meanings: ['to hit', 'to play', 'to make', 'to fetch'] }] }])
    expect(w.gloss).toBe('to hit; to play; to make')
  })

  it('keeps a word the dictionary does not have, without pinyin or gloss', () => {
    expect(lookedUp([{ text: '吖', entries: [] }])).toEqual([{ word: '吖' }])
  })
})
