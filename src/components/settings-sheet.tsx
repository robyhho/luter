import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, LoaderCircle } from 'lucide-react'
import type { Language, Profile, ProfileUpdate, TopicSummary } from '../../shared/api'
import { config } from '@/config'
import type { DriftSummary } from '@/live/drift'
import { saveQuickReview, saveSession } from '@/api'
import { reviewOutbox, sessionOutbox } from '@/live/outbox'
import type { TurnTaking } from '@/live/tutor'
import { languageName, profileFor } from '@/profile'
import { Button } from '@/components/ui/button'
import { PracticeChoice } from '@/components/practice-choice'

const TURN_TAKING: Record<TurnTaking, { label: string; hint: string }> = {
  'hands-free': {
    label: 'Hands free',
    hint: "Just talk. The tutor can't hear you while it's speaking, so a noise won't cut it off; tap the button to interrupt.",
  },
  hold: {
    label: 'Hold to talk',
    hint: 'Hold the button while you talk and let go to send. Good for noisy places. Pressing while the tutor speaks interrupts it.',
  },
}

export interface LatencyStats {
  count: number
  median: number
  min: number
  max: number
  underOneSecond: number
}

interface SettingsSheetProps {
  open: boolean
  onClose(): void
  running: boolean
  profile: Profile
  /** Known topics first. */
  topics: TopicSummary[]
  onSaveProfile(update: ProfileUpdate): Promise<void>
  email: string
  onSignOut(): Promise<void>
  model: string
  onModelChange(model: string): void
  voice: string
  onVoiceChange(voice: string): void
  turnTaking: TurnTaking
  onTurnTakingChange(value: TurnTaking): void
  /** Mandarin only, so absent in English. */
  slowSpeech?: boolean
  onSlowSpeechChange(slow: boolean): void
  latencies: number[]
  stats: LatencyStats | null
  /** Topic mode only: how well the tutor stayed inside the words the learner knows. */
  drift?: DriftSummary
  log: string[]
  /** Builds the session report; absent until there is a transcript to copy. */
  report?: () => string
  /** Drops the live session to try the reconnect path; absent unless a session is live. */
  onTestReconnect?: (fresh: boolean) => void
}

