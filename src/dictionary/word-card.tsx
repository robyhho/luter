import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Language } from '../../shared/api'
import type { LookedUp } from '@/live/record'

export interface WordCardProps {
  word: string
  /** Which dictionary: CC-CEDICT for Chinese, ECDICT for English. */
  language: Language
  /** False while no conversation is live: the tutor can't be asked. */
  canExplain: boolean
  /** Once per word shown, with what the dictionary had, or just the word if it couldn't be loaded. */
  onLookedUp(words: LookedUp[]): void
  onExplain(): void
  onClose(): void
}

const MAX_READINGS = 3
const MAX_MEANINGS = 4
const MAX_ENGLISH_ENTRIES = 2

/** One headword as the card shows it, whichever dictionary it came from. */
interface Shown {
  heading?: string
  /** Empty when the dictionary doesn't have it. */
  lines: { sound?: string; text: string }[]
}

/** Each dictionary loads only when its first word is tapped, so English never pulls in pinyin-pro. */
async function find(word: string, language: Language): Promise<{ shown: Shown[]; looked: LookedUp[] }> {
  if (language === 'en') {
    const { lookup, lookedUpEnglish } = await import('./ecdict')
    const found = await lookup(word)
    const entries = found.entries.slice(0, MAX_ENGLISH_ENTRIES)
    const shown = entries.length
      ? entries.map((e) => ({
          heading: e.word !== found.text || entries.length > 1 ? e.word : undefined,
          lines: e.meanings.map((text, i) => ({ sound: i === 0 && e.phonetic ? `/${e.phonetic}/` : undefined, text })),
        }))
      : [{ lines: [] }]
    return { shown, looked: lookedUpEnglish(found) }
  }
  const { lookup, lookedUp, readable, tidyMeaning } = await import('./cedict')
  const lookups = await lookup(word)
  const split = lookups.length > 1
  const shown = lookups.map((l) => ({
    heading: split ? l.text : undefined,
    lines: l.entries.slice(0, MAX_READINGS).map((e) => ({
      sound: readable(e.pinyin),
      text: e.meanings.slice(0, MAX_MEANINGS).map(tidyMeaning).join('; '),
    })),
  }))
  return { shown, looked: lookedUp(lookups) }
}

/** Meaning of a tapped word, docked above the main button so it stays in thumb reach. Loaded lazily. */
export default function WordCard({ word, language, canExplain, onLookedUp, onExplain, onClose }: WordCardProps) {
  const [result, setResult] = useState<{ word: string; shown?: Shown[]; error?: boolean }>()

  useEffect(() => {
    let current = true
    find(word, language).then(
      ({ shown, looked }) => {
        if (!current) return
        setResult({ word, shown })
        onLookedUp(looked)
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
  }, [word, language])

  const found = result?.word === word ? result : undefined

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
          found.shown!.map((l, i) => (
            <div key={i}>
              {l.heading && <p className="font-medium">{l.heading}</p>}
              {l.lines.length === 0 ? (
                <p className="text-muted-foreground">Not in the dictionary.</p>
              ) : (
                l.lines.map((line, j) => (
                  <p key={j}>
                    {line.sound && <span className="text-muted-foreground">{line.sound}</span>} {line.text}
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
