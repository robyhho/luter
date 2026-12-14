import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Hand, Layers, LoaderCircle, Mic, Pause, Settings2, Square, Volume2 } from 'lucide-react'
import type { Me, Mode, Profile, ProfileUpdate, SessionPlan, TopicSummary, Verdict } from '../shared/api'
import type { FluencyPlan, ItemKind } from '../shared/english'
import { config } from './config'
import {
  SignedOutError,
  getFluencyPlan,
  getMe,
  getPlan,
  getProgress,
  getTopics,
  putProfile,
  saveQuickReview,
  saveSession,
  signOut,
} from './api'
import { belongsToSomeoneElse, cachedProfile, defaultTopic, forgetLocalData, languageName, orderTopics, pickerTopics, rememberProfile } from './profile'
import { Tutor, loadLiveSdk, type AudioTap, type Line, type Status, type TurnTaking } from './live/tutor'
import { summariseDrift, type DriftSummary } from './live/drift'
import { reviewOutbox, sessionOutbox } from './live/outbox'
import type { LookedUp } from './live/record'
import { useInterviewReview } from './review/use-review'
import { useQuickReview } from './quick-review/use-quick-review'
import { learnerReaction, moodFor, type Phase, type Reaction } from './mascot/mood'
import { unlockSpeech } from './quick-review/speech'
import {
  cachedEnglishCounts,
  englishCounts,
  englishKnowLine,
  homeHint,
  homeSteps,
  mandarinKnowLine,
  rememberEnglishCounts,
  type EnglishCounts,
  type Step,
} from './home'
import { Button } from '@/components/ui/button'
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ui/conversation'
import { Message, MessageAvatar, MessageContent } from '@/components/ui/message'
import { SettingsSheet, type LatencyStats } from '@/components/settings-sheet'
import { InterviewSheet } from '@/components/interview-sheet'
import {
  PERSONALITIES,
  SCENARIOS,
  levelLabel,
  normaliseInterview,
  parseInterview,
  personalityById,
  resolvePersonality,
  roleLabel,
  scenarioById,
  setupLabel,
  type FluencySetup,
  type InterviewChoice,
  type Personality,
  type PersonalityChoice,
  type ScenarioId,
} from './scenarios'

const LineText = lazy(() => import('./transcript/line-text'))
const EnglishLine = lazy(() => import('./transcript/english-line'))
const WordCard = lazy(() => import('./dictionary/word-card'))
const LivingMascot = lazy(() => import('./mascot/living-mascot'))
const Onboarding = lazy(() => import('./onboarding'))
const SignIn = lazy(() => import('./sign-in'))
const FeedbackCard = lazy(() => import('./feedback/feedback-card'))
const FeedbackSheet = lazy(() => import('./feedback/feedback-sheet'))
const ReviewSheet = lazy(() => import('./review/review-sheet'))
const QuickReviewScreen = lazy(() => import('./quick-review/review-screen'))
const ProgressSheet = lazy(() => import('./progress/progress-sheet'))

/** Start never waits longer than this for a plan that's still loading; it uses the topic's core words, or nothing from earlier English sessions, instead. */
const PLAN_WAIT_MS = 4000
const REACTION_MS = 1800
const NO_WORDS: string[] = []

