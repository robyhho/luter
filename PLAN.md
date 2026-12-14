# Luter plan

Decisions and design detail are in [PROJECT.md](PROJECT.md). This file only tracks the phases. What comes after phase 5, and the competitor research behind it, is in [ROADMAP.md](ROADMAP.md).

| Phase | File | Goal | Status |
|---|---|---|---|
| 0 | [PHASEZERO.md](PHASEZERO.md) | Spike: talk to it on the Mac, decide if latency and voice are good enough | Done |
| 1 | [PHASEONE.md](PHASEONE.md) | Talk to it on your phone: voice loop, live pinyin transcript, dictionary, Explain | Done for one user. The second user's Access and first session wait until they join |
| 2 | [PHASETWO.md](PHASETWO.md) | Profiles and Mandarin topic mode: it knows what you know and stretches it | Built and tested locally. Waits on the production database, a deploy and real sessions to confirm "Done when" |
| 3 | [PHASETHREE.md](PHASETHREE.md) | English fluency mode with feedback cards | Built and unit tested locally: scenarios, interviews with a written review, English dictionary, UK voice, feedback cards and tracking. Waits on the remote migrations, a deploy and real sessions on the phone to confirm "Done when" |
| 4 | [PHASEFOUR.md](PHASEFOUR.md) | Each learner sees what they know and what to practise next, reviews in two minutes without a conversation, and is only interrupted on purpose (hold to talk switch) | Built and unit tested locally: turn-taking with a hold to talk switch, a one-step home screen, quick review, progress and history, poor signal handling, slower Mandarin pace and line replay. Waits on the real-model and phone checks, a deploy with migration 0005, then the 14 day window; target finish 3 January 2027 |
| 5 | [PHASEFIVE.md](PHASEFIVE.md) | Living mascot: animated, reacts to the session and looks like it's talking | Built and unit tested locally with the new kirin mascot. Waits on a 10 minute session on the phone to confirm "Done when" |
| 6 | [PHASESIX.md](PHASESIX.md) | Public website and iOS waitlist: strangers in the UK sign up, do a UK mock interview and read their review; the iOS app is built at 100 waitlist sign-ups | Planned. Building can start now; launch waits on phases 2 to 5 being deployed and the English learner's 14-day window |

## Order and reasoning

1. **Phase 1 first** because it answers the two open risks: is the conversation fluent enough, and is the Mandarin voice good enough. If either fails, we change the voice provider before building anything on top.
2. **Phase 2 next** because topic mode is the hardest part and the main idea of the app.
3. **Phase 3 after** because fluency mode reuses everything from phases 1 and 2 and mostly adds a second dictionary and feedback cards.
4. **Phase 4 next** because review features only matter once there is real usage data.
5. **Phase 5 last** because the animated mascot is polish on top of a working tutor. Until then the mascot appears as a static image.
6. **Phase 6 after the window** because going public only makes sense once the tutor has worked for the person it was built for.

## Rules

- Each phase ends with something both users can actually use.
- Update the status column here and tick tasks in the phase file as they are done.
- New decisions go in PROJECT.md, not in phase files.
