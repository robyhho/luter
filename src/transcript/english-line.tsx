import { Fragment, useMemo } from 'react'
import { cn } from '@/lib/utils'
import { englishPieces } from './english-words'
import type { LineTextProps } from './line-text'

// Same reason as in line-text: keeps a comma or full stop on the line of the word before it.
const LEADING_PUNCTUATION = /^[\p{Pe}\p{Pf}\p{Po}]+/u

/** An English transcript line with each word a button, for fluency mode. The dictionary loads on the first tap, not here. */
export default function EnglishLine({ text, selected, onSelect }: LineTextProps) {
  const parts = useMemo(() => englishPieces(text), [text])

  const glued = (i: number) => {
    const p = parts[i]
    return p?.kind === 'text' ? (p.text.match(LEADING_PUNCTUATION)?.[0] ?? '') : ''
  }
  return (
    <p>
      {parts.map((p, i) =>
        p.kind === 'text' ? (
          <Fragment key={i}>{i > 0 ? p.text.slice(glued(i).length) : p.text}</Fragment>
        ) : (
          <span key={i} className="whitespace-nowrap">
            <button
              type="button"
              aria-pressed={selected === i}
              onClick={() => onSelect(i, p.text)}
              className={cn(
                'cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected === i && 'bg-current/15',
              )}
            >
              {p.text}
            </button>
            {glued(i + 1)}
          </span>
        ),
      )}
    </p>
  )
}