export function App() {
  const [cache] = useState(cachedProfile)
  const [me, setMe] = useState<Me | null>(cache?.me ?? null)
  const [topics, setTopics] = useState<TopicSummary[] | null>(cache?.topics ?? null)
  const [loadError, setLoadError] = useState('')
  const [signedOut, setSignedOut] = useState(false)

  const load = useCallback(async (fresh?: Me) => {
    setLoadError('')
    if (fresh) setMe(fresh)
    try {
      const [m, t] = await Promise.all([fresh ?? getMe(), getTopics()])
      // Anything kept here that isn't provably this learner's, unsent saves included, mustn't reach their account.
      if (belongsToSomeoneElse(cachedProfile()?.me.email, m.email)) forgetLocalData()
      setMe(m)
      setTopics(t)
      rememberProfile(m, t)
    } catch (e) {
      if (e instanceof SignedOutError) {
        // Local data stays: most often the same learner signs back in, and their unsent saves are still theirs.
        setMe(null)
        setTopics(null)
        setSignedOut(true)
        return
      }
      // With a cached profile the learner carries on; any real problem shows up when they start talking.
      setLoadError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function saveProfile(update: ProfileUpdate) {
    await load(await putProfile(update))
  }

  async function signOutHere() {
    await signOut()
    forgetLocalData()
    setMe(null)
    setTopics(null)
    setSignedOut(true)
  }

  if (signedOut) {
    return (
      <Suspense fallback={<Splash title="Getting things ready…" />}>
        <SignIn
          onSignedIn={(email) => {
            // Before anything else can run with the new cookie, such as the outbox flush on the next launch.
            if (belongsToSomeoneElse(cachedProfile()?.me.email, email)) forgetLocalData()
            setSignedOut(false)
            void load()
          }}
        />
      </Suspense>
    )
  }
  if (!me || !topics) {
    return loadError ? (
      <Splash title="Couldn't load your profile" detail={loadError} onRetry={() => void load()} />
    ) : (
      <Splash title="Getting things ready…" />
    )
  }
  if (!me.profile) {
    return (
      <Suspense fallback={<Splash title="Getting things ready…" />}>
        <Onboarding topics={topics} onDone={(m) => void load(m)} />
      </Suspense>
    )
  }
  return <MainScreen email={me.email} profile={me.profile} topics={topics} onSaveProfile={saveProfile} onSignOut={signOutHere} />
}

function Splash({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className="flex h-dvh flex-col bg-background px-5 pt-[env(safe-area-inset-top)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <img src="/mascot.webp" alt="" className={`size-28 ${onRetry ? '' : 'motion-safe:animate-pulse'}`} />
        <div className="max-w-xs space-y-1">
          <h1 className="text-lg font-semibold">{title}</h1>
          {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
        </div>
      </div>
      {onRetry && (
        <Button className="h-14 w-full rounded-full text-base" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  )
}

function MainScreen({
  email,
  profile,
  topics,
  onSaveProfile,
  onSignOut,
}: {
  email: string
  profile: Profile
  topics: TopicSummary[]
  onSaveProfile(update: ProfileUpdate): Promise<void>
  onSignOut(): Promise<void>
}) {
  const mode = profile.mode
  const ordered = useMemo(() => orderTopics(topics), [topics])
  const [lastTopic, setLastTopic] = useState(() => remembered('luter.topic'))
  const topic = defaultTopic(ordered, lastTopic)
  const topicLabel = ordered.find((t) => t.id === topic)?.label
  const [scenario, setScenario] = useState<ScenarioId>(() => scenarioById(remembered('luter.scenario')).id)
  const [interview, setInterview] = useState<InterviewChoice>(() => parseInterview(remembered('luter.interview')))
  const [interviewOpen, setInterviewOpen] = useState(false)
  // Set when the setup sheet was opened to run the interview again, so its button starts it.
  const [retrying, setRetrying] = useState(false)
  const [personality, setPersonality] = useState<PersonalityChoice>(() => personalityById(remembered('luter.personality')))
  // What Random settled on for the last session, for the session report.
  const [playedAs, setPlayedAs] = useState<Personality | null>(null)
  const label = `${languageName[profile.targetLanguage]} · ${mode === 'topic' ? (topicLabel ?? 'Pick a topic') : setupLabel({ scenario, interview })}`
  const [model, setModel] = useState(config.model)
  const [voice, setVoice] = useState(() => config.defaultVoice[mode])
  const [turnTaking, setTurnTaking] = useState<TurnTaking>(() =>
    remembered('luter.turnTaking') === 'hold' ? 'hold' : 'hands-free',
  )
  const hold = turnTaking === 'hold'
  const [slowSpeech, setSlowSpeech] = useState(() => remembered('luter.slowSpeech') === 'on')
  // Hold to talk: the main button is down.
  const [holding, setHolding] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [detail, setDetail] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [paused, setPaused] = useState(false)
  const [tap, setTap] = useState<AudioTap | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [replaying, setReplaying] = useState<number | null>(null)
  const [selectedWord, setSelectedWord] = useState<{ line: number; index: number; word: string } | null>(null)
  const [latencies, setLatencies] = useState<number[]>([])
  const [log, setLog] = useState<string[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  // The last conversation's feedback cards can still be rated, before its save goes.
  const [rating, setRating] = useState(false)
  const [cardsOpen, setCardsOpen] = useState(false)
  const review = useInterviewReview()
  const [drift, setDrift] = useState<DriftSummary>(() => summariseDrift([], 0))
  const [planVersion, setPlanVersion] = useState(0)
  const planRef = useRef<{ topic: string; plan: Promise<SessionPlan | null> } | null>(null)
  const fluencyPlanRef = useRef<Promise<FluencyPlan | null> | null>(null)
  const lookedUpRef = useRef<{ word: string; words: LookedUp[] } | null>(null)
  const tutorRef = useRef<Tutor | null>(null)
  const Text = mode === 'fluency' ? EnglishLine : LineText
  // What the next conversation brings, for the home screen's words; null until its plan has loaded.
  const [planNews, setPlanNews] = useState<{ topic: string; newWords: number; words: string[] } | null>(null)
  const [resurfaced, setResurfaced] = useState<ItemKind[] | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  // Topic, scenario and personality pickers, behind a link so the first screen has one thing to press.
  const [choosing, setChoosing] = useState(false)

  // The learner's vocabulary or topics changed, so the plan fetched before is out of date.
  const refreshPlan = useCallback(() => {
    planRef.current = null
    fluencyPlanRef.current = null
    setPlanVersion((v) => v + 1)
  }, [])
  const quick = useQuickReview(mode, planVersion)
  const counts = useEnglishCounts(mode, planVersion)
  const { pendingChanged } = quick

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
      drift: setDrift,
      saved: refreshPlan,
      rating: (open) => {
        setRating(open)
        if (open) setCardsOpen(true)
      },
      ended: ({ id, lines, interview }) => interview && review.begin(id, interview, lines),
      replaying: setReplaying,
    })
  }

  // Right after first paint, so neither the home screen nor Start waits on the Live SDK. If this fails, Start
  // loads it again and reports any error itself.
  useEffect(() => {
    const warm = setTimeout(() => void loadLiveSdk().catch(() => {}))
    return () => clearTimeout(warm)
  }, [])

  // Fetched ahead of time so pressing Start isn't slowed down by it.
  useEffect(() => {
    if (mode === 'topic' && topic) currentPlan(topic)
    if (mode === 'fluency') currentFluencyPlan()
  }, [mode, topic, planVersion])

  // Sessions that couldn't be saved yet, or were cut off when the app closed: retried at launch, back in the
  // foreground and when the network returns, since a home screen app can stay open for days.
  useEffect(() => {
    const flush = (refresh: boolean) =>
      void Promise.all([sessionOutbox.flush(saveSession), reviewOutbox.flush(saveQuickReview)]).then(([session, review]) => {
        if (review) pendingChanged()
        if (session || review || refresh) refreshPlan()
      })
    // Coming back is also a new day for strength decay, so the plan is fetched again either way.
    const onVisible = () => document.visibilityState === 'visible' && flush(true)
    const onOnline = () => flush(false)
    flush(false)
    document.addEventListener('visibilitychange', onVisible)
    addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      removeEventListener('online', onOnline)
    }
  }, [refreshPlan, pendingChanged])

  function currentPlan(id: string): Promise<SessionPlan | null> {
    if (planRef.current?.topic === id) return planRef.current.plan
    const plan = getPlan(id)
      .then((p) => {
        setPlanNews({ topic: id, newWords: p.newWords.length, words: p.newWords.map((w) => w.text) })
        return p
      })
      .catch((err) => {
        console.warn('[luter] plan', err)
        if (planRef.current?.plan === plan) planRef.current = null // so the next Start tries again
        return null
      })
    planRef.current = { topic: id, plan }
    return plan
  }

  function currentFluencyPlan(): Promise<FluencyPlan | null> {
    if (fluencyPlanRef.current) return fluencyPlanRef.current
    const plan = getFluencyPlan()
      .then((p) => {
        setResurfaced(p.items.map((i) => i.kind))
        return p
      })
      .catch((err) => {
        console.warn('[luter] fluency plan', err)
        if (fluencyPlanRef.current === plan) fluencyPlanRef.current = null // so the next Start tries again
        return null
      })
    fluencyPlanRef.current = plan
    return plan
  }

  /** A plan fetched before the last session's save finished doesn't know what that session taught. */
  function freshPlan<T>(fetch: () => Promise<T | null>): Promise<T | null> {
    const saving = tutorRef.current?.pendingSave
    const fetched = saving ? saving.then(fetch, fetch) : fetch()
    return Promise.race([fetched, new Promise<null>((resolve) => setTimeout(() => resolve(null), PLAN_WAIT_MS))])
  }

  useEffect(() => {
    return () => tutorRef.current?.stop()
  }, [])

  useEffect(() => {
    tutorRef.current?.setReading(selectedWord !== null)
  }, [selectedWord])

  // A dropped connection loses the press, so the button shouldn't look held when it comes back.
  if (holding && status !== 'live') setHolding(false)
  const phase: Phase =
    status !== 'live'
      ? status
      : hold
        ? holding
          ? 'listening'
          : speaking
            ? 'speaking'
            : 'ready'
        : paused
          ? 'paused'
          : speaking
            ? 'speaking'
            : 'listening'
  const running = status === 'connecting' || status === 'reconnecting' || status === 'live'
  const holdable = hold && status === 'live'

  // A short face for something that just happened: a hop when the tutor arrives, a smile when the learner uses a
  // new word, a puzzled look when they're stuck or ask for an explanation.
  const [reaction, setReaction] = useState<Reaction | null>(null)
  const reactionTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const react = useCallback((r: Reaction) => {
    clearTimeout(reactionTimer.current)
    setReaction(r)
    reactionTimer.current = setTimeout(() => setReaction(null), REACTION_MS)
  }, [])
  useEffect(() => () => clearTimeout(reactionTimer.current), [])

  const wasLive = useRef(false)
  useEffect(() => {
    if (status === 'live' && !wasLive.current) react('happy')
    wasLive.current = status === 'live'
  }, [status, react])

  // A learner line is finished once a tutor line follows it.
  const reactedTo = useRef(-1)
  const newWords = mode === 'topic' && planNews?.topic === topic ? planNews.words : NO_WORDS
  useEffect(() => {
    let last = lines.length - 1
    while (last >= 0 && lines[last].who !== 'you') last--
    if (last < 0 || last === lines.length - 1 || lines[last].id <= reactedTo.current) return
    reactedTo.current = lines[last].id
    const r = learnerReaction(lines[last].text, newWords, mode)
    if (r) react(r)
  }, [lines, newWords, mode, react])
  const mood = moodFor(phase, reaction)
  const learnerSpokeLast = lines.at(-1)?.who === 'you'

  const cardCount = lines.filter((l) => l.feedback).length
  const canRate = running || rating
  const rate = (lineId: number, verdict: Verdict | undefined) => tutorRef.current?.rate(lineId, verdict)

  function closeCards() {
    setCardsOpen(false)
    tutorRef.current?.finishRating()
  }
  const stats = useMemo(() => summarise(latencies), [latencies])

  // A new way of practising gets that mode's own default voice.
  const [voiceMode, setVoiceMode] = useState(mode)
  if (voiceMode !== mode) {
    setVoiceMode(mode)
    setVoice(config.defaultVoice[mode])
  }

  async function saveProfile(update: ProfileUpdate) {
    await onSaveProfile(update)
    refreshPlan()
  }

  function changeTopic(id: string) {
    setLastTopic(id)
    remember('luter.topic', id)
  }

  function changeScenario(id: ScenarioId) {
    setScenario(id)
    remember('luter.scenario', id)
    if (id === 'interview') setInterviewOpen(true)
  }

  function changeInterview(choice: InterviewChoice) {
    setInterview(choice)
    remember('luter.interview', JSON.stringify(choice))
  }

  function changeTurnTaking(value: TurnTaking) {
    setTurnTaking(value)
    remember('luter.turnTaking', value)
  }

  function changeSlowSpeech(value: boolean) {
    setSlowSpeech(value)
    remember('luter.slowSpeech', value ? 'on' : 'off')
  }

  function changePersonality(id: PersonalityChoice) {
    setPersonality(id)
    remember('luter.personality', id)
  }

  function closeInterview() {
    setInterviewOpen(false)
    setRetrying(false)
    changeInterview(normaliseInterview(interview))
  }

  function retryInterview() {
    review.setOpen(false)
    setRetrying(true)
    changeScenario('interview')
  }

  function startRetry() {
    closeInterview()
    start()
  }

  function start() {
    setChoosing(false)
    review.clear()
    const fluency: FluencySetup = { scenario, interview, personality: resolvePersonality(personality) }
    setPlayedAs(mode === 'fluency' ? fluency.personality : null)
    setLatencies([])
    setLog([])
    const plan = mode === 'topic' && topic ? freshPlan(() => currentPlan(topic)) : undefined
    const fluencyPlan = mode === 'fluency' && scenario !== 'interview' ? freshPlan(currentFluencyPlan) : undefined
    void tutorRef.current?.start({
      mode,
      topic: topic ?? '',
      model,
      voice,
      target: profile.targetLanguage,
      support: profile.supportLanguage,
      plan,
      fluency,
      fluencyPlan,
      turnTaking,
      slowSpeech: mode === 'topic' && slowSpeech,
    })
  }

  // Hold to talk is a gate by itself, so it has no pause; its button works by press and release instead.
  function mainAction() {
    if (!running) start()
    else if (hold) return
    else if (paused) tutorRef.current?.resume()
    else if (phase === 'speaking') tutorRef.current?.interrupt()
    else if (status === 'live') tutorRef.current?.pause()
  }

  function press() {
    setHolding(true)
    tutorRef.current?.startTalking()
  }

  function release() {
    setHolding(false)
    tutorRef.current?.stopTalking()
  }

  const isHoldKey = (key: string) => key === ' ' || key === 'Enter'

  const steps = homeSteps({
    mode,
    review: quick.review,
    topicLabel: topicLabel ?? null,
    newWords: planNews?.topic === topic ? planNews.newWords : null,
    scenario,
    interview,
    resurfaced,
  })
  // With review first, the conversation is always the other option.
  const talk = steps.primary.kind === 'talk' ? steps.primary : steps.secondary!
  const knowLine = mode === 'topic' ? mandarinKnowLine(ordered) : englishKnowLine(counts)

  function act(step: Step) {
    if (step.kind === 'talk') return start()
    unlockSpeech()
    setChoosing(false)
    setReviewOpen(true)
  }

  function closeQuickReview() {
    setReviewOpen(false)
    pendingChanged()
  }

  function report() {
    return [
      `Luter phase 0 session, ${new Date().toISOString()}`,
      `Practising: ${label}`,
      ...(playedAs ? [`Tutor personality: ${playedAs}${personality === 'random' ? ' (random)' : ''}`] : []),
      `Model: ${model}`,
      `Voice: ${voice}`,
      `VAD silence: ${config.vadSilenceMs}ms`,
      `Turn-taking: ${hold ? 'hold to talk' : 'hands free'}`,
      ...(mode === 'topic' ? [`Speech: ${slowSpeech ? 'slower, asked for in the prompt' : 'normal'}`] : []),
      `Latency: ${stats ? `${stats.count} turns, median ${stats.median}ms, best ${stats.min}ms, worst ${stats.max}ms, ${stats.underOneSecond}% under 1s` : 'none measured'}`,
      `All latencies: ${latencies.join(', ')}`,
      ...(mode === 'topic'
        ? [`Known words: ${drift.average === null ? 'not measured' : `${percent(drift.average)} on average`}, ${drift.nudges} simplify nudges`]
        : []),
      '',
      'Transcript:',
      ...lines.flatMap((l) => [
        `${l.who === 'you' ? 'You' : `Tutor${typeof l.knownShare === 'number' ? ` (${percent(l.knownShare)} known)` : ''}`}: ${l.text}`,
        ...(l.translation ? [`  = ${l.translation}`] : []),
        ...(l.feedback ? [`  > ${l.feedback.said} → ${l.feedback.better} (${l.feedback.reason})${l.verdict ? ` [${l.verdict}]` : ''}`] : []),
      ]),
    ].join('\n')
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="flex items-center gap-3 border-b px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3">
        <img src="/mascot-head.webp" alt="" className="size-9" />
        <button
          type="button"
          className="min-w-0 flex-1 text-left"
          onClick={() => setSettingsOpen(true)}
        >
          <h1 className="text-base leading-tight font-semibold">Luter</h1>
          <p className="truncate text-sm text-muted-foreground">{label}</p>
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
              {/* During a session the mascot is above the main button instead. */}
              {!running && (
                <Suspense fallback={<img src="/mascot.webp" alt="" className="size-28" />}>
                  <LivingMascot mood={mood} className="size-28" />
                </Suspense>
              )}
              <div className="max-w-xs space-y-1">
                <h2 className="text-lg font-semibold">
                  {phase === 'connecting' ? 'Getting your tutor…' : 'Ready when you are'}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {homeHint(running ? talk : steps.primary, mode, scenario)}
                </p>
              </div>
            </ConversationEmptyState>
          ) : (
            lines.map((l) => (
              <Fragment key={l.id}>
                <Message from={l.who === 'you' ? 'user' : 'assistant'} className="py-2">
                  <MessageContent className="text-base leading-relaxed">
                    <Suspense fallback={l.text}>
                      <Text
                        text={l.text}
                        selected={selectedWord?.line === l.id ? selectedWord.index : undefined}
                        onSelect={(index, word) =>
                          setSelectedWord((prev) =>
                            prev?.line === l.id && prev.index === index ? null : { line: l.id, index, word },
                          )
                        }
                      />
                    </Suspense>
                    {l.who === 'tutor' && l.done && (
                      <div className="flex items-start gap-2">
                        <Translation text={l.translation} />
                        {l.audio && (
                          <ReplayButton
                            playing={replaying === l.id}
                            disabled={holding || (speaking && replaying === null)}
                            onPlay={() => tutorRef.current?.replay(l.id)}
                            onStop={() => tutorRef.current?.stopReplay()}
                          />
                        )}
                      </div>
                    )}
                  </MessageContent>
                  {l.who === 'tutor' && <MessageAvatar src="/mascot-head.webp" name="Tutor" className="ring-0" />}
                </Message>
                {l.feedback && (
                  <Suspense fallback={null}>
                    <FeedbackCard
                      card={l.feedback}
                      verdict={l.verdict}
                      canRate={canRate}
                      onRate={(v) => rate(l.id, v)}
                      className="mb-2 ml-auto max-w-[85%] motion-safe:animate-in motion-safe:fade-in"
                    />
                  </Suspense>
                )}
              </Fragment>
            ))
          )}
        </ConversationContent>
        <ConversationScrollButton className="size-10" />
      </Conversation>

      <footer className="flex flex-col items-center gap-2 border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {mode === 'fluency' && !running && !selectedWord && review.state && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => review.setOpen(true)}
            className="h-10 rounded-full px-3.5 text-sm font-medium underline underline-offset-4"
          >
            {review.state.status === 'loading' ? 'Writing your interview review…' : 'See your interview review'}
          </button>
        )}
        {mode === 'fluency' && !running && !selectedWord && cardCount > 0 && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setCardsOpen(true)}
            className="h-10 rounded-full px-3.5 text-sm font-medium underline underline-offset-4"
          >
            {cardCount === 1 ? 'See your suggestion' : `See your ${cardCount} suggestions`}
          </button>
        )}
        {!running && !selectedWord && choosing && (
          <div className="flex w-full flex-col items-center gap-2">
            {mode === 'topic' ? (
              <TopicPicker
                topics={ordered}
                value={topic}
                onChange={(id) => {
                  changeTopic(id)
                  setChoosing(false)
                }}
              />
            ) : (
              <>
                <ScenarioPicker
                  value={scenario}
                  interview={interview}
                  onChange={changeScenario}
                  onEditInterview={() => setInterviewOpen(true)}
                />
                <PersonalityPicker value={personality} onChange={changePersonality} />
              </>
            )}
          </div>
        )}
        {selectedWord && (
          <Suspense fallback={null}>
            <WordCard
              word={selectedWord.word}
              language={profile.targetLanguage}
              canExplain={status === 'live'}
              onLookedUp={(words) => {
                lookedUpRef.current = { word: selectedWord.word, words }
                tutorRef.current?.lookedUp('tap', words)
              }}
              onExplain={() => {
                const looked = lookedUpRef.current?.word === selectedWord.word ? lookedUpRef.current.words : undefined
                if (tutorRef.current?.explain(selectedWord.word, looked)) react('confused')
                setSelectedWord(null)
              }}
              onClose={() => setSelectedWord(null)}
            />
          </Suspense>
        )}
        {running ? (
          <>
            <Suspense fallback={<div className="size-18" />}>
              <LivingMascot mood={mood} tap={tap} learnerSpokeLast={learnerSpokeLast} bust className="size-18" />
            </Suspense>
            <p
              role="status"
              className={`min-h-5 max-w-sm text-center text-sm ${phase === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {replaying !== null && phase === 'speaking'
                ? hold
                  ? 'Playing the line again, hold to talk'
                  : 'Playing the line again, tap to stop'
                : statusText(phase, detail, speaking, hold)}
            </p>
            {/* Three columns keep the main button centred whether or not End is showing. */}
            <div className="mt-1 grid w-full max-w-xs grid-cols-[1fr_auto_1fr] items-center">
              <Button
                size="icon-lg"
                variant={hold && running ? (holding ? 'default' : 'secondary') : running && !paused ? 'secondary' : 'default'}
                className={`col-start-2 size-20 rounded-full shadow-sm select-none [-webkit-touch-callout:none] [&_svg:not([class*='size-'])]:size-7 ${holdable ? 'touch-none' : ''}`}
                aria-label={mainLabel(phase, running, hold)}
                disabled={phase === 'connecting' || phase === 'reconnecting'}
                onClick={mainAction}
                onPointerDown={
                  holdable
                    ? (e) => {
                        if (e.button !== 0) return
                        // Keeps the release coming here even if the thumb slides off the button.
                        e.currentTarget.setPointerCapture(e.pointerId)
                        press()
                      }
                    : undefined
                }
                onPointerUp={holdable ? release : undefined}
                onPointerCancel={holdable ? release : undefined}
                onKeyDown={
                  holdable
                    ? (e) => {
                        if (!isHoldKey(e.key)) return
                        e.preventDefault()
                        if (!e.repeat) press()
                      }
                    : undefined
                }
                onKeyUp={holdable ? (e) => isHoldKey(e.key) && release() : undefined}
                onBlur={holdable && holding ? release : undefined}
                onContextMenu={holdable ? (e) => e.preventDefault() : undefined}
              >
                {phase === 'connecting' || phase === 'reconnecting' ? (
                  <LoaderCircle className="animate-spin" />
                ) : hold && running ? (
                  <Mic />
                ) : phase === 'speaking' ? (
                  <Hand />
                ) : running && !paused ? (
                  <Pause className="fill-current" />
                ) : (
                  <Mic />
                )}
              </Button>
              <Button
                size="icon-lg"
                variant="ghost"
                className="size-12 justify-self-center rounded-full text-muted-foreground"
                aria-label="End conversation"
                onClick={() => tutorRef.current?.stop()}
              >
                <Square className="size-4 fill-current" />
              </Button>
            </div>
          </>
        ) : (
          <>
            {(phase === 'error' || detail) && (
              <p
                role="status"
                className={`max-w-sm text-center text-sm ${phase === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
              >
                {statusText(phase, detail, speaking, hold)}
              </p>
            )}
            <Home
              knowLine={selectedWord ? null : knowLine}
              primary={steps.primary}
              secondary={selectedWord ? null : steps.secondary}
              offline={quick.offline && steps.primary.kind === 'review'}
              choosing={choosing}
              changeLabel={selectedWord ? null : mode === 'topic' ? 'Change topic' : 'Change practice'}
              onAct={act}
              onChange={() => setChoosing((c) => !c)}
              onProgress={() => setProgressOpen(true)}
            />
          </>
        )}
      </footer>

      {cardsOpen && cardCount > 0 && (
        <Suspense fallback={null}>
          <FeedbackSheet lines={lines} canRate={canRate} onRate={rate} onClose={closeCards} />
        </Suspense>
      )}

      {review.open && review.state && (
        <Suspense fallback={null}>
          <ReviewSheet
            state={review.state}
            onRetry={review.retry}
            onRetryInterview={retryInterview}
            onClose={() => review.setOpen(false)}
          />
        </Suspense>
      )}

      {reviewOpen && quick.review && (
        <Suspense fallback={null}>
          <QuickReviewScreen
            items={quick.review.items}
            offline={quick.offline}
            talkTitle={talk.title}
            onSaved={refreshPlan}
            onClose={closeQuickReview}
            onTalk={() => {
              closeQuickReview()
              start()
            }}
          />
        </Suspense>
      )}

      {progressOpen && (
        <Suspense fallback={null}>
          <ProgressSheet mode={mode} initialTab="progress" onClose={() => setProgressOpen(false)} />
        </Suspense>
      )}

      <InterviewSheet
        open={interviewOpen}
        value={interview}
        onChange={changeInterview}
        onClose={closeInterview}
        onStart={retrying ? startRetry : undefined}
      />

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        running={running}
        profile={profile}
        topics={ordered}
        onSaveProfile={saveProfile}
        email={email}
        onSignOut={onSignOut}
        model={model}
        onModelChange={setModel}
        voice={voice}
        onVoiceChange={setVoice}
        turnTaking={turnTaking}
        onTurnTakingChange={changeTurnTaking}
        slowSpeech={mode === 'topic' ? slowSpeech : undefined}
        onSlowSpeechChange={changeSlowSpeech}
        latencies={latencies}
        stats={stats}
        drift={mode === 'topic' ? drift : undefined}
        log={log}
        report={lines.length > 0 ? report : undefined}
        onTestReconnect={status === 'live' ? (fresh) => tutorRef.current?.testReconnect(fresh) : undefined}
      />
    </div>
  )
}

