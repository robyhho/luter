import { Fragment, useMemo } from 'react'
import { cn } from '@/lib/utils'
import { pieces } from './words'

export interface LineTextProps {
  text: string
  /** Index of the tapped word in this line, if any. */
  selected?: number
  onSelect(index: number): void
}

// Buttons are always inline-block, which lets a line break between a word and
// the comma or full stop after it, so that punctuation is kept with its word.
const LEADING_PUNCTUATION = /^[\p{Pe}\p{Pf}\p{Po}]+/u

/** A transcript line with pinyin over the Chinese, each Chinese word a button. Loaded lazily: pinyin-pro is large. */
export default function LineText({ text, selected, onSelect }: LineTextProps) {
  const parts = useMemo(() => pieces(text), [text])
  const glued = (i: number) => {
    const p = parts[i]
    return p?.kind === 'text' ? (p.text.match(LEADING_PUNCTUATION)?.[0] ?? '') : ''
  }
  return (
    <p className={cn(parts.some((p) => p.kind === 'word') && 'leading-[2.4]')}>
      {parts.map((p, i) =>
        p.kind === 'text' ? (
          <Fragment key={i}>{i > 0 ? p.text.slice(glued(i).length) : p.text}</Fragment>
        ) : (
          <span key={i} className="whitespace-nowrap">
            <button
              type="button"
              aria-label={p.text}
              aria-pressed={selected === i}
              onClick={() => onSelect(i)}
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
