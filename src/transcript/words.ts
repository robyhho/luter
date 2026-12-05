import { pinyin } from 'pinyin-pro'

export type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'word'; text: string; chars: { char: string; pinyin: string }[] }

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
const HAN_CHAR = /^\p{Script=Han}$/u
const HAN_RUN = /\p{Script=Han}+/gu

/** Splits a transcript line into Chinese words, each with its pinyin, and the plain text between them. */
export function pieces(text: string): Piece[] {
  const readings = readingsByOffset(text)
  const out: Piece[] = []
  for (const { segment, index, isWordLike } of segmenter.segment(text)) {
    const chars = Array.from(segment)
    if (isWordLike && chars.every((c) => HAN_CHAR.test(c))) {
      let offset = index
      out.push({
        kind: 'word',
        text: segment,
        chars: chars.map((char) => {
          const reading = readings.get(offset) ?? ''
          offset += char.length
          return { char, pinyin: reading }
        }),
      })
    } else {
      const last = out[out.length - 1]
      if (last?.kind === 'text') last.text += segment
      else out.push({ kind: 'text', text: segment })
    }
  }
  return out
}

// Pinyin is read per run of Chinese characters rather than per word, so
// polyphones like 了 and 行 get their reading from the rest of the clause.
function readingsByOffset(text: string): Map<number, string> {
  const readings = new Map<number, string>()
  for (const run of text.matchAll(HAN_RUN)) {
    const chars = Array.from(run[0])
    const syllables = pinyin(run[0], { type: 'array' })
    if (syllables.length !== chars.length) continue
    let offset = run.index
    chars.forEach((char, i) => {
      readings.set(offset, syllables[i])
      offset += char.length
    })
  }
  return readings
}
