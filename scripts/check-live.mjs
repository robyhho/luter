// Diagnoses why the browser can't open a Live session. Never prints the key.
// Run from the project folder: node scripts/check-live.mjs [model]
// Turn-taking settings only: node scripts/check-live.mjs gemini-3.8-live turns
import { readFileSync } from 'node:fs'

const env = readFileSync('.env.local', 'utf8')
const key = (env.match(/^GEMINI_API_KEY=(.*)$/m)?.[1] ?? '').trim().replace(/^["']|["']$/g, '')
const model = process.argv[2] ?? 'gemini-3.8-live'
const host = 'generativelanguage.googleapis.com'
const hide = (s) => s.split(key).join('<key>')

console.log(`Node ${process.version}, model ${model}, key ${key ? 'found' : 'MISSING'}\n`)

async function rest(label, url, headers = {}) {
  try {
    const r = await fetch(url, { headers })
    const body = await r.text()
    let note = ''
    try {
      const j = JSON.parse(body)
      note = j.error ? `${j.error.status}: ${j.error.message}` : `${(j.models ?? []).length} models`
    } catch {
      note = body.slice(0, 120)
    }
    console.log(`${label.padEnd(44)} HTTP ${r.status}  ${hide(note).slice(0, 220)}`)
  } catch (e) {
    console.log(`${label.padEnd(44)} FAILED ${e.cause?.code ?? e.message}`)
  }
}

function live(label, url) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url)
    let finished = false
    const done = (msg) => {
      if (finished) return
      finished = true
      console.log(`${label.padEnd(44)} ${hide(msg).slice(0, 220)}`)
      try { ws.close() } catch {}
      resolve()
    }
    const timer = setTimeout(() => done('TIMEOUT (no setupComplete in 10s)'), 10000)
    ws.onopen = () =>
      ws.send(JSON.stringify({ setup: { model: `models/${model}`, generationConfig: { responseModalities: ['AUDIO'] } } }))
    ws.onmessage = async (e) => {
      const text = typeof e.data === 'string' ? e.data : await new Response(e.data).text()
      if (text.includes('setupComplete')) { clearTimeout(timer); done('OK, setupComplete') }
    }
    ws.onclose = (e) => { clearTimeout(timer); done(`CLOSED ${e.code} ${e.reason}`) }
    ws.onerror = () => {}
  })
}

const wsPath = (v, method = 'BidiGenerateContent') =>
  `${host}/ws/google.ai.generativelanguage.${v}.GenerativeService.${method}`

if (process.argv[3] === 'turns') {
  await turnTaking()
  process.exit(0)
}

console.log('REST')
await rest('list models, key in header', `https://${host}/v1beta/models`, { 'x-goog-api-key': key })
await rest('list models, key in URL (?key=)', `https://${host}/v1beta/models?key=${key}`)

console.log('\nWebSocket handshake as plain HTTPS (shows the error body)')
for (const v of ['v1', 'v1beta', 'v1alpha']) await rest(`handshake ${v}, ?key=`, `https://${wsPath(v)}?key=${key}`)

console.log('\nLive session, key in URL (what the browser does)')
for (const v of ['v1', 'v1beta', 'v1alpha']) await live(`live ${v}, ?key=`, `wss://${wsPath(v)}?key=${key}`)

console.log('\nLive session via ephemeral token (the phase 1 approach)')
try {
  const r = await fetch(`https://${host}/v1alpha/auth_tokens`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ uses: 1 }),
  })
  const j = await r.json()
  if (!j.name) {
    console.log(`${'create token'.padEnd(44)} HTTP ${r.status}  ${hide(JSON.stringify(j.error ?? j)).slice(0, 220)}`)
  } else {
    console.log(`${'create token'.padEnd(44)} OK`)
    await live('live v1alpha, ephemeral token', `wss://${wsPath('v1alpha', 'BidiGenerateContentConstrained')}?access_token=${j.name}`)
  }
} catch (e) {
  console.log(`${'create token'.padEnd(44)} FAILED ${e.message}`)
}

async function ephemeralToken() {
  const r = await fetch(`https://${host}/v1alpha/auth_tokens`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ uses: 1 }),
  })
  const j = await r.json()
  if (!j.name) throw new Error(`create token HTTP ${r.status} ${hide(JSON.stringify(j.error ?? j)).slice(0, 200)}`)
  return j.name
}

