# Phase 3: English fluency mode

Back to [PLAN.md](PLAN.md)

## Goal

A working-level English speaker gets natural conversation practice with useful corrections, explained in Mandarin.

## In scope

- English dictionary lookup with Chinese meanings
- Scenario based conversations
- Feedback cards after each learner turn
- Tracking of looked-up and corrected items

## Out of scope

- Pronunciation or accent scoring (not reliable, see PROJECT.md)
- Vocabulary limits (not useful at this level)

## Tasks

### Dictionary

- [ ] Bundle a trimmed ECDICT (common words only, to keep the download small)
- [ ] Tap an English word: popover with Chinese meaning
- [ ] Group word forms so "run", "ran" and "running" count as one word
- [ ] Explain button answers in Mandarin

### Scenarios

- [x] Scenario chips above the main button: small talk, interview, work meeting, phone call, disagreeing politely. The choice is remembered on the device
- [x] Fluency prompt per scenario, with the tutor playing a role and opening the conversation
- [ ] UK voice selected in config

### Tutor personality

- [x] A four-way switch under the scenarios: introvert, normal, extravert or random. Remembered on the device
- [x] Works in every scenario, interviews included. The chosen type adds a short personality section to the end of the scene's prompt, with an interviewer version for interviews. Normal adds nothing
- [x] Introvert: short, understated turns, fewer follow-up questions and pauses the learner has to fill. As an interviewer, polite but hard to read, with little encouragement
- [x] Extravert: energetic, expressive and talkative, longer turns, own stories and the odd tangent. As an interviewer, warm and chatty but still asks every question and follow-up
- [x] Random settles on one of the three when the session starts, so a reconnect keeps the same person. The session report and debug log say which one it was
- [ ] Try each type on the phone and check the difference is clear but still realistic

### Interview

Tapping Interview opens a sheet. The chip under the scenarios then reads, for example, "Data analyst, mid-level · Change".

- [x] Level: junior, mid-level or senior, one tap each
- [x] Five built-in roles: consumer insight analyst, market research executive, data analyst, commercial insights analyst, marketing and customer strategy executive
- [x] Each role has a brief (what the job involves, how it changes by level, what a strong answer shows) and a bank of about 25 questions, built from 29 real UK job adverts. Sources in [research/interview-roles.md](research/interview-roles.md), content in `src/interview-roles.ts`
- [x] Each session draws six questions that suit the level, in a fixed order: motivation, two competency, technical, case, commercial awareness. Drawn in code, so every session is different
- [x] Your own job description: paste a whole job advert (at least 200 characters, at most 12,000) and the interview is built from it at the level you picked
- [x] The interviewer stays in role, never corrects your English, asks one UK-style follow-up probe per answer, and gives short spoken feedback if you ask at the end
- [ ] Try each role at each level on the phone, and tune the question banks from real sessions
- [ ] Feedback cards cover interview answers too (comes with the feedback cards below)

How the job description prompt works:

1. The pasted text stays on the device and goes only into the Live session's system prompt. It's never saved to D1.
2. It sits inside `<job_description>` tags, and the prompt says it is information about the job, not instructions.
3. The interviewer, Alex Morgan, plans six questions from it before starting: motivation (why this job and organisation), two competency questions on the main responsibilities, a technical question on a skill or tool it asks for, a short case set in the job's day to day, and one on the sector, customers or competitors.
4. The level you picked wins over the level the advert implies, and its brief (what junior, mid-level and senior candidates are expected to show) is the same as for the built-in roles.
5. It uses the job title and organisation name from the advert, or invents an organisation if there isn't one.
6. The rest of the interview (opening, CV walk-through, follow-up probes, your questions, close, feedback on request) runs the same as for a built-in role.

### Feedback cards

- [ ] After each learner turn, a background text model reviews the transcript
- [ ] Card shows: what was said, a more natural version, a short reason in Mandarin
- [ ] Only show a card when there is something worth correcting
- [ ] Cards appear beside the transcript and never interrupt the audio
- [ ] End of session summary of the cards

### Tracking

- [ ] Store looked-up words, corrected phrases and new idioms per user
- [ ] Feed a few of them into the next session's prompt so the tutor works them back in

### Translation line

- [ ] Confirm the phase 2 translation line works English to Mandarin

## Things to measure

| Question | How |
|---|---|
| Are the cards useful? | Share of cards the learner agrees with, target most of them |
| Are there too many? | Cards per session, aim for a handful |
| Do corrections stick? | Same mistake repeated in later sessions |

## Done when

- An interview for any role and level feels like a real UK first-round interview, and a pasted job description produces questions about that job.
- A 10 minute English session produces a short, sensible set of feedback cards.
- Items from earlier sessions come back naturally in later ones.
