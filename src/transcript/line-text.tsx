import { Fragment, useEffect, useMemo } from 'react'
import { cn } from '@/lib/utils'
import { loadDictionary } from '@/dictionary/cedict'
import { pieces } from './words'

export interface LineTextProps {
  text: string
  /** Index of the tapped word in this line, if any. */
  selected?: number
  onSelect(index: number, word: string): void
}

// Buttons are always inline-block, which lets a line break between a word and
// the comma or full stop after it, so that punctuation is kept with its word.
const LEADING_PUNCTUATION = /^[\p{Pe}\p{Pf}\p{Po}]+/u

/** A transcript line with pinyin over the Chinese, each Chinese word a button. Loaded lazily: pinyin-pro is large. */
export default function LineText({ text, selected, onSelect }: LineTextProps) {
  const parts = useMemo(() => pieces(text), [text])
  const hasChinese = parts.some((p) => p.kind === 'word')

  // Fetch the dictionary in the background once there's Chinese to tap, so the first tap is quick.
  useEffect(() => {
    if (hasChinese) loadDictionary().catch((err) => console.warn('[luter] dictionary', err))
  }, [hasChinese])

  const glued = (i: number) => {
    const p = parts[i]
    return p?.kind === 'text' ? (p.text.match(LEADING_PUNCTUATION)?.[0] ?? '') : ''
  }
  return (
    <p className={cn(hasChinese && 'leading-[2.4]')}>
      {parts.map((p, i) =>
        p.kind === 'text' ? (
          <Fragment key={i}>{i > 0 ? p.text.slice(glued(i).length) : p.text}</Fragment>
        ) : (
          <span key={i} className="whitespace-nowrap">
            <button
              type="button"
              aria-label={p.text}
              aria-pressed={selected === i}
              onClick={() => onSelect(i, p.text)}
              className={cn(
                'cursor-pointer rounded-md px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected === i && 'bg-current/15',
              )}
            >
              <ruby>
                {p.chars.map((c, j) => (
                  <Fragment key={j}>
                    {c.char}
                    <rt className="text-[0.6em] opacity-70">{c.pinyin}</rt>
                  </Fragment>
                ))}
              </ruby>
            </button>
            {glued(i + 1)}
          </span>
        ),
      )}
    </p>
  )
}
