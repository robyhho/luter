# Phase 4: review, progress and polish

Back to [PLAN.md](PLAN.md)

## People problem

After a session, nothing in the app tells either learner what they've learned or what to do next, and the only way to practise is another 10 minute voice conversation, which needs time and a quiet place. During a conversation, a small noise near the phone cuts the tutor off mid-sentence.

## Goal

Each learner opens the app and, on one screen, sees what they know and what to practise next, and can practise it in two minutes without starting a conversation. Conversations are only interrupted when the learner means to.

## Entry gate

Phase 4 measures itself on real use, so before its 14 day measuring window starts:

- Phases 2 and 3 are deployed: remote migrations applied, the Worker deployed, and a few real sessions per learner confirm their "Done when".
- Both learners have Access and have each done at least three sessions.

Building can start before the gate; the "Done when" window can't.

## Target finish

3 January 2027: about a week to build, then the 14 day window. If the entry gate slips, the finish moves with it.

## Scope

Ranked by whether the goal fails without it. Everything outside "Must" waits until every "Must" is done.

### Must

#### Turn-taking: no accidental interruptions, and a hold to talk mode

- [x] While the tutor is speaking, the mic doesn't cut it off. The app stops sending mic audio while tutor audio is playing, and the learner interrupts on purpose by tapping the main button. Also set the Live API's start-of-speech sensitivity to low, so a cough or a tap on the table doesn't start a turn between the tutor's turns
- [x] A switch with two modes, remembered on the device and behind progressive disclosure next to the other session settings:
  - Hands free (default): as now, with the protection above
  - Hold to talk: hold the main button to speak and let go to send. Automatic voice detection is off and the app sends the Live API's activity start and end signals itself. Pressing while the tutor is speaking interrupts it
- [x] Both modes keep the one mic capture open for the whole session and only gate what is sent, because a second capture mutes the first on iOS
- [x] The main button says which mode it's in and what it's doing, in words: "Listening", "Hold to talk", "Tutor speaking, tap to interrupt"
- [x] Check the exact Live API field names and that `gemini-3.8-live` accepts them before building. Field names checked in `@google/genai` 3.6.1 and Google's Live API guide (note in `src/config.ts`). `node scripts/check-live.mjs gemini-3.8-live turns` on the real model: both setups accepted. With detection off, text on its own gets an answer and an activity start interrupts an answer, as built. An activity end with no audio since the activity start closes the session with error 1007, text inside it or not, so hold to talk sends text outside activities, holds text asked for mid-press until release, and adds 40 ms of silence to a press that sent no audio. A rerun confirmed it: after a silent press the session stays open and answers text, though the tutor replies to the silence

#### Home screen: one next step

- [x] One primary action that names what to do next and why, in words, for example "Review 8 words, 3 minutes" or "Talk about food, 2 new words". Review comes first when items are due, otherwise a conversation
- [x] Progress and history sit one tap away, not on the first screen

#### Quick review, without a conversation

- [x] Five to ten items, about two minutes, due items first and then the weakest
- [x] Retrieval, not rereading: the learner recalls before the answer shows, then marks "Got it" or "Not yet". Two buttons, because finer grades add little for a beginner
- [x] Mandarin practises both directions, because practice in one direction only partly carries over to the other: hear the word and recall its meaning, then see the meaning and say the word
- [x] English practises the corrected phrases and idioms: see what was said, recall the better version
- [x] Audio for a single word or phrase, so "hear" works offline and costs nothing. Try the phone's built-in speech first and switch to a cached Gemini voice only if it sounds wrong. Built with the phone's speech (best mainland Mandarin voice, 0.8 speed); the Gemini fallback isn't built
- [x] Results feed the existing vocabulary model as evidence, and a review counts as one session for decision 25, so a word still needs two separate days to become known
- [x] Each review is saved with its outcome, so the "Done when" numbers below can be read from D1

#### Progress

- [x] Mandarin: topic strength, and a word list with state, filterable by topic
- [x] Mandarin: mark a word as known or not known by hand
- [x] English: looked-up words, corrected phrases and idioms, with the saved feedback cards and the interview reviews

#### Session history

- [x] Past sessions with their transcripts, and the written review for interviews

#### Poor signal

- [x] Losing the network mid-session never loses the transcript or the session: the app says what's happening in words, tries to reconnect, and saves through the outbox if it can't
- [x] Review and progress work offline from what was last loaded

### Should

