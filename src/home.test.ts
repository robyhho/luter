import { describe, expect, it } from 'vitest'
import type { EnglishReviewItem, QuickReview, TopicSummary, WordReviewItem } from '../shared/api'
import { defaultInterview } from './scenarios'
import { cachedEnglishCounts, englishCounts, englishKnowLine, homeHint, homeSteps, mandarinKnowLine, rememberEnglishCounts, type HomeInput } from './home'

function word(id: number, direction: WordReviewItem['direction'] = 'hear_meaning', due = true): WordReviewItem {
  return { kind: 'word', id, direction, text: '茶', pinyin: 'chá', gloss: 'tea', state: 'learning', due }
}

function english(id: number, itemKind: EnglishReviewItem['itemKind'], due = true): EnglishReviewItem {
  return {
    kind: 'english',
    id,
    itemKind,
    direction: itemKind === 'phrase' ? 'said_better' : 'text_meaning',
    text: 'look forward to',
    said: itemKind === 'phrase' ? 'look forward to meet' : null,
    meaning: '期待',
    due,
  }
}

const fiveWords: QuickReview = {
  items: [1, 2, 3, 4, 5].flatMap((id) => [word(id)]).concat([1, 2, 3, 4, 5].map((id) => word(id, 'meaning_say'))),
  dueCount: 3,
}

const topicBase: HomeInput = {
  mode: 'topic',
  review: null,
  topicLabel: 'Ordering food',
  newWords: 2,
  scenario: 'small-talk',
  interview: defaultInterview,
  resurfaced: null,
}

const fluencyBase: HomeInput = { ...topicBase, mode: 'fluency', topicLabel: null, newWords: null }

describe('homeSteps', () => {
  it('puts the review first when words are due, counting the words it shows and naming the due ones', () => {
    const { primary, secondary } = homeSteps({ ...topicBase, review: fiveWords })
    expect(primary).toEqual({ kind: 'review', title: 'Review 5 words', detail: 'About 2 minutes. 3 are due a refresh' })
    expect(secondary).toEqual({ kind: 'talk', title: 'Talk about ordering food', detail: '2 new words, about 10 minutes' })
  })

  it('says how many are due even when that is more than one review shows', () => {
    expect(homeSteps({ ...topicBase, review: { ...fiveWords, dueCount: 8 } }).primary.detail).toBe(
      'About 2 minutes. 8 are due a refresh',
    )
  })

  it('uses the singular for one word, due or shown', () => {
    const one: QuickReview = { items: [word(1), word(1, 'meaning_say')], dueCount: 1 }
    expect(homeSteps({ ...topicBase, review: one }).primary).toEqual({
      kind: 'review',
      title: 'Review 1 word',
      detail: 'About a minute. 1 is due a refresh',
    })
  })

  it('puts a conversation first when nothing is due, with the review as the smaller option', () => {
    const { primary, secondary } = homeSteps({ ...topicBase, review: { ...fiveWords, dueCount: 0 } })
    expect(primary).toEqual({ kind: 'talk', title: 'Talk about ordering food', detail: '2 new words, about 10 minutes' })
    expect(secondary).toEqual({ kind: 'review', title: 'Review 5 words', detail: 'About 2 minutes' })
  })

  it('offers only a conversation to a first-time learner with nothing to review', () => {
    expect(homeSteps({ ...topicBase, review: { items: [], dueCount: 0 } })).toEqual({
      primary: { kind: 'talk', title: 'Talk about ordering food', detail: '2 new words, about 10 minutes' },
      secondary: null,
    })
    expect(homeSteps(topicBase).secondary).toBeNull()
  })

  it('never offers a review whose due cards were all answered already', () => {
    expect(homeSteps({ ...topicBase, review: { items: [], dueCount: 4 } }).primary.kind).toBe('talk')
  })

  it('says what the conversation brings before the plan is in, and when it brings no new words', () => {
    expect(homeSteps({ ...topicBase, newWords: null }).primary.detail).toBe('About 10 minutes')
    expect(homeSteps({ ...topicBase, newWords: 0 }).primary.detail).toBe('Practise what you know, about 10 minutes')
    expect(homeSteps({ ...topicBase, newWords: 1 }).primary.detail).toBe('1 new word, about 10 minutes')
    expect(homeSteps({ ...topicBase, topicLabel: null }).primary.title).toBe('Start a conversation')
  })

  it('names the English scenario as the conversation', () => {
    const title = (scenario: HomeInput['scenario']) => homeSteps({ ...fluencyBase, scenario }).primary.title
    expect(title('small-talk')).toBe('Practise small talk')
    expect(title('meeting')).toBe('Practise a work meeting')
    expect(title('phone')).toBe('Practise a phone call')
    expect(title('disagree')).toBe('Practise disagreeing politely')
    expect(title('interview')).toBe('Mock interview: consumer insight analyst, mid-level')
    expect(
      homeSteps({ ...fluencyBase, scenario: 'interview', interview: { ...defaultInterview, role: 'data-analyst', level: 'senior' } })
        .primary,
    ).toEqual({ kind: 'talk', title: 'Mock interview: data analyst, senior', detail: 'Six questions, then a written review' })
    expect(
      homeSteps({
        ...fluencyBase,
        scenario: 'interview',
        interview: { role: 'custom', level: 'junior', jobDescription: 'x'.repeat(300) },
      }).primary.title,
    ).toBe('Mock interview: your job description, junior')
  })

  it('says which earlier English items a conversation brings back', () => {
    const detail = (resurfaced: HomeInput['resurfaced']) => homeSteps({ ...fluencyBase, resurfaced }).primary.detail
    expect(detail(null)).toBe('About 10 minutes')
    expect(detail([])).toBe('About 10 minutes')
    expect(detail(['phrase', 'phrase', 'phrase'])).toBe('Brings back 3 phrases, about 10 minutes')
    expect(detail(['word'])).toBe('Brings back 1 word, about 10 minutes')
    expect(detail(['phrase', 'word', 'idiom'])).toBe('Brings back 3 phrases and words, about 10 minutes')
  })

  it('names English review items by what they are', () => {
    const review = (kinds: EnglishReviewItem['itemKind'][]): QuickReview => ({
      items: kinds.map((k, i) => english(i + 1, k)),
      dueCount: kinds.length,
    })
    const title = (kinds: EnglishReviewItem['itemKind'][]) => homeSteps({ ...fluencyBase, review: review(kinds) }).primary.title
    expect(title(['phrase', 'phrase'])).toBe('Review 2 phrases')
    expect(title(['word'])).toBe('Review 1 word')
    expect(title(['idiom', 'idiom'])).toBe('Review 2 idioms')
    expect(title(['phrase', 'word', 'idiom', 'phrase'])).toBe('Review 4 phrases and words')
    expect(homeSteps({ ...fluencyBase, review: review(Array(10).fill('phrase')) }).primary.detail).toBe(
      'About 2 minutes. 10 are due a refresh',
    )
  })
})