// A session set up the way the app sets one up, with what the server sends kept so steps can wait on it.
async function openSession(realtimeInputConfig) {
  const ws = new WebSocket(`wss://${wsPath('v1alpha', 'BidiGenerateContentConstrained')}?access_token=${await ephemeralToken()}`)
  const messages = []
  const watchers = new Set()
  let closed = ''
  const waitFor = (test, ms) =>
    new Promise((resolve) => {
      let seen = messages.length
      const done = (ok) => {
        clearTimeout(timer)
        watchers.delete(look)
        resolve(ok)
      }
      const look = () => {
        while (seen < messages.length) if (test(messages[seen++])) return done(true)
        if (closed) done(false)
      }
      const timer = setTimeout(() => done(false), ms)
      watchers.add(look)
    })
  const setup = waitFor((m) => m.setupComplete, 10000)
  ws.onopen = () =>
    ws.send(JSON.stringify({ setup: { model: `models/${model}`, generationConfig: { responseModalities: ['AUDIO'] }, realtimeInputConfig } }))
  ws.onmessage = async (e) => {
    messages.push(JSON.parse(typeof e.data === 'string' ? e.data : await new Response(e.data).text()))
    watchers.forEach((w) => w())
  }
  ws.onclose = (e) => {
    closed = `CLOSED ${e.code} ${hide(e.reason)}`
    watchers.forEach((w) => w())
  }
  ws.onerror = () => {}
  const ready = await setup
  return {
    ready,
    outcome: () => (ready ? 'OK, setupComplete' : closed || 'TIMEOUT (no setupComplete in 10s)'),
    state: () => closed || 'session still open',
    send: (realtimeInput) => ws.send(JSON.stringify({ realtimeInput })),
    waitFor,
    close: () => ws.close(),
  }
}

async function turnTaking() {
  const line = (label, msg) => console.log(`${label.padEnd(52)} ${msg}`)
  const audio = (m) => m.serverContent?.modelTurn?.parts?.some((p) => p.inlineData)
  const turnDone = (m) => m.serverContent?.turnComplete || m.serverContent?.interrupted
  console.log(`Turn-taking on ${model}, v1alpha with an ephemeral token, as the app connects\n`)
  try {
    const free = await openSession({
      automaticActivityDetection: { silenceDurationMs: 600, startOfSpeechSensitivity: 'START_SENSITIVITY_LOW' },
    })
    line('hands free: low start-of-speech sensitivity', free.outcome())
    free.close()

    // Each step gets its own session, so a step that leaves the session stuck can't fail the ones after it.
    const hold = () => openSession({ automaticActivityDetection: { disabled: true } })
    const hello = { text: 'Say hello in one short sentence.' }
    const goodbye = { text: 'Say goodbye in one short sentence.' }
    const silence = { data: Buffer.alloc(1280).toString('base64'), mimeType: 'audio/pcm;rate=16000' }

    let s = await hold()
    line('hold to talk: automatic activity detection off', s.outcome())
    if (s.ready) {
      s.send(hello)
      line('  text on its own gets an answer', (await s.waitFor(audio, 10000)) ? 'yes' : `no (${s.state()})`)
      s.close()

      s = await hold()
      s.send({ text: 'Count slowly from one to thirty, one number per sentence.' })
      if (await s.waitFor(audio, 10000)) {
        s.send({ activityStart: {} })
        const cut = await s.waitFor((m) => m.serverContent?.interrupted, 5000)
        line('  activityStart mid-answer interrupts it', cut ? 'yes, interrupted' : `no interrupted in 5s (${s.state()})`)
        // The app pads a press that sent no audio with a silent chunk, because an empty activity closes the session.
        s.send({ audio: silence })
        s.send({ activityEnd: {} })
        await s.waitFor(turnDone, 4000)
        s.send(goodbye)
        line('  text after that press gets an answer', (await s.waitFor(audio, 10000)) ? 'yes' : `no (${s.state()})`)
      } else {
        line('  activityStart mid-answer interrupts it', `not tried, the count got no answer (${s.state()})`)
      }
      s.close()

      // A quick tap with no speech, as the app sends it.
      s = await hold()
      s.send({ activityStart: {} })
      s.send({ audio: silence })
      s.send({ activityEnd: {} })
      const replied = await s.waitFor(audio, 4000)
      line('  a silent press', `${s.state()}, ${replied ? 'the tutor replied to it' : 'no reply'}`)
      if (replied) await s.waitFor(turnDone, 15000)
      s.send(goodbye)
      line('  text after a silent press gets an answer', (await s.waitFor(audio, 10000)) ? 'yes' : `no (${s.state()})`)
    }
    s.close()
  } catch (e) {
    line('turn-taking check', `FAILED ${e.message}`)
  }
}
