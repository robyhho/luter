import type { LiveServerMessage, Session } from '@google/genai'
import type { Language, Mode, SessionPlan, Verdict } from '../../shared/api'
import type { FluencyPlan } from '../../shared/english'
import type { FeedbackCard } from '../../shared/feedback'
import { NetworkError, SignedOutError, fetchLiveToken, reviewTurn, saveSession, translate } from '../api'
import { config } from '../config'
import { fluencyScene, sessionPrompt, type SessionPrompt } from '../prompts'
import type { ReviewBrief } from '../interview'
import type { FluencySetup } from '../scenarios'
import { bytesToBase64 } from '../audio/base64'
import { startMic, type Mic, type MicChunk } from '../audio/mic'
import { PcmPlayer } from '../audio/player'
import { Clips } from '../audio/clips'
import { keepScreenAwake, setAudioSession } from '../device'
import { IdleWatch, describeFailure, isQuotaRefusal, parseDuration, resumeSeed, type Failure } from './session'
import { DriftWatch, driftVocabulary, summariseDrift, type DriftSummary } from './drift'
import { sessionOutbox } from './outbox'
import { addLookups, buildSave, hasLearnerTurn, newRecord, type LookedUp, type SessionRecord } from './record'
import { TranslationQueue } from './translations'
import { FeedbackQueue } from './feedback'

export type Status = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error'

/** Hands free: the server hears when you start and stop talking. Hold: you hold the main button while you talk. */
export type TurnTaking = 'hands-free' | 'hold'

export interface Line {
  id: number
  who: 'you' | 'tutor'
  text: string
  /** Tutor lines: true once the turn is complete and its text won't grow. */
  done?: boolean
  /** Finished tutor lines in topic mode: share of the Chinese words the learner knows, null with no Chinese. */
  knownShare?: number | null
  /** Finished tutor lines: undefined while translating, null if the translation failed. */
  translation?: string | null
  /** Learner lines in fluency mode: a card when something was worth correcting, null when not or it failed. */
  feedback?: FeedbackCard | null
  /** The learner's view of the card. */
  verdict?: Verdict
  /** Finished tutor lines: true while the line's audio is kept and it can be played again. */
  audio?: boolean
}

/** The tutor's voice as a stream, with the context it lives in, for visualisers. */
export interface AudioTap {
  context: AudioContext
  stream: MediaStream
  /** RMS of the learner's latest mic chunk, or 0 while their voice isn't being sent. */
  mic(): number
}

export interface StartOptions {
  mode: Mode
  topic: string
  model: string
  voice: string
  /** Translation runs from target to support. */
  target: Language
  support: Language
  /** Topic mode: the plan fetched ahead of time. Resolves to null if it couldn't be fetched. */
  plan?: Promise<SessionPlan | null>
  /** Fluency mode: the scenario, and the interview when that's the scenario. */
  fluency?: FluencySetup
  /** Fluency mode outside interviews: items from earlier sessions, fetched ahead. Resolves to null if they couldn't be. */
  fluencyPlan?: Promise<FluencyPlan | null>
  /** Fixed for the whole conversation, because the Live API only takes it at setup. Hands free if not given. */
  turnTaking?: TurnTaking
  /** Topic mode: asks the tutor to speak noticeably slower. The Live API has no speaking rate setting, so it's in the prompt. */
  slowSpeech?: boolean
}

export interface TutorEvents {
  status(status: Status, detail?: string): void
  transcript(lines: Line[]): void
  /** End of your speech to the tutor's first audio, in ms. */
  latency(ms: number): void
  log(message: string): void
  /** True while the tutor's voice is playing. */
  speaking(speaking: boolean): void
  audio(tap: AudioTap | null): void
  /** True while your voice isn't being sent to the tutor. */
  paused(paused: boolean): void
  /** Topic mode: how well the tutor is staying inside what the learner knows. */
  drift(summary: DriftSummary): void
  /** A finished conversation reached the server. */
  saved(): void
  /** A conversation with something the learner said has ended; interviews carry what their review needs. */
  ended(conversation: { id: string; lines: Line[]; interview?: ReviewBrief }): void
  /** True while the last conversation's feedback cards can still be agreed or disagreed with before it's saved. */
  rating(open: boolean): void
  /** The tutor line being played again, or null. */
  replaying(lineId: number | null): void
}

/** One conversation's transcript and record, kept apart so a late translation or save can't touch the next one. */
interface Conversation {
  record: SessionRecord
  lines: Line[]
  /** True until the conversation ends; lookups after that aren't part of it. */
  open: boolean
  translations: TranslationQueue
  drift: DriftWatch | null
  nudges: number
  interview?: ReviewBrief
  /** Fluency mode outside interviews: reviews learner turns for feedback cards. */
  feedback: FeedbackQueue | null
  endedAt?: Date
  /** True from the start until the save goes, while cards can be rated. */
  rating: boolean
  /** Lets the save go without waiting any longer for ratings. */
  doneRating?: () => void
}

