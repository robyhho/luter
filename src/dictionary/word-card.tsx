import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { LookedUp } from '@/live/record'
import { lookedUp, lookup, readable, tidyMeaning, type Lookup } from './cedict'

export interface WordCardProps {
  word: string
  /** False while no conversation is live: the tutor can't be asked. */
  canExplain: boolean
  /** Once per word shown, with what the dictionary had, or just the word if it couldn't be loaded. */
  onLookedUp(words: LookedUp[]): void
  onExplain(): void
  onClose(): void
}

const MAX_READINGS = 3
const MAX_MEANINGS = 4

/** Meaning of a tapped word, docked above the main button so it stays in thumb reach. Loaded lazily. */
export default function WordCard({ word, canExplain, onLookedUp, onExplain, onClose }: WordCardProps) {
  const [result, setResult] = useState<{ word: string; lookups?: Lookup[]; error?: boolean }>()

  useEffect(() => {
    let current = true
    lookup(word).then(
      (lookups) => {
        if (!current) return
        setResult({ word, lookups })
        onLookedUp(lookedUp(lookups))
      },
      (err) => {
        console.warn('[luter] dictionary', err)
        if (!current) return
        setResult({ word, error: true })
        onLookedUp([{ word }])
      },
    )
    return () => {
      current = false
    }
    // Only a new word is a new lookup; onLookedUp changes on every render.
  }, [word])

  const found = result?.word === word ? result : undefined
  const split = (found?.lookups?.length ?? 0) > 1

  return (
    <section
      aria-label={`Meaning of ${word}`}
      className="w-full max-w-md rounded-2xl border bg-card p-4 text-left shadow-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-3xl leading-tight font-medium">{word}</p>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-11 rounded-full" aria-label="Close" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </div>

      <div className="mt-1 max-h-36 space-y-2 overflow-y-auto text-base" aria-live="polite">
        {!found ? (
          <p className="text-muted-foreground">Looking it up…</p>
        ) : found.error ? (
          <p className="text-muted-foreground">Couldn't load the dictionary. Check your connection and tap the word again.</p>
        ) : (
          found.lookups!.map((l) => (
            <div key={l.text}>
              {split && <p className="font-medium">{l.text}</p>}
              {l.entries.length === 0 ? (
                <p className="text-muted-foreground">Not in the dictionary.</p>
              ) : (
                l.entries.slice(0, MAX_READINGS).map((e, i) => (
                  <p key={i}>
                    <span className="text-muted-foreground">{readable(e.pinyin)}</span>{' '}
                    {e.meanings.slice(0, MAX_MEANINGS).map(tidyMeaning).join('; ')}
                  </p>
                ))
              )}
            </div>
          ))
        )}
      </div>

      <Button className="mt-3 h-11 w-full rounded-full text-base" disabled={!canExplain} onClick={onExplain}>
        Explain
      </Button>
      {!canExplain && (
        <p className="mt-2 text-center text-sm text-muted-foreground">Start a conversation to ask your tutor.</p>
      )}
    </section>
  )
}
