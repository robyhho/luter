import { useEffect, useRef } from 'react'
import type { AudioTap } from '../live/tutor'
import { cn } from '@/lib/utils'
import { layers } from './layers'
import { mouthFor, settle, type Mood, type Mouth } from './mood'
import './mascot.css'

const BLINK_MS = 140
const MOUTH_HOLD_MS = 70

interface Props {
  mood: Mood
  /** The tutor's voice and the learner's mic, while a session runs. */
  tap?: AudioTap | null
  /** True when the last transcript line is the learner's, so a quiet mic means waiting for the tutor. */
  learnerSpokeLast?: boolean
  /** Head and shoulders only, for small spaces. */
  bust?: boolean
  className?: string
}

/**
 * The tutor's face. The base drawing never changes; eye and mouth layers drawn on the same picture are shown over it,
 * and the figure moves with CSS. Levels and blinks are written to data attributes from one animation frame loop, so
 * nothing re-renders at audio rate.
 */
export default function LivingMascot({ mood, tap, learnerSpokeLast = false, bust = false, className }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const live = useRef({ mood, learnerSpokeLast })
  live.current = { mood, learnerSpokeLast }

  useEffect(() => {
    const el = root.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout>
    const blink = () => {
      timer = setTimeout(() => {
        el.dataset.blink = ''
        timer = setTimeout(() => {
          delete el.dataset.blink
          blink()
        }, BLINK_MS)
      }, 2500 + Math.random() * 3500)
    }
    blink()
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const el = root.current
    if (!el || tap) return
    el.dataset.mood = mood
    el.dataset.mouth = 'closed'
    el.style.setProperty('--level', '0')
    el.style.setProperty('--mic', '0')
  }, [tap, mood])

  useEffect(() => {
    const el = root.current
    if (!el || !tap) return
    const source = tap.context.createMediaStreamSource(tap.stream)
    const analyser = tap.context.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)

    let frame = 0
    let level = 0
    let mic = 0
    let mouth: Mouth = 'closed'
    let mouthSince = 0
    let lastSound = performance.now()

    const tick = (now: number) => {
      analyser.getFloatTimeDomainData(samples)
      let sum = 0
      for (const s of samples) sum += s * s
      // Speech sits around 0.05 to 0.25 RMS; opens fast and settles back slowly, like a jaw.
      level = Math.max(Math.min(1, Math.sqrt(sum / samples.length) * 4), level * 0.86)
      mic = Math.max(Math.min(1, tap.mic() * 10), mic * 0.85)
      if (mic > 0.15) lastSound = now

      const { mood: base, learnerSpokeLast } = live.current
      const shown = settle(base, learnerSpokeLast, now - lastSound)
      const next = shown === 'talking' ? mouthFor(level, mouth) : 'closed'
      if (next !== mouth && now - mouthSince >= MOUTH_HOLD_MS) {
        mouth = next
        mouthSince = now
      }
      el.dataset.mood = shown
      el.dataset.mouth = mouth
      el.style.setProperty('--level', level.toFixed(3))
      el.style.setProperty('--mic', mic.toFixed(3))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      source.disconnect()
    }
  }, [tap])

  return (
    <div ref={root} className={cn('mascot', bust && 'mascot-bust', className)} data-mood={mood} data-mouth="closed" aria-hidden>
      <div className="mascot-move">
        <div className="mascot-breathe">
          <img src="/mascot.webp" alt="" draggable={false} />
          {Object.entries(layers).map(([name, at]) => (
            <img
              key={name}
              src={`/mascot/${name}.webp`}
              alt=""
              draggable={false}
              data-layer={name}
              style={{ left: `${at.left}%`, top: `${at.top}%`, width: `${at.width}%`, height: `${at.height}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