const IDLE_MESSAGE = 'Ended after a minute of quiet. Tap to start again.'
const PAUSED_MESSAGE = 'Ended after 10 minutes paused. Tap to start again.'
const NO_CONNECTION = 'No connection. Trying to reconnect…'
const SAVED_FOR_LATER = "Your conversation is saved and will upload when you're back online."
/** How long a finished conversation waits for its last translations and feedback cards before saving without them. */
const BACKGROUND_WAIT_MS = 8000
/** How long the save waits for the learner to rate the cards in the summary. */
const RATING_WAIT_MS = 2 * 60_000
/** Transcription chunks come in no guaranteed order, so a tutor turn is measured this long after it ends. */
const TUTOR_GRACE_MS = 600

/** The SDK is most of the app's JavaScript, so it stays out of the first load and is warmed after first paint instead. */
export const loadLiveSdk = () => import('@google/genai')

const pcmBlob = (pcm: Uint8Array) => ({ data: bytesToBase64(pcm), mimeType: 'audio/pcm;rate=16000' })
const silence = () => pcmBlob(new Uint8Array(config.audio.micChunkSamples * 2))

/**
 * One conversation: mic in, audio out, transcript of both sides. It can span
 * several Live sessions: when the server sends GoAway or the socket drops, it
 * resumes with the latest handle, or failing that starts a fresh session
 * seeded with the last few turns.
 */
export class Tutor {
  private ctx?: AudioContext
  private mic?: Mic
  private player?: PcmPlayer
  private session?: Session
  private releaseWake?: () => void
  private opts?: StartOptions
  private prompt?: SessionPrompt
  private stopping = false
  private ready = false // true once the current session has sent setupComplete
  private everLive = false
  private kickoff = ''
  private kickedOff = false
  private quietTimer?: ReturnType<typeof setTimeout>
  private idle = new IdleWatch(config.idleTimeoutMs, () => this.stop(IDLE_MESSAGE))
  private paused = false
  private reading = false
  private pausedWatch = new IdleWatch(config.pausedTimeoutMs, () => this.stop(PAUSED_MESSAGE))

  // Reconnection
  private attempt = 0 // bumped on every connect and stop, so callbacks from older sockets are ignored
  private handle?: string // latest resumption handle
  private reconnecting: 'resume' | 'fresh' | null = null
  private reconnectsSinceTurn = 0
  private modelTurnOpen = false
  private reconnectAfterTurn = false
  private goAwayTimer?: ReturnType<typeof setTimeout>
  private retryTimer?: ReturnType<typeof setTimeout>
  private giveUpTimer?: ReturnType<typeof setTimeout>
  private retries = 0
  /** The last reconnect try couldn't reach the server at all. */
  private unreachable = false

  private conv?: Conversation
  /** The current tutor turn's line. Late text after the turn ends still goes here until the next turn starts. */
  private tutorLine: number | null = null
  /** The tutor line's text when it was last measured and translated. */
  private tutorMeasured: string | null = null
  private tutorGrace?: ReturnType<typeof setTimeout>
  private tutorInterrupted = false
  /** The learner cut the tutor off with the button while the server was still sending the turn, so the rest is dropped. */
  private cut = false
  /** Hold to talk: the button is down, or was let go less than holdTailMs ago. */
  private talking = false
  private releaseTimer?: ReturnType<typeof setTimeout>
  /** Hold to talk: some mic audio went out since the activity start. */
  private activityHasAudio = false
  /** Text asked for while the button was down, sent once the activity has ended. */
  private heldText: string[] = []
  /** A simplify nudge waiting for a moment the tutor can take it. */
  private heldNudge: { share: number | null } | null = null
  private nextId = 1
  private saving: Promise<void> | null = null

  // Replay
  private clips = new Clips(config.replayLines, config.replaySeconds * config.audio.outputSampleRate * 2)
  /** The current tutor turn's audio as it arrives. */
  private turnAudio: string[] | null = null
  /** A turn whose audio all arrived without an interruption, waiting for its line to finish. */
  private finishedAudio: string[] | null = null
  private replayingLine: number | null = null
  private replayCtx?: AudioContext
  private replayPlayer?: PcmPlayer

  // Latency timing
  private lastSpeechAt = 0 // performance.now() when your voice was last above threshold
  private micRms = 0
  private spokeSinceReply = false
  private awaitingFirstAudio = true

  constructor(private events: TutorEvents) {}

