import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveServerMessage } from '@google/genai'
import type { SessionPlan, SessionSave } from '../../shared/api'
import { NetworkError, fetchLiveToken, reviewTurn, saveSession, translate } from '../api'
import { startMic } from '../audio/mic'
import { sessionPrompt } from '../prompts'
import { defaultInterview, type ScenarioId } from '../scenarios'
import type { FluencyPlan } from '../../shared/english'
import { sessionOutbox } from './outbox'
import { Tutor, type Line, type TurnTaking, type TutorEvents } from './tutor'

interface FakeSession {
  sendRealtimeInput: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
  onmessage(m: LiveServerMessage): void
  onclose(e: Partial<CloseEvent>): void
  config: { realtimeInputConfig?: unknown; sessionResumption?: unknown; systemInstruction?: unknown }
}

const sessions: FakeSession[] = []
const players: { playing: boolean; enqueued: string[]; finish(): void }[] = []

vi.mock('@google/genai', () => ({
  Modality: { AUDIO: 'AUDIO' },
  StartSensitivity: { START_SENSITIVITY_LOW: 'START_SENSITIVITY_LOW' },
  GoogleGenAI: class {
    live = {
      connect: async ({ callbacks, config }: { callbacks: Pick<FakeSession, 'onmessage' | 'onclose'>; config: FakeSession['config'] }) => {
        const session = { sendRealtimeInput: vi.fn(), close: vi.fn(), onmessage: callbacks.onmessage, onclose: callbacks.onclose, config }
        sessions.push(session)
        return session
      },
    }
  },
}))
vi.mock('../audio/mic', () => ({ startMic: vi.fn(async () => ({ stop() {} })) }))
vi.mock('../audio/player', () => ({
  PcmPlayer: class {
    output = { connect() {} }
    playing = false
    enqueued: string[] = []
    constructor(
      _ctx: unknown,
      private onPlayingChange: (playing: boolean) => void = () => {},
    ) {
      players.push(this)
    }
    enqueue(b64: string) {
      this.enqueued.push(b64)
      if (!this.playing) this.onPlayingChange(true)
      this.playing = true
      return 0
    }
    clear() {
      this.finish()
    }
    finish() {
      if (this.playing) this.onPlayingChange(false)
      this.playing = false
    }
  },
}))
vi.mock('../device', () => ({ keepScreenAwake: () => () => {}, setAudioSession() {} }))
vi.mock('../api', async (actual) => ({
  ...(await actual<typeof import('../api')>()),
  fetchLiveToken: vi.fn(async () => 'token'),
  saveSession: vi.fn(async () => ({ saved: true })),
  translate: vi.fn(async (text: string) => ({ translation: `EN ${text}` })),
  reviewTurn: vi.fn(async () => ({ card: null })),
}))

// 我 你 吃 什么 米饭 茶 要 喝 好 吗 are known; 饺子 包子 面条 are topic words the learner doesn't know.
const plan: SessionPlan = {
  topic: { id: 'food', label: 'Ordering food' },
  vocabulary: ['我', '你', '吃', '什么', '米饭', '茶', '要', '喝', '好', '吗'].map((text) => ({ text, state: 'known' as const })),
  leanOn: [],
  review: [],
  newWords: [],
}
const known = '你要吃什么米饭'
const veryLow = '你要饺子包子面条'
const simplify = sessionPrompt('topic', 'food', plan).simplify

const windowListeners = new Map<string, () => void>()
const documentListeners = new Map<string, () => void>()
const store = new Map<string, string>()
const doc = {
  visibilityState: 'visible',
  addEventListener: (type: string, fn: () => void) => documentListeners.set(type, fn),
  removeEventListener: (type: string) => documentListeners.delete(type),
}

