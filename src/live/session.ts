import type { Line } from './tutor'

// Pure pieces of Live session handling, kept apart from the socket and audio so they can be tested.

const QUOTA = /quota|resource[_ ]exhausted|rate.?limit|\b429\b/i

export const QUOTA_MESSAGE = "The free tier is out of conversations for now. Try again in a while."

export function isQuotaRefusal(text: string): boolean {
  return QUOTA.test(text)
}

export type Failure =
  | { code: number; reason: string; everLive: boolean }
  | { message: string }

/** A sentence for the status line from a socket close or a thrown error. */
export function describeFailure(f: Failure): string {
  if ('message' in f) return isQuotaRefusal(f.message) ? QUOTA_MESSAGE : f.message
  if (isQuotaRefusal(f.reason)) return QUOTA_MESSAGE
  let text = `Connection closed (${f.code}${f.reason ? `: ${f.reason}` : ''})`
  if (!f.everLive && !f.reason) {
    text += '. It never connected: check the model name and that the free tier has quota left.'
  }
  return text
}

/** Reads a protobuf JSON duration such as "12s" or "1.5s" as milliseconds. */
export function parseDuration(value: string | undefined): number | undefined {
  const match = value?.match(/^(\d+(?:\.\d+)?)s$/)
  return match ? Math.round(parseFloat(match[1]) * 1000) : undefined
}

const SEED_TURN_CHARS = 300

/**
 * Text that starts a replacement session when resumption fails, so the tutor
 * carries on instead of greeting the learner again.
 */
export function resumeSeed(lines: Line[], turns: number): string {
  const recent = lines.slice(-turns).map((l) => {
    const text = l.text.length > SEED_TURN_CHARS ? `${l.text.slice(0, SEED_TURN_CHARS)}…` : l.text
    return `${l.who === 'you' ? 'Learner' : 'You'}: ${text}`
  })
  return [
    '(The call dropped and has just reconnected. Do not greet the learner again.',
    ...(recent.length ? ['This is how the conversation ended:', ...recent] : []),
    'Carry on naturally from there, in the same role and language.)',
  ].join('\n')
}

/** Calls onIdle once when touch() hasn't been called for timeoutMs. */
export class IdleWatch {
  private last = 0
  private timer?: ReturnType<typeof setInterval>

  constructor(
    private timeoutMs: number,
    private onIdle: () => void,
    private now: () => number = () => performance.now(),
  ) {}

  start(): void {
    this.stop()
    this.last = this.now()
    this.timer = setInterval(() => {
      if (this.now() - this.last < this.timeoutMs) return
      this.stop()
      this.onIdle()
    }, 1000)
  }

  touch(): void {
    this.last = this.now()
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
  }
}