  async start(opts: StartOptions): Promise<void> {
    this.opts = opts
    this.prompt = undefined
    this.stopping = false
    this.everLive = false
    this.handle = undefined
    this.reconnectsSinceTurn = 0
    this.kickedOff = false
    this.tutorLine = null
    this.tutorMeasured = null
    this.tutorInterrupted = false
    this.heldNudge = null
    this.stopReplay()
    this.clips.clear()
    this.turnAudio = null
    this.finishedAudio = null
    const conv: Conversation = {
      record: newRecord({ id: crypto.randomUUID(), mode: opts.mode, topicId: opts.topic, now: new Date() }),
      lines: [],
      open: true,
      translations: new TranslationQueue(
        async (text) => (await translate(text, opts.target, opts.support)).translation,
        (id, translation) => this.patchLine(conv, id, { translation }),
      ),
      drift: null,
      nudges: 0,
      feedback:
        opts.mode === 'fluency' && opts.fluency?.scenario !== 'interview'
          ? new FeedbackQueue(
              async (request) => (await reviewTurn(request)).card,
              (id, feedback) => this.patchLine(conv, id, { feedback }),
            )
          : null,
      rating: true,
    }
    this.conv?.doneRating?.()
    this.conv = conv
    this.events.rating(false)
    sessionOutbox.hold(conv.record.id)
    addEventListener('pagehide', this.keepPartial)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    addEventListener('offline', this.onOffline)
    addEventListener('online', this.onOnline)
    this.events.transcript([])
    this.events.drift(summariseDrift([], 0))
    this.events.status('connecting')
    // End can be tapped while any of the steps below is waiting.
    const ended = () => this.stopping || this.conv !== conv

    try {
      // Create the AudioContext before any await, while we're still inside the
      // tap, or iOS keeps it suspended.
      const ctx = (this.ctx = new AudioContext())
      const token = fetchLiveToken() // runs while the mic starts
      token.catch(() => {}) // awaited below; stops an unhandled rejection if the mic fails first
      setAudioSession('play-and-record')
      this.releaseWake = keepScreenAwake()
      await ctx.resume()
      if (ended()) return
      this.player = new PcmPlayer(ctx, (playing) => this.onPlayingChange(playing))
      const tap = ctx.createMediaStreamDestination()
      this.player.output.connect(tap)
      this.events.audio({ context: ctx, stream: tap.stream, mic: () => this.micRms })
      const mic = await startMic(ctx, (c) => this.onMicChunk(c))
      if (ended()) return mic.stop()
      this.mic = mic
      this.updateIdle()
      const plan = opts.mode === 'topic' ? await (opts.plan ?? Promise.resolve(null)) : null
      if (ended()) return
      if (opts.mode === 'topic') {
        this.events.log(
          plan
            ? `plan: new ${plan.newWords.map((w) => w.text).join(' ') || 'none'}, review ${plan.review.map((w) => w.text).join(' ') || 'none'}${plan.stretchTopic ? `, stretching into ${plan.stretchTopic.id}` : ''}`
            : 'no plan, starting from the topic core words',
        )
        conv.record.targetWordIds = plan?.newWords.map((w) => w.id) ?? []
        conv.drift = new DriftWatch(driftVocabulary(plan, opts.topic))
      }
      if (opts.fluency) this.events.log(`scenario ${opts.fluency.scenario}, ${opts.fluency.personality} tutor`)
      const resurface = opts.mode === 'fluency' && opts.fluency?.scenario !== 'interview'
      const items = (resurface && (await opts.fluencyPlan)?.items) || []
      if (ended()) return
      if (items.length) {
        conv.record.resurfaced = items.map((i) => i.id)
        this.events.log(`bringing back: ${items.map((i) => i.text).join(', ')}`)
      }
      const scene = opts.mode === 'fluency' ? await fluencyScene(opts.fluency, items) : undefined
      if (ended()) return
      conv.interview = scene?.review
      this.prompt = sessionPrompt(opts.mode, opts.topic, plan, scene, opts.slowSpeech)
      this.kickoff = this.prompt.kickoff
      await this.connect(token)
    } catch (err) {
      if (!ended()) this.fail({ message: errorMessage(err) })
    }
  }

  /** The last conversation's save while it's still going to the server, so the next plan can wait for it. */
  get pendingSave(): Promise<void> | null {
    return this.saving
  }

  stop(reason?: string): void {
    if (!reason && this.reconnecting && this.cutOff) return this.lostConnection('No connection.')
    this.stopping = true
    this.attempt++
    this.session?.close()
    this.cleanup()
    this.endConversation()
    this.events.status('idle', reason)
  }

  /** Asks the tutor to explain a word from the transcript, then carry on. False if no session is live. */
  explain(word: string, words: LookedUp[] = [{ word }]): boolean {
    if (!this.ready || !this.session || !this.prompt) return false
    this.sendText(this.prompt.explain(word))
    this.idle.touch()
    this.events.log(`explain ${word}`)
    this.lookedUp('explain', words)
    return true
  }

  /** The learner agrees or disagrees with a card, or takes that back. Ignored once the conversation is saved. */
  rate(lineId: number, verdict: Verdict | undefined): void {
    const conv = this.conv
    if (!conv?.rating) return
    this.patchLine(conv, lineId, { verdict })
    // After the end, the outbox record is what a killed page would send, so keep it current.
    if (conv.endedAt) sessionOutbox.put(buildSave(conv.record, conv.lines, conv.endedAt), true)
  }

  /** The learner has closed the card summary, so the save needn't wait for more ratings. */
  finishRating(): void {
    this.conv?.doneRating?.()
  }

  /** Records words the learner looked up during the conversation, as evidence they don't know them yet. */
  lookedUp(kind: 'tap' | 'explain', words: LookedUp[]): void {
    const conv = this.conv
    if (!conv?.open) return
    addLookups(conv.record, kind, words, new Date())
    for (const { word } of words) conv.drift?.learn(word)
  }