let lines: Line[] = []
let logs: string[] = []
let rating = false
let ended: Parameters<TutorEvents['ended']>[0][] = []
let replaying: number | null = null
const events: TutorEvents = {
  status() {},
  transcript: (l) => (lines = l),
  latency() {},
  log: (m) => logs.push(m),
  speaking() {},
  audio() {},
  paused() {},
  drift() {},
  saved() {},
  rating: (open) => (rating = open),
  ended: (c) => ended.push(c),
  replaying: (id) => (replaying = id),
}

beforeEach(() => {
  vi.useFakeTimers()
  sessions.length = 0
  players.length = 0
  lines = []
  logs = []
  rating = false
  ended = []
  replaying = null
  store.clear()
  windowListeners.clear()
  documentListeners.clear()
  doc.visibilityState = 'visible'
  vi.mocked(saveSession).mockClear().mockImplementation(async () => ({ saved: true }))
  vi.mocked(fetchLiveToken).mockClear().mockImplementation(async () => 'token')
  vi.mocked(translate).mockClear()
  vi.mocked(reviewTurn).mockClear()
  vi.stubGlobal('AudioContext', class {
    currentTime = 0
    resume = async () => {}
    close = async () => {}
    createMediaStreamDestination = () => ({ stream: {} })
  })
  vi.stubGlobal('addEventListener', (type: string, fn: () => void) => windowListeners.set(type, fn))
  vi.stubGlobal('removeEventListener', (type: string) => windowListeners.delete(type))
  vi.stubGlobal('document', doc)
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function live(turnTaking?: TurnTaking): Promise<Tutor> {
  const tutor = new Tutor(events)
  await tutor.start({ mode: 'topic', topic: 'food', model: 'm', voice: 'v', target: 'zh', support: 'en', plan: Promise.resolve(plan), turnTaking })
  current().onmessage({ setupComplete: {} } as LiveServerMessage)
  return tutor
}

const current = () => sessions[sessions.length - 1]
const send = (serverContent: LiveServerMessage['serverContent']) => current().onmessage({ serverContent } as LiveServerMessage)
const audio = () => send({ modelTurn: { parts: [{ inlineData: { data: 'AAAA', mimeType: 'audio/pcm' } }] } })
const tutorSays = (text: string) => send({ outputTranscription: { text } })
const learnerSays = (text: string) => send({ inputTranscription: { text } })
const turnComplete = () => send({ turnComplete: true })
const nudgesSent = () => sessions.flatMap((s) => s.sendRealtimeInput.mock.calls).filter(([m]) => m.text === simplify).length
const outbox = () => sessionOutbox.entries().map((e) => [e.save.turns.length, e.final])
const grace = () => vi.advanceTimersByTimeAsync(1000)
const micChunk = () => vi.mocked(startMic).mock.calls.at(-1)![1]({ pcm: new ArrayBuffer(4), rms: 0.1 })
const sent = () => current().sendRealtimeInput.mock.calls.map(([m]) => Object.keys(m)[0])
const audioSent = () => sent().filter((k) => k === 'audio').length
const tutorFinishesPlaying = () => (players[players.length - 1].playing = false)

describe('Tutor transcript', () => {
  it('keeps a tutor line whole when a learner chunk lands in the middle of it', async () => {
    await live()
    audio()
    tutorSays('你好，')
    learnerSays('我')
    tutorSays('你要吃什么？')
    learnerSays('要米饭')
    expect(lines.map((l) => [l.who, l.text])).toEqual([
      ['tutor', '你好，你要吃什么？'],
      ['you', '我要米饭'],
    ])
  })

  it('adds tutor text that arrives after turnComplete to that turn, then measures and translates it once', async () => {
    await live()
    audio()
    tutorSays('你要')
    turnComplete()
    tutorSays('吃什么米饭？')
    expect(translate).not.toHaveBeenCalled()
    await grace()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ text: '你要吃什么米饭？', done: true, knownShare: 1, translation: 'EN 你要吃什么米饭？' })
    expect(translate).toHaveBeenCalledOnce()
  })

  it('measures and translates a finished line again when more of it arrives', async () => {
    await live()
    audio()
    tutorSays(known)
    turnComplete()
    await grace()
    tutorSays('饺子包子面条')
    await grace()
    expect(lines).toHaveLength(1)
    expect(lines[0].knownShare).toBeLessThan(1)
    expect(lines[0].translation).toBe(`EN ${known}饺子包子面条`)
    expect(translate).toHaveBeenCalledTimes(2)
  })

  it('starts a new line when the tutor starts a new turn', async () => {
    await live()
    audio()
    tutorSays('你好')
    turnComplete()
    learnerSays('你好')
    audio()
    tutorSays('你要什么？')
    expect(lines.map((l) => [l.who, l.text])).toEqual([
      ['tutor', '你好'],
      ['you', '你好'],
      ['tutor', '你要什么？'],
    ])
    expect(lines[0].done).toBe(true)
  })
})

