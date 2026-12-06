import type { QuickReviewSave, SessionSave } from '../../shared/api'
import { HttpError } from '../api'

const KEY = 'luter.outbox'
/** A save the server refuses this often won't be accepted however often it's retried. */
export const MAX_SEND_ATTEMPTS = 5

// Being offline, signed out, timed out, rate limited or a server fault says nothing about the save itself,
// so only a refusal of the save counts towards giving up on it.
function refused(err: unknown): boolean {
  return err instanceof HttpError && err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status)
}

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface OutboxEntry<T = SessionSave> {
  save: T
  /** False for a record taken mid-conversation when the page was hidden. */
  final: boolean
  attempts: number
}

/**
 * Saves waiting to reach the server, sessions and quick reviews each under their own key, kept in localStorage
 * so a failed save or a closed app loses nothing. The server saves an id only once, so a partial record must never be sent ahead of the final one:
 * a final record always replaces a partial one, a partial never replaces a final, and the final is written
 * here before it's sent. A conversation still going on in this page is held, so a flush can't send its
 * partial record ahead of the final one.
 */
export class Outbox<T extends { id: string } = SessionSave> {
  private held = new Set<string>()
  private flushing: Promise<boolean> | null = null

  constructor(
    private store: KeyValueStore,
    private key = KEY,
  ) {}

  hold(id: string): void {
    this.held.add(id)
  }

  release(id: string): void {
    this.held.delete(id)
  }

  entries(): OutboxEntry<T>[] {
    try {
      const parsed: unknown = JSON.parse(this.store.getItem(this.key) ?? '[]')
      return Array.isArray(parsed) ? (parsed as OutboxEntry<T>[]) : []
    } catch {
      return []
    }
  }

  put(save: T, final: boolean): void {
    const entries = this.entries()
    const i = entries.findIndex((e) => e.save.id === save.id)
    if (i >= 0 && entries[i].final && !final) return
    const entry = { save, final, attempts: 0 }
    if (i >= 0) entries[i] = entry
    else entries.push(entry)
    this.write(entries)
  }

  /** Saves a finished session and releases it, leaving it here to retry if that fails. True once the server has it. */
  async send(save: T, post: (s: T) => Promise<unknown>): Promise<boolean> {
    this.put(save, true)
    try {
      return await this.attempt(save, post)
    } finally {
      this.release(save.id)
    }
  }

  /** Retries everything waiting and not held, one at a time. True if any of it reached the server. */
  flush(post: (s: T) => Promise<unknown>): Promise<boolean> {
    this.flushing ??= this.flushAll(post).finally(() => (this.flushing = null))
    return this.flushing
  }

  private async flushAll(post: (s: T) => Promise<unknown>): Promise<boolean> {
    let sent = false
    for (const { save: { id } } of this.entries()) {
      // Read again: a final record may have replaced a partial one while earlier entries were sending.
      const entry = this.entries().find((e) => e.save.id === id)
      if (entry && !this.held.has(id) && (await this.attempt(entry.save, post))) sent = true
    }
    return sent
  }

  private async attempt(save: T, post: (s: T) => Promise<unknown>): Promise<boolean> {
    try {
      await post(save)
      this.write(this.entries().filter((e) => e.save.id !== save.id))
      return true
    } catch (err) {
      console.warn('[luter] save failed', this.key, save.id, err)
      if (!refused(err)) return false
      const entries = this.entries()
      const entry = entries.find((e) => e.save.id === save.id)
      if (entry) entry.attempts += 1
      this.write(entries.filter((e) => e.attempts < MAX_SEND_ATTEMPTS))
      return false
    }
  }

  private write(entries: OutboxEntry<T>[]): void {
    try {
      this.store.setItem(this.key, JSON.stringify(entries))
    } catch {
      // Storage blocked or full: the save is only lost if the send fails too.
    }
  }
}

// Read lazily: touching localStorage can throw when storage is blocked, which Outbox already absorbs.
const local: KeyValueStore = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
}

export const sessionOutbox = new Outbox(local)

export const reviewOutbox = new Outbox<QuickReviewSave>(local, 'luter.reviewOutbox')
