// What an English learner can practise. Kept free of the interview question banks so the picker stays light.

export const SCENARIOS = [
  { id: 'small-talk', label: 'Small talk', hint: 'Your tutor says hello first. Chat the way you would with a friend.' },
  {
    id: 'interview',
    label: 'Interview',
    hint: 'Your interviewer opens. Answer as you would in the real thing, and take your time.',
  },
  { id: 'meeting', label: 'Work meeting', hint: 'Sam runs the meeting and asks for your update first.' },
  { id: 'phone', label: 'Phone call', hint: "You're ringing your broadband provider. The adviser picks up first." },
  {
    id: 'disagree',
    label: 'Disagreeing politely',
    hint: "Sam pitches a plan you won't like. Push back politely and find a middle ground.",
  },
] as const

export type ScenarioId = (typeof SCENARIOS)[number]['id']

export const LEVELS = [
  { id: 'junior', label: 'Junior' },
  { id: 'mid', label: 'Mid-level' },
  { id: 'senior', label: 'Senior' },
] as const

export type Level = (typeof LEVELS)[number]['id']

export const ROLES = [
  { id: 'consumer-insight', label: 'Consumer insight analyst' },
  { id: 'market-research', label: 'Market research executive' },
  { id: 'data-analyst', label: 'Data analyst' },
  { id: 'commercial-insights', label: 'Commercial insights analyst' },
  { id: 'customer-strategy', label: 'Marketing and customer strategy executive' },
] as const

export type RoleId = (typeof ROLES)[number]['id']

/** The interview is built from a pasted job description instead of one of the roles. */
export const CUSTOM_ROLE = 'custom'

/** Long enough for any real job description, short enough to keep the session setup quick. */
export const MAX_JOB_DESCRIPTION = 12_000
/** Shorter than this and there's too little to build an interview from. */
export const MIN_JOB_DESCRIPTION = 200

export interface InterviewChoice {
  role: RoleId | typeof CUSTOM_ROLE
  level: Level
  /** Kept when another role is picked, so switching back doesn't lose the paste. */
  jobDescription: string
}

export const PERSONALITIES = [
  { id: 'introvert', label: 'Introvert' },
  { id: 'normal', label: 'Normal' },
  { id: 'extravert', label: 'Extravert' },
  { id: 'random', label: 'Random' },
] as const

export type PersonalityChoice = (typeof PERSONALITIES)[number]['id']
export type Personality = Exclude<PersonalityChoice, 'random'>

export function personalityById(id: string | null): PersonalityChoice {
  return PERSONALITIES.find((p) => p.id === id)?.id ?? 'normal'
}

/** Random is settled once per session, so a reconnect keeps the same person. */
export function resolvePersonality(choice: PersonalityChoice, random: () => number = Math.random): Personality {
  if (choice !== 'random') return choice
  const types: Personality[] = ['introvert', 'normal', 'extravert']
  return types[Math.floor(random() * types.length)]
}

export interface FluencySetup {
  scenario: ScenarioId
  interview: InterviewChoice
  /** How the tutor comes across, in any scenario. */
  personality: Personality
}

export const defaultInterview: InterviewChoice = { role: ROLES[0].id, level: 'mid', jobDescription: '' }

export function scenarioById(id: string | null): (typeof SCENARIOS)[number] {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0]
}

export function canUseJobDescription(text: string): boolean {
  return text.trim().length >= MIN_JOB_DESCRIPTION
}

/** Reads a remembered choice, which may be from an older version or hand-edited, back into a valid one. */
export function parseInterview(raw: string | null): InterviewChoice {
  try {
    return normaliseInterview(JSON.parse(raw ?? '{}'))
  } catch {
    return defaultInterview
  }
}

/** A custom role without enough of a job description to interview from falls back to the first role. */
export function normaliseInterview(value: unknown): InterviewChoice {
  const v = (value ?? {}) as Partial<Record<keyof InterviewChoice, unknown>>
  const jobDescription = typeof v.jobDescription === 'string' ? v.jobDescription.slice(0, MAX_JOB_DESCRIPTION) : ''
  const known = ROLES.some((r) => r.id === v.role)
  const custom = v.role === CUSTOM_ROLE && canUseJobDescription(jobDescription)
  return {
    role: known || custom ? (v.role as InterviewChoice['role']) : defaultInterview.role,
    level: LEVELS.some((l) => l.id === v.level) ? (v.level as Level) : defaultInterview.level,
    jobDescription,
  }
}

export function roleLabel(choice: InterviewChoice): string {
  return choice.role === CUSTOM_ROLE ? 'Your job description' : ROLES.find((r) => r.id === choice.role)!.label
}

export function levelLabel(level: Level): string {
  return LEVELS.find((l) => l.id === level)!.label
}

/** What the header says you're practising. */
export function setupLabel(setup: Pick<FluencySetup, 'scenario' | 'interview'>): string {
  const scenario = scenarioById(setup.scenario).label
  if (setup.scenario !== 'interview') return scenario
  return `${scenario} · ${roleLabel(setup.interview)}, ${levelLabel(setup.interview.level).toLowerCase()}`
}