describe('Tutor simplify nudge', () => {
  it('sends a nudge after a tutor turn that was too hard', async () => {
    await live()
    audio()
    tutorSays(veryLow)
    turnComplete()
    await grace()
    expect(nudgesSent()).toBe(1)
  })

  it('holds a nudge due while reconnecting and sends it on the new session after its next turn', async () => {
    const tutor = await live()
    audio()
    tutorSays(veryLow)
    tutor.testReconnect(false)
    await vi.waitFor(() => expect(sessions).toHaveLength(2))
    expect(nudgesSent()).toBe(0)

    current().onmessage({ setupComplete: {} } as LiveServerMessage)
    audio()
    tutorSays(known)
    turnComplete()
    await grace()
    expect(current().sendRealtimeInput).toHaveBeenCalledWith({ text: simplify })
    expect(nudgesSent()).toBe(1)
  })

  it("doesn't nudge after an interruption, while the learner is talking, but after the next turn", async () => {
    await live()
    audio()
    tutorSays(veryLow)
    send({ interrupted: true })
    await grace()
    expect(nudgesSent()).toBe(0)

    learnerSays('我要米饭')
    audio()
    tutorSays(known)
    turnComplete()
    await grace()
    expect(nudgesSent()).toBe(1)
  })
})

describe('Tutor stopped while starting', () => {
  it('closes a mic that opens after End was tapped, and never connects', async () => {
    let openMic!: () => void
    const mic = { stop: vi.fn() }
    vi.mocked(startMic).mockImplementationOnce(() => new Promise((resolve) => (openMic = () => resolve(mic))))
    const statuses: string[] = []
    const tutor = new Tutor({ ...events, status: (s) => statuses.push(s) })
    const started = tutor.start({ mode: 'fluency', topic: '', model: 'm', voice: 'v', target: 'en', support: 'zh' })
    await vi.advanceTimersByTimeAsync(0)
    tutor.stop()
    openMic()
    await started
    expect(mic.stop).toHaveBeenCalled()
    expect(sessions).toHaveLength(0)
    expect(statuses.at(-1)).toBe('idle')
  })
})

