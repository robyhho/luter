// A single word or phrase read aloud by the phone's own voices: offline, free and instant, unlike a Live session.

export type SpeechLang = 'zh-CN' | 'en-GB'

type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>

const tag = (lang: string) => lang.replace('_', '-').toLowerCase()
// Cantonese voices read characters with Cantonese sounds, which would teach the wrong word.
const CANTONESE = /^(yue|zh-(hk|mo))/
// Apple's Eloquence voices, listed for every language, sound robotic next to the regular ones.
const ELOQUENCE = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/

/** The voice that will sound most natural: the exact language first, then Premium, Enhanced and regular voices, then one on the phone. */
export function pickVoice<V extends VoiceInfo>(voices: V[], lang: SpeechLang): V | null {
  const want = tag(lang)
  const base = want.split('-')[0]
  let best: { voice: V; score: number } | null = null
  for (const voice of voices) {
    const have = tag(voice.lang)
    if (base === 'zh' && CANTONESE.test(have)) continue
    const match = have === want ? 2 : have.split('-')[0] === base ? 1 : 0
    if (!match) continue
    const quality = /premium/i.test(voice.name) ? 3 : /enhanced/i.test(voice.name) ? 2 : ELOQUENCE.test(voice.name) ? 0 : 1
    const score = match * 100 + quality * 10 + Number(voice.localService)
    if (!best || score > best.score) best = { voice, score }
  }
  return best?.voice ?? null
}

const supported = () => typeof speechSynthesis !== 'undefined'

// A learner hears a new Mandarin word better a little slower than the voice's natural pace.
const RATE: Record<SpeechLang, number> = { 'zh-CN': 0.8, 'en-GB': 0.95 }

export function speak(text: string, lang: SpeechLang): boolean {
  if (!supported()) return false
  speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = RATE[lang]
  const voice = pickVoice(speechSynthesis.getVoices(), lang)
  if (voice) utterance.voice = voice
  speechSynthesis.speak(utterance)
  return true
}

export function stopSpeaking(): void {
  if (supported()) speechSynthesis.cancel()
}

/**
 * iOS only lets a page speak once speech has started inside a tap, and the first card is shown after the cards
 * are ready, too late for the tap that opened the review. An empty utterance in that tap unlocks it, and asking
 * for the voices starts them loading in browsers that fetch them lazily.
 */
export function unlockSpeech(): void {
  if (!supported()) return
  speechSynthesis.getVoices()
  speechSynthesis.speak(new SpeechSynthesisUtterance(''))
}
