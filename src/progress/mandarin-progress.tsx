import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, LoaderCircle } from 'lucide-react'
import type { MandarinProgress as Progress, ProgressWord, TopicProgress, WordMarked } from '../../shared/api'
import { markWord, NetworkError } from '@/api'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { STATE_LABEL, applyMark, filterWords, splitTopics, topicCounts, topicLine, wordFilters, type WordFilter } from './progress'

/** A long list stays quick to render and scroll on a phone. */
const WORDS_PER_PAGE = 50

interface Filled {
  pinyin: string
  gloss?: string
}

/**
 * Words added from a lookup come without pinyin or meaning (the server only trusts seeded ones), so they're
 * filled in on the device: pinyin from pinyin-pro, the meaning from the on-device CC-CEDICT. Both load only here.
 */
function useFilled(words: ProgressWord[]): Map<string, Filled> {
  const [filled, setFilled] = useState(() => new Map<string, Filled>())
  const missing = useMemo(
    () => [...new Set(words.filter((w) => !w.pinyin || !w.gloss).map((w) => w.text))].join('\n'),
    [words],
  )

  useEffect(() => {
    if (!missing) return
    let current = true
    const texts = missing.split('\n')
    ;(async () => {
      const { pinyin } = await import('pinyin-pro')
      const found = new Map(texts.map((t): [string, Filled] => [t, { pinyin: pinyin(t) }]))
      if (current) setFilled(new Map(found))
      const { lookup, lookedUp } = await import('@/dictionary/cedict')
      for (const t of texts) {
        const looked = lookedUp(await lookup(t))
        // A word the dictionary lacks comes back split into characters; one meaning per character misleads more than none.
        if (looked.length === 1 && looked[0].gloss) found.set(t, { pinyin: looked[0].pinyin ?? pinyin(t), gloss: looked[0].gloss })
      }
      if (current) setFilled(found)
    })().catch((err) => console.warn('[luter] dictionary', err))
    return () => {
      current = false
    }
  }, [missing])

  return filled
}