  /**
   * Stops sending your voice without ending the conversation. The mic stays
   * open, because closing it and asking again is slow and can upset iOS audio.
   * No audioStreamEnd is sent, so if you pause mid-sentence the tutor waits
   * for the rest instead of answering half of it.
   */
  pause(): void {
    if (this.paused || !this.mic) return
    this.paused = true
    this.spokeSinceReply = false // the pause isn't reply latency
    this.updateIdle()
    this.pausedWatch.start()
    this.events.paused(true)
    this.events.log('paused')
  }

  resume(): void {
    if (!this.paused) return
    this.paused = false
    this.pausedWatch.stop()
    this.updateIdle()
    this.events.paused(false)
    this.events.log('resumed')
  }

  /** Hands free: mic audio isn't sent while the tutor talks, so tapping the button is the way to cut in. */
  interrupt(): void {
    if (!this.hold) this.cutTutor()
  }

  /** Hold to talk: the button went down. Pressing while the tutor talks cuts it off. */
  startTalking(): void {
    if (!this.hold || !this.ready || !this.session) return
    this.idle.touch()
    if (this.talking) {
      // Pressed again before the last release was sent, so it's the same turn.
      clearTimeout(this.releaseTimer)
      this.releaseTimer = undefined
      return
    }
    this.cutTutor()
    this.talking = true
    this.activityHasAudio = false
    this.session.sendRealtimeInput({ activityStart: {} })
  }

  /** Hold to talk: the button came up. Sending carries on briefly, because people let go as their last word ends. */
  stopTalking(): void {
    if (!this.talking || this.releaseTimer) return
    this.idle.touch()
    this.releaseTimer = setTimeout(() => {
      this.releaseTimer = undefined
      this.talking = false
      // gemini-3.8-live closes the session (1007) on an activity end with no audio in it, as a quick tap can make.
      if (!this.activityHasAudio) this.session?.sendRealtimeInput({ audio: silence() })
      this.session?.sendRealtimeInput({ activityEnd: {} })
      for (const text of this.heldText.splice(0)) this.session?.sendRealtimeInput({ text })
    }, config.holdTailMs)
  }

  /**
   * Plays a finished tutor line again. False if its audio isn't kept, or the tutor or the learner is talking.
   * It goes through the tutor's own player, so hands free stops sending the mic while it plays, as for the tutor.
   */
  replay(lineId: number): boolean {
    const chunks = this.clips.get(lineId)
    if (!chunks || this.talking || this.modelTurnOpen) return false
    if (this.player?.playing && this.replayingLine === null) return false
    this.stopReplay()
    const player = this.player ?? this.playerForReplay()
    if (!player) return false
    this.replayingLine = lineId
    this.events.replaying(lineId)
    for (const chunk of chunks) player.enqueue(chunk)
    this.idle.touch()
    this.events.log('played a tutor line again')
    return true
  }

  stopReplay(): void {
    if (this.replayingLine === null) return
    const live = !this.replayPlayer
    ;(this.replayPlayer ?? this.player)?.clear()
    if (live) {
      clearTimeout(this.quietTimer)
      this.events.speaking(false)
    }
    this.endReplay()
  }

  /** After a conversation its audio is closed, so a replay gets its own, made inside the tap so iOS lets it play. */
  private playerForReplay(): PcmPlayer | undefined {
    try {
      const ctx = (this.replayCtx = new AudioContext())
      ctx.resume().catch(() => {})
      return (this.replayPlayer = new PcmPlayer(ctx, (playing) => !playing && this.endReplay()))
    } catch {
      return undefined
    }
  }

  private endReplay(): void {
    if (this.replayingLine === null) return
    this.replayingLine = null
    this.replayCtx?.close().catch(() => {})
    this.replayCtx = undefined
    this.replayPlayer = undefined
    this.events.replaying(null)
  }

  /** Reading a word's meaning is quiet but not idle, so it holds off the idle timeout. */
  setReading(reading: boolean): void {
    this.reading = reading
    this.updateIdle()
  }

  /** Drops the live session on purpose to try the reconnect path; fresh skips the resume and reseeds. */
  testReconnect(fresh: boolean): void {
    if (!this.ready || this.reconnecting) return
    if (fresh) this.handle = undefined
    this.reconnect(fresh ? 'test, fresh' : 'test')
  }

