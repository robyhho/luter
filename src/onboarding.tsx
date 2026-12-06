import { useState } from 'react'
import { Check, ChevronLeft, LoaderCircle } from 'lucide-react'
import type { Language, Me, TopicSummary } from '../shared/api'
import { putProfile } from './api'
import { profileFor } from './profile'
import { Button } from '@/components/ui/button'
import { PracticeChoice } from '@/components/practice-choice'

/** First-time setup: what you practise, then (Mandarin only) the topics you can already chat about. */
export default function Onboarding({ topics, onDone }: { topics: TopicSummary[]; onDone(me: Me): void }) {
  const [target, setTarget] = useState<Language | null>(null)
  const [step, setStep] = useState<'practice' | 'topics'>('practice')
  const [picked, setPicked] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(target: Language, knownTopicIds: string[]) {
    setSaving(true)
    setError('')
    try {
      onDone(await putProfile({ ...profileFor(target), knownTopicIds }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }

  function toggle(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]))
  }

  const onTopics = step === 'topics'
  const primary = !onTopics
    ? target === 'en'
      ? 'Start practising'
      : 'Next'
    : picked.length === 0
      ? 'None yet, start from scratch'
      : `Continue with ${picked.length} ${picked.length === 1 ? 'topic' : 'topics'}`

  function next() {
    if (!target) return
    if (target === 'zh' && !onTopics) setStep('topics')
    else void save(target, onTopics ? picked : [])
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="flex h-[calc(env(safe-area-inset-top)+3.5rem)] items-end px-2 pb-1">
        {onTopics && (
          <Button variant="ghost" className="h-11 gap-1 px-3 text-base" disabled={saving} onClick={() => setStep('practice')}>
            <ChevronLeft className="size-5" />
            Back
          </Button>
        )}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        {!onTopics ? (
          <div className="space-y-6">
            <img src="/mascot.webp" alt="" className="size-20 motion-safe:animate-float" />
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold">What are you practising?</h1>
              <p className="text-base text-muted-foreground">You can change this later in Settings.</p>
            </div>
            <PracticeChoice value={target} onChange={setTarget} />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Step 2 of 2</p>
              <h1 className="text-2xl font-semibold">Which of these can you already chat about?</h1>
              <p className="text-base text-muted-foreground">
                Your tutor treats their everyday words as ones you know. Pick none if you're just starting.
              </p>
            </div>
            <ul className="space-y-2">
              {topics.map((t) => {
                const on = picked.includes(t.id)
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={saving}
                      onClick={() => toggle(t.id)}
                      className="flex h-14 w-full items-center justify-between gap-3 rounded-xl border px-4 text-left text-base transition-colors disabled:opacity-50 aria-checked:border-primary aria-checked:bg-muted"
                    >
                      {t.label}
                      <span
                        aria-hidden
                        className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 ${on ? 'border-primary bg-primary text-primary-foreground' : ''}`}
                      >
                        {on && <Check className="size-4" strokeWidth={3} />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </main>

      <footer className="space-y-2 border-t px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {error && (
          <p role="alert" className="text-center text-sm text-destructive">
            Couldn't save: {error}
          </p>
        )}
        <Button className="h-14 w-full rounded-full text-base" disabled={!target || saving} onClick={next}>
          {saving ? <LoaderCircle className="size-5 animate-spin" aria-label="Saving" /> : primary}
        </Button>
      </footer>
    </div>
  )
}
