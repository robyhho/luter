# Luter roadmap

What to build after phase 5, and why. Decisions are in [PROJECT.md](PROJECT.md) and phases in [PLAN.md](PLAN.md); an item here becomes a phase file once it's picked up.

Last updated: 2026-12-14

## Where it stands

Phases 2 to 5 are built and unit tested locally, but none of it is deployed or checked on the iPhone, and the second learner hasn't joined. Nothing has been tested against real use yet, and phase 4's 14-day window can't start until it is.

| Phase | Built | Still open |
|---|---|---|
| 1 | Yes | Access for the second learner, with the one-time PIN login |
| 2 | Yes | Remote database, deploy, real sessions |
| 3 | Yes | British accent, personality and interview checks on the phone; check the reviews never invent facts |
| 4 | Yes | Six phone checks, deploy with migration 0005, the 14-day window (target 3 January 2027) |
| 5 | Yes | Smooth on the iPhone without adding latency |

## Direction: a public product

Decided 2026-12-14. Luter goes from a two-person tool to a public product. The plan for the website and waitlist, with what sets Luter apart and what production needs, is in [PHASESIX.md](PHASESIX.md).

- **Who it's for:** Chinese people living in the UK, mainland Chinese, with explanations in Simplified Mandarin. Hong Kongers are out of scope for now: Cantonese and Traditional characters are too much to take on at the start.
- **What it is:** English practice only, small talk and UK interviews. The Mandarin topic mode comes out of the public product and stays a personal product.
- **Where it runs:** website first. It's the low-cost way in, and the only way in for anyone with a China-region Apple ID. The website carries a waitlist for an iOS app, and the iOS app is built once that waitlist reaches 100 sign-ups, with no deadline. An app converts better, because "Add to Home Screen" loses most people and a web app gets no App Store search, reviews or in-app purchase, but it's only worth building once people ask for it.
- **Why it can win:** the Chinese apps teach American English and target China's market, and none covers UK accents, UK workplaces or UK interviews (see Competitors below).

This replaces PROJECT.md decision 4 (web app only, no native app) and the two-user assumptions in decisions 3 and 6, once building starts.

### Content

- UK graduate recruitment: competency questions, STAR, phone screens, recorded video interviews, assessment centres. Graduates get about two years on the Graduate Route visa to find work, and the graduate hiring season runs every autumn.
- UK daily life: the GP, landlords, bank calls, office small talk, and British indirectness ("not bad" meaning good, "with respect" meaning no).

### Open questions

- How the Mandarin side splits off: one codebase with two builds, or a separate copy.
- How many on the iOS waitlist have a China-region Apple ID and so couldn't install the app. Ask on the waitlist form, and decide whether those sign-ups count towards the 100.
- Sign-up for anyone, replacing Cloudflare Access.
- Paid Gemini, needed once strangers' voices are involved (about 10p per 10-minute session), and so subscriptions: card payments on the website, Apple in-app purchase in the app. Competitors charge about $8 to $10 a month.
- UK GDPR: a privacy policy, deleting data on request, and care with CVs and job descriptions.
- How people find it: Xiaohongshu (RED), WeChat groups and university Chinese student societies (CSSAs), more than App Store search.
- The iOS app: wrap the existing React app with Capacitor for native audio, push and in-app purchase, rather than rewrite. Apple rejects plain website wrappers (guideline 4.2), and the native features usually clear it.

## Now: ship and measure

- Apply the remote migrations and deploy the Worker.
- Work through the phone checks: phase 4's six, phase 3's voice, personality and interview checks, and phase 5's smoothness.
- Onboard the second learner: Access allow-list, PIN login and three sessions each, which opens the 14-day window.
- A small script that reads phase 4's "Done when" numbers from D1 (practice days, review recall, known share, refused sessions), so reading the window isn't hand-written SQL.

## Next: driven by what the window shows

