import { useEffect, useRef } from 'react'
import { Check, ClipboardPaste } from 'lucide-react'
import {
  CUSTOM_ROLE,
  LEVELS,
  MAX_JOB_DESCRIPTION,
  MIN_JOB_DESCRIPTION,
  ROLES,
  canUseJobDescription,
  type InterviewChoice,
} from '@/scenarios'
import { Button } from '@/components/ui/button'

const roleBlurbs: Record<(typeof ROLES)[number]['id'], string> = {
  'consumer-insight': 'Surveys, shopper data and turning them into stories for brands',
  'market-research': 'Running research projects for clients at an agency',
  'data-analyst': 'SQL, dashboards and answering business questions with data',
  'commercial-insights': 'Sales, pricing and promotions analysis for a retailer',
  'customer-strategy': 'Segments, CRM campaigns and customer journeys',
}

const roleOptions: { id: InterviewChoice['role']; label: string; blurb: string }[] = [
  ...ROLES.map((r) => ({ id: r.id, label: r.label, blurb: roleBlurbs[r.id] })),
  { id: CUSTOM_ROLE, label: 'Your own job description', blurb: 'Paste a job advert and the interview is built from it' },
]

/** Bottom sheet for setting up an interview: level, then a role or a pasted job description. With onStart, its button starts the interview instead of only closing. */
export function InterviewSheet({
  open,
  value,
  onChange,
  onClose,
  onStart,
}: {
  open: boolean
  value: InterviewChoice
  onChange(choice: InterviewChoice): void
  onClose(): void
  onStart?(): void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const custom = value.role === CUSTOM_ROLE
  const jdReady = canUseJobDescription(value.jobDescription)
  const canPaste = typeof navigator.clipboard?.readText === 'function'

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) onChange({ ...value, jobDescription: text.slice(0, MAX_JOB_DESCRIPTION) })
    } catch {
      // Declined or nothing to paste; the text box still takes a normal paste.
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="interview-sheet-title"
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/30 open:motion-safe:animate-in open:motion-safe:slide-in-from-bottom open:motion-safe:duration-200"
    >
      <div className="space-y-6 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="mx-auto h-1 w-10 rounded-full bg-border" aria-hidden />
        <div className="space-y-1">
          <h2 id="interview-sheet-title" className="text-lg font-semibold">
            Interview practice
          </h2>
          <p className="text-sm text-muted-foreground">
            A ten minute mock interview in English. When you end it, you get a written review of every answer.
          </p>
        </div>

        <section className="space-y-3">
          <h3 id="interview-level" className="text-sm font-medium">
            Level
          </h3>
          <div role="radiogroup" aria-labelledby="interview-level" className="grid grid-cols-3 rounded-full bg-muted p-1">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={value.level === l.id}
                onClick={() => onChange({ ...value, level: l.id })}
                className="h-10 rounded-full text-sm font-medium text-muted-foreground transition-colors aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm"
              >
                {l.label}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h3 id="interview-role" className="text-sm font-medium">
            Role
          </h3>
          <div role="radiogroup" aria-labelledby="interview-role" className="grid gap-2">
            {roleOptions.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={value.role === r.id}
                onClick={() => onChange({ ...value, role: r.id })}
                className="flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-2.5 text-left transition-colors aria-checked:border-primary aria-checked:bg-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-medium">{r.label}</span>
                  <span className="block text-sm text-muted-foreground">{r.blurb}</span>
                </span>
                <span
                  aria-hidden
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${value.role === r.id ? 'border-primary bg-primary text-primary-foreground' : ''}`}
                >
                  {value.role === r.id && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </button>
            ))}
          </div>
        </section>

        {custom && (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="job-description" className="text-sm font-medium">
                Job description
              </label>
              {canPaste && (
                <Button variant="ghost" className="h-10 gap-1.5 px-3 text-sm" onClick={() => void paste()}>
                  <ClipboardPaste className="size-4" aria-hidden />
                  Paste
                </Button>
              )}
            </div>
            <textarea
              id="job-description"
              value={value.jobDescription}
              maxLength={MAX_JOB_DESCRIPTION}
              onChange={(e) => onChange({ ...value, jobDescription: e.target.value })}
              placeholder="Paste the whole advert: the job title, the company, what you'd do and what they're looking for."
              rows={8}
              aria-describedby="job-description-help"
              className="w-full resize-y rounded-xl border bg-background p-3 text-base leading-snug"
            />
            <p id="job-description-help" className={`text-sm ${jdReady ? 'text-muted-foreground' : 'text-foreground'}`}>
              {jdReady
                ? 'Your interviewer will ask about what this job needs, at the level you picked.'
                : `Paste a bit more, at least ${MIN_JOB_DESCRIPTION} characters, so there's enough to build an interview from.`}
            </p>
          </section>
        )}

        <Button className="h-12 w-full rounded-full text-base" disabled={custom && !jdReady} onClick={onStart ?? onClose}>
          {onStart ? 'Start interview' : 'Done'}
        </Button>
      </div>
    </dialog>
  )
}
