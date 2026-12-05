import { useEffect, useRef, useState, type ReactNode } from 'react'
import { config, type Mode } from '@/config'
import { languages } from '@/prompts'
import { Button } from '@/components/ui/button'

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
  mode: Mode
  onModeChange(mode: Mode): void
  model: string
  onModelChange(model: string): void
  voice: string
  onVoiceChange(voice: string): void
  latencies: number[]
  stats: LatencyStats | null
  log: string[]
  /** Builds the session report; absent until there is a transcript to copy. */
  report?: () => string
  /** Drops the live session to try the reconnect path; absent unless a session is live. */
  onTestReconnect?: (fresh: boolean) => void
}

/** Bottom sheet for everything that isn't the conversation: mode, voice, model and the measuring tools. */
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

        <section className="space-y-3">
          {running && (
            <p className="text-sm text-muted-foreground">End the conversation to change these.</p>
          )}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <span id="learning-label" className="text-base">
                Learning
              </span>
              <div
                role="radiogroup"
                aria-labelledby="learning-label"
                className="grid w-3/5 grid-cols-2 gap-1 rounded-lg bg-muted p-1"
              >
                {(Object.keys(languages) as Mode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={props.mode === m}
                    disabled={running}
                    onClick={() => props.onModeChange(m)}
                    className="h-9 rounded-md text-base transition-colors disabled:opacity-50 aria-checked:bg-background aria-checked:font-medium aria-checked:shadow-sm"
                  >
                    {languages[m].learning}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-right text-sm text-muted-foreground">Help comes in {languages[props.mode].help}.</p>
          </div>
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
          Dictionary:{' '}
          <a className="underline" href="https://www.mdbg.net/chinese/dictionary?page=cedict" target="_blank" rel="noreferrer">
            CC-CEDICT
          </a>
          , licensed{' '}
          <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-SA 4.0
          </a>
          . Traditional characters removed.
        </p>
      </div>
    </dialog>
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