describe('Tutor saving', () => {
  it('keeps a partial record when the app goes to the background, and only sends the final one', async () => {
    const tutor = await live()
    audio()
    tutorSays('你好')
    learnerSays('你好')
    doc.visibilityState = 'hidden'
    documentListeners.get('visibilitychange')?.()
    expect(outbox()).toEqual([[2, false]])

    // Back in the foreground the app flushes, but this conversation is still going on here.
    doc.visibilityState = 'visible'
    await sessionOutbox.flush(saveSession)
    expect(saveSession).not.toHaveBeenCalled()

    turnComplete()
    audio()
    tutorSays('你要什么？')
    learnerSays('米饭')
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(vi.mocked(saveSession).mock.calls[0][0].turns).toHaveLength(4)
    expect(outbox()).toEqual([])
  })

  it('keeps a partial record on pagehide too', async () => {
    await live()
    learnerSays('你好')
    windowListeners.get('pagehide')?.()
    expect(outbox()).toEqual([[1, false]])
  })

  it('sends a partial record left by a page that died', async () => {
    await live()
    learnerSays('你好')
    windowListeners.get('pagehide')?.()
    sessionOutbox.release(sessionOutbox.entries()[0].save.id) // what a fresh page sees
    await sessionOutbox.flush(saveSession)
    expect((vi.mocked(saveSession).mock.calls[0][0] as SessionSave).turns).toHaveLength(1)
  })

  it("saves the plan's new words as the session's target words", async () => {
    const tutor = new Tutor(events)
    const newWords = [{ id: 41, text: '饿', pinyin: 'è', gloss: 'hungry' }]
    await tutor.start({ mode: 'topic', topic: 'food', model: 'm', voice: 'v', target: 'zh', support: 'en', plan: Promise.resolve({ ...plan, newWords }) })
    current().onmessage({ setupComplete: {} } as LiveServerMessage)
    learnerSays('你好')
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(vi.mocked(saveSession).mock.calls[0][0].targetWordIds).toEqual([41])
  })

  it('exposes the save in flight until it finishes', async () => {
    const tutor = await live()
    learnerSays('你好')
    tutor.stop()
    expect(tutor.pendingSave).not.toBeNull()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(tutor.pendingSave).toBeNull())
  })
})

describe('Tutor feedback cards', () => {
  const card = { said: 'I have went', better: 'I went', reason: '过去的事用一般过去时。' }

  async function fluency(scenario: ScenarioId = 'small-talk', fluencyPlan?: Promise<FluencyPlan | null>): Promise<Tutor> {
    const tutor = new Tutor(events)
    await tutor.start({
      fluencyPlan,
      mode: 'fluency',
      topic: '',
      model: 'm',
      voice: 'v',
      target: 'en',
      support: 'zh',
      fluency: { scenario, interview: defaultInterview, personality: 'normal' },
    })
    current().onmessage({ setupComplete: {} } as LiveServerMessage)
    return tutor
  }

  async function exchange() {
    audio()
    tutorSays('How was your weekend?')
    turnComplete()
    await grace()
    learnerSays('I have went to the cinema with my friends.')
    audio()
    tutorSays('Oh lovely, what did you see?')
    turnComplete()
    await grace()
  }

  it('reviews a learner turn once the tutor answers it, with the tutor turn before as context', async () => {
    vi.mocked(reviewTurn).mockResolvedValueOnce({ card })
    await fluency()
    await exchange()
    expect(reviewTurn).toHaveBeenCalledWith({
      tutor: 'How was your weekend?',
      learner: 'I have went to the cinema with my friends.',
      given: [],
    })
    await vi.waitFor(() => expect(lines.find((l) => l.who === 'you')?.feedback).toEqual(card))
  })

  it('never reviews turns in an interview', async () => {
    const tutor = await fluency('interview')
    await exchange()
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(reviewTurn).not.toHaveBeenCalled()
  })

  it('holds the save while the cards are rated, then saves the ratings', async () => {
    vi.mocked(reviewTurn).mockResolvedValueOnce({ card })
    const tutor = await fluency()
    await exchange()
    tutor.stop()
    await vi.waitFor(() => expect(rating).toBe(true))
    expect(sessionOutbox.entries()[0].save.cards).toHaveLength(1)
    expect(saveSession).not.toHaveBeenCalled()

    const id = lines.find((l) => l.feedback)!.id
    tutor.rate(id, 'agree')
    expect(sessionOutbox.entries()[0].save.cards?.[0].verdict).toBe('agree')
    tutor.finishRating()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(vi.mocked(saveSession).mock.calls[0][0].cards).toEqual([{ ...card, turn: 1, verdict: 'agree' }])
    expect(rating).toBe(false)

    tutor.rate(id, 'disagree')
    expect(lines.find((l) => l.id === id)?.verdict).toBe('agree')
  })

  it('hands an ended interview over for its written review, with the questions drawn', async () => {
    const tutor = await fluency('interview')
    await exchange()
    tutor.stop()
    expect(ended).toHaveLength(1)
    expect(ended[0].lines.filter((l) => l.who === 'you')).toHaveLength(1)
    expect(ended[0].interview?.questions).toHaveLength(6)
    expect(ended[0].interview?.title).toMatch(/mid-level/)
  })

  it("doesn't hand over a conversation where the learner said nothing", async () => {
    const tutor = await fluency('interview')
    tutor.stop()
    expect(ended).toEqual([])
  })

  it('works items from earlier sessions into the prompt and saves which ones it carried', async () => {
    const items = [{ id: 7, kind: 'word' as const, text: 'ballpark', said: null }]
    const tutor = await fluency('small-talk', Promise.resolve({ items }))
    await exchange()
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(vi.mocked(saveSession).mock.calls[0][0].resurfaced).toEqual([7])
  })

  it("doesn't resurface anything in an interview", async () => {
    const items = [{ id: 7, kind: 'word' as const, text: 'ballpark', said: null }]
    const tutor = await fluency('interview', Promise.resolve({ items }))
    await exchange()
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(vi.mocked(saveSession).mock.calls[0][0].resurfaced).toBeUndefined()
  })

  it('saves without waiting when there are no cards', async () => {
    const tutor = await fluency()
    await exchange()
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
  })

  it('stops waiting for ratings after a couple of minutes', async () => {
    vi.mocked(reviewTurn).mockResolvedValueOnce({ card })
    const tutor = await fluency()
    await exchange()
    tutor.stop()
    await vi.waitFor(() => expect(rating).toBe(true))
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(saveSession).toHaveBeenCalledOnce()
  })
})

