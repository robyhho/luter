# Luter

Luter (short for "lang tutor") is a voice conversation language app. This file is the single source of truth for what we are building and why. Phases live in [PLAN.md](PLAN.md).

Last updated: 2026-12-15

## What it is

A web app you talk to. It talks back like a real person in the language you are practising, shows a live transcript, and explains words on request. It keeps the conversation inside what the learner already knows, plus a small stretch.

## Users

Two users, each with their own profile.

| | Learner A | Learner B |
|---|---|---|
| Practises | Mandarin | English |
| Explanations in | English | Mandarin |
| Level | Beginner. Can go back and forth on known topics (food, classes, family) | Working level |
| Mode | Topic mode | Fluency mode |

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Speech-to-speech over a streaming connection, not record/upload/wait | Fluency is the product. Response time is around 300ms and you can interrupt |
| 2 | Gemini Live API, connected directly from the browser | Free tier, speech-to-speech, returns transcripts of both sides |
| 3 | Start on the free tier, switch to paid only if it causes problems | Paid is roughly 10p per 10 minute session, and the switch is a billing change with no code change |
| 4 | Web app installed to the iPhone home screen (PWA), no native app | Cheapest path. Mic and WebSockets work in iOS home screen apps |
| 5 | No LiveKit or other voice framework | Not needed for two users |
| 6 | One Cloudflare Worker serving the app as static assets plus the API (tokens), D1 (data), Access (login) | All free at this scale. One deploy and one origin, so no CORS and one Access app. Changed from Pages plus a separate Worker on 2026-11-22. Login moves to the Worker's own email code in decision 41 (2026-12-14); Access stays until that deploys |
| 7 | Each profile has a target language and a support language | One engine covers Mandarin with English help and English with Mandarin help |
| 8 | Two modes: topic mode and fluency mode | A beginner and a working-level speaker need opposite things |
| 9 | Mandarin knowledge is modelled by topic, with words tagged by topic | "Talk about ordering food, plus these 3 new words" is far easier for the model to obey than a strict word list |
| 10 | Explain is a button, plus tap a word for dictionary lookup | Cleaner than detecting spoken questions, and gives a clear "not known yet" signal |
| 11 | Live transcript always visible, pinyin above Chinese characters | Core learning aid |
| 12 | Translation line per tutor turn, tap to reveal, from a cheap text model in the background | Never slows the voice. Hidden by default so it does not replace listening |
| 13 | No browser built-in speech recognition | Unreliable in iOS home screen apps and poor with learner Mandarin |
| 14 | Skip Gemini Live Translate | It is an interpreter, we want a conversation partner |
| 15 | Plan and docs live in the repo as markdown | Personal project, kept out of work Notion and Drive |
| 16 | UI follows [ElevenLabs UI](https://ui.elevenlabs.io): its registry components plus Tailwind. shadcn is only the installer and supplies the primitives those components import (`button`, `avatar`, `cn`); we don't build with other shadcn components. Uses `conversation` and `message` (`bar-visualizer` until 2026-12-06, replaced by the living mascot). Not `voice-button` or `live-waveform`, which open their own mic (a second capture mutes the first on iOS), and not `shimmering-text`, which pulls in `motion` | Ready-made voice components with a polished voice-first feel, and a small first load. Display only, no ElevenLabs SDK or account. Narrowed from "Tailwind, shadcn/ui and its registry components" on 2026-11-30 |
| 17 | Mascot: a chibi kirin (`design/mascot/`). It's the tutor's face and the app icon, and is animated in phase 5. Replaced the orange persimmon blob on 2026-12-06 | Gives the tutor a character, and a kirin suits a Chinese tutor. Replaces the ElevenLabs orb as the tutor-state visual, which also avoids shipping three.js |
| 18 | UX follows Julie Zhuo's product design practice: start from the people problem and how we'll know it's solved, one clear primary action with everything else behind progressive disclosure, the system's state legible at every moment, designed for the first-time and the thousandth-time user, and care over the details | Keeps a voice app usable with one hand and no instructions. Added 2026-11-30 |
| 19 | The whole of CC-CEDICT, simplified only, ships as `public/cedict.txt` (built by `scripts/build-cedict.mjs`). The app downloads it in the background when the first Chinese line appears and keeps it in IndexedDB | Every word the tutor says can be looked up offline. About 3.5 MB once, never in the first load. Trimming to common words would miss names and rarer words, which are exactly the ones you tap. Added 2026-12-05 |
| 20 | A tapped word opens a card docked above the main button, not a popover over the word | Stays in thumb reach on an iPhone and never covers the transcript line you're reading. Added 2026-12-05 |
| 21 | Topics and words live in `shared/topics.ts`. `scripts/build-seed.mjs` turns them into `seed/topics.sql`, taking pinyin and glosses from CC-CEDICT, and the seed is re-runnable upserts applied with `wrangler d1 execute`. The schema is in `migrations/` | One source of truth for the content that both the prompts and the database use, and word ids stay stable when the content changes. Added 2026-12-05 |
| 22 | The vocabulary drift check runs in the browser after each tutor turn, matching the turn against the session plan's vocabulary with the shared lexicon matcher (`shared/vocab.ts`). No model call | Instant, free and never on the audio path. A model adds nothing to "is this word in the list". Added 2026-12-05 |
| 23 | Translations come from `gemini-flash-lite-latest` through the Worker's `/api/translate` | The cheapest text model, and the alias survives model renames. The key stays in the Worker. Added 2026-12-05 |
| 24 | Sessions are saved once, by a browser-made id, through a localStorage outbox that retries until the server answers. A final save always replaces a partial one written when the app went to the background | iOS can kill a home screen app in the background with no warning, and a phone can be offline when a session ends. Added 2026-12-05 |
| 25 | One session moves a word up at most one state, so "known" needs evidence from at least two sessions. Words added from a lookup never carry user-typed pinyin or glosses into a prompt | Parroting a new word three times isn't knowing it. The two users share one word table. Added 2026-12-05 |
| 26 | Fluency mode is scenario based: small talk, interview, work meeting, phone call and disagreeing politely, picked from chips above the main button. Interview opens a sheet for the level (junior, mid-level, senior) and the role: one of five insight and analytics roles, or a pasted job description. Each built-in role has a question bank built from real UK job adverts (`src/interview-roles.ts`, sources in `research/interview-roles.md`), and the app draws six questions per session to suit the level | The roles match the learner's job search. Drawing the questions in code makes every session different, which a prompt asking the model to vary does not reliably do. Added 2026-12-06 |
| 27 | A pasted job description stays on the device (localStorage), goes only into the Live session's system prompt and the interview review's request, wrapped as information rather than instructions each time, and is never saved to D1. Capped at 12,000 characters, and at least 200 to be used | It may name an employer the learner is applying to, and the server has no use for it. Added 2026-12-06 |
| 28 | The English tutor has a personality switch: introvert, normal, extravert or random, for every scenario including interviews. It adds a personality section at the end of the scene's prompt that overrides tone, pace and turn length but not the scenario's steps. Random is settled in the browser when the session starts | Real colleagues and interviewers aren't all chatty. A quiet one makes the learner carry the conversation, a talkative one makes them hold their ground. Settling random at start keeps one person across a reconnect. Added 2026-12-06 |
| 29 | The English dictionary is ECDICT trimmed to the 40,000 most common words by BNC or COCA rank, with up to three lines of Chinese meanings each and every word form filed under its lemma, as `public/ecdict.txt` (2.7 MB, built by `scripts/build-ecdict.mjs` from a CSV downloaded outside the repo). It downloads into IndexedDB on the first English tap. Lookups are saved by lemma. Explain in fluency mode answers briefly in Mandarin, then carries on in English | Unlike Chinese, the words an English learner taps are mostly common ones, and the whole ECDICT is 66 MB. Grouping forms means "ran" and "running" count as one word "run". Added 2026-12-06 |
| 30 | The British accent comes from `speechConfig.languageCode: 'en-GB'`, sent in fluency mode only to models known to accept it (`gemini-3.8-live`). The voice stays Puck | Google's docs (checked 2026-12-06): every prebuilt voice is conditioned on en-US unless a language code is set, which can override "British accent" in the prompt, and no voice is British by itself. The 2.5 native audio models reject the field. Added 2026-12-06 |
| 31 | Feedback cards come from `gemini-flash-lite-latest` through `/api/feedback`, with structured JSON output. A learner turn is reviewed once the tutor has answered it, with the tutor turn before as context and the corrections already given; turns under four words are skipped. The prompt says most turns get no card and lists what never counts (transcription slips, fillers, informal but natural speech). The Worker drops a card unless it quotes the learner's own words, changes more than punctuation and gives its reason in Chinese. No cards during interviews | A handful of useful cards per session, not one per turn: in testing, four natural turns got none and every clear error got one. The checks catch a model that paraphrases or explains in English. Added 2026-12-06 |
| 32 | Cards can be agreed or disagreed with, during the session and in the summary sheet at the end. The save waits until the summary is closed, the next session starts, the app goes to the background or two minutes pass, and the outbox record is rewritten with every rating, then cards are saved in `feedback_cards` | Most cards are read after the conversation, and the share agreed with is how we judge them. Rewriting the outbox record means a page iOS kills meanwhile still sends the ratings. Added 2026-12-06 |
| 33 | The interview review is a written bottom sheet when an interview ends, from `gemini-4-hydrogen` through `/api/review`. It gets the level, the role's brief and strong-answer criteria and the six questions drawn, or the pasted job description, from which it reads the questions off the transcript. Explanations are in Mandarin, improved answers in UK English, never inventing facts and using placeholders like "[a number]". The Worker retries a 503 once and saves the review in `interview_reviews`, keyed by session and user, with no foreign key and without the job description. The device keeps the last review until the next session starts, and the request while the review is being written, so a page iOS reloads in the meantime asks again | The learner's main ask: a review to read afterwards, not more talking. On the free tier (checked 2026-12-06), `gemini-flash-latest` ran past 90 seconds and `gemini-3.8-flash` kept answering 503, while `gemini-4-hydrogen` wrote a sound review in about 30 seconds. Saving it when it's made means it can't be lost between the session's save and the review arriving. Added 2026-12-06 |
| 34 | `english_items` holds, per learner, words looked up (by lemma), corrected phrases (what was said and the better version, unless the card was disagreed with) and idioms from corrections. Before a fluency session outside interviews, up to five come back, least recently resurfaced first and newest first among those never resurfaced, and the prompt asks the tutor to work two or three in without quizzing. An item looked up or corrected again goes back to the front | Bringing back what the learner actually needed, a few at a time, is how corrections stick. Interviews keep to their script. Added 2026-12-06 |
| 35 | Quick review schedules with growing gaps on the existing state and strength model, graded "Got it" or "Not yet", aiming for 80 to 95% recall on due items. A review counts as one session for decision 25. Not FSRS yet | FSRS predicts recall better but needs months of review history per learner to tune. Two buttons are enough for a beginner. Revisit FSRS at a few hundred reviews each. Added 2026-12-06 |
| 36 | While the tutor is speaking the app stops sending mic audio, so only a tap on the main button interrupts it, and start-of-speech sensitivity is low. A device setting switches between hands free (automatic voice detection) and hold to talk (manual activity start and end). One mic capture stays open in both modes | Small noises were cutting the tutor off mid-sentence. Interrupting stays possible, but on purpose. Gating what's sent, not reopening the mic, avoids the iOS mute. Narrows "you can interrupt" in decision 1. Added 2026-12-06 |
| 37 | The home screen offers one primary action: a quick review when words or phrases are due, otherwise a conversation named by its topic or scenario, with the other a smaller link and the pickers behind "Change topic". A line above says what the learner knows in words, and opens one sheet with Progress and History tabs | The learner should be able to say what they know and what to practise next within ten seconds, and start it with one tap. Added 2026-12-06 |
| 38 | Quick review: a Mandarin word is due when its decayed strength falls below its state's floor (0.4 learning, 0.8 known), so gaps grow with strength; introduced words fill the review as the weakest but are never due. English items multiply their gap by 2.5 on "Got it" and reset to one day on "Not yet". A review never makes a word known on the same UTC day it was last seen. Words added from a lookup take pinyin and meaning from the device's CC-CEDICT, and are skipped without an entry. Audio is the phone's built-in speech. Reviews save through their own localStorage outbox | Uses the existing strength model (decision 35) without a new scheduler, keeps "Got it" on due items meaningful for the 80 to 95% target, and works offline at no cost. Added 2026-12-06 |
| 39 | When the connection drops mid-session the app keeps trying for up to a minute (waits of 1, 2, 4 then 8 seconds), keeps the resume handle while the server is unreachable, and reacts to the offline and online events as hints. If it can't get back, the session ends calmly, goes to the outbox and the status says it's saved | A phone on a train loses signal for seconds at a time. Giving up at once lost the conversation's flow, and the old message didn't say the conversation was kept. Added 2026-12-06 |
| 40 | The living mascot is layered images, not Rive or vector art: one base drawing plus eye and mouth layers lifted from copies of the same drawing (only the face changed), laid over it and moved with CSS. Moods come from the session phase (idle, connecting, listening, thinking, talking) and short reactions (happy on a new word used or when the tutor arrives, confused on Explain or English in Mandarin practice). The mouth follows the tutor's output level from an analyser on the existing audio tap; listening bobs with the mic level. One animation frame loop writes data attributes, so nothing re-renders at audio rate. It replaces `bar-visualizer` above the main button | Keeps the painted look of the drawings and needs no runtime dependency. The first load carries the 44 KB base image and 13 KB head, less than the 143 KB the old mascot took; the 19 KB of layers and the 2 KB component load after the home screen paints. Rive would need the art rebuilt as vectors. Added 2026-12-06 |
| 40 | Slower Mandarin is a prompt instruction behind "Tutor's pace", because the Live API has no speaking-rate control. Tutor lines can be replayed from memory, the last 20 lines or two minutes of audio, until the next session starts; audio is never stored | Checked 2026-12-06 in `@google/genai` 3.6.1 and Google's Live API guide. Keeping replay in memory costs nothing and keeps D1 small. Added 2026-12-06 |
| 41 | Sign-in is the Worker's own: a 6-digit code emailed through Resend, then an HttpOnly, SameSite=Lax `__Host-` session cookie for 60 days, renewed once fewer than 30 are left. Codes and session tokens are stored only as SHA-256 hashes. A code works for 10 minutes and 5 tries; one address gets at most one code every 30 seconds and 5 an hour. Signing out retries unsent saves once and asks before deleting any left; signing in as a different learner clears every `luter.` key in local storage, unsent saves included. Replaces Cloudflare Access in decision 6 | Strangers can't be added to an Access allow-list. Hashes mean a database copy can't sign anyone in once codes expire. The per-address limits slow one address to 5 codes an hour against the free plan's 100 emails a day; per-IP limits and Turnstile, still to come, cover many addresses. Clearing local data stops one learner's unsent sessions being saved to the next learner's account on a shared phone. Added 2026-12-14 |
| 42 | Speaking practice aims for being understood at working proficiency, not a British accent. A fix is shown only when something makes the learner hard to follow: a word heard as another word, pace, or pitch that changes the meaning. Pitch is judged against the learner's own range, never a British recording | An accent isn't an error, and correcting it would cost trust without helping anyone understand. Added 2026-12-15 |
| 43 | Luter measures speech itself: Whisper on Cloudflare Workers AI for what was heard and when, pitchy and our own code for pitch and pace, and Gemini only to mark up the script and explain the fix in Mandarin. Each check ships only if it passes the listener test in PHASESEVEN.md. Practice audio is never saved | Speechace costs $80 a month for intonation and Azure scores rhythm and intonation for US English only (checked 2026-12-15). No published test was found of Gemini judging learners' speech. Whisper's free allowance is about 200 minutes a day. Added 2026-12-15 |

## Stack

| Layer | Choice |
|---|---|
| Frontend | Vite, React, TypeScript, PWA manifest |
| UI | Tailwind CSS v4 and ElevenLabs UI components (reference: ui.elevenlabs.io), installed with the shadcn CLI |
| Voice | Gemini Live API over WebSocket (`@google/genai`), model name held in config |
| Background text | Gemini Flash Lite (translations, feedback cards), Gemini 4 Hydrogen (interview reviews) |
| Auth to Gemini | Short-lived tokens minted by the Worker, API key never in the browser |
| Backend | One Cloudflare Worker with static assets, built and run locally with the Cloudflare Vite plugin |
| Database | Cloudflare D1 |
| Login | A 6-digit email code sent by the Worker through Resend, then a session cookie |
| Pinyin | `pinyin-pro`, in the browser |
| Word splitting | `Intl.Segmenter`, in the browser |
| Dictionaries | CC-CEDICT (Chinese to English), ECDICT (English to Chinese, with frequency ranks and word forms) |

## How the modes work

### Topic mode (Mandarin learner)

- **Seeding:** pick the topics you can already handle. Each topic has a core word set that starts as known.
- **Conversation:** all Mandarin, short turns, inside known topics. English only on Explain or when stuck.
- **Stretch:** 2 or 3 new words per session, first from inside a known topic, then from a neighbouring topic once one is solid.
- **Display:** pinyin on, translation one tap away.

### Fluency mode (English learner)

- **Conversation:** natural speed, UK voice, no word limits, scenario based (small talk, interviews, meetings, phone calls, disagreeing politely).
- **Interviews:** a mock interview for one of five roles or a pasted job description, at junior, mid-level or senior level. A written review of every answer when it ends, and spoken feedback if asked for at the end. No feedback cards during the interview.
- **Feedback cards:** after each learner turn, a background model suggests a more natural phrasing, explained in Mandarin. It never interrupts, and most turns get no card.
- **Dictionary:** tap any English word for its Chinese meaning. Explain answers in Mandarin.
- **Tracking:** only words and idioms that were looked up or corrected, resurfaced in later sessions.

## Vocabulary model

- **Storage:** one row per user per word, tagged with topic, with a state (unseen, introduced, learning, known) and a strength that decays over time.
- **Evidence:** using a word correctly is strong evidence, hearing it and replying sensibly is weak evidence, Explain or a dictionary tap is negative evidence.
- **Steering:** the session prompt carries the topic, level and target new words. Corrections during a session go in as text messages, because system instructions cannot change mid-session.
- **Checking:** runs in the background after each tutor turn, never on the audio path.

## Gemini Live constraints we design around

| Constraint | Handling |
|---|---|
| Connection resets at about 10 minutes | Handle GoAway, reconnect with session resumption |
| Resumption can fail, especially with short-lived tokens | Fallback: start a fresh session seeded with topic, target words and the last few turns as text |
| Audio sessions cap at 15 minutes uncompressed | Context window compression on from day one |
| Compression drops older turns | Fine, long-term memory is the vocabulary database |
| Free tier limits concurrent sessions per project | Second free API key if both users clash |
| Free tier data is used to improve Google products | Accepted for now, goes away on paid |
| Live models are renamed and retired often | Model name in config |
| `@google/genai` connects Live on the `v1` API by default, which rejects the session (1006). Found 2026-11-22 | `apiVersion: 'v1beta'` in config. Ephemeral tokens use `v1alpha`, and both were tested working with an AI Studio `AQ.` key |
| Ephemeral tokens are one-use and must start a session within a minute | Fetch a fresh token from the Worker for every connect, including reconnects |

Sessions are designed to be about 10 minutes, one scenario each, so most never need the reconnect.

## Cost guardrails

- Idle timeout: end the session after about a minute of silence.
- Clear on-screen message when the free tier refuses a session.
- If we move to paid: monthly budget alert in Google Cloud.
- Paid reference rates (November 2026): $0.005 per minute audio in, $0.018 per minute audio out.

## Known limits

- English feedback covers wording and grammar only. Checks on words, pace and pitch are planned in [PHASESEVEN.md](PHASESEVEN.md); accent is never scored.
- The transcript can lag slightly behind the audio.

## Open questions

- ~~Does the Live model stay inside a topic and simple vocabulary well enough?~~ Yes for a 5 minute food chat with a prompt alone (phase 0, 2026-11-22). Longer sessions and stored vocabulary are tested in phase 2.
- ~~Is the Mandarin voice quality and tone accuracy good enough for a learner?~~ Yes (phase 0, 2026-11-22).
- ~~Which current Live model has free tier access?~~ Answered 2026-11-22: `gemini-3.8-live` (Google's recommended Live model) is free of charge on the free tier. Fallbacks in config: `gemini-3.1-flash-live-preview`, `gemini-2.5-flash-native-audio-preview-12-2025`. Rate limits are per project and shown in AI Studio.

