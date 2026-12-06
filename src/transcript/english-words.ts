export type EnglishPiece = { kind: 'text' | 'word'; text: string }

const WORD = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g

/** Splits an English transcript line into words to tap and the plain text between them. */
export function englishPieces(text: string): EnglishPiece[] {
  const out: EnglishPiece[] = []
  let last = 0
  for (const m of text.matchAll(WORD)) {
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) })
    out.push({ kind: 'word', text: m[0] })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  return out
}
