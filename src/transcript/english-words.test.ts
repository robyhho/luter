import { describe, expect, it } from 'vitest'
import { englishPieces } from './english-words'

describe('englishPieces', () => {
  it('makes each word tappable and keeps the text between them', () => {
    expect(englishPieces("Well, I'd reckon so.")).toEqual([
      { kind: 'word', text: 'Well' },
      { kind: 'text', text: ', ' },
      { kind: 'word', text: "I'd" },
      { kind: 'text', text: ' ' },
      { kind: 'word', text: 'reckon' },
      { kind: 'text', text: ' ' },
      { kind: 'word', text: 'so' },
      { kind: 'text', text: '.' },
    ])
  })

  it('keeps hyphens and curly apostrophes inside a word', () => {
    expect(englishPieces('a well-known client’s').filter((p) => p.kind === 'word').map((p) => p.text)).toEqual([
      'a',
      'well-known',
      'client’s',
    ])
  })

  it('leaves numbers and Chinese as plain text', () => {
    expect(englishPieces('20 你好')).toEqual([{ kind: 'text', text: '20 你好' }])
  })
})