describe('Tutor turn-taking, hands free', () => {
  it('asks for low start-of-speech sensitivity with automatic activity detection on', async () => {
    await live()
    expect(current().config.realtimeInputConfig).toEqual({
      automaticActivityDetection: { silenceDurationMs: 600, startOfSpeechSensitivity: 'START_SENSITIVITY_LOW' },
    })
  })

  it("doesn't send the mic while the tutor is talking, and does again once it has finished", async () => {
    await live()
    micChunk()
    expect(audioSent()).toBe(1)
    audio()
    micChunk()
    turnComplete()
    micChunk() // the turn has all arrived but is still playing
    expect(audioSent()).toBe(1)
    tutorFinishesPlaying()
    micChunk()
    expect(audioSent()).toBe(2)
  })

  it('lets a tap cut the tutor off, drops the rest of its turn and logs it as deliberate', async () => {
    const tutor = await live()
    audio()
    tutor.interrupt()
    expect(players[0].playing).toBe(false)
    micChunk()
    expect(audioSent()).toBe(1)
    audio() // the server is still sending the turn it was cut off in
    expect(players[0].playing).toBe(false)
    send({ interrupted: true })
    expect(logs).toContain('you interrupted the tutor (button)')
    expect(logs).toContain('server interrupted the tutor (after your button)')

    audio() // the reply to what the learner said next
    expect(players[0].playing).toBe(true)
  })

  it('logs a server interruption without a tap as not the button', async () => {
    await live()
    audio()
    send({ interrupted: true })
    expect(logs).toContain('server interrupted the tutor (voice detected, not the button)')
  })

  it("doesn't drop the next turn after a tap on a turn that had already all arrived", async () => {
    const tutor = await live()
    audio()
    turnComplete()
    tutor.interrupt()
    expect(players[0].playing).toBe(false)
    audio()
    expect(players[0].playing).toBe(true)
  })
})