  private async connect(token: Promise<string>, handle?: string): Promise<void> {
    const opts = this.opts!
    const attempt = ++this.attempt
    this.ready = false
    const [{ GoogleGenAI, Modality, StartSensitivity }, apiKey] = await Promise.all([loadLiveSdk(), token])
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: config.apiVersion } })
    if (attempt !== this.attempt) return
    const languageCode = config.voiceLanguageModels.includes(opts.model) ? config.voiceLanguage[opts.mode] : undefined
    this.events.log(
      `connecting to ${opts.model} with voice ${opts.voice}${languageCode ? ` (${languageCode})` : ''}, ${this.hold ? 'hold to talk' : 'hands free'}${this.slow ? ', slower speech' : ''}${handle ? ', resuming' : ''}`,
    )
    const session = await ai.live.connect({
      model: opts.model,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: this.prompt!.system,
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice } }, languageCode },
        inputAudioTranscription: { languageCodes: config.transcriptionLanguages[opts.mode] },
        outputAudioTranscription: {},
        realtimeInputConfig: {
          automaticActivityDetection: this.hold
            ? { disabled: true }
            : // Low, so a cough or a tap on the table doesn't start a turn between the tutor's turns.
              { silenceDurationMs: config.vadSilenceMs, startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW },
        },
        // Without compression an audio session stops at 15 minutes.
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: { handle },
      },
      callbacks: {
        onmessage: (m) => attempt === this.attempt && this.onMessage(m),
        onerror: (e) => attempt === this.attempt && this.events.log(`socket error: ${e.message ?? 'unknown'}`),
        onclose: (e) => attempt === this.attempt && this.onClose(e),
      },
    })
    if (attempt !== this.attempt) {
      session.close() // stopped or superseded while connecting
      return
    }
    this.session = session
    // setupComplete can arrive before connect() resolves, so try here as well.
    this.startConversation()
  }

  /** Waiting for the connection to come back is quiet, but the learner hasn't gone. */
  private updateIdle(): void {
    if (!this.mic) return
    if (this.paused || this.reading || this.reconnecting) this.idle.stop()
    else this.idle.start()
  }

  private cleanup(): void {
    this.ready = false
    this.idle.stop()
    this.pausedWatch.stop()
    if (this.paused) {
      this.paused = false
      this.events.paused(false)
    }
    clearTimeout(this.goAwayTimer)
    clearTimeout(this.retryTimer)
    clearTimeout(this.giveUpTimer)
    this.retryTimer = undefined
    removeEventListener('offline', this.onOffline)
    removeEventListener('online', this.onOnline)
    this.reconnecting = null
    this.unreachable = false
    this.reconnectAfterTurn = false
    this.modelTurnOpen = false
    this.cut = false
    this.dropTalking()
    this.mic?.stop()
    this.player?.clear()
    clearTimeout(this.quietTimer)
    this.events.speaking(false)
    this.events.audio(null)
    this.releaseWake?.()
    setAudioSession('auto')
    this.ctx?.close().catch(() => {})
    this.mic = undefined
    this.player = undefined
    this.ctx = undefined
    this.session = undefined
    this.releaseWake = undefined
  }

  private fail(f: Failure): void {
    const detail = describeFailure(f)
    this.events.log(detail)
    this.attempt++
    this.session?.close()
    this.cleanup()
    this.endConversation()
    this.events.status('error', detail)
  }

  /** Ends a conversation the network took away. The outbox keeps it, and the app sends that when the network is back. */
  private lostConnection(lead: string): void {
    this.events.log(`ended without a connection (${lead})`)
    this.stopping = true
    this.attempt++
    this.session?.close()
    this.cleanup()
    const kept = this.endConversation()
    this.events.status('idle', `${lead} ${kept ? SAVED_FOR_LATER : 'Tap to start again.'}`)
  }

  /**
   * Saves the conversation once it has at least one learner turn. The final record goes into the outbox
   * before anything is sent, then waits briefly for the last translations. True if there was something to save.
   */
  private endConversation(): boolean {
    const conv = this.conv
    if (!conv?.open) return false
    this.finishTutorTurn()
    conv.feedback?.update(conv.lines, true)
    conv.open = false
    removeEventListener('pagehide', this.keepPartial)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    const endedAt = (conv.endedAt = new Date())
    const save = buildSave(conv.record, conv.lines, endedAt)
    if (!hasLearnerTurn(save)) {
      conv.rating = false
      sessionOutbox.release(conv.record.id)
      this.events.log('not saved: you didn’t say anything')
      return false
    }
    // Still held while the translations finish, so a flush can't send this record without them.
    sessionOutbox.put(save, true)
    this.events.ended({ id: conv.record.id, lines: conv.lines, interview: conv.interview })
    const saving = (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const background = Promise.all([conv.translations.idle(), conv.feedback?.idle()])
      await Promise.race([background, new Promise((r) => (timer = setTimeout(r, BACKGROUND_WAIT_MS)))])
      clearTimeout(timer)
      if (conv.lines.some((l) => l.feedback)) await this.awaitRatings(conv)
      conv.rating = false
      if (conv === this.conv) this.events.rating(false)
      const ok = await sessionOutbox.send(buildSave(conv.record, conv.lines, endedAt), saveSession)
      this.events.log(ok ? `session saved (${save.turns.length} turns)` : 'session not saved yet, will retry later')
      if (ok) this.events.saved()
    })()
    this.saving = saving
    void saving.finally(() => {
      if (this.saving === saving) this.saving = null
    })
    return true
  }

  /**
   * Cards are mostly read after the conversation, so the save waits until the learner closes the summary, starts
   * another conversation or leaves the app, or a couple of minutes pass. The outbox gets the record with every
   * card first, so a page killed in the meantime still sends them.
   */
  private awaitRatings(conv: Conversation): Promise<void> {
    sessionOutbox.put(buildSave(conv.record, conv.lines, conv.endedAt!), true)
    if (conv !== this.conv) return Promise.resolve()
    this.events.rating(true)
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', onHidden)
        conv.doneRating = undefined
        resolve()
      }
      const onHidden = () => document.visibilityState === 'hidden' && done()
      const timer = setTimeout(done, RATING_WAIT_MS)
      document.addEventListener('visibilitychange', onHidden)
      conv.doneRating = done
    })
  }

  /**
   * The page may never come back: iOS can kill a hidden home screen app, often after only a visibilitychange,
   * so keep what we have so far. The outbox holds this conversation, so the partial is only sent if this page dies.
   */
  private keepPartial = (): void => {
    const conv = this.conv
    if (!conv?.open) return
    const save = buildSave(conv.record, conv.lines, new Date())
    if (hasLearnerTurn(save)) sessionOutbox.put(save, false)
  }

  private onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') this.keepPartial()
  }

  /** The tutor started speaking again, so the turn before it is over and new text gets a new line. */
  private beginTutorTurn(): void {
    this.finishTutorTurn()
    this.tutorLine = null
    this.tutorMeasured = null
    this.tutorInterrupted = false
    this.turnAudio = []
    this.finishedAudio = null
  }

  /** Measures and translates the tutor's line once its late text has had time to arrive. */
  private settleTutorTurn(): void {
    clearTimeout(this.tutorGrace)
    this.tutorGrace = setTimeout(() => this.finishTutorTurn(), TUTOR_GRACE_MS)
  }

  /**
   * Marks the tutor's line finished, then measures and translates it in the background. Run again after
   * late text, it measures and translates the longer line in place of the first.
   */
  private finishTutorTurn(): void {
    clearTimeout(this.tutorGrace)
    const conv = this.conv
    const line = conv?.lines.find((l) => l.id === this.tutorLine)
    if (!conv || !line) return
    if (this.finishedAudio) this.keepAudio(conv, line.id, this.finishedAudio)
    const text = line.text.trim()
    if (text === this.tutorMeasured) return
    this.tutorMeasured = text
    const check = conv.drift?.check(line.text, line.id)
    this.patchLine(conv, line.id, { done: true, translation: undefined, ...(check ? { knownShare: check.share } : {}) })
    if (check) {
      if (check.nudge) this.heldNudge = { share: check.share }
      this.sendHeldNudge(conv)
      this.events.drift(summariseDrift(conv.lines.map((l) => l.knownShare), conv.nudges))
    }
    if (text) conv.translations.add(line.id, text)
    conv.feedback?.update(conv.lines, false)
  }

  /**
   * A nudge sent while the socket is closing is lost, and one sent after an interruption or while the tutor
   * is talking lands on top of someone speaking, so it waits for the end of a tutor turn on a ready session.
   */
  private sendHeldNudge(conv: Conversation): void {
    if (!this.heldNudge || !this.prompt?.simplify) return
    const known = `${Math.round((this.heldNudge.share ?? 0) * 100)}% known`
    if (!this.ready || !this.session || this.reconnecting || this.tutorInterrupted || this.modelTurnOpen || !conv.open) {
      this.events.log(`tutor drifted (${known}), nudge held for the next turn`)
      return
    }
    this.sendText(this.prompt.simplify)
    this.heldNudge = null
    conv.nudges += 1
    this.events.log(`simplify nudge (${known})`)
  }

  private keepAudio(conv: Conversation, id: number, chunks: string[]): void {
    this.finishedAudio = null
    for (const old of this.clips.put(id, chunks)) {
      if (old === this.replayingLine) this.stopReplay()
      this.patchLine(conv, old, { audio: false })
    }
    this.patchLine(conv, id, { audio: true })
  }

  private patchLine(conv: Conversation, id: number, patch: Partial<Line>): void {
    conv.lines = conv.lines.map((l) => (l.id === id ? { ...l, ...patch } : l))
    if (conv === this.conv) this.events.transcript(conv.lines)
  }

  /** Moves the conversation onto a new Live session, keeping the mic, audio and transcript. */
  private reconnect(why: string): void {
    if (this.stopping || this.reconnecting) return
    if (this.reconnectsSinceTurn >= config.maxReconnects) {
      this.fail({ message: `Lost the connection ${config.maxReconnects} times in a row. Tap to start again.` })
      return
    }
    this.reconnectsSinceTurn++
    clearTimeout(this.goAwayTimer)
    this.reconnectAfterTurn = false
    this.modelTurnOpen = false
    this.turnAudio = null // a turn cut off by the drop doesn't get a replay
    this.cut = false
    this.dropTalking() // the new session never got this activity's start
    this.spokeSinceReply = false // the gap isn't reply latency
    this.awaitingFirstAudio = true
    this.reconnecting = this.handle ? 'resume' : 'fresh'
    this.retries = 0
    this.unreachable = false
    clearTimeout(this.giveUpTimer)
    this.giveUpTimer = setTimeout(() => this.lostConnection('Lost the connection.'), config.reconnectWindowMs)
    this.updateIdle()
    this.events.log(`reconnecting (${why}), ${this.reconnecting === 'resume' ? 'resuming' : 'fresh session'}`)
    this.reportReconnecting()
    const old = this.session
    this.session = undefined
    this.ready = false
    this.attempt++ // so the old socket's close is ignored
    old?.close()
    this.finishTutorTurn() // late text from the old socket won't come now
    void this.retry()
  }

  private async retry(): Promise<void> {
    this.retryTimer = undefined
    if (this.reconnecting === 'fresh') {
      this.kickoff = resumeSeed(this.conv?.lines ?? [], config.resumeSeedTurns)
      this.kickedOff = false
    }
    const attempt = this.attempt + 1 // the number connect() takes before its first await
    try {
      await this.connect(fetchLiveToken(), this.reconnecting === 'resume' ? this.handle : undefined)
    } catch (err) {
      if (attempt === this.attempt) this.reconnectFailed({ message: errorMessage(err) }, err)
    }
  }

  /**
   * Tries again until the reconnect window runs out. Not reaching the server says nothing about the resumption
   * handle, so only a failure the server gave switches to a fresh session.
   */
  private reconnectFailed(f: Failure, err?: unknown): void {
    if (this.stopping || !this.reconnecting) return
    this.attempt++ // a socket that fails before setup reports it twice, by its close and by connect() throwing
    const quota = 'message' in f ? isQuotaRefusal(f.message) : isQuotaRefusal(f.reason)
    if (quota || err instanceof SignedOutError) return this.fail(f)
    this.unreachable = err instanceof NetworkError
    if (this.reconnecting === 'resume' && !this.unreachable) {
      this.events.log(`resume failed (${describeFailure(f)}), starting a fresh session`)
      this.reconnecting = 'fresh'
      this.handle = undefined
      void this.retry()
      return
    }
    const delays = config.reconnectDelaysMs
    const delay = delays[Math.min(this.retries++, delays.length - 1)]
    this.events.log(`reconnect failed (${describeFailure(f)}), trying again in ${delay / 1000}s`)
    this.reportReconnecting()
    this.retryTimer = setTimeout(() => void this.retry(), delay)
  }

  /** navigator.onLine is only a hint, so a failed try that couldn't reach the server counts as offline too. */
  private get cutOff(): boolean {
    return this.unreachable || navigator.onLine === false
  }

  private reportReconnecting(): void {
    this.events.status('reconnecting', this.cutOff ? NO_CONNECTION : undefined)
  }

  /** A socket can sit open for a while after the network goes, so don't wait for it to close. */
  private onOffline = (): void => {
    if (this.reconnecting) this.reportReconnecting()
    else if (this.ready) this.reconnect('offline')
  }

  private onOnline = (): void => {
    if (!this.reconnecting) return
    this.unreachable = false
    this.reportReconnecting()
    if (!this.retryTimer) return
    clearTimeout(this.retryTimer)
    void this.retry()
  }

  private onPlayingChange(playing: boolean): void {
    clearTimeout(this.quietTimer)
    if (!playing) this.endReplay()
    if (playing) this.events.speaking(true)
    // The queue can run dry for a moment between chunks; without the delay the UI flickers to listening.
    else this.quietTimer = setTimeout(() => this.events.speaking(false), 300)
  }

  private onMicChunk({ pcm, rms }: MicChunk): void {
    const sending = !this.paused && this.sendingMic
    this.micRms = sending ? rms : 0
    if (!sending) return
    if (rms > config.speechRmsThreshold) {
      this.lastSpeechAt = performance.now()
      this.spokeSinceReply = true
      this.idle.touch()
    }
    if (!this.ready) return
    this.session?.sendRealtimeInput({ audio: pcmBlob(new Uint8Array(pcm)) })
    this.activityHasAudio = true
  }

  /**
   * Hands free sends the mic except while the tutor is talking, so a noise or the tutor's own voice from the
   * speaker can't cut it off. Hold to talk sends it only while the button is down.
   */
  private get sendingMic(): boolean {
    if (this.hold) return this.talking
    return this.cut || (!this.modelTurnOpen && !this.player?.playing)
  }

  private get hold(): boolean {
    return this.opts?.turnTaking === 'hold'
  }

  private get slow(): boolean {
    return this.opts?.mode === 'topic' && this.opts.slowSpeech === true
  }

  /**
   * Silences the tutor at once. In hands free the server keeps generating until it hears the learner, so the rest
   * of the turn is dropped as it arrives; in hold to talk the activity start stops it.
   */
  private cutTutor(): void {
    this.stopReplay()
    if (!this.player?.playing && !this.modelTurnOpen) return
    this.player?.clear()
    clearTimeout(this.quietTimer)
    this.events.speaking(false)
    this.cut = this.modelTurnOpen
    this.awaitingFirstAudio = true
    this.tutorInterrupted = true
    this.events.log('you interrupted the tutor (button)')
  }

  private dropTalking(): void {
    clearTimeout(this.releaseTimer)
    this.releaseTimer = undefined
    this.talking = false
    this.heldText = []
  }

  /**
   * Sent plainly in both modes: with automatic activity detection off, gemini-3.8-live answers text on its own, but
   * text inside an activity goes unanswered and doesn't count as its audio, so while the button is down it waits.
   */
  private sendText(text: string): void {
    if (this.hold && this.talking) this.heldText.push(text)
    else this.session?.sendRealtimeInput({ text })
  }

  private onMessage(m: LiveServerMessage): void {
    if (m.setupComplete) {
      this.ready = true
      this.everLive = true
      if (this.reconnecting) this.events.log(`reconnected (${this.reconnecting})`)
      this.reconnecting = null
      this.unreachable = false
      clearTimeout(this.giveUpTimer)
      this.events.status('live')
      this.events.log('setup complete')
      this.updateIdle()
      this.startConversation()
    }

    const update = m.sessionResumptionUpdate
    if (update?.resumable && update.newHandle) this.handle = update.newHandle

    const sc = m.serverContent
    if (sc?.interrupted) {
      // Accidental interruptions are counted from this log, so say whether the button caused it.
      const cause = this.cut || this.hold ? 'after your button' : 'voice detected, not the button'
      this.cut = false
      this.player?.clear()
      this.awaitingFirstAudio = true
      this.modelTurnOpen = false
      this.events.log(`server interrupted the tutor (${cause})`)
      this.tutorInterrupted = true
      this.settleTutorTurn()
    }

    for (const part of sc?.modelTurn?.parts ?? []) {
      const data = part.inlineData?.data
      if (!data || !this.player || !this.ctx) continue
      const newTurn = !this.modelTurnOpen
      this.modelTurnOpen = true
      if (newTurn) {
        this.stopReplay()
        this.beginTutorTurn()
      }
      this.idle.touch()
      if (this.cut) continue
      const startAt = this.player.enqueue(data)
      this.turnAudio?.push(data)
      if (this.awaitingFirstAudio) {
        this.awaitingFirstAudio = false
        if (this.spokeSinceReply) {
          const untilPlay = (startAt - this.ctx.currentTime) * 1000
          const latency = Math.round(performance.now() + untilPlay - this.lastSpeechAt)
          this.spokeSinceReply = false
          this.events.latency(latency)
          this.events.log(`latency ${latency}ms`)
        }
      }
    }

    if (sc?.inputTranscription?.text) this.append('you', sc.inputTranscription.text)
    if (sc?.outputTranscription?.text) this.append('tutor', sc.outputTranscription.text)

    if (sc?.turnComplete) {
      // A line cut off part way has no replay: its text and audio wouldn't match.
      if (this.turnAudio?.length && !this.tutorInterrupted) this.finishedAudio = this.turnAudio
      this.turnAudio = null
      this.awaitingFirstAudio = true
      this.modelTurnOpen = false
      this.cut = false
      this.reconnectsSinceTurn = 0
      this.settleTutorTurn()
      if (this.reconnectAfterTurn) this.reconnect('goAway')
    }

    if (m.goAway) this.onGoAway(m.goAway.timeLeft)
  }

  /** The server will close soon. Switch between turns if there's time, so the tutor isn't cut off. */
  private onGoAway(timeLeft: string | undefined): void {
    const ms = parseDuration(timeLeft) ?? 5000
    this.events.log(`server will close soon (goAway, ${timeLeft ?? '?'} left)`)
    if (!this.modelTurnOpen) {
      this.reconnect('goAway')
      return
    }
    this.reconnectAfterTurn = true
    clearTimeout(this.goAwayTimer)
    this.goAwayTimer = setTimeout(() => this.reconnect('goAway deadline'), Math.max(0, ms - 1000))
  }

  /** Sends the kickoff (or the reseed after a fresh reconnect), once the session is both assigned and set up. */
  private startConversation(): void {
    if (!this.ready || !this.session || this.kickedOff) return
    this.kickedOff = true
    this.sendText(this.kickoff)
  }

  private onClose(e: CloseEvent): void {
    if (this.stopping) return
    const f: Failure = { code: e.code, reason: e.reason, everLive: this.everLive }
    this.events.log(describeFailure(f))
    if (this.reconnecting) this.reconnectFailed(f)
    else if (this.everLive && !isQuotaRefusal(e.reason)) this.reconnect(`closed ${e.code}`)
    else this.fail(f)
  }

  private append(who: Line['who'], text: string): void {
    const conv = this.conv
    if (!conv) return
    if (who === 'tutor') {
      // By id, not position: a late learner chunk may have landed after the tutor's line.
      if (conv.lines.some((l) => l.id === this.tutorLine)) {
        conv.lines = conv.lines.map((l) => (l.id === this.tutorLine ? { ...l, text: l.text + text } : l))
      } else {
        this.tutorLine = this.nextId
        this.tutorMeasured = null
        conv.lines = [...conv.lines, { id: this.nextId++, who, text: text.trimStart() }]
      }
      if (!this.modelTurnOpen) this.settleTutorTurn() // late text for a turn that has ended
    } else {
      const last = conv.lines[conv.lines.length - 1]
      if (last?.who === 'you') conv.lines = [...conv.lines.slice(0, -1), { ...last, text: last.text + text }]
      else conv.lines = [...conv.lines, { id: this.nextId++, who, text: text.trimStart() }]
    }
    this.events.transcript(conv.lines)
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
