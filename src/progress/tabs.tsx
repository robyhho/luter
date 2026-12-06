import type { KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

export const tabId = (base: string, value: string) => `${base}-${value}-tab`
export const panelId = (base: string, value: string) => `${base}-${value}-panel`

/** A segmented control with tab semantics; the caller renders each panel with panelId and tabId. */
export function Tabs<T extends string>({
  base,
  label,
  value,
  options,
  onChange,
}: {
  base: string
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange(value: T): void
}) {
  function onKeyDown(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const i = options.findIndex((o) => o.value === value)
    const next = options[(i + step + options.length) % options.length].value
    onChange(next)
    document.getElementById(tabId(base, next))?.focus()
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex rounded-full bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          id={tabId(base, o.value)}
          aria-selected={o.value === value}
          aria-controls={panelId(base, o.value)}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-10 flex-1 rounded-full text-base font-medium text-muted-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
            o.value === value && 'bg-background text-foreground shadow-sm',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