describe('Tutor turn-taking, hold to talk', () => {
  it('turns automatic activity detection off', async () => {
    await live('hold')
    expect(current().config.realtimeInputConfig).toEqual({ automaticActivityDetection: { disabled: true } })
  })

  it('sends the kickoff as plain text, which the model answers without activity signals', async () => {
    await live('hold')
    expect(sent()).toEqual(['text'])
  })

  it('sends the mic only while the button is down, between activity start and end', async () => {
    const tutor = await live('hold')
    current().sendRealtimeInput.mockClear()
    micChunk()
    tutor.startTalking()
    micChunk()
    tutor.stopTalking()
    micChunk() // just after letting go, the end of the last word
    await vi.advanceTimersByTimeAsync(300)
    micChunk()
    expect(sent()).toEqual(['activityStart', 'audio', 'audio', 'activityEnd'])
  })

  it('keeps one turn going when the button is pressed again straight after letting go', async () => {
    const tutor = await live('hold')
    current().sendRealtimeInput.mockClear()
    tutor.startTalking()
    tutor.stopTalking()
    tutor.startTalking()
    await vi.advanceTimersByTimeAsync(300)
    tutor.stopTalking()
    await vi.advanceTimersByTimeAsync(300)
    expect(sent()).toEqual(['activityStart', 'audio', 'activityEnd'])
  })

  it('adds a moment of silence to a press that sent no audio, because the server closes on an empty activity', async () => {
    const tutor = await live('hold')
    current().sendRealtimeInput.mockClear()
    tutor.startTalking()
    tutor.stopTalking()
    await vi.advanceTimersByTimeAsync(300)
    expect(sent()).toEqual(['activityStart', 'audio', 'activityEnd'])
    const [{ audio }] = current().sendRealtimeInput.mock.calls[1]
    expect(atob(audio.data)).toMatch(/^\0+$/)
  })

  it('holds text asked for while the button is down until the activity has ended', async () => {
    const tutor = await live('hold')
    current().sendRealtimeInput.mockClear()
    tutor.startTalking()
    micChunk()
    expect(tutor.explain('火锅')).toBe(true)
    expect(sent()).toEqual(['activityStart', 'audio'])
    tutor.stopTalking()
    await vi.advanceTimersByTimeAsync(300)
    expect(sent()).toEqual(['activityStart', 'audio', 'activityEnd', 'text'])
  })

  it('cuts the tutor off when pressed while it talks', async () => {
    const tutor = await live('hold')
    audio()
    tutor.startTalking()
    expect(players[0].playing).toBe(false)
    send({ interrupted: true })
    expect(logs).toContain('you interrupted the tutor (button)')
    expect(logs).toContain('server interrupted the tutor (after your button)')
  })

  it("doesn't send a release to a new session after a reconnect mid-press", async () => {
    const tutor = await live('hold')
    tutor.startTalking()
    tutor.testReconnect(false)
    await vi.waitFor(() => expect(sessions).toHaveLength(2))
    tutor.stopTalking()
    await vi.advanceTimersByTimeAsync(300)
    expect(current().sendRealtimeInput).not.toHaveBeenCalledWith({ activityEnd: {} })
  })
})