/** Bottom sheet for everything that isn't the conversation: profile, voice, model and the measuring tools. */
export function SettingsSheet(props: SettingsSheetProps) {
  const { open, onClose, running, stats, latencies } = props
  const ref = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  async function copyReport() {
    if (!props.report) return
    await navigator.clipboard.writeText(props.report())
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/30 open:motion-safe:animate-in open:motion-safe:slide-in-from-bottom open:motion-safe:duration-200"
    >
      <div className="space-y-6 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="mx-auto h-1 w-10 rounded-full bg-border" aria-hidden />
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Settings</h2>
          <Button variant="ghost" className="h-11 px-3 text-base" onClick={onClose}>
            Done
          </Button>
        </div>

        {running && <p className="text-sm text-muted-foreground">End the conversation to change these.</p>}

        <ProfileSection profile={props.profile} topics={props.topics} running={running} onSave={props.onSaveProfile} />

        <section className="space-y-3">
          <div className="space-y-1.5">
            <Field label="Talking">
              <Select
                value={props.turnTaking}
                disabled={running}
                onChange={(v) => props.onTurnTakingChange(v === 'hold' ? 'hold' : 'hands-free')}
              >
                {Object.entries(TURN_TAKING).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <p className="text-sm text-muted-foreground">{TURN_TAKING[props.turnTaking].hint}</p>
          </div>
          {props.slowSpeech !== undefined && (
            <div className="space-y-1.5">
              <Field label="Tutor's pace">
                <Select
                  value={props.slowSpeech ? 'slower' : 'normal'}
                  disabled={running}
                  onChange={(v) => props.onSlowSpeechChange(v === 'slower')}
                >
                  <option value="normal">Normal</option>
                  <option value="slower">Slower</option>
                </Select>
              </Field>
              {props.slowSpeech && (
                <p className="text-sm text-muted-foreground">
                  The tutor speaks noticeably slower, with clear pauses between phrases. It says the same things.
                </p>
              )}
            </div>
          )}
          <Field label="Voice">
            <Select value={props.voice} disabled={running} onChange={props.onVoiceChange}>
              {config.voices.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Select>
          </Field>
          <Field label="Model">
            <Select value={props.model} disabled={running} onChange={props.onModelChange}>
              {config.models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
        </section>

        <AccountSection email={props.email} running={running} onSignOut={props.onSignOut} />

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Reply speed</h3>
          {stats ? (
            <dl className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Last" value={`${latencies[latencies.length - 1]}ms`} />
              <Stat label="Median" value={`${stats.median}ms`} />
              <Stat label="Under 1s" value={`${stats.underOneSecond}%`} />
              <Stat label="Best" value={`${stats.min}ms`} />
              <Stat label="Worst" value={`${stats.max}ms`} />
              <Stat label="Turns" value={String(stats.count)} />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Shows up after your first reply.</p>
          )}
          {props.drift && (
            <>
              <h3 className="pt-2 text-sm font-medium">Staying at your level</h3>
              {props.drift.average === null ? (
                <p className="text-sm text-muted-foreground">Shows up after the tutor's first turn.</p>
              ) : (
                <dl className="grid grid-cols-2 gap-2 text-center">
                  <Stat label="Words you know" value={`${Math.round(props.drift.average * 100)}%`} />
                  <Stat label="Asked to simplify" value={String(props.drift.nudges)} />
                </dl>
              )}
            </>
          )}
          <Button variant="outline" className="h-11 w-full text-base" disabled={!props.report} onClick={copyReport}>
            {copied ? 'Copied' : 'Copy session report'}
          </Button>
        </section>

        <details className="text-sm">
          <summary className="cursor-pointer py-2 text-muted-foreground">Debug log</summary>
          <div className="mb-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="h-11 text-base"
                disabled={!props.onTestReconnect}
                onClick={() => {
                  props.onTestReconnect?.(false)
                  onClose()
                }}
              >
                Test resume
              </Button>
              <Button
                variant="outline"
                className="h-11 text-base"
                disabled={!props.onTestReconnect}
                onClick={() => {
                  props.onTestReconnect?.(true)
                  onClose()
                }}
              >
                Test reseed
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Drops the connection mid-conversation. Resume picks up the same session; reseed starts a new one from
              the last few turns. Works while a conversation is live.
            </p>
          </div>
          <pre className="max-h-60 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">
            {props.log.join('\n') || 'Nothing yet.'}
          </pre>
        </details>

        <p className="text-xs text-muted-foreground">
          Dictionaries:{' '}
          <a className="underline" href="https://www.mdbg.net/chinese/dictionary?page=cedict" target="_blank" rel="noreferrer">
            CC-CEDICT
          </a>
          , licensed{' '}
          <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-SA 4.0
          </a>
          . Traditional characters removed.{' '}
          <a className="underline" href="https://github.com/skywind3000/ECDICT" target="_blank" rel="noreferrer">
            ECDICT
          </a>
          , MIT licence, trimmed to common words.
        </p>
      </div>
    </dialog>
  )
}

function AccountSection({ email, running, onSignOut }: { email: string; running: boolean; onSignOut(): Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState(0)

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      if (!confirming) {
        // One more try first, so a save that failed on bad signal isn't thrown away when a retry would land it.
        await Promise.all([sessionOutbox.flush(saveSession), reviewOutbox.flush(saveQuickReview)])
        const left = sessionOutbox.entries().length + reviewOutbox.entries().length
        if (left > 0) {
          setUnsaved(left)
          setConfirming(true)
          setBusy(false)
          return
        }
      }
      await onSignOut()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">Account</h3>
      <p className="text-sm text-muted-foreground">
        Signed in as <span className="font-medium text-foreground">{email}</span>
      </p>
      {confirming && (
        <p role="alert" className="text-sm text-destructive">
          {unsaved === 1 ? "1 practice result hasn't" : `${unsaved} practice results haven't`} saved yet. Signing out deletes{' '}
          {unsaved === 1 ? 'it' : 'them'} from this device.
        </p>
      )}
      <Button
        variant={confirming ? 'destructive' : 'outline'}
        className="h-11 w-full text-base"
        disabled={running || busy}
        onClick={() => void signOut()}
      >
        {busy ? <LoaderCircle className="size-5 animate-spin" aria-label="Signing out" /> : confirming ? 'Sign out anyway' : 'Sign out'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}

function ProfileSection({
  profile,
  topics,
  running,
  onSave,
}: {
  profile: Profile
  topics: TopicSummary[]
  running: boolean
  onSave(update: ProfileUpdate): Promise<void>
}) {
  const [changing, setChanging] = useState(false)
  const [adding, setAdding] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const known = topics.filter((t) => t.known)
  const unknown = topics.filter((t) => !t.known)

  async function save(update: ProfileUpdate) {
    setSaving(true)
    setError('')
    try {
      await onSave(update)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function changePractice(target: Language) {
    if (target === profile.targetLanguage) return setChanging(false)
    if (await save(profileFor(target))) setChanging(false)
  }

  async function addTopics() {
    if (await save({ ...profile, knownTopicIds: adding })) setAdding([])
  }

  const locked = running || saving

  return (
    <section className="space-y-5">
      <div className="space-y-3">
        <h3 className="text-sm font-medium">What you practise</h3>
        {changing ? (
          <PracticeChoice value={profile.targetLanguage} disabled={locked} onChange={(t) => void changePractice(t)} />
        ) : (
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-base">
                {languageName[profile.targetLanguage]}, with {languageName[profile.supportLanguage]} help
              </p>
              <p className="text-sm text-muted-foreground">
                {profile.mode === 'topic' ? 'Conversations follow a topic you pick.' : 'Conversations are a free chat.'}
              </p>
            </div>
            <Button variant="outline" className="h-11 px-4 text-base" disabled={locked} onClick={() => setChanging(true)}>
              Change
            </Button>
          </div>
        )}
      </div>

      {profile.mode === 'topic' && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium">Topics I can already handle</h3>
          {known.length ? (
            <ul className="flex flex-wrap gap-2">
              {known.map((t) => (
                <li key={t.id} className="flex h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-sm">
                  <Check className="size-3.5" strokeWidth={3} aria-hidden />
                  {t.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">None yet. Add one once you can chat about it.</p>
          )}
          {unknown.length > 0 && (
            <details className="space-y-3">
              <summary className="cursor-pointer py-2 text-sm text-muted-foreground">Add topics</summary>
              <div role="group" aria-label="Topics to add" className="flex flex-wrap gap-2">
                {unknown.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="checkbox"
                    aria-checked={adding.includes(t.id)}
                    disabled={locked}
                    onClick={() =>
                      setAdding((prev) => (prev.includes(t.id) ? prev.filter((p) => p !== t.id) : [...prev, t.id]))
                    }
                    className="h-10 rounded-full border px-3.5 text-sm transition-colors disabled:opacity-50 aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Your tutor treats their everyday words as ones you know. Topics can't be removed once added.
              </p>
              <Button className="h-11 w-full text-base" disabled={locked || adding.length === 0} onClick={() => void addTopics()}>
                {saving ? (
                  <LoaderCircle className="size-5 animate-spin" aria-label="Saving" />
                ) : adding.length > 1 ? (
                  `Add ${adding.length} topics`
                ) : (
                  'Add topic'
                )}
              </Button>
            </details>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Couldn't save: {error}
        </p>
      )}
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="text-base">{label}</span>
      {children}
    </label>
  )
}

function Select({
  value,
  disabled,
  onChange,
  children,
}: {
  value: string
  disabled: boolean
  onChange(value: string): void
  children: ReactNode
}) {
  // Native select on purpose: the iOS picker is the most thumb-friendly control there is.
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 w-3/5 min-w-0 truncate rounded-lg border bg-background px-3 text-base disabled:opacity-50"
    >
      {children}
    </select>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted px-2 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-medium tabular-nums">{value}</dd>
    </div>
  )
}
