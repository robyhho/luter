import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai'
import { config, type Mode } from '../config'
import { sessionPrompt, type SessionPrompt } from '../prompts'
import { bytesToBase64 } from '../audio/base64'
import { startMic, type Mic, type MicChunk } from '../audio/mic'
import { PcmPlayer } from '../audio/player'
import { keepScreenAwake, setAudioSession } from '../device'
import { fetchLiveToken } from './token'
import { IdleWatch, describeFailure, isQuotaRefusal, parseDuration, resumeSeed, type Failure } from './session'

export type Status = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error'

export interface Line {
  id: number
  who: 'you' | 'tutor'
  text: string
}

/** The tutor's voice as a stream, with the context it lives in, for visualisers. */
export interface AudioTap {
  context: AudioContext
  stream: MediaStream
}

export interface StartOptions {
  mode: Mode
  topic: string
  model: string
  voice: string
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
}

const IDLE_MESSAGE = 'Ended after a minute of quiet. Tap to start again.'
const PAUSED_MESSAGE = 'Ended after 10 minutes paused. Tap to start again.'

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

  private lines: Line[] = []
  private nextId = 1

  // Latency timing
  private lastSpeechAt = 0 // performance.now() when your voice was last above threshold
  private spokeSinceReply = false
  private awaitingFirstAudio = true

  constructor(private events: TutorEvents) {}

  async start(opts: StartOptions): Promise<void> {
    this.opts = opts
    this.prompt = sessionPrompt(opts.mode, opts.topic)
    this.stopping = false
    this.everLive = false
    this.handle = undefined
    this.reconnectsSinceTurn = 0
    this.kickoff = this.prompt.kickoff
    this.kickedOff = false
    this.lines = []
    this.events.transcript([])
    this.events.status('connecting')

    try {
      // Create the AudioContext before any await, while we're still inside the
      // tap, or iOS keeps it suspended.
      this.ctx = new AudioContext()
      const token = fetchLiveToken() // runs while the mic starts
      token.catch(() => {}) // awaited below; stops an unhandled rejection if the mic fails first
      setAudioSession('play-and-record')
      this.releaseWake = keepScreenAwake()
      await this.ctx.resume()
      this.player = new PcmPlayer(this.ctx, (playing) => this.onPlayingChange(playing))
      const tap = this.ctx.createMediaStreamDestination()
      this.player.output.connect(tap)
      this.events.audio({ context: this.ctx, stream: tap.stream })
      this.mic = await startMic(this.ctx, (c) => this.onMicChunk(c))
      this.updateIdle()
      await this.connect(token)
    } catch (err) {
      this.fail({ message: errorMessage(err) })
    }
  }

  stop(reason?: string): void {
    this.stopping = true
    this.attempt++
    this.session?.close()
    this.cleanup()
    this.events.status('idle', reason)
  }

  /** Asks the tutor to explain a word from the transcript, then carry on. False if no session is live. */
  explain(word: string): boolean {
    if (!this.ready || !this.session || !this.prompt) return false
    this.session.sendRealtimeInput({ text: this.prompt.explain(word) })
    this.idle.touch()
    this.events.log(`explain ${word}`)
    return true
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
    const ai = new GoogleGenAI({ apiKey: await token, httpOptions: { apiVersion: config.apiVersion } })
    if (attempt !== this.attempt) return
    this.events.log(`connecting to ${opts.model} with voice ${opts.voice}${handle ? ', resuming' : ''}`)
    const session = await ai.live.connect({
      model: opts.model,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: this.prompt!.system,
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice } } },
        inputAudioTranscription: { languageCodes: config.transcriptionLanguages[opts.mode] },
        outputAudioTranscription: {},
        realtimeInputConfig: {
          automaticActivityDetection: { silenceDurationMs: config.vadSilenceMs },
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

  private updateIdle(): void {
    if (!this.mic) return
    if (this.paused || this.reading) this.idle.stop()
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
    this.reconnecting = null
    this.reconnectAfterTurn = false
    this.modelTurnOpen = false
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
    this.events.status('error', detail)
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
    this.spokeSinceReply = false // the gap isn't reply latency
    this.awaitingFirstAudio = true
    this.reconnecting = this.handle ? 'resume' : 'fresh'
    this.events.log(`reconnecting (${why}), ${this.reconnecting === 'resume' ? 'resuming' : 'fresh session'}`)
    this.events.status('reconnecting')
    const old = this.session
    this.session = undefined
    this.ready = false
    this.attempt++ // so the old socket's close is ignored
    old?.close()
    void this.retry()
  }

  private async retry(): Promise<void> {
    if (this.reconnecting === 'fresh') {
      this.kickoff = resumeSeed(this.lines, config.resumeSeedTurns)
      this.kickedOff = false
    }
    try {
      await this.connect(fetchLiveToken(), this.reconnecting === 'resume' ? this.handle : undefined)
    } catch (err) {
      this.reconnectFailed({ message: errorMessage(err) })
    }
  }

  private reconnectFailed(f: Failure): void {
    if (this.stopping) return
    const quota = 'message' in f ? isQuotaRefusal(f.message) : isQuotaRefusal(f.reason)
    if (this.reconnecting === 'resume' && !quota) {
      this.events.log(`resume failed (${describeFailure(f)}), starting a fresh session`)
      this.reconnecting = 'fresh'
      this.handle = undefined
      void this.retry()
      return
    }
    this.fail(f)
  }

  private onPlayingChange(playing: boolean): void {
    clearTimeout(this.quietTimer)
    if (playing) this.events.speaking(true)
    // The queue can run dry for a moment between chunks; without the delay the UI flickers to listening.
    else this.quietTimer = setTimeout(() => this.events.speaking(false), 300)
  }

  private onMicChunk({ pcm, rms }: MicChunk): void {
    if (this.paused) return
    if (rms > config.speechRmsThreshold && !this.player?.playing) {
      this.lastSpeechAt = performance.now()
      this.spokeSinceReply = true
      this.idle.touch()
    }
    if (!this.ready) return
    this.session?.sendRealtimeInput({
      audio: { data: bytesToBase64(new Uint8Array(pcm)), mimeType: 'audio/pcm;rate=16000' },
    })
  }

  private onMessage(m: LiveServerMessage): void {
    if (m.setupComplete) {
      this.ready = true
      this.everLive = true
      if (this.reconnecting) this.events.log(`reconnected (${this.reconnecting})`)
      this.reconnecting = null
      this.events.status('live')
      this.events.log('setup complete')
      this.idle.touch()
      this.startConversation()
    }

    const update = m.sessionResumptionUpdate
    if (update?.resumable && update.newHandle) this.handle = update.newHandle

    const sc = m.serverContent
    if (sc?.interrupted) {
      this.player?.clear()
      this.awaitingFirstAudio = true
      this.modelTurnOpen = false
      this.events.log('interrupted')
    }

    for (const part of sc?.modelTurn?.parts ?? []) {
      const data = part.inlineData?.data
      if (!data || !this.player || !this.ctx) continue
      this.modelTurnOpen = true
      this.idle.touch()
      const startAt = this.player.enqueue(data)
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
      this.awaitingFirstAudio = true
      this.modelTurnOpen = false
      this.reconnectsSinceTurn = 0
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
    this.session.sendRealtimeInput({ text: this.kickoff })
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
    const last = this.lines[this.lines.length - 1]
    if (last && last.who === who) {
      this.lines = [...this.lines.slice(0, -1), { ...last, text: last.text + text }]
    } else {
      this.lines = [...this.lines, { id: this.nextId++, who, text: text.trimStart() }]
    }
    this.events.transcript(this.lines)
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