export function MandarinProgress({
  progress,
  online,
  onChange,
}: {
  progress: Progress
  /** False offline: marking a word needs the server. */
  online: boolean
  onChange(change: (p: Progress) => Progress): void
}) {
  const [filter, setFilter] = useState<WordFilter>('all')
  const [shown, setShown] = useState(WORDS_PER_PAGE)
  const wordsRef = useRef<HTMLElement>(null)
  const filterId = useId()
  const filled = useFilled(progress.words)
  const { started, notStarted } = splitTopics(progress.topics)
  const filters = wordFilters(progress.topics, progress.words)
  // A filter can empty out, e.g. after the last word of a topic is marked elsewhere; fall back rather than show nothing.
  const active = filters.some((f) => f.value === filter) ? filter : 'all'
  const words = filterWords(progress.words, active)

  function pick(value: WordFilter) {
    setFilter(value)
    setShown(WORDS_PER_PAGE)
  }

  function showTopic(id: string) {
    pick(id)
    wordsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3" aria-labelledby="progress-topics">
        <h3 id="progress-topics" className="text-sm font-medium">
          Topics
        </h3>
        {started.length ? (
          <ul className="space-y-2">
            {started.map((t) => (
              <li key={t.id}>
                <TopicRow topic={t} hasWords={filters.some((f) => f.value === t.id)} onShow={() => showTopic(t.id)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">None begun yet. Pick a topic on the main screen and talk about it.</p>
        )}
        {notStarted.length > 0 && (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground [&::-webkit-details-marker]:hidden">
              {notStarted.length === 1 ? 'One topic not begun' : `${notStarted.length} topics not begun`}
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="mt-1 space-y-1 text-sm">
              {notStarted.map((t) => (
                <li key={t.id} className="flex justify-between gap-3 py-1">
                  <span>{t.label}</span>
                  <span className="text-muted-foreground tabular-nums">{t.progress.total} words</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section ref={wordsRef} className="scroll-mt-20 space-y-3" aria-labelledby="progress-words">
        <div className="flex items-center justify-between gap-3">
          <h3 id="progress-words" className="text-sm font-medium">
            Words you've met
          </h3>
          {filters.length > 1 && (
            <>
              <label htmlFor={filterId} className="sr-only">
                Show
              </label>
              {/* Native select on purpose: the iOS picker is the most thumb-friendly control there is. */}
              <select
                id={filterId}
                value={active}
                onChange={(e) => pick(e.target.value)}
                className="h-11 max-w-[60%] min-w-0 truncate rounded-lg border bg-background px-3 text-base"
              >
                {filters.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label} ({f.count})
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        {words.length === 0 ? (
          <p className="text-sm text-muted-foreground">No words yet. Words you meet in conversations show up here.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Newest first. Tap a word to tell your tutor you know it, or that you don't.
            </p>
            <ul className="divide-y rounded-xl border">
              {words.slice(0, shown).map((w) => (
                <li key={w.id}>
                  <WordRow word={w} filled={filled.get(w.text)} online={online} onChange={onChange} />
                </li>
              ))}
            </ul>
            {words.length > shown && (
              <Button variant="outline" className="h-11 w-full text-base" onClick={() => setShown((n) => n + WORDS_PER_PAGE)}>
                Show {Math.min(WORDS_PER_PAGE, words.length - shown)} more
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function TopicRow({ topic: t, hasWords, onShow }: { topic: TopicProgress; hasWords: boolean; onShow(): void }) {
  const share = (n: number) => `${t.progress.total ? (n / t.progress.total) * 100 : 0}%`
  const counts = topicCounts(t)
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-base font-medium">{t.label}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{topicLine(t)}</span>
      </span>
      <span className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="bg-primary" style={{ width: share(t.progress.known) }} />
        <span className="bg-primary/40" style={{ width: share(t.learning) }} />
        <span className="bg-primary/15" style={{ width: share(t.introduced) }} />
      </span>
      {counts && <span className="mt-1.5 block text-sm text-muted-foreground">{counts}</span>}
    </>
  )
  const box = 'block w-full rounded-xl border px-3.5 py-3 text-left'
  if (!hasWords) return <div className={box}>{body}</div>
  return (
    <button
      type="button"
      onClick={onShow}
      aria-label={`${t.label}: ${topicLine(t)}${counts ? `, ${counts}` : ''}. Show its words.`}
      className={cn(box, 'outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted')}
    >
      {body}
    </button>
  )
}

type Pending = { known: boolean } | null
type Outcome = { known: boolean } | { error: string } | null

function WordRow({
  word: w,
  filled,
  online,
  onChange,
}: {
  word: ProgressWord
  filled?: Filled
  online: boolean
  onChange(change: (p: Progress) => Progress): void
}) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState<Pending>(null)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const panelId = useId()
  const keep = useRef<HTMLButtonElement>(null)
  const pinyin = w.pinyin ?? filled?.pinyin
  const gloss = w.gloss ?? filled?.gloss

  // The button that asked for this is gone, so focus goes to the safe choice.
  useEffect(() => {
    if (confirming) keep.current?.focus()
  }, [confirming])

  async function mark(known: boolean) {
    const before: WordMarked = { id: w.id, state: w.state, strength: w.strength, lastSeenAt: w.lastSeenAt }
    setConfirming(false)
    setSaving({ known })
    setOutcome(null)
    onChange((p) =>
      applyMark(p, { id: w.id, state: known ? 'known' : 'introduced', strength: known ? 1 : 0, lastSeenAt: new Date().toISOString() }),
    )
    try {
      const marked = await markWord(w.id, known)
      onChange((p) => applyMark(p, marked))
      setOutcome({ known })
    } catch (err) {
      onChange((p) => applyMark(p, before))
      setOutcome({
        error:
          err instanceof NetworkError
            ? "Couldn't reach the server, so nothing changed. Try again when you're online."
            : `Nothing changed: ${err instanceof Error ? err.message : String(err)}`,
      })
    } finally {
      setSaving(null)
    }
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((o) => !o)
          setConfirming(false)
          setOutcome(null)
        }}
        className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span lang="zh-CN" className="text-xl">
              {w.text}
            </span>
            {pinyin && <span className="text-sm text-muted-foreground">{pinyin}</span>}
          </span>
          {gloss && <span className={cn('block text-sm text-muted-foreground', !open && 'truncate')}>{gloss}</span>}
        </span>
        <StateBadge state={w.state} />
      </button>
      <div id={panelId} hidden={!open} className="space-y-3 px-3.5 pb-3.5">
        {confirming ? (
          <div className="space-y-3 rounded-lg bg-muted px-3 py-2.5">
            <p className="text-sm">
              This starts <span lang="zh-CN">{w.text}</span> again as a new word. It'll come back in your next review
              and conversation, and needs two separate days to be known again.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button ref={keep} variant="outline" className="h-11 text-base" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
              <Button className="h-11 text-base" onClick={() => void mark(false)}>
                Start again
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-11 text-base"
              disabled={!online || saving !== null || w.state === 'known'}
              onClick={() => void mark(true)}
            >
              {saving?.known ? <LoaderCircle className="size-5 animate-spin" aria-label="Saving" /> : 'I know it'}
            </Button>
            <Button
              variant="outline"
              className="h-11 text-base"
              disabled={!online || saving !== null}
              onClick={() => setConfirming(true)}
            >
              {saving && !saving.known ? <LoaderCircle className="size-5 animate-spin" aria-label="Saving" /> : "I don't know it"}
            </Button>
          </div>
        )}
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {!online
            ? "You're offline. Marking a word needs a connection."
            : saving
              ? 'Saving…'
              : outcome && 'error' in outcome
              ? outcome.error
              : outcome?.known
                ? "Marked as known. It won't come up in reviews for a while."
                : outcome
                  ? "Starting again. It'll come back in your next review."
                  : w.state === 'known' && !confirming
                    ? 'Already known.'
                    : ''}
        </p>
      </div>
    </div>
  )
}

function StateBadge({ state }: { state: ProgressWord['state'] }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
        state === 'known' && 'bg-primary text-primary-foreground',
        state === 'learning' && 'bg-primary/15',
        state === 'introduced' && 'border text-muted-foreground',
      )}
    >
      {STATE_LABEL[state]}
    </span>
  )
}
