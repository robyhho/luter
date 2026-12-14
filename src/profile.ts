import type { Language, Me, Profile, TopicSummary } from '../shared/api'

export const languageName: Record<Language, string> = { zh: 'Mandarin', en: 'English' }

/** Each target language comes with one way of practising: Mandarin by topic, English as a free chat. */
export function profileFor(target: Language): Profile {
  return target === 'zh'
    ? { targetLanguage: 'zh', supportLanguage: 'en', mode: 'topic' }
    : { targetLanguage: 'en', supportLanguage: 'zh', mode: 'fluency' }
}

export function orderTopics(topics: TopicSummary[]): TopicSummary[] {
  return [...topics.filter((t) => t.known), ...topics.filter((t) => !t.known)]
}

export function defaultTopic(ordered: TopicSummary[], last: string | null): string | null {
  if (last && ordered.some((t) => t.id === last)) return last
  return (ordered.find((t) => t.known) ?? ordered[0])?.id ?? null
}

/** Enough chips to choose from without pushing the main button out of thumb reach. */
export const COLLAPSED_TOPICS = 4

export function pickerTopics(ordered: TopicSummary[], selected: string | null, expanded: boolean): TopicSummary[] {
  if (expanded) return ordered
  const known = ordered.filter((t) => t.known)
  const shown = (known.length ? known : ordered).slice(0, COLLAPSED_TOPICS)
  const chosen = ordered.find((t) => t.id === selected)
  return chosen && !shown.includes(chosen) ? [...shown, chosen] : shown
}

const CACHE_KEY = 'luter.profile'

export interface CachedProfile {
  me: Me
  topics: TopicSummary[]
}

/** Lets a returning learner see their own main screen at once while the real profile loads. */
export function cachedProfile(): CachedProfile | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as CachedProfile | null
    if (typeof parsed?.me?.email !== 'string' || !Array.isArray(parsed.me.knownTopicIds) || !Array.isArray(parsed.topics))
      return null
    return parsed
  } catch {
    return null
  }
}

/**
 * Whether what's kept on this device may belong to someone other than the learner now signed in.
 * With no cached profile there's no telling whose it is. Old accounts keep the email's casing they were made with.
 */
export function belongsToSomeoneElse(cachedEmail: string | undefined, signedInEmail: string): boolean {
  return cachedEmail?.toLowerCase() !== signedInEmail.toLowerCase()
}

/** Clears everything Luter keeps on this device, so whoever signs in next starts clean. */
export function forgetLocalData(storage: Storage = localStorage): void {
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => !!k?.startsWith('luter.'))
    for (const key of keys) storage.removeItem(key)
  } catch {
    // Storage blocked: there's nothing kept to clear.
  }
}

export function rememberProfile(me: Me, topics: TopicSummary[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ me, topics } satisfies CachedProfile))
  } catch {
    // Storage blocked or full: the next start just waits for the server.
  }
}
