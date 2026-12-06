// What the home screen offers next, in words: a quick review when something is due, otherwise a conversation.
import type { Mode, ProgressEnglishItem, QuickReview, TopicSummary } from '../shared/api'
import type { ItemKind } from '../shared/english'
import { levelLabel, roleLabel, scenarioById, type InterviewChoice, type ScenarioId } from './scenarios'

export interface HomeInput {
  mode: Mode
  /** Null until the first quick review has loaded, from the server or the device. */
  review: QuickReview | null
  topicLabel: string | null
  /** New words the topic's plan brings; null until it has loaded. */
  newWords: number | null
  scenario: ScenarioId
  interview: InterviewChoice
  /** Kinds of the tracked items the next English conversation brings back; null until its plan has loaded. */
  resurfaced: ItemKind[] | null
}

export interface Step {
  kind: 'review' | 'talk'
  title: string
  detail: string
}

/** Ten to fifteen seconds a card. */
const SECONDS_PER_CARD = 12
const SESSION = 'about 10 minutes'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** "words", "phrases" or "phrases and words", for what a list of tracked English items holds. */
function englishNoun(kinds: ItemKind[], n: number): string {
  const set = new Set(kinds)
  if (set.size === 1) return plural(n, [...set][0])
  if (!set.has('phrase')) return plural(n, 'word')
  return `${n} phrases and words`
}

function reviewStep(review: QuickReview, mode: Mode, withDue: boolean): Step {
  const ids = new Map(review.items.map((i) => [`${i.kind}:${i.id}`, i]))
  const n = ids.size
  const what =
    mode === 'topic'
      ? plural(n, 'word')
      : englishNoun([...ids.values()].map((i) => (i.kind === 'english' ? i.itemKind : 'word')), n)
  const minutes = Math.max(1, Math.round((review.items.length * SECONDS_PER_CARD) / 60))
  const time = minutes === 1 ? 'About a minute' : `About ${minutes} minutes`
  const due = review.dueCount === 1 ? '1 is due a refresh' : `${review.dueCount} are due a refresh`
  return { kind: 'review', title: `Review ${what}`, detail: withDue ? `${time}. ${due}` : time }
}

const SCENARIO_TITLES: Record<Exclude<ScenarioId, 'interview'>, string> = {
  'small-talk': 'Practise small talk',
  meeting: 'Practise a work meeting',
  phone: 'Practise a phone call',
  disagree: 'Practise disagreeing politely',
}

function talkStep(input: HomeInput): Step {
  if (input.mode === 'topic') {
    const title = input.topicLabel ? `Talk about ${lowerFirst(input.topicLabel)}` : 'Start a conversation'
    const { newWords } = input
    const detail =
      newWords === null
        ? 'About 10 minutes'
        : newWords === 0
          ? `Practise what you know, ${SESSION}`
          : `${plural(newWords, 'new word')}, ${SESSION}`
    return { kind: 'talk', title, detail }
  }
  if (input.scenario === 'interview') {
    const { interview } = input
    return {
      kind: 'talk',
      title: `Mock interview: ${lowerFirst(roleLabel(interview))}, ${levelLabel(interview.level).toLowerCase()}`,
      detail: 'Six questions, then a written review',
    }
  }
  const back = input.resurfaced ?? []
  return {
    kind: 'talk',
    title: SCENARIO_TITLES[input.scenario],
    detail: back.length ? `Brings back ${englishNoun(back, back.length)}, ${SESSION}` : 'About 10 minutes',
  }
}

/**
 * Review comes first while anything is due, because a fading word is cheapest to save now. Otherwise the
 * conversation leads and a review of the weakest items, if there are any, is the smaller option.
 */
export function homeSteps(input: HomeInput): { primary: Step; secondary: Step | null } {
  const { review } = input
  const canReview = review !== null && review.items.length > 0
  if (canReview && review.dueCount > 0) return { primary: reviewStep(review, input.mode, true), secondary: talkStep(input) }
  return { primary: talkStep(input), secondary: canReview ? reviewStep(review, input.mode, false) : null }
}

const TOPIC_HINT = 'Your tutor speaks first: answer in Mandarin, or in English if you get stuck. Headphones help.'
const REVIEW_HINT = 'A quick review first, no conversation. Recall each one before you check, then say whether you got it.'

/** The words above the primary action describe what it starts, so a review isn't introduced as a conversation. */
export function homeHint(step: Step, mode: Mode, scenario: ScenarioId): string {
  if (step.kind === 'review') return REVIEW_HINT
  return mode === 'topic' ? TOPIC_HINT : scenarioById(scenario).hint
}

function list(names: string[]): string {
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Topics picked at onboarding, or whose words are all known since. */
export function mandarinKnowLine(topics: TopicSummary[]): string {
  const chat = topics.filter((t) => t.known || (t.progress.total > 0 && t.progress.known >= t.progress.total))
  if (chat.length === 0) return "You're just getting started"
  if (chat.length > 2) return `You can chat about ${chat.length} topics`
  return `You can chat about ${list(chat.map((t) => lowerFirst(t.label)))}`
}

export interface EnglishCounts {
  words: number
  phrases: number
  idioms: number
}

export function englishKnowLine(counts: EnglishCounts | null): string | null {
  if (!counts) return null
  const parts = [
    counts.phrases && plural(counts.phrases, 'phrase'),
    counts.words && plural(counts.words, 'word'),
    counts.idioms && plural(counts.idioms, 'idiom'),
  ].filter((p): p is string => Boolean(p))
  return parts.length ? `You're keeping ${list(parts)}` : "You haven't kept any phrases yet"
}

export function englishCounts(items: Pick<ProgressEnglishItem, 'kind'>[]): EnglishCounts {
  const count = (kind: ItemKind) => items.filter((i) => i.kind === kind).length
  return { words: count('word'), phrases: count('phrase'), idioms: count('idiom') }
}

const COUNTS_KEY = 'luter.englishCounts'

interface Storage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Lets the line show at once, and offline, while the counts load. */
export function cachedEnglishCounts(storage: Storage = localStorage): EnglishCounts | null {
  try {
    const c = JSON.parse(storage.getItem(COUNTS_KEY) ?? 'null') as Partial<EnglishCounts> | null
    return typeof c?.words === 'number' && typeof c.phrases === 'number' && typeof c.idioms === 'number'
      ? { words: c.words, phrases: c.phrases, idioms: c.idioms }
      : null
  } catch {
    return null
  }
}

export function rememberEnglishCounts(counts: EnglishCounts, storage: Storage = localStorage): void {
  try {
    storage.setItem(COUNTS_KEY, JSON.stringify(counts))
  } catch {
    // Storage blocked or full: the line waits for the server next time.
  }
}
