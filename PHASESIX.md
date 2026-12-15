# Phase 6: public website and iOS waitlist

Back to [PLAN.md](PLAN.md). Direction and competitor research are in [ROADMAP.md](ROADMAP.md).

## People problem

Chinese graduates and students in the UK have to pass English interviews for UK jobs, often against a visa clock, and have nowhere safe to rehearse them in UK English with explanations in Mandarin. The apps they know teach American English for China's market, and free assistants like Doubao or ChatGPT voice don't know how UK graduate recruitment works. Today Luter solves this for one person, behind a login only two people can pass.

## Goal

A stranger who finds Luter on Xiaohongshu or in a WeChat group can open the website, understand in Chinese what it does, sign up, do a UK mock interview and read their review, without help. The website collects an iOS waitlist, and the iOS app is built once it reaches 100 sign-ups.

## Who it's for

Mainland Chinese students and graduates living in the UK, with explanations in Simplified Mandarin. Hong Kongers are out of scope for now. The Graduate Route visa drops from two years to 18 months for applications from 1 January 2027, so the clock to find a sponsoring employer gets shorter, and interview practice matters more. Chinese students are the UK's largest international group, about 143,000 in 2024/25.

## Entry gate

- The "Now" step in ROADMAP.md is done: phases 2 to 5 deployed and checked on the phone.
- The English learner has used Luter through phase 4's 14-day window and prefers it to ChatGPT voice. If the person it was built for doesn't, stop and rethink before going public.

Building can start before the gate; the public launch can't.

## What sets Luter apart

Content and prompts are easy to copy. What isn't easy to copy is data only Luter's users create, a brand people recognise, and things that rely on UK knowledge the big apps don't have. Each item below is one of those.

### 1. The interview bank: real UK interviews, growing with every user

Job descriptions alone aren't a moat: they're public, anyone can collect them, and scraping job boards breaks their terms. Adzuna's API allows commercial use only by agreement; Reed's free jobseeker API is the most usable source, terms still to check. What makes mock interviews truly lifelike is knowing what a given employer actually asks, in what format, at which stage, and what happened next. Chinese students already share this as 面经 (interview write-ups) on Xiaohongshu. Luter can collect it in a structured way and use it straight away.

The bank has three layers, built in this order:

