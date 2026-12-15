# Luter

Voice conversation language tutor. See [PROJECT.md](PROJECT.md) for what and why, and [PLAN.md](PLAN.md) for the phases.

Personal project: personal GitHub, personal Google account, personal Cloudflare. Nothing work-related.

## Run locally

1. **Gemini API key (personal Google account).** Sign in to [Google AI Studio](https://aistudio.google.com/apikey) with your personal Google account, create a project called `luter`, and create an API key in it. Don't add billing.
2. **Install and configure.**
   ```sh
   npm install
   cp .env.example .env.local   # paste the key after GEMINI_API_KEY=
   ```
3. **Set up the local database.** Creates the tables, then loads the topics and words:
   ```sh
   npm run db:migrate:local
   npm run db:seed:local
   ```
   Run `db:migrate:local` again after pulling a new migration, and `db:seed:local` after the topics change. Both are safe to repeat.
4. **Run.**
   ```sh
   npm run dev
   ```
   Open http://localhost:5173, allow the mic, press Start. Use headphones.

`npm run dev` runs the app and the Worker together (Cloudflare Vite plugin). The browser asks the Worker's `/api/token` for a one-use Gemini token, and the Worker reads the key from `.env.local`. The key never reaches the browser or `dist/client`.

The local database lives in `.wrangler/state/v3/d1`, shared by `npm run dev` and the `wrangler d1 ... --local` commands, so data you seed or query with wrangler is what the app sees. Delete that folder to start from empty.

Without `RESEND_API_KEY` in `.env.local`, sign in locally with any email: the code isn't emailed, it prints in the terminal running `npm run dev`. With the key set, codes are really sent, so until Luter's domain is verified only your Resend account's address gets one. For `curl`, skip sign-in with an `x-luter-dev-user` header, for example `curl -H 'x-luter-dev-user: b@luter.test' http://localhost:5173/api/me`. Only localhost honours it.

## Deploy (personal Cloudflare account)

One Worker serves the app and the `/api` routes, with a D1 database for profiles and vocabulary. Anyone can sign up: the Worker emails a 6-digit code through Resend and keeps the learner signed in with a session cookie for 60 days, renewed as they use it.

First time:

1. **Log in to Cloudflare** with your personal account: `npx wrangler login`
2. **Create the database**: `npx wrangler d1 create luter`. Paste the `database_id` it prints into `d1_databases` in `wrangler.jsonc`, in place of the placeholder.
3. **Create the tables and load the topics**: `npm run db:migrate:remote`, then `npm run db:seed:remote`.
4. **Deploy once**: `npm run deploy`. Note the `https://luter.<subdomain>.workers.dev` URL.
5. **Add the Gemini key as a Worker secret** (run it yourself, it prompts for the key): `npx wrangler secret put GEMINI_API_KEY`
6. **Add the Resend key as a Worker secret.** Sign up at [Resend](https://resend.com) with your personal account, create an API key with sending access, then run `npx wrangler secret put RESEND_API_KEY` yourself (it prompts for the key).
7. **Send from Luter's domain.** In Resend, add a sending subdomain of Luter's domain in the EU region and add the DNS records it gives. Once it shows as verified, set `EMAIL_FROM` in `wrangler.jsonc` to an address on it and, on a first-time setup, `npm run deploy` again. Until then `EMAIL_FROM` is Resend's test sender, which only delivers to your Resend account's address.

After that, `npm run deploy` is all you need. When a change adds a migration, run `npm run db:migrate:remote` before deploying; when the topics change, run `npm run db:seed:remote`.

Phase 3 adds three migrations (`0002_feedback_cards`, `0003_interview_reviews`, `0004_english_items`), so run `npm run db:migrate:remote` before its first deploy. It needs no new secrets: feedback cards and interview reviews use the same `GEMINI_API_KEY`.

Phase 4 adds one migration (`0005_quick_reviews`), so run `npm run db:migrate:remote` before its first deploy.

Email sign-in adds `0006_sign_in` and replaces Cloudflare Access. On the Worker that still runs Access, switch over in this order, or nobody can sign in for a while:

1. Verify Luter's domain in Resend and set `EMAIL_FROM` (step 7), without deploying.
2. `npx wrangler secret put RESEND_API_KEY`
3. `npm run db:migrate:remote`
4. `npm run deploy`
5. Sign in with an emailed code on the phone.
6. Turn Cloudflare Access off (Workers & Pages → luter → Settings → Domains & Routes → workers.dev), or it keeps asking for its own login in front of the app.

## Install on the iPhone

Open the workers.dev URL in Safari, sign in with the email code, then Share → Add to Home Screen. Open Luter from the home screen, allow the mic, press Start.

## Dictionaries

Both dictionaries are static files in `public/`, downloaded into IndexedDB the first time a word is tapped, never in the first load.

- Chinese: `node scripts/build-cedict.mjs` downloads CC-CEDICT and writes `public/cedict.txt`.
- English: ECDICT's CSV is 66 MB, so download it outside the project, then trim it into `public/ecdict.txt`:
  ```sh
  curl -L -o ~/Downloads/ecdict.csv https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
  node scripts/build-ecdict.mjs ~/Downloads/ecdict.csv
  ```
  The script keeps the 40,000 most common words (`MAX_RANK`) and files each word form under its lemma. Never commit the CSV.

## Testing

- `npm test` runs the unit tests.
- Latency (end of your speech to first audio) is under **Reply speed** in Settings. Phase 0 baseline on the Mac: median 940ms.
- Use **Copy session report** in Settings at the end of a session to paste the settings, latency figures and transcript into notes.
- Reconnects: during a conversation, open Settings → Debug log and tap **Test resume** or **Test reseed** to drop the connection on purpose. For the real thing, run a session past 10 minutes. The log shows the server's goAway and whether the session resumed or started fresh.
- If the voice or latency fails, try another voice or model from the dropdowns first. Then try `vadSilenceMs` in `src/config.ts` (lower is snappier, but you may get cut off mid-sentence).

## UI

The look and feel follows [ElevenLabs UI](https://ui.elevenlabs.io), an open source set of voice and agent components built on shadcn/ui. We use Tailwind and shadcn/ui, and add its components into `src/components/ui`:

```sh
npx shadcn@latest add https://ui.elevenlabs.io/r/orb.json
```

They're used for display only. All the voice runs on Gemini Live, not ElevenLabs. Rules for this are in CLAUDE.md.

The tutor's face is the mascot, a chibi kirin. Its drawings are in `design/mascot/`, and `node scripts/mascot-images.ts` builds the app images from them. During a session it listens, thinks, talks with the tutor's voice and reacts ([PHASEFIVE.md](PHASEFIVE.md)).

## Where things are

| File | What |
|---|---|
| `src/config.ts` | Model, voices, audio settings, VAD silence |
| `src/prompts.ts` | Topic (Mandarin) prompts built from the session plan, and the fluency (English) prompt |
| `src/live/tutor.ts` | Live session: connect, stream mic, play audio, transcript, latency |
| `src/components/ui/` | ElevenLabs UI components and the shadcn primitives they use, installed with the shadcn CLI and editable |
| `src/components/settings-sheet.tsx` | Bottom sheet: mode, voice, model, account and sign out, reply speed, session report, debug log |
| `src/sign-in.tsx` | Sign-in screen: email, then the emailed 6-digit code. The same steps sign up a new learner |
| `src/live/session.ts` | Session handling that doesn't touch the socket: failure messages, the reseed after a failed resume, the idle timeout. Tested with `npm test` |
| `src/api.ts` | Calls the Worker's `/api/*` routes, including the one-use Gemini token, with typed errors for offline, signed out and refused |
| `src/device.ts` | Screen wake lock and iOS audio session |
| `worker/index.ts` | The Worker: routes `/api/*` and serves the app |
| `worker/access.ts` | Who's calling: finds the learner from the session cookie (or the localhost dev user), renews the session, and finds or creates their `users` row |
| `worker/auth.ts` | `/api/auth/code`, `/api/auth/verify` and `/api/auth/sign-out`: sends and checks sign-in codes, with per-address limits, and starts and ends sessions |
| `worker/email.ts` | Sends email through Resend, and says plainly when the free plan's daily or monthly cap is reached |
| `worker/profile.ts` | `/api/me`, `/api/profile`, `/api/topics` |
| `worker/plan.ts` | `/api/plan`: the words a topic session leans on, reviews and introduces. `/api/fluency-plan`: items from earlier English sessions to bring back |
| `worker/sessions.ts` | `/api/sessions`: saves a session with its feedback cards, and updates the learner's vocabulary or tracked English, in one batch |
| `worker/gemini.ts` | `/api/token` (one-use Live token), `/api/translate` (translation line) and `/api/feedback` (feedback cards) |
| `worker/review.ts` | `/api/review`: the written review after an interview, saved in `interview_reviews` |
| `shared/feedback.ts`, `shared/review.ts` | Prompts, output schemas and the checks on the model's answers for feedback cards and interview reviews |
| `shared/english.ts` | What fluency mode tracks (looked-up words, corrected phrases, idioms) for `/api/fluency-plan` and the session save |
| `src/live/feedback.ts` | Queues learner turns for feedback cards in the background |
| `src/feedback/`, `src/review/` | The feedback card and its end of session summary; the interview review sheet |
| `src/dictionary/` | CC-CEDICT and ECDICT lookups, their IndexedDB cache, and the docked word card |
| `shared/vocab.ts` | Word matching, evidence, strength and decay, picking review and new words, known share per turn. Used by the Worker and the app, tested with `npm test` |
| `migrations/` | D1 schema, applied with `npm run db:migrate:local` or `:remote` |
| `wrangler.jsonc` | Worker config, the email sender, D1 binding |
| `src/audio/` | Mic capture (16kHz PCM), playback queue (24kHz PCM) |
| `public/pcm-capture-worklet.js` | AudioWorklet that resamples the mic to 16kHz |

## Personal GitHub

Repo: `robyhho/luter` (private), pushed over the `github-personal` SSH alias like the other personal projects.

The global git identity on this Mac is the work email, so this repo sets its own:

```sh
git config user.name  "Robbie Ho"
git config user.email "69515266+robyhho@users.noreply.github.com"
```

First push, after creating an empty private repo called `luter` on github.com as robyhho:

```sh
git init -b main
git config user.name  "Robbie Ho"
git config user.email "69515266+robyhho@users.noreply.github.com"
git add .
git commit -m "Luter: plan and phase 0 spike"
git remote add origin git@github-personal:robyhho/luter.git
git push -u origin main
```
