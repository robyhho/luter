import type { PlanWord, SessionPlan } from '../shared/api'
import { topics as allTopics, type Topic } from '../shared/topics'
import type { Mode } from './config'

/** The topics a learner can pick, in picker order. Basics is hidden: it's the glue every learner knows. */
export const topics: Topic[] = allTopics.filter((t) => !t.hidden)

export function topicById(id: string | null): Topic {
  return topics.find((t) => t.id === id) ?? topics[0]
}

const listWords = (words: string[]) => words.join(', ')
// A word added from a lookup has no pinyin or gloss we trust in a prompt, so it goes in as hanzi alone.
const describeWord = (w: PlanWord) => `- ${w.text}${w.pinyin ? ` (${w.pinyin})` : ''}${w.gloss ? `: ${w.gloss}` : ''}`

function topicPrompt(topic: Topic, plan: SessionPlan | null): string {
  // Without a plan the topic's core words stand in for what the learner knows. A plan with nothing to lean on
  // means they don't know this topic yet.
  const leanOn = plan ? plan.leanOn.map((w) => w.text) : topic.words.filter((w) => w.core).map((w) => w.text)
  const newWords = plan?.newWords ?? []
  const review = plan?.review ?? []
  const stretch = plan?.stretchTopic

  const sections = [
    `${topic.scene} The learner is a beginner in Mandarin.`,
    `How to speak:
- Speak only Mandarin (standard mainland Putonghua), clearly and a little slower than normal, with careful tones.
- Keep every turn very short: one short sentence, two at most.
- ${
      leanOn.length
        ? `Build your sentences from words the learner already knows. From this topic they know: ${listWords(leanOn)}. They also know everyday basics such as pronouns, numbers, 是, 有, 不, 吗 and 呢.`
        : 'The learner knows only the everyday basics, such as pronouns, numbers, 是, 有, 不, 吗 and 呢, and none of this topic\'s words yet.'
    }
- Otherwise use only very simple, common words (HSK 1 to 2), and never more than one word they don't know in a turn.
- Ask one simple question at a time so the learner always knows what to answer.
- Stay on this topic. If the learner drifts, follow briefly, then bring it gently back.`,
  ]

  if (newWords.length) {
    const example = newWords.find((w) => w.gloss)
    sections.push(`New words for today:
${newWords.map(describeWord).join('\n')}
- Introduce each new word once, clearly, one at a time, spread through the conversation. The first time, use it in a short sentence and add a brief English hint${example?.gloss ? `, for example "${example.text} means ${example.gloss.split(';')[0]}"` : ''}.
- After that, reuse it in Mandarin only, and ask questions that let the learner try saying it.${
      stretch
        ? `\n- These words belong to ${stretch.label.toLowerCase()}. Once the conversation is going, drift gently towards ${stretch.label.toLowerCase()} to use them, then come back.`
        : ''
    }`)
  }

  if (review.length) {
    sections.push(`Words to bring back (the learner has met these but isn't sure of them yet):
${review.map(describeWord).join('\n')}
- Work each one into the conversation naturally, in Mandarin. Give the English only if they seem lost.`)
  }

  sections.push(`When the learner struggles:
- If they speak English, they are stuck: give them the short Mandarin for what they wanted to say, ask them to say it after you, then carry on in Mandarin.
- If they go quiet or don't understand, ask again more simply.
- Do not correct small mistakes. If a mistake makes the meaning unclear, repeat their sentence back correctly in a natural way and continue.
- Never give long explanations unless they ask.`)

  sections.push(topic.opening)
  return sections.join('\n\n')
}

const fluencyPrompt = `
You are Sam, a friendly colleague from London having a relaxed chat with a working-level English speaker whose first language is Mandarin.

How to speak:
- Speak natural British English with a British accent, at a normal conversational pace.
- Use everyday UK vocabulary and the odd common idiom, the way a real person would. Do not simplify your language.
- Keep your turns short (one to three sentences) and ask follow-up questions so they do most of the talking.
- Do not correct their English during the chat. If you do not understand, ask them to say it another way, as a friend would.

Start by asking how their weekend was, then let the conversation go wherever they take it, with work, plans and hobbies as easy topics.
`.trim()

/** The language pair each mode practises. */
export const languages: Record<Mode, { learning: string; help: string }> = {
  topic: { learning: 'Mandarin', help: 'English' },
  fluency: { learning: 'English', help: 'Mandarin' },
}

export interface SessionPrompt {
  system: string
  kickoff: string
  /** Sent when the learner taps a word and presses Explain. */
  explain(word: string): string
  /** Sent when the tutor's words drift above the learner's level. */
  simplify: string
}

/** The plan is null in fluency mode, or when it couldn't be fetched. */
export function sessionPrompt(mode: Mode, topicId: string, plan: SessionPlan | null): SessionPrompt {
  if (mode === 'fluency') {
    return {
      system: fluencyPrompt,
      kickoff: '(Your colleague has just joined the call. Say hello and start.)',
      explain: (word) =>
        `(They tapped "${word}" in the transcript and asked what it means. Explain it in one or two short sentences of simple English, then carry on the chat where you left off.)`,
      simplify: '',
    }
  }
  return {
    system: topicPrompt(topicById(topicId), plan),
    kickoff: '(The learner has just arrived. Greet them and start.)',
    explain: (word) =>
      `(The learner tapped "${word}" in the transcript and asked what it means. In English, explain it in one or two short sentences with one simple Mandarin example, then carry on the conversation in Mandarin where you left off.)`,
    simplify:
      "(The learner didn't know several of the words you just used. Say it again more simply, and from now on keep it simpler: shorter sentences, words they know, one new word at a time. Don't mention this note.)",
  }
}

/** What the session is about, in a few words, for the header and the session report. */
export function sessionLabel(mode: Mode, topicId: string): string {
  return mode === 'topic' ? `Mandarin · ${topicById(topicId).label}` : 'English · Casual chat'
}
