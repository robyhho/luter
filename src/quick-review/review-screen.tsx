import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Volume2, X } from 'lucide-react'
import type { QuickReviewItem, ReviewOutcome } from '../../shared/api'
import { saveQuickReview } from '../api'
import { reviewOutbox } from '../live/outbox'
import { Button } from '@/components/ui/button'
import { answer, fillWords, isFinished, progressText, reveal, runSave, startRun, summary, type Run } from './queue'
import { speak, stopSpeaking } from './speech'

type SaveState = 'saving' | 'saved' | 'queued' | null

/** Only words added from a lookup need the dictionary, which is large, so it loads only for them. */
async function fill(items: QuickReviewItem[]): Promise<QuickReviewItem[]> {
  if (!items.some((i) => i.kind === 'word' && (i.pinyin === null || i.gloss === null))) return items
  try {
    const [{ pinyin }, cedict] = await Promise.all([import('pinyin-pro'), import('../dictionary/cedict')])
    return await fillWords(items, {
      pinyin: (text) => pinyin(text),
      meaning: async (text) => {
        const found = await cedict.lookup(text)
        // A word the dictionary only knows character by character has no meaning of its own to check against.
        if (found.length !== 1 || found[0].text !== text || found[0].entries.length === 0) return null
        return cedict.lookedUp(found)[0].gloss ?? null
      },
    })
  } catch (err) {
    console.warn('[luter] review dictionary', err)
    return fillWords(items, { pinyin: () => '', meaning: async () => null })
  }
}

/** The audio a card plays by itself: a word to recognise when it comes up, and its sound once a word to say is revealed. */
function autoPlay(card: QuickReviewItem | undefined, revealed: boolean) {
  if (card?.kind !== 'word') return
  if (card.direction === (revealed ? 'meaning_say' : 'hear_meaning')) speak(card.text, 'zh-CN')
}

/**
 * Quick review: recall first, then the answer, then "Got it" or "Not yet". A full screen of its own so the one
 * card in front of the learner is all there is; loaded lazily, only when a review starts.
 */
