# Luter plan

Decisions and design detail are in [PROJECT.md](PROJECT.md). This file only tracks the phases. What comes after phase 5, and the competitor research behind it, is in [ROADMAP.md](ROADMAP.md).

| Phase | File | Goal | Status |
|---|---|---|---|
| 0 | [PHASEZERO.md](PHASEZERO.md) | Spike: talk to it on the Mac, decide if latency and voice are good enough | Done |
| 1 | [PHASEONE.md](PHASEONE.md) | Talk to it on your phone: voice loop, live pinyin transcript, dictionary, Explain | Done for one user. The second user's Access and first session wait until they join |
| 2 | [PHASETWO.md](PHASETWO.md) | Profiles and Mandarin topic mode: it knows what you know and stretches it | Deployed. Its "Done when" is confirmed by real sessions during phase 4's window |
| 3 | [PHASETHREE.md](PHASETHREE.md) | English fluency mode with feedback cards | Deployed, and the accent and personality checks passed on the phone. Still open: trying each interview role and level, and reading real reviews for invented facts. Its "Done when" is confirmed by real sessions during phase 4's window |
| 4 | [PHASEFOUR.md](PHASEFOUR.md) | Each learner sees what they know and what to practise next, reviews in two minutes without a conversation, and is only interrupted on purpose (hold to talk switch) | Built and unit tested locally: turn-taking with a hold to talk switch, a one-step home screen, quick review, progress and history, poor signal handling, slower Mandarin pace and line replay. Deployed with migration 0005, and the real-model and phone checks passed. The 14 day window opens once the second learner has Access and both learners have done three sessions; target finish 3 January 2027 |
| 5 | [PHASEFIVE.md](PHASEFIVE.md) | Living mascot: animated, reacts to the session and looks like it's talking | Done: deployed with the new kirin mascot, and smooth on the phone during a session |
| 6 | [PHASESIX.md](PHASESIX.md) | Public website and iOS waitlist: strangers in the UK sign up, do a UK mock interview and read their review; the iOS app is built at 100 waitlist sign-ups | Building. Email-code sign-in is built on the `email-code-sign-in` branch, not merged: it waits for Luter's sending domain. Launch waits on the English learner's 14-day window |
| 7 | [PHASESEVEN.md](PHASESEVEN.md) | Say it clearly: practise saying interview answers until a colleague would follow them first time, checking words, pace and pitch, not accent | Planned. The test page can start now; the feature waits for its results and the English learner's 14-day window |

## Order and reasoning

1. **Phase 1 first** because it answers the two open risks: is the conversation fluent enough, and is the Mandarin voice good enough. If either fails, we change the voice provider before building anything on top.
2. **Phase 2 next** because topic mode is the hardest part and the main idea of the app.
3. **Phase 3 after** because fluency mode reuses everything from phases 1 and 2 and mostly adds a second dictionary and feedback cards.
4. **Phase 4 next** because review features only matter once there is real usage data.
5. **Phase 5 last** because the animated mascot is polish on top of a working tutor. Until then the mascot appears as a static image.
6. **Phase 6 after the window** because going public only makes sense once the tutor has worked for the person it was built for.
7. **Phase 7 starts with a test page** because nobody has shown these checks work on this learner's speech. It can run alongside phase 6 and doesn't hold up the launch.

## Rules

- Each phase ends with something both users can actually use.
- Update the status column here and tick tasks in the phase file as they are done.
- New decisions go in PROJECT.md, not in phase files.
