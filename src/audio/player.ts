import { config } from '../config'
import { base64ToBytes } from './base64'

/** Plays streamed 24kHz PCM chunks back to back, and can stop instantly. */
export class PcmPlayer {
  private nextStart = 0
  private sources = new Set<AudioBufferSourceNode>()
  /** Everything the tutor says passes through here, so it can be tapped for a visualiser. */
  readonly output: GainNode

  constructor(
    private ctx: AudioContext,
    private onPlayingChange: (playing: boolean) => void = () => {},
  ) {
    this.output = ctx.createGain()
    this.output.connect(ctx.destination)
  }

  get playing(): boolean {
    return this.sources.size > 0
  }

  /** Queues a base64 PCM chunk. Returns the AudioContext time it will start. */
  enqueue(b64: string): number {
    const bytes = base64ToBytes(b64)
    const samples = new Int16Array(bytes.buffer, 0, bytes.byteLength >> 1)
    const floats = new Float32Array(samples.length)
    for (let i = 0; i < samples.length; i++) floats[i] = samples[i] / 0x8000

    const buffer = this.ctx.createBuffer(1, floats.length, config.audio.outputSampleRate)
    buffer.copyToChannel(floats, 0)
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.connect(this.output)

    const start = Math.max(this.ctx.currentTime + config.audio.playbackLeadSeconds, this.nextStart)
    src.start(start)
    this.nextStart = start + buffer.duration
    this.sources.add(src)
    if (this.sources.size === 1) this.onPlayingChange(true)
    src.onended = () => {
      this.sources.delete(src)
      if (this.sources.size === 0) this.onPlayingChange(false)
    }
    return start
  }

  /** Stops playback immediately and drops anything queued. */
  clear(): void {
    const wasPlaying = this.playing
    for (const src of this.sources) {
      src.onended = null
      try {
        src.stop()
      } catch {
        // already stopped
      }
    }
    this.sources.clear()
    this.nextStart = 0
    if (wasPlaying) this.onPlayingChange(false)
  }
}
