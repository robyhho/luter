import type { Mode } from '../../shared/api'

export type Mood = 'idle' | 'connecting' | 'listening' | 'thinking' | 'talking' | 'confused' | 'happy'
export type Reaction = 'confused' | 'happy'
export type Mouth = 'closed' | 'small' | 'wide'

export type Phase = 'idle' | 'connecting' | 'reconnecting' | 'listening' | 'ready' | 'speaking' | 'paused' | 'error'

/** What the mascot shows for the session's phase. A short reaction wins while it lasts. */
export function moodFor(phase: Phase, reaction: Reaction | null): Mood {
  if (reaction) return reaction
  switch (phase) {
    case 'connecting':
    case 'reconnecting':
      return 'connecting'
    case 'listening':
      return 'listening'
    case 'speaking':
      return 'talking'
    default:
      return 'idle'
  }
}

const QUIET_MS = 700

/**
 * The app can't tell when the learner's turn ends, only the server can, so the mascot starts thinking once the
 * last line is the learner's and the mic has gone quiet.
 */
export function settle(mood: Mood, learnerSpokeLast: boolean, quietMs: number): Mood {
  if ((mood === 'listening' || mood === 'idle') && learnerSpokeLast && quietMs >= QUIET_MS) return 'thinking'
  return mood
}

/** The mouth for a voice level from 0 to 1, with a gap between opening and closing so it doesn't flutter. */
export function mouthFor(level: number, current: Mouth): Mouth {
  if (level >= (current === 'wide' ? 0.3 : 0.45)) return 'wide'
  if (level >= (current === 'closed' ? 0.14 : 0.08)) return 'small'
  return 'closed'
}

const HAN = /\p{Script=Han}/u
const WORDS = /\p{L}+/gu

/** How the mascot reacts to something the learner finished saying. */
export function learnerReaction(text: string, newWords: string[], mode: Mode): Reaction | null {
  if (newWords.some((w) => w && text.includes(w))) return 'happy'
  // In Mandarin practice, English means they're stuck (the tutor is told the same).
  if (mode === 'topic' && !HAN.test(text) && (text.match(WORDS)?.length ?? 0) >= 2) return 'confused'
  return null
}
