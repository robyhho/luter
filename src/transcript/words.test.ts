import { describe, expect, it } from 'vitest'
import { pieces } from './words'

describe('pieces', () => {
  it('splits Chinese into words with a reading per character', () => {
    expect(pieces('你吃饭了吗')).toEqual([
      { kind: 'word', text: '你', chars: [{ char: '你', pinyin: 'nǐ' }] },
      { kind: 'word', text: '吃饭', chars: [{ char: '吃', pinyin: 'chī' }, { char: '饭', pinyin: 'fàn' }] },
      { kind: 'word', text: '了', chars: [{ char: '了', pinyin: 'le' }] },
      { kind: 'word', text: '吗', chars: [{ char: '吗', pinyin: 'ma' }] },
    ])
  })

  it('reads polyphones from the surrounding sentence, not the word alone', () => {
    const readings = (text: string) =>
      pieces(text).flatMap((p) => (p.kind === 'word' ? p.chars.map((c) => c.pinyin) : []))
    expect(readings('我去银行了')).toEqual(['wǒ', 'qù', 'yín', 'háng', 'le'])
    expect(readings('我们行走吧')).toContain('xíng')
  })

  it('keeps punctuation, spaces and Latin text as plain text', () => {
    expect(pieces('好的，OK! 谢谢')).toEqual([
      { kind: 'word', text: '好的', chars: [{ char: '好', pinyin: 'hǎo' }, { char: '的', pinyin: 'de' }] },
      { kind: 'text', text: '，OK! ' },
      { kind: 'word', text: '谢谢', chars: [{ char: '谢', pinyin: 'xiè' }, { char: '谢', pinyin: 'xiè' }] },
    ])
  })

  it('returns English as a single text piece', () => {
    expect(pieces('How was your day?')).toEqual([{ kind: 'text', text: 'How was your day?' }])
  })

  it('handles empty text', () => {
    expect(pieces('')).toEqual([])
  })
})