export default function QuickReviewScreen({
  items,
  offline,
  talkTitle,
  onSaved,
  onClose,
  onTalk,
}: {
  items: QuickReviewItem[]
  /** The cards were saved on the device earlier because the server can't be reached. */
  offline: boolean
  talkTitle: string
  onSaved(): void
  onClose(): void
  onTalk(): void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [run, setRun] = useState<Run | null>(null)
  const [saveState, setSaveState] = useState<SaveState>(null)
  const runRef = useRef<Run | null>(null)
  runRef.current = run

  useEffect(() => {
    ref.current?.showModal()
    let current = true
    const id = crypto.randomUUID()
    // A flush in the meantime mustn't send a partial record ahead of the final one.
    reviewOutbox.hold(id)
    void fill(items).then((cards) => {
      if (!current) return
      const started = startRun(cards, id, new Date())
      setRun(started)
      autoPlay(cards[0], false)
    })
    // iOS can close a hidden home screen app without warning, so what's answered so far is kept for the next launch.
    const onHidden = () => {
      const r = runRef.current
      const save = r && document.visibilityState === 'hidden' && !isFinished(r) ? runSave(r, new Date()) : null
      if (save) reviewOutbox.put(save, false)
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', onHidden)
      stopSpeaking()
      if (!runRef.current?.results.length) reviewOutbox.release(id)
    }
    // Mounted once per review; the cards it started with are the ones it keeps.
  }, [])

  async function save(r: Run) {
    const record = runSave(r, new Date())
    if (!record) return
    setSaveState('saving')
    const sent = await reviewOutbox.send(record, saveQuickReview)
    setSaveState(sent ? 'saved' : 'queued')
    if (sent) onSaved()
  }

  function show() {
    if (!run) return
    const next = reveal(run)
    setRun(next)
    autoPlay(next.cards[next.index], true)
  }

  function mark(outcome: ReviewOutcome) {
    if (!run) return
    const next = answer(run, outcome, new Date())
    setRun(next)
    if (isFinished(next)) void save(next)
    else autoPlay(next.cards[next.index], false)
  }

  // Leaving early keeps what was answered; a finished review was saved when it finished.
  function leave() {
    if (run && !isFinished(run)) void save(run)
    onClose()
  }

  const finished = run !== null && isFinished(run)
  const card = run && !finished ? run.cards[run.index] : undefined

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        leave()
      }}
      aria-label="Quick review"
      className="m-0 h-dvh max-h-dvh w-full max-w-none bg-background p-0 text-foreground backdrop:bg-background open:motion-safe:animate-in open:motion-safe:fade-in open:motion-safe:duration-150"
    >
      <div className="mx-auto flex h-full max-w-lg flex-col px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <header className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <Button variant="ghost" size="icon-lg" className="size-11 rounded-full" aria-label="Stop reviewing" onClick={leave}>
            <X className="size-5" />
          </Button>
          <p className="text-center text-sm font-medium text-muted-foreground" aria-live="polite">
            {run && !finished && run.cards.length > 0 ? progressText(run) : finished ? 'Finished' : 'Quick review'}
          </p>
          <span className="size-11" aria-hidden />
        </header>
        {run && run.cards.length > 0 && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full bg-primary transition-[width]" style={{ width: `${(run.results.length / run.cards.length) * 100}%` }} />
          </div>
        )}
        {offline && !finished && (
          <p className="mt-3 text-center text-sm text-muted-foreground">
            Couldn't reach the server, so these are your cards from earlier. Your answers are kept and sent later.
          </p>
        )}

        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto py-6 text-center">
          {!run && (
            <div role="status" className="flex flex-col items-center gap-3">
              <img src="/mascot.webp" alt="" className="size-24 motion-safe:animate-pulse" />
              <p className="text-base font-medium">Getting your cards ready…</p>
            </div>
          )}
          {run && run.cards.length === 0 && (
            <div className="flex flex-col items-center gap-3">
              <img src="/mascot.webp" alt="" className="size-24" />
              <p className="text-lg font-semibold">Nothing to review right now</p>
              <p className="max-w-xs text-sm text-muted-foreground">Words come here once you've met them in a conversation.</p>
            </div>
          )}
          {card && <Card key={`${run!.index}`} card={card} revealed={run!.revealed} />}
          {finished && <Summary run={run} saveState={saveState} />}
        </main>

        <footer className="flex flex-col gap-2">
          {card && !run!.revealed && (
            <Button className="h-14 w-full rounded-full text-base" onClick={show}>
              Show answer
            </Button>
          )}
          {card && run!.revealed && (
            <div className="grid grid-cols-2 gap-3">
              <Button variant="outline" className="h-14 rounded-full text-base" onClick={() => mark('not_yet')}>
                Not yet
              </Button>
              <Button className="h-14 rounded-full text-base" onClick={() => mark('got')}>
                Got it
              </Button>
            </div>
          )}
          {(finished || run?.cards.length === 0) && (
            <>
              <Button className="h-14 w-full rounded-full text-base" onClick={onClose}>
                Done
              </Button>
              <Button variant="ghost" className="h-12 w-full rounded-full text-base" onClick={onTalk}>
                {talkTitle}
              </Button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}

function Card({ card, revealed }: { card: QuickReviewItem; revealed: boolean }) {
  if (card.kind === 'word') {
    const hear = card.direction === 'hear_meaning'
    return (
      <div className="flex w-full flex-col items-center gap-5">
        <p className="text-sm text-muted-foreground">
          {hear ? 'Listen. What does it mean?' : 'Say it out loud in Mandarin, then check.'}
        </p>
        {hear && !revealed && <Play text={card.text} lang="zh-CN" label="Play the word again" big />}
        {!hear && <p className="text-3xl font-semibold text-balance">{card.gloss}</p>}
        {revealed && (
          <div className="flex flex-col items-center gap-1 motion-safe:animate-in motion-safe:fade-in" aria-live="polite">
            <p className="text-sm text-muted-foreground">{card.pinyin}</p>
            <p className="text-6xl font-semibold" lang="zh-CN">
              {card.text}
            </p>
            {hear && <p className="mt-2 text-xl text-balance">{card.gloss}</p>}
            <Play text={card.text} lang="zh-CN" label="Play the word again" />
          </div>
        )}
      </div>
    )
  }
  const phrase = card.direction === 'said_better'
  return (
    <div className="flex w-full flex-col items-center gap-5">
      <p className="text-sm text-muted-foreground">{phrase ? 'You said this. How would you say it better?' : 'What does it mean?'}</p>
      <p className={`text-balance ${phrase ? 'text-xl text-muted-foreground line-through decoration-1' : 'text-3xl font-semibold'}`}>
        {phrase ? card.said : card.text}
      </p>
      {revealed && (
        <div className="flex flex-col items-center gap-2 motion-safe:animate-in motion-safe:fade-in" aria-live="polite">
          {phrase && <p className="text-2xl font-semibold text-balance">{card.text}</p>}
          {card.meaning && (
            <p className={`text-balance ${phrase ? 'text-base text-muted-foreground' : 'text-xl'}`} lang="zh-CN">
              {card.meaning}
            </p>
          )}
          <Play text={card.text} lang="en-GB" label="Hear it" />
        </div>
      )}
    </div>
  )
}

function Play({ text, lang, label, big }: { text: string; lang: 'zh-CN' | 'en-GB'; label: string; big?: boolean }) {
  return (
    <Button
      variant={big ? 'secondary' : 'ghost'}
      className={big ? 'size-24 rounded-full' : 'mt-1 h-11 rounded-full px-4 text-sm text-muted-foreground'}
      aria-label={label}
      onClick={() => speak(text, lang)}
    >
      <Volume2 className={big ? 'size-9' : undefined} />
      {!big && 'Play'}
    </Button>
  )
}

function Summary({ run, saveState }: { run: Run; saveState: SaveState }) {
  const { title, detail } = summary(run)
  return (
    <div className="flex flex-col items-center gap-3">
      <img src="/mascot.webp" alt="" className="size-24 motion-safe:animate-float" />
      <p className="text-2xl font-semibold">{title}</p>
      {detail && <p className="max-w-xs text-sm text-muted-foreground">{detail}</p>}
      <p role="status" className="flex min-h-5 items-center gap-1.5 text-sm text-muted-foreground">
        {saveState === 'saving' && (
          <>
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Saving…
          </>
        )}
        {saveState === 'saved' && 'Saved.'}
        {saveState === 'queued' && "Kept on this phone. It's sent when you're back online."}
      </p>
    </div>
  )
}
