/** A server answer kept on the device, so progress and history open offline with what was last loaded. */
export interface Saved<T> {
  savedAt: string
  value: T
}

interface Storage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function readSaved<T>(key: string, isValue: (v: unknown) => v is T, storage: Storage = localStorage): Saved<T> | null {
  try {
    const parsed = JSON.parse(storage.getItem(key) ?? 'null') as Partial<Saved<unknown>> | null
    if (typeof parsed?.savedAt !== 'string' || !isValue(parsed.value)) return null
    return { savedAt: parsed.savedAt, value: parsed.value }
  } catch {
    return null
  }
}

export function writeSaved<T>(key: string, value: T, now = new Date(), storage: Storage = localStorage): Saved<T> {
  const saved = { savedAt: now.toISOString(), value }
  try {
    storage.setItem(key, JSON.stringify(saved))
  } catch {
    // Storage blocked or full: this screen still has it, only offline opening misses out.
  }
  return saved
}

/** Calendar days between two moments in local time: 0 for today, 1 for yesterday. */
export function daysAgo(date: Date, now = new Date()): number {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.round((midnight(now) - midnight(date)) / 86_400_000)
}

export function clock(date: Date): string {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/** "today at 14:05", "yesterday at 09:30" or "1 December at 20:00", to finish "Showing what was saved …". */
export function savedOn(iso: string, now = new Date()): string {
  const date = new Date(iso)
  const ago = daysAgo(date, now)
  const day =
    ago === 0
      ? 'today'
      : ago === 1
        ? 'yesterday'
        : date.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
          })
  return `${day} at ${clock(date)}`
}