/**
 * The idle home screen: what the learner knows, one primary action that says what to do next and why, and
 * everything else a smaller tap away.
 */
function Home({
  knowLine,
  primary,
  secondary,
  offline,
  choosing,
  changeLabel,
  onAct,
  onChange,
  onProgress,
}: {
  knowLine: string | null
  primary: Step
  secondary: Step | null
  /** The review comes from cards saved on the device. */
  offline: boolean
  choosing: boolean
  changeLabel: string | null
  onAct(step: Step): void
  onChange(): void
  onProgress(): void
}) {
  const Icon = primary.kind === 'review' ? Layers : Mic
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      {knowLine !== null && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onProgress}
          className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left transition-colors hover:bg-muted"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{knowLine}</span>
            <span className="block text-xs text-muted-foreground">Progress and history</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      )}
      <Button className="h-auto min-h-16 w-full flex-col gap-0.5 rounded-full px-6 py-2.5 whitespace-normal shadow-sm" onClick={() => onAct(primary)}>
        <span className="flex items-center gap-2 text-base font-semibold">
          <Icon className="size-5" aria-hidden />
          {primary.title}
        </span>
        <span className="text-sm font-normal opacity-75">
          {primary.detail}
          {offline && ', from cards saved earlier'}
        </span>
      </Button>
      {(secondary || changeLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-x-4">
          {secondary && (
            <button
              type="button"
              onClick={() => onAct(secondary)}
              className="min-h-11 rounded-full px-2 text-sm font-medium underline underline-offset-4"
            >
              Or {secondary.title.charAt(0).toLowerCase() + secondary.title.slice(1)}
            </button>
          )}
          {changeLabel && (
            <button
              type="button"
              aria-expanded={choosing}
              onClick={onChange}
              className="min-h-11 rounded-full px-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              {choosing ? 'Done' : changeLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** For fluency mode's line about what the learner knows; kept on the device so it shows at once and offline. */
function useEnglishCounts(mode: Mode, version: number): EnglishCounts | null {
  const [counts, setCounts] = useState(cachedEnglishCounts)
  useEffect(() => {
    if (mode !== 'fluency') return
    let current = true
    getProgress().then(
      (p) => {
        if (!current || p.mode !== 'fluency') return
        const c = englishCounts(p.items)
        setCounts(c)
        rememberEnglishCounts(c)
      },
      (err) => console.warn('[luter] english counts', err),
    )
    return () => {
      current = false
    }
  }, [mode, version])
  return counts
}

/** The tutor line in the support language, hidden until asked for so it doesn't replace listening. */
function Translation({ text }: { text: string | null | undefined }) {
  const [shown, setShown] = useState(false)
  if (text === null) return <p className="text-sm text-muted-foreground">Translation unavailable</p>
  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setShown(true)}
        className="-my-1 min-h-8 self-start rounded-md text-left text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Show translation
      </button>
    )
  }
  return (
    <p className="text-sm text-muted-foreground" aria-live="polite">
      {text ?? 'Translating…'}
    </p>
  )
}

/** Plays a finished tutor line again, as quiet as "Show translation" so it doesn't compete with listening. */
function ReplayButton({
  playing,
  disabled,
  onPlay,
  onStop,
}: {
  playing: boolean
  disabled: boolean
  onPlay(): void
  onStop(): void
}) {
  return (
    <button
      type="button"
      aria-label={playing ? 'Stop playing this line' : 'Play this line again'}
      disabled={disabled}
      onClick={playing ? onStop : onPlay}
      className="-my-2 ml-auto flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
    >
      {playing ? <Square className="size-3.5 fill-current" /> : <Volume2 className="size-4" />}
    </button>
  )
}

function TopicPicker({
  topics,
  value,
  onChange,
}: {
  topics: TopicSummary[]
  value: string | null
  onChange(id: string): void
}) {
  const [expanded, setExpanded] = useState(false)
  const shown = pickerTopics(topics, value, expanded)
  return (
    <div role="radiogroup" aria-label="Topic" className="flex max-h-[30dvh] max-w-sm flex-wrap justify-center gap-2 overflow-y-auto pb-1">
      {shown.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={t.id === value}
          aria-description={t.known ? 'You can chat about this' : undefined}
          onClick={() => {
            onChange(t.id)
            setExpanded(false)
          }}
          className="flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
        >
          {t.known && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
          {t.label}
        </button>
      ))}
      {shown.length < topics.length && (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setExpanded(true)}
          className="flex h-10 items-center gap-1 rounded-full px-3.5 text-sm text-muted-foreground"
        >
          More topics
          <ChevronDown className="size-4" aria-hidden />
        </button>
      )}
    </div>
  )
}

