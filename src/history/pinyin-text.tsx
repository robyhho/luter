import { Fragment, useMemo } from 'react'
import { cn } from '@/lib/utils'
import { pieces } from '@/transcript/words'

/** A past Mandarin line with pinyin over the characters, read only. Loaded lazily: pinyin-pro is large. */
export default function PinyinText({ text }: { text: string }) {
  const parts = useMemo(() => pieces(text), [text])
  return (
    <p className={cn(parts.some((p) => p.kind === 'word') && 'leading-[2.4]')}>
      {parts.map((p, i) =>
        p.kind === 'text' ? (
          <Fragment key={i}>{p.text}</Fragment>
        ) : (
          <ruby key={i}>
            {p.chars.map((c, j) => (
              <Fragment key={j}>
                {c.char}
                <rt className="text-[0.6em] opacity-70">{c.pinyin}</rt>
              </Fragment>
            ))}
          </ruby>
        ),
      )}
    </p>
  )
}