- Pace new words from the real `known_share` (the share of each tutor turn's words the learner already knows).
- Decide free or paid, with a budget alert if paid.
- A cached Gemini voice for review audio, if the iPhone's own Mandarin voice sounds wrong.
- A daily practice nudge with web push, which iOS supports for home screen apps, for the "7 of 14 days" habit target.

From the competitor research below, cheap to build on what's already there:

- **One thing to fix, carried forward.** The interview review names one habit to fix, and the next interview's prompt tests for it.
- **CV on the device.** A pasted CV, handled like the job description (on the device only, never saved to D1), so the interviewer probes real experience and the review checks answers against it.
- **More interview scenarios.** Salary negotiation, and a pressure interview with hard follow-ups.
- **STAR check in the review.** For each behavioural answer, say which of situation, task, action and result was missing.

## Later

- Custom topics and scenarios, once the built-in ones run out.
- Two more mascot drawings, wide eyes for listening and eyes up for thinking, as new expressions only.
- FSRS for review scheduling, after a few hundred reviews each.
- Data export.
- Pronunciation feedback for English (stress, linking, weak forms) as a research spike. Gemini's transcripts tidy up speech, so it would need a separate scoring service.

## Competitors

Researched 2026-12-14: AI apps on iOS for English small talk and interview practice, aimed at Mandarin speakers. Almost all of it comes from App Store listings and articles that read as promotional; no app was installed or tested.

| App | Small talk | Interviews | Chinese support | Live, interruptible voice | Price |
|---|---|---|---|---|---|
| 咕噜口语 SpeakGuru | Yes, role-play | STAR, pressure interviews, salary negotiation, tailored to a CV | Chinese-native app | Claimed | Free core, about ¥328 a year |
| Praktika | Yes, avatars | Yes | "Study in your native language" setting, lists Simplified Chinese | Not confirmed | $40 to $120 a year, sources disagree |
| Speak | Yes, small talk and business | Not confirmed | Traditional Chinese, mainly Taiwan | Not confirmed, role-plays follow lessons | Subscription, with complaints about paying extra for credits |
| ELSA Speak | Custom role-plays | Interview Coach | No sign of Chinese | Not confirmed | Subscription |
| Loora | Yes | Interview simulations | No sign of Chinese | Not confirmed | About $10 to $22 a month |
| Interview Expert | No | Yes, with an overall score | Traditional Chinese explanations | Voice first | Not listed |
| 流利说 Liulishuo, 可栗口语 | Yes | Interviews at foreign companies (可栗) | Chinese-native apps | Not confirmed | Not listed |

Duolingo's AI video call isn't confirmed for the English course for Chinese speakers. General assistants such as ChatGPT voice and Doubao are the free substitutes most learners already have.

### What's no longer unique

- Live voice conversation with an AI tutor.
- Explanations in the learner's own language.
- Interview role-play: at least six apps have it.

### Where Luter stands apart

- UK English for one person's job search: a British voice, and question banks from real UK adverts for five insight and analytics roles, or a pasted job description.
- A choice of interviewer personality (introvert, normal, extravert or random), which no other app was seen to offer.
- Corrections come back: looked-up words and corrected phrases return in later conversations and in quick review. Competitors give feedback, but none was seen to work it into future sessions.
- Calm and private: no subscription, no ads, and the job description stays on the phone.

### Gaps

- Pronunciation scoring: ELSA and SpeakGuru sell phoneme-level correction aimed at typical Chinese-speaker problems. Luter lists accent feedback as a known limit (PROJECT.md), so it's in Later as a spike.
- Interview structure and tailoring: STAR checks, salary negotiation, pressure interviews and CV-based questions. In Next above.
- A score or a single focus point after each interview. In Next above as "one thing to fix".

A cheap benchmark before building more: the English learner tries the free tiers of Praktika and Speak for a week and says whether either feels better than Luter.

### Sources

- [YourTeacher.ai: best AI apps to practise speaking English](https://www.yourteacher.ai/best-apps-to-practice-speaking/english/)
- [Alvadelia: 11 AI English speaking apps compared](https://alvadelia.com/compare/best-ai-to-practice-english-speaking)
- [Speak on the Hong Kong App Store](https://apps.apple.com/hk/app/speak-%E8%8B%B1%E6%96%87%E5%8F%A3%E8%AA%AA%E6%99%BA%E6%85%A7%E5%AD%B8%E7%BF%92-%E8%AE%93%E4%BD%A0%E8%87%AA%E4%BF%A1%E9%96%8B%E5%8F%A3-%E8%AA%AA-%E8%8B%B1%E8%AA%9E/id1286609883)
- [Praktika on the App Store](https://apps.apple.com/us/app/-/id1624701477)
- [Praktika reviews on Trustpilot](https://www.trustpilot.com/review/praktika.ai?page=2)
- [咕噜口语 SpeakGuru on the App Store](https://apps.apple.com/app/id6462875096)
- [ifeng: 2026 AI speaking-practice app comparison](https://tech.ifeng.com/c/8xy1i8pgGkP)
- [ifeng: English interview app comparison](https://tech.ifeng.com/c/8wT9t5RKdqs)
- [Zhihu: comparison of six kinds of speaking-practice product](https://zhuanlan.zhihu.com/p/2041281225915094153)
- [ELSA Speak on the App Store](https://apps.apple.com/us/app/elsa-learn-and-speak-english/id1083804886)
- [ELSA help: AI role-plays](https://elsanow.freshdesk.com/en/support/solutions/articles/31000176390-roleplays)
- [Loora](https://www.loora.com/)
- [Interview Expert on the App Store](https://apps.apple.com/app/id6780353454)
- [Interview Buddy on the App Store](https://apps.apple.com/app/id6781491972)
- [OfferStory on the App Store](https://apps.apple.com/app/id6757372765)
- [OpenMouth on the App Store](https://apps.apple.com/us/app/openmouth-ai-english-speaking/id6778055012)
- [Before You Speak (开口前)](https://kaikouqian.com/en/)
- [Duolingo blog: Video Call](https://blog.duolingo.com/video-call)
- [China Tech: 2026 AI speaking-practice apps reviewed](https://m.tech.china.com/hea/articles/20260623/202606231899792.html)