function ScenarioPicker({
  value,
  interview,
  onChange,
  onEditInterview,
}: {
  value: ScenarioId
  interview: InterviewChoice
  onChange(id: ScenarioId): void
  onEditInterview(): void
}) {
  return (
    <div className="flex max-h-[30dvh] max-w-sm flex-col items-center gap-2 overflow-y-auto pb-1">
      <div role="radiogroup" aria-label="Scenario" className="flex flex-wrap justify-center gap-2">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={s.id === value}
            onClick={() => onChange(s.id)}
            className="h-10 rounded-full border px-3.5 text-sm transition-colors aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
          >
            {s.label}
          </button>
        ))}
      </div>
      {value === 'interview' && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onEditInterview}
          className="flex h-10 max-w-full items-center gap-1.5 rounded-full bg-muted px-3.5 text-sm"
        >
          <span className="truncate">
            {roleLabel(interview)}, {levelLabel(interview.level).toLowerCase()}
          </span>
          <span className="shrink-0 font-medium underline underline-offset-4">Change</span>
        </button>
      )}
    </div>
  )
}

function PersonalityPicker({ value, onChange }: { value: PersonalityChoice; onChange(id: PersonalityChoice): void }) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-1.5">
      <p id="personality-label" className="text-xs text-muted-foreground">
        Your tutor's personality
      </p>
      <div role="radiogroup" aria-labelledby="personality-label" className="grid w-full grid-cols-4 rounded-full bg-muted p-1">
        {PERSONALITIES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === value}
            onClick={() => onChange(p.id)}
            className="h-9 rounded-full text-sm text-muted-foreground transition-colors aria-checked:bg-background aria-checked:font-medium aria-checked:text-foreground aria-checked:shadow-sm"
          >
            {p.label}
          </button>
        ))}
      </div>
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

