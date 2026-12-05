import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { LoaderCircle, Mic, Pause, Settings2, Square } from 'lucide-react'
import { config, type Mode } from './config'
import { sessionLabel, topics } from './prompts'
import { Tutor, type AudioTap, type Line, type Status } from './live/tutor'
import { Button } from '@/components/ui/button'
import { BarVisualizer, type AgentState } from '@/components/ui/bar-visualizer'
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ui/conversation'
import { Message, MessageAvatar, MessageContent } from '@/components/ui/message'
import { SettingsSheet, type LatencyStats } from '@/components/settings-sheet'

const LineText = lazy(() => import('./transcript/line-text'))
const WordCard = lazy(() => import('./dictionary/word-card'))

type Phase ='idle' | 'connecting' | 'reconnecting' | 'listening' | 'speaking' | 'paused' | 'error'

const firstTimeHint: Record<Mode, string> = {
  topic: 'Pick a topic below. Your tutor speaks first: answer in Mandarin, or in English if you get stuck.',
  fluency: 'Your tutor says hello first. Chat the way you would with a friend.',
}

export function App() {
  const [mode, setMode] = useState<Mode>(() => (remembered('luter.mode') === 'fluency' ? 'fluency' : 'topic'))
  const [topic, setTopic] = useState(() => remembered('luter.topic') ?? topics[0].id)
  const [model, setModel] = useState(config.model)
  const [voice, setVoice] = useState(() => config.defaultVoice[mode])
  const [status, setStatus] = useState<Status>('idle')
  const [detail, setDetail] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [paused, setPaused] = useState(false)
  const [tap, setTap] = useState<AudioTap | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [selectedWord, setSelectedWord] = useState<{ line: number; index: number; word: string } | null>(null)
  const [latencies, setLatencies] = useState<number[]>([])
  const [log, setLog] = useState<string[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const tutorRef = useRef<Tutor | null>(null)

  if (!tutorRef.current) {
    tutorRef.current = new Tutor({
      status: (s, d) => {
        setStatus(s)
        setDetail(d ?? '')
      },
      transcript: setLines,
      latency: (ms) => setLatencies((prev) => [...prev, ms]),
      log: (m) => {
        const line = `${new Date().toLocaleTimeString()} ${m}`
        console.info('[luter]', m)
        setLog((prev) => [...prev.slice(-200), line])
      },
      speaking: setSpeaking,
      audio: setTap,
      paused: setPaused,
    })
  }

  useEffect(() => {
    return () => tutorRef.current?.stop()
  }, [])

  useEffect(() => {
    tutorRef.current?.setReading(selectedWord !== null)
  }, [selectedWord])

  const phase: Phase = status === 'live' ? (paused ? 'paused' : speaking ? 'speaking' : 'listening') : status
  const running = status === 'connecting' || status === 'reconnecting' || status === 'live'
  const stats = useMemo(() => summarise(latencies), [latencies])

  function changeMode(m: Mode) {
    setMode(m)
    setVoice(config.defaultVoice[m])
    remember('luter.mode', m)
  }

  function changeTopic(id: string) {
    setTopic(id)
    remember('luter.topic', id)
  }

  function start() {
    setLatencies([])
    setLog([])
    void tutorRef.current?.start({ mode, topic, model, voice })
  }

  function mainAction() {
    if (!running) start()
    else if (paused) tutorRef.current?.resume()
    else if (status === 'live') tutorRef.current?.pause()
  }

  function report() {
    return [
      `Luter phase 0 session, ${new Date().toISOString()}`,
      `Practising: ${sessionLabel(mode, topic)}`,
      `Model: ${model}`,
      `Voice: ${voice}`,
      `VAD silence: ${config.vadSilenceMs}ms`,
      `Latency: ${stats ? `${stats.count} turns, median ${stats.median}ms, best ${stats.min}ms, worst ${stats.max}ms, ${stats.underOneSecond}% under 1s` : 'none measured'}`,
      `All latencies: ${latencies.join(', ')}`,
      '',
      'Transcript:',
      ...lines.map((l) => `${l.who === 'you' ? 'You' : 'Tutor'}: ${l.text}`),
    ].join('\n')
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="flex items-center gap-3 border-b px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3">
        <img src="/mascot.png" alt="" className="size-9" />
        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          onClick={() => setSettingsOpen(true)}
        >
          <h1 className="text-base leading-tight font-semibold">Luter</h1>
          <p className="truncate text-sm text-muted-foreground">{sessionLabel(mode, topic)}</p>
        </button>
        <Button
          variant="ghost"
          size="icon-lg"
          className="size-11 rounded-full"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings2 className="size-5" />
        </Button>
      </header>

      <Conversation className="min-h-0">
        <ConversationContent className="px-4 py-2">
          {lines.length === 0 ? (
            <ConversationEmptyState className="min-h-[50dvh]">
              <img
                src="/mascot.png"
                alt=""
                className={`size-28 ${phase === 'connecting' ? 'motion-safe:animate-pulse' : 'motion-safe:animate-float'}`}
              />
              <div className="max-w-xs space-y-1">
                <h2 className="text-lg font-semibold">
                  {phase === 'connecting' ? 'Getting your tutor…' : 'Ready when you are'}
                </h2>
                <p className="text-sm text-muted-foreground">{firstTimeHint[mode]}</p>
              </div>
            </ConversationEmptyState>
          ) : (
            lines.map((l) => (
              <Message key={l.id} from={l.who === 'you' ? 'user' : 'assistant'} className="py-2">
                <MessageContent className="text-base leading-relaxed">
                  <Suspense fallback={l.text}>
                    <LineText
                      text={l.text}
                      selected={selectedWord?.line === l.id ? selectedWord.index : undefined}
                      onSelect={(index, word) =>
                        setSelectedWord((prev) =>
                          prev?.line === l.id && prev.index === index ? null : { line: l.id, index, word },
                        )
                      }
                    />
                  </Suspense>
                </MessageContent>
                {l.who === 'tutor' && <MessageAvatar src="/mascot.png" name="Tutor" className="ring-0" />}
              </Message>
            ))
          )}
        </ConversationContent>
        <ConversationScrollButton className="size-10" />
      </Conversation>

      <footer className="flex flex-col items-center gap-2 border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {mode === 'topic' && !running && !selectedWord && (
          <TopicPicker value={topic} onChange={changeTopic} />
        )}
        {selectedWord && (
          <Suspense fallback={null}>
            <WordCard
              word={selectedWord.word}
              canExplain={status === 'live'}
              onExplain={() => {
                tutorRef.current?.explain(selectedWord.word)
                setSelectedWord(null)
              }}
              onClose={() => setSelectedWord(null)}
            />
          </Suspense>
        )}
        <BarVisualizer
          state={visualiserState(phase, speaking)}
          mediaStream={tap?.stream}
          audioContext={tap?.context}
          barCount={9}
          minHeight={12}
          centerAlign
          className={`h-10 max-w-48 rounded-none bg-transparent p-0 transition-opacity ${running ? '' : 'opacity-15'}`}
          aria-hidden
        />
        <p
          role="status"
          className={`min-h-5 max-w-sm text-center text-sm ${phase === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {statusText(phase, detail, speaking)}
        </p>
        {/* Three columns keep the main button centred whether or not End is showing. */}
        <div className="mt-1 grid w-full max-w-xs grid-cols-[1fr_auto_1fr] items-center">
          <Button
            size="icon-lg"
            variant={running && !paused ? 'secondary' : 'default'}
            className="col-start-2 size-20 rounded-full shadow-sm [&_svg:not([class*='size-'])]:size-7"
            aria-label={!running ? 'Start conversation' : paused ? 'Carry on talking' : 'Pause'}
            disabled={phase === 'connecting' || phase === 'reconnecting'}
            onClick={mainAction}
          >
            {phase === 'connecting' || phase === 'reconnecting' ? (
              <LoaderCircle className="animate-spin" />
            ) : running && !paused ? (
              <Pause className="fill-current" />
            ) : (
              <Mic />
            )}
          </Button>
          {running && (
            <Button
              size="icon-lg"
              variant="ghost"
              className="size-12 justify-self-center rounded-full text-muted-foreground"
              aria-label="End conversation"
              onClick={() => tutorRef.current?.stop()}
            >
              <Square className="size-4 fill-current" />
            </Button>
          )}
        </div>
      </footer>

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        running={running}
        mode={mode}
        onModeChange={changeMode}
        model={model}
        onModelChange={setModel}
        voice={voice}
        onVoiceChange={setVoice}
        latencies={latencies}
        stats={stats}
        log={log}
        report={lines.length > 0 ? report : undefined}
        onTestReconnect={status === 'live' ? (fresh) => tutorRef.current?.testReconnect(fresh) : undefined}
      />
    </div>
  )
}

function TopicPicker({ value, onChange }: { value: string; onChange(id: string): void }) {
  return (
    <div role="radiogroup" aria-label="Topic" className="flex max-w-sm flex-wrap justify-center gap-2 pb-1">
      {topics.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={t.id === value}
          onClick={() => onChange(t.id)}
          className="h-10 rounded-full border px-3.5 text-sm transition-colors aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// Storage can be blocked (private mode) or cleared; the app still works with the defaults.
function remembered(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Not remembered next time, which is fine.
  }
}

function visualiserState(phase: Phase, speaking: boolean): AgentState | undefined {
  if (phase === 'reconnecting') return 'connecting'
  if (phase === 'paused') return speaking ? 'speaking' : undefined
  if (phase === 'connecting' || phase === 'listening' || phase === 'speaking') return phase
  return undefined
}

function statusText(phase: Phase, detail: string, speaking: boolean): string {
  switch (phase) {
    case 'idle':
      return detail || 'Tap to start. Headphones help.'
    case 'connecting':
      return 'Connecting…'
    case 'reconnecting':
      return 'Reconnecting, hold on…'
    case 'listening':
      return 'Your turn, just talk'
    case 'speaking':
      return 'Tutor is talking'
    case 'paused':
      return speaking ? "Tutor is talking. It can't hear you while paused" : 'Paused. Take your time, tap the mic to carry on'
    case 'error':
      return detail || 'Something went wrong. Tap to try again.'
  }
}

function summarise(values: number[]): LatencyStats | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
  return {
    count: values.length,
    median,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    underOneSecond: Math.round((values.filter((v) => v < 1000).length / values.length) * 100),
  }
}