describe('Tutor losing the network', () => {
  let statuses: [string, string | undefined][] = []
  const lastStatus = () => statuses.at(-1)
  const goOffline = () => {
    vi.stubGlobal('navigator', { onLine: false })
    vi.mocked(fetchLiveToken).mockImplementation(async () => {
      throw new NetworkError()
    })
  }
  const goOnline = () => {
    vi.stubGlobal('navigator', { onLine: true })
    vi.mocked(fetchLiveToken).mockImplementation(async () => 'token')
  }

  async function talking(): Promise<Tutor> {
    statuses = []
    const tutor = new Tutor({ ...events, status: (s, d) => statuses.push([s, d]) })
    await tutor.start({ mode: 'topic', topic: 'food', model: 'm', voice: 'v', target: 'zh', support: 'en', plan: Promise.resolve(plan) })
    current().onmessage({ setupComplete: {} } as LiveServerMessage)
    current().onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'h1' } } as LiveServerMessage)
    audio()
    tutorSays('你好')
    turnComplete()
    learnerSays('你好')
    return tutor
  }

  it('keeps trying for a minute, then ends with the conversation in the outbox and says so', async () => {
    vi.mocked(saveSession).mockImplementation(async () => {
      throw new NetworkError()
    })
    await talking()
    goOffline()
    current().onclose({ code: 1006, reason: '' })
    await vi.advanceTimersByTimeAsync(30_000)
    expect(lastStatus()).toEqual(['reconnecting', 'No connection. Trying to reconnect…'])
    expect(sessions).toHaveLength(1)
    const tries = vi.mocked(fetchLiveToken).mock.calls.length
    expect(tries).toBeGreaterThan(3)
    expect(tries).toBeLessThan(10)
    micChunk()
    expect(audioSent()).toBe(0)

    await vi.advanceTimersByTimeAsync(30_000)
    expect(lastStatus()).toEqual(['idle', "Lost the connection. Your conversation is saved and will upload when you're back online."])
    expect(lines.map((l) => l.text)).toEqual(['你好', '你好'])
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(outbox()).toEqual([[2, true]])

    // What the app's flush does when the network is back.
    vi.mocked(saveSession).mockImplementation(async () => ({ saved: true }))
    await sessionOutbox.flush(saveSession)
    expect(outbox()).toEqual([])
  })

  it('carries on the same conversation when the network comes back in time', async () => {
    const tutor = await talking()
    goOffline()
    windowListeners.get('offline')?.()
    expect(sessions[0].close).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(lastStatus()).toEqual(['reconnecting', 'No connection. Trying to reconnect…'])

    goOnline()
    windowListeners.get('online')?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(sessions).toHaveLength(2)
    expect(current().config.sessionResumption).toEqual({ handle: 'h1' })
    current().onmessage({ setupComplete: {} } as LiveServerMessage)
    expect(lastStatus()).toEqual(['live', undefined])

    await vi.advanceTimersByTimeAsync(58_000) // past the reconnect window, inside the idle timeout
    expect(lastStatus()).toEqual(['live', undefined])
    tutorFinishesPlaying()
    micChunk()
    expect(audioSent()).toBe(1)
    expect(saveSession).not.toHaveBeenCalled()
    tutor.stop()
    await vi.waitFor(() => expect(saveSession).toHaveBeenCalledOnce())
    expect(vi.mocked(saveSession).mock.calls[0][0].turns).toHaveLength(2)
  })

  it('says the conversation is saved when End is tapped while there is no connection', async () => {
    const tutor = await talking()
    goOffline()
    windowListeners.get('offline')?.()
    await vi.advanceTimersByTimeAsync(0)
    tutor.stop()
    expect(lastStatus()).toEqual(['idle', "No connection. Your conversation is saved and will upload when you're back online."])
    expect(outbox()).toEqual([[2, true]])
  })
})