- [x] Slower speech option for Mandarin. A prompt instruction behind "Tutor's pace" in settings, because the Live API has no speaking-rate control
- [ ] Tune how fast new words and topics are introduced, using the tutor turns' known share from real sessions. Needs the window's sessions
- [x] Replay audio for a whole tutor line in the transcript. The last 20 lines or two minutes of audio, until the next session starts
- [x] First load under budget: the home screen doesn't wait on the Live SDK or the Pinyin library, loading them right after first paint. First-load JavaScript is 124 kB gzipped in a production build, from 204 kB before the change. Paint and tap timings on the iPhone over throttled 4G are still to check
- [ ] Decide free or paid from the window's numbers. If paid: a monthly budget alert in Google Cloud. Needs the window's numbers

### Later, out of phase 4

- Custom topics and scenarios: wait until the built-in ones run out
- Export your data: two users, and `wrangler d1 export` covers it meanwhile

### Checks on the phone before the window

Everything above is built and unit tested, the screens were walked at phone size in the browser, and the turn-taking setup passed `scripts/check-live.mjs` on the real model, but none of it has run on the iPhone yet.

An iOS Simulator pass (iPhone 17, iOS 26.4, Safari against `npm run dev`) on 14 December covered what WebKit decides on its own. Check 2: a 4 second hold shows no callout or text selection, a spoken reply gets an answer, and the hold-to-talk mode is saved. Check 4: the first card's word is spoken with no tap, queued 13 ms after the unlock utterance in the opening tap; the voice was Tingting super-compact, the only zh-CN voice on a fresh Simulator. Check 6: replay works during and after a session. The dropped connection resumes in about a second without a new greeting ("Test resume"). Still for the phone: check 1 and check 5, which need ears and a phone's echo cancellation; check 3's real network loss; and how check 4's voice sounds, since a phone may have the Enhanced or Premium voice.

All six checks then passed on the iPhone on 14 December, the quick review voice included, so the cached Gemini voice fallback isn't needed.

1. Hands free: knock on the table and cough while the tutor speaks, and it carries on; tap the main button and it stops. The debug log says "server interrupted the tutor (voice detected, not the button)" only for accidental cut-offs.
2. Hold to talk: hold, speak, let go, and the tutor answers; holding while it speaks cuts it off. Check iOS doesn't show a callout or select text on a long press.
3. Airplane mode mid-session (Wi-Fi off too): "No connection. Trying to reconnect…", then after a minute "Lost the connection. Your conversation is saved…". Off again within 20 seconds and it carries on without greeting you again.
4. Quick review: the first card's word plays by itself on iOS, and the Mandarin voice sounds right. If it doesn't, build the cached Gemini voice fallback.
5. Slower pace: the tutor clearly slows down from the prompt alone.
6. Replay a tutor line during and after a session.

## Done when

Measured over the 14 days after release, for each learner.

| # | Area | Done when | How we check |
|---|---|---|---|
| 1 | Task success | From the home screen, without help, the learner says what they know and what to practise next within 10 seconds, and the primary action starts that practice | Ask each learner at release and again at the end of the window |
| 2 | Turn-taking | No tutor turn cut off by a noise the learner didn't mean, and each learner has tried both modes and chosen one | Interruption events in the debug log, and asking them |
| 3 | Habit | Practice, a review or a session, on at least 7 of the 14 days | Saved sessions and reviews in D1 |
| 4 | Review strength | At least 100 reviews, with 80 to 95% of due items marked "Got it". Lower means the gaps are too long, higher means they're too short | Saved review outcomes in D1 |
| 5 | Tutor level | Mandarin: the median tutor turn has at least 95% of its words known, the share research gives for comfortable listening | `turns.known_share` in D1 |
| 6 | Signal | No session lost; turning on airplane mode mid-session ends with the session saved and the app saying so | Saved sessions, and one airplane mode test on the phone |
| 7 | Speed | On the iPhone over throttled 4G: the home screen paints within 2.5 s and responds to taps within 200 ms, web.dev's "good" thresholds. First-load JavaScript is 150 KB gzipped or less, from 182 KB on 6 December | Safari Web Inspector and a production build |
| 8 | Cost | Free or paid decided and written into PROJECT.md, with the window's count of sessions the free tier refused | The refusal message count in the debug log |

## Why these choices

- Review scheduling stays on the existing state and strength model with growing gaps between reviews. FSRS predicts recall better than SM-2 style schedules but needs months of review history per learner to tune; revisit it once there are a few hundred reviews each.
- The 80 to 95% band brackets the 90% target that spaced repetition tools default to.
- The 95% known share comes from van Zeeland and Schmitt (2013), who found 95% coverage enough for good listening comprehension in a second language.
- The "Done when" uses Google's HEART framework: a few goals, each with a signal and a number, covering task success, engagement and retention.