function topic(label: string, known: boolean, knownWords: number, total: number): TopicSummary {
  return { id: label.toLowerCase(), label, known, progress: { known: knownWords, total } }
}

describe('homeHint', () => {
  it('describes the review when the review is the primary action, not a conversation', () => {
    const { primary } = homeSteps({ ...topicBase, review: fiveWords })
    const hint = homeHint(primary, 'topic', 'small-talk')
    expect(hint).toMatch(/^A quick review/)
    expect(hint).not.toMatch(/tutor/i)
  })

  it('describes the conversation when that comes first', () => {
    const { primary } = homeSteps(topicBase)
    expect(homeHint(primary, 'topic', 'small-talk')).toMatch(/^Your tutor speaks first/)
    expect(homeHint(homeSteps(fluencyBase).primary, 'fluency', 'phone')).toMatch(/broadband/)
  })
})

describe('mandarinKnowLine', () => {
  it('names the topics the learner can chat about, and counts them past two', () => {
    expect(mandarinKnowLine([topic('Ordering food', true, 30, 42)])).toBe('You can chat about ordering food')
    expect(mandarinKnowLine([topic('Ordering food', true, 30, 42), topic('Family', true, 20, 30), topic('Weather', false, 0, 20)])).toBe(
      'You can chat about ordering food and family',
    )
    expect(
      mandarinKnowLine([topic('Ordering food', true, 1, 2), topic('Family', true, 1, 2), topic('Classes', true, 1, 2)]),
    ).toBe('You can chat about 3 topics')
  })

  it('counts a topic the learner has made their own since onboarding', () => {
    expect(mandarinKnowLine([topic('Ordering food', true, 30, 42), topic('Weather', false, 20, 20)])).toBe(
      'You can chat about ordering food and weather',
    )
  })

  it('has something to say before any topic is known', () => {
    expect(mandarinKnowLine([topic('Ordering food', false, 0, 42)])).toBe("You're just getting started")
  })
})

describe('englishKnowLine', () => {
  it('counts what the learner is keeping, by kind', () => {
    expect(englishKnowLine({ words: 12, phrases: 5, idioms: 1 })).toBe("You're keeping 5 phrases, 12 words and 1 idiom")
    expect(englishKnowLine({ words: 0, phrases: 1, idioms: 0 })).toBe("You're keeping 1 phrase")
    expect(englishKnowLine({ words: 3, phrases: 0, idioms: 2 })).toBe("You're keeping 3 words and 2 idioms")
  })

  it('says how the list starts when it is empty, and nothing before it has loaded', () => {
    expect(englishKnowLine({ words: 0, phrases: 0, idioms: 0 })).toBe("You haven't kept any phrases yet")
    expect(englishKnowLine(null)).toBeNull()
  })
})

describe('englishCounts', () => {
  const item = (id: number, kind: 'word' | 'phrase' | 'idiom') => ({
    id,
    kind,
    text: 'x',
    said: null,
    meaning: null,
    firstAt: '2026-12-01T00:00:00.000Z',
    lastAt: '2026-12-01T00:00:00.000Z',
    times: 1,
  })

  it('counts tracked items by kind', () => {
    expect(englishCounts([item(1, 'word'), item(2, 'phrase'), item(3, 'word'), item(4, 'idiom')])).toEqual({ words: 2, phrases: 1, idioms: 1 })
  })

  it('keeps the counts on the device for an offline start, surviving broken storage', () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
    expect(cachedEnglishCounts(store)).toBeNull()
    rememberEnglishCounts({ words: 2, phrases: 1, idioms: 0 }, store)
    expect(cachedEnglishCounts(store)).toEqual({ words: 2, phrases: 1, idioms: 0 })
    store.setItem('luter.englishCounts', '{"words":"2"}')
    expect(cachedEnglishCounts(store)).toBeNull()
    store.setItem('luter.englishCounts', 'nope')
    expect(cachedEnglishCounts(store)).toBeNull()
  })
})