describe('Tutor replay', () => {
  const player = () => players[players.length - 1]

  async function oneLine(tutor?: Tutor, text = known, chunk = 'AAAA'): Promise<Line> {
    if (!tutor) await live()
    send({ modelTurn: { parts: [{ inlineData: { data: chunk, mimeType: 'audio/pcm' } }, { inlineData: { data: 'BBBB', mimeType: 'audio/pcm' } }] } })
    tutorSays(text)
    turnComplete()
    await grace()
    player().finish()
    return lines.filter((l) => l.who === 'tutor').at(-1)!
  }

  it("keeps a finished line's audio and plays it again without sending the mic", async () => {
    const tutor = await live()
    const line = await oneLine(tutor)
    expect(line.audio).toBe(true)

    player().enqueued.length = 0
    expect(tutor.replay(line.id)).toBe(true)
    expect(player().enqueued).toEqual(['AAAA', 'BBBB'])
    expect(replaying).toBe(line.id)
    micChunk()
    expect(audioSent()).toBe(0)

    player().finish()
    expect(replaying).toBeNull()
    micChunk()
    expect(audioSent()).toBe(1)
  })

  it('keeps only the newest lines', async () => {
    const tutor = await live()
    const first = await oneLine(tutor)
    for (let i = 0; i < 20; i++) {
      learnerSays('好')
      await oneLine(tutor)
    }
    expect(lines.find((l) => l.id === first.id)?.audio).toBe(false)
    expect(tutor.replay(first.id)).toBe(false)
    expect(lines.filter((l) => l.audio)).toHaveLength(20)
  })

  it('keeps no more than two minutes of audio in all', async () => {
    const tutor = await live()
    const long = 'A'.repeat(4_000_000) // 3 MB, about a minute at 24kHz 16-bit
    const first = await oneLine(tutor, known, long)
    learnerSays('好')
    const second = await oneLine(tutor, known, long)
    expect(lines.filter((l) => l.audio).map((l) => l.id)).toEqual([second.id])
    expect(tutor.replay(first.id)).toBe(false)
    learnerSays('好')
    const third = await oneLine(tutor, known, long)
    expect(lines.filter((l) => l.audio).map((l) => l.id)).toEqual([third.id])
  })

  it('has no replay for a line cut off by an interruption', async () => {
    const tutor = await live()
    audio()
    tutorSays(known)
    send({ interrupted: true })
    turnComplete()
    await grace()
    expect(lines[0].audio).toBeUndefined()
    expect(tutor.replay(lines[0].id)).toBe(false)
  })

  it("doesn't play while the tutor is speaking, and stops when the tutor starts a new turn", async () => {
    const tutor = await live()
    const line = await oneLine(tutor)
    audio()
    expect(tutor.replay(line.id)).toBe(false)
    turnComplete()
    expect(tutor.replay(line.id)).toBe(false) // still playing
    player().finish()

    expect(tutor.replay(line.id)).toBe(true)
    player().enqueued.length = 0
    audio()
    expect(replaying).toBeNull()
    expect(player().enqueued).toEqual(['AAAA'])
  })

  it('stops for a tap on the main button without counting it as an interruption', async () => {
    const tutor = await live()
    const line = await oneLine(tutor)
    tutor.replay(line.id)
    tutor.interrupt()
    expect(player().playing).toBe(false)
    expect(replaying).toBeNull()
    expect(logs).not.toContain('you interrupted the tutor (button)')
  })

  it("in hold to talk, doesn't play while the button is down, and pressing stops it", async () => {
    const tutor = await live('hold')
    const line = await oneLine(tutor)
    tutor.startTalking()
    expect(tutor.replay(line.id)).toBe(false)
    tutor.stopTalking()
    await vi.advanceTimersByTimeAsync(300)

    current().sendRealtimeInput.mockClear()
    expect(tutor.replay(line.id)).toBe(true)
    micChunk()
    expect(sent()).toEqual([])
    tutor.startTalking()
    expect(replaying).toBeNull()
    expect(player().playing).toBe(false)
    expect(sent()).toEqual(['activityStart'])
  })

  it('still plays after the conversation ends, on its own audio, until the next one starts', async () => {
    const tutor = await live()
    const line = await oneLine(tutor)
    learnerSays('好')
    tutor.stop()
    const before = players.length
    expect(tutor.replay(line.id)).toBe(true)
    expect(players).toHaveLength(before + 1)
    expect(player().enqueued).toEqual(['AAAA', 'BBBB'])
    player().finish()
    expect(replaying).toBeNull()

    await tutor.start({ mode: 'topic', topic: 'food', model: 'm', voice: 'v', target: 'zh', support: 'en', plan: Promise.resolve(plan) })
    expect(tutor.replay(line.id)).toBe(false)
  })
})

describe('Tutor slower speech', () => {
  it('asks for slower speech in topic mode and says so in the log', async () => {
    const tutor = new Tutor(events)
    await tutor.start({ mode: 'topic', topic: 'food', model: 'm', voice: 'v', target: 'zh', support: 'en', plan: Promise.resolve(plan), slowSpeech: true })
    expect(logs.find((l) => l.startsWith('connecting'))).toContain('slower speech')
    expect(current().config.systemInstruction).toContain('speak slower')
  })

  it('leaves it out of the log when off', async () => {
    await live()
    expect(logs.find((l) => l.startsWith('connecting'))).not.toContain('slower')
  })
})