function mainLabel(phase: Phase, running: boolean, hold: boolean): string {
  if (!running) return 'Start conversation'
  if (hold) return phase === 'listening' ? 'Talking, let go to send' : phase === 'speaking' ? 'Hold to interrupt and talk' : 'Hold to talk'
  if (phase === 'paused') return 'Carry on talking'
  return phase === 'speaking' ? 'Interrupt the tutor' : 'Pause'
}

function statusText(phase: Phase, detail: string, speaking: boolean, hold: boolean): string {
  switch (phase) {
    case 'idle':
      return detail || (hold ? 'Tap to start, then hold the button to talk.' : 'Tap to start. Headphones help.')
    case 'connecting':
      return 'Connecting…'
    case 'reconnecting':
      return detail || 'Reconnecting, hold on…'
    case 'listening':
      return hold ? 'Listening, let go to send' : 'Listening. Your turn, just talk'
    case 'ready':
      return 'Hold to talk'
    case 'speaking':
      return hold ? 'Tutor speaking, hold to interrupt' : 'Tutor speaking, tap to interrupt'
    case 'paused':
      return speaking ? "Tutor is talking. It can't hear you while paused" : 'Paused. Take your time, tap the mic to carry on'
    case 'error':
      return detail || 'Something went wrong. Tap to try again.'
  }
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`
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