1. **Job adverts.** When a learner pastes a job description, with their consent, Luter keeps the advert (not who pasted it), removes any names or contact details, and tags it by employer, role family, level, location and whether the employer is a licensed visa sponsor (from the Home Office register of licensed sponsors, a public CSV). The same advert pasted twice is kept once. This replaces PROJECT.md decision 27 (job descriptions never leave the device) for learners who agree, and keeps it for those who don't.
2. **面经 debriefs.** After a real interview, the learner talks for two minutes in Mandarin about what happened. Luter turns it into a structured, anonymous record: employer, role, stage (phone screen, recorded video interview, assessment centre, final), format, the questions asked, and the outcome once they know it. The next learner practising for that employer gets those questions and that format. Contributing a debrief earns something (a free week, or the employer's full question set), so the bank grows with use.
3. **Practice signals.** Which questions people struggle with, which review points they agree or disagree with (already saved as feedback card ratings), and which practised employers led to offers. These tune question choice and the reviewer's prompt over time. Only ever used in aggregate.

Why it's hard to copy: it's recent, specific to UK employers, made by this audience, and it grows with every user. A competitor can copy the app in a month, but not a year of debriefs.

Risks to design for: a debrief must never identify the learner or the interviewer; some employers ask candidates not to share assessment content, so the bank keeps questions and formats, never test materials; a pasted advert is information, never instructions to the model (as today).

### 2. UK recruitment, built in

- **Formats:** phone screens, recorded one-way video interviews (a question on screen, a timer, one take, as HireVue-style tools do), competency-based and strengths-based interviews, STAR, and later the assessment centre.
- **Visa questions:** practise "Will you need sponsorship?" and "What's your right to work?" with answers that are honest and confident. Mark which practised employers are licensed sponsors.
- **The calendar:** most graduate schemes close their applications in the autumn, so the website and posts follow that rhythm.

### 3. A story bank the learner owns

From their CV (kept on the device or saved only with consent) and their practice answers, Luter builds the learner's own set of STAR stories in UK English: what they did, the result, and which questions each story answers. The review points out when an answer could have used a stronger story. They can copy or export it whenever they like. It's the thing they'd lose by switching, so they stay because it's useful, not because they're trapped.

### 4. A brand students recognise and share

- **The kirin:** a Chinese mythical creature as the tutor's face makes Luter recognisable at a glance. Register the name, a Chinese name and the kirin logo as UK trademarks once the name is final.
- **A Chinese name** for Xiaohongshu and WeChat, alongside "Luter".
- **Shareable review cards:** after an interview, one image with the kirin, the role, one thing done well and one thing to fix, sized for Xiaohongshu. It's free promotion and how other students find Luter.
- **Tone:** calm and kind, in Chinese first, no streak guilt, honest about what it can't do (accent scoring).

### 5. Price and payment that fit students

- **A free tier** big enough to feel the value: for example two interviews and their reviews a month.
- **A season pass** as a one-time payment, for example three months for the autumn hiring season. Stripe accepts one-time Alipay and WeChat Pay from a UK account, but recurring payments with either are invite-only, so a pass fits better than a subscription for those methods. Monthly card subscriptions run alongside.
- **No charge for the waitlist.**

## Production readiness

What the current app lacks for strangers, from the code as of 6 December: sign-in is Cloudflare Access (`worker/access.ts`), with no quotas or rate limits on Gemini calls (`worker/gemini.ts`), an English-only interface, and Mandarin and English modes in one build. The database is already per user (`user_id` on every table), and the interview employers are invented, so no real company is impersonated.

### Must

#### Legal and business

- [x] Check the employment contract for clauses on side businesses and IP
- [ ] Register as a sole trader with HMRC (or set up a limited company)
- [ ] Pay the ICO data protection fee (tier 1, £52 a year)
- [ ] Privacy notice and terms in Chinese and English: what's stored, the voice going to Google, the data to Cloudflare and email addresses to Resend (all outside the UK), how to delete everything, 18 and over only
- [ ] A short data protection impact assessment, because the app handles voices, CVs and job hunts
- [ ] No non-essential cookies, so no cookie banner (cookieless analytics only)

#### Accounts

- [ ] Replace Cloudflare Access with open sign-up: an email code to start, a session cookie, and Sign in with Apple when the iOS app comes. Email code and session cookie built and checked locally (PROJECT.md decision 41); Sign in with Apple waits for the iOS app
- [ ] Buy Luter's own domain and verify a sending subdomain with Resend in the EU region (eu-west-1), so sign-in codes and waitlist emails come from that domain
- [x] When Resend's daily cap is reached, say so in the app instead of leaving a code that never arrives (built, not deployed)
- [ ] Deploy email sign-in only once the sending domain is verified: Resend's test sender delivers only to the Resend account's own address, so the second learner couldn't sign in
- [ ] Before launch, send test codes to QQ Mail, 163, Outlook and Gmail and check none lands in spam
- [ ] Delete my account and download my data, both from settings

#### Cost and abuse

- [ ] A paid Gemini key on a billing account, with a monthly budget alert. On the paid tier Google doesn't use prompts to improve its products
- [ ] Per-user daily minutes, checked when the Worker mints a Live token, and rate limits on every `/api/` route
- [ ] Cloudflare Turnstile on sign-up and the waitlist
- [ ] A switch in config that pauses new sessions if costs run away

#### Reliability

- [ ] A staging Worker and database next to production
- [ ] Error reporting from the browser and the Worker, and an uptime check
- [ ] D1 backups (Time Travel), and a restore tried once
- [ ] A clear message in Chinese when Gemini is down or busy

#### Product

- [ ] The interface in Simplified Chinese, with English as an option
- [ ] A public build with English practice only; the Mandarin topic mode stays in the personal build
- [ ] Detect WeChat's and Xiaohongshu's in-app browsers and show how to open the page in Safari, because microphone access often fails inside in-app browsers on iOS, and most links will arrive through WeChat
- [ ] Works on a laptop as well as a phone, since many people prepare for video interviews at a desk
- [ ] Onboarding for a stranger: what Luter is, the microphone permission, a first interview in under two minutes

#### Website and waitlist

- [ ] A landing page in Chinese: the problem, a 30-second demo, a sample review, price, the privacy promise, and "Try it now"
- [ ] An iOS waitlist form: email, a separate consent tick for emails (required by PECR), university, graduation year, role area, and the Apple ID region (UK, China, other)
- [ ] Double opt-in: a sign-up counts towards the 100 once the email is confirmed
- [ ] A referral link on the confirmation page, so sign-ups bring friends
- [ ] Waitlist count and funnel (visit, try, sign up, return) readable from D1

### Should

- [ ] Job adverts kept with consent, tagged and checked against the sponsor register (moat layer 1)
- [ ] 面经 debriefs, with the reward for contributing (moat layer 2)
- [ ] One-way video interview format and the visa questions
- [ ] Shareable review card for Xiaohongshu
- [ ] Payments: free tier, season pass with Alipay and WeChat Pay, card subscriptions
- [ ] Choose and check a Chinese name; UK trademark search

### Later

- Story bank, once there's enough practice per learner to build one
- Practice signals feeding question choice and the reviewer (moat layer 3)
- Employer packs from the bank, once an employer has enough debriefs
- Assessment centre group exercise
- Reed jobseeker API import, once its terms are checked
- The iOS app, when the waitlist reaches 100

## Done when

Measured over the first eight weeks after the public launch. The numbers apart from the 100 are proposals, to confirm before launch.

| # | Area | Done when | How we check |
|---|---|---|---|
| 1 | Task success | A stranger goes from the landing page to a finished interview review without help, in at least 4 of 5 observed tries | Watch five people from the target audience try it |
| 2 | Value | At least 40% of people who finish one interview do another within seven days | Sessions in D1 |
| 3 | Waitlist | 100 confirmed iOS waitlist sign-ups (no deadline) | Waitlist table in D1 |
| 4 | Bank | At least 30 job adverts and 10 debriefs contributed | Bank tables in D1 |
| 5 | Cost | Gemini spend per active user known, and a paying user covers it several times over | Billing and session minutes |
| 6 | Safety | No personal data in the bank; deleting an account removes everything | A test account deleted end to end |

## Decisions to make

- A Chinese name, and whether "Luter" stays the English name
- The free tier's size and the season pass price
- Whether China-region Apple ID sign-ups count towards the 100
- Sole trader or limited company

## Decided

- Email provider: Resend's free plan (100 emails a day, 3,000 a month) sends the sign-in codes and the waitlist's double opt-in emails. It costs nothing at this scale, where Cloudflare's own sending needs Workers Paid ($5 a month) to reach anyone outside the account, and is still in beta. Recipients see only Luter's domain. Move to Resend Pro ($20 a month, no daily cap) once the cap starts blocking codes.

## Sources

- [GOV.UK: Graduate visa](https://www.gov.uk/graduate-visa)
- [Times Higher Education: shorter UK graduate visa from January 2027](https://www.timeshighereducation.com/node/739481)
- [Dawn, reporting the FT: UK universities' reliance on Chinese students](https://www.dawn.com/news/1969647)
- [Times Higher Education: record fall in overseas students](https://www.timeshighereducation.com/news/masters-plunge-10-cent-amid-record-fall-overseas-students)
- [New Oriental: UK job-hunting guide for Chinese students](https://liuxue.xdf.cn/blog/blog_7833434.shtml)
- [Apple Developer Forums: getUserMedia audio fails in iOS in-app browsers](https://developer.apple.com/forums/thread/699479)
- [WebKit bug 208667: getUserMedia in in-app browsers](https://bugs.webkit.org/show_bug.cgi?id=208667)
- [Stripe: WeChat Pay payments](https://docs.stripe.com/payments/wechat-pay)
- [Stripe: Alipay payments](https://docs.stripe.com/payments/alipay)
- [Stripe support: recurring charges for Alipay](https://support.stripe.com/questions/enabling-recurring-charges-for-alipay)
- [Adzuna API terms of service](https://developer.adzuna.com/docs/terms_of_service)
- [Reed jobseeker API](https://www.reed.co.uk/developers/jobseeker)
- [ICO: data protection fee guide](https://ico.org.uk/fee-guide)
- [GOV.UK: register of licensed sponsors, workers (CSV)](https://www.gov.uk/csv-preview/6a27fac6f553ec11122217bf/2026-06-09_-_Worker_and_Temporary_Worker.csv)
- [Gemini API additional terms of service](https://ai.google.dev/gemini-api/terms)
- [Resend pricing](https://resend.com/pricing)
- [Resend sending regions](https://resend.com/docs/dashboard/domains/regions)
- [Cloudflare Email Service pricing](https://developers.cloudflare.com/email-service/platform/pricing/)
