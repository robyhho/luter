import { Check } from 'lucide-react'
import type { Language } from '../../shared/api'
import { languageName, profileFor } from '@/profile'

const targets: Language[] = ['zh', 'en']

/** The two ways to use the app, as large radio cards. */
export function PracticeChoice({
  value,
  disabled,
  onChange,
}: {
  value: Language | null
  disabled?: boolean
  onChange(target: Language): void
}) {
  return (
    <div role="radiogroup" aria-label="What are you practising?" className="grid gap-3">
      {targets.map((target) => {
        const support = profileFor(target).supportLanguage
        return (
          <button
            key={target}
            type="button"
            role="radio"
            aria-checked={value === target}
            disabled={disabled}
            onClick={() => onChange(target)}
            className="flex min-h-20 items-center gap-4 rounded-2xl border-2 px-5 py-4 text-left transition-colors disabled:opacity-50 aria-checked:border-primary aria-checked:bg-muted"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold">{languageName[target]}</span>
              <span className="block text-sm text-muted-foreground">with {languageName[support]} help</span>
            </span>
            <span
              aria-hidden
              className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${value === target ? 'border-primary bg-primary text-primary-foreground' : ''}`}
            >
              {value === target && <Check className="size-4" strokeWidth={3} />}
            </span>
          </button>
        )
      })}
    </div>
  )
}
