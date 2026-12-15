# Phase 7: say it clearly

Back to [PLAN.md](PLAN.md)

## People problem

The English learner can write a good interview answer, and the review already gives them one, but nothing tells them whether a listener would follow it when they say it. A word can come out as a different word, the pace can run away, and the pitch can put the weight on the wrong word or make a finished sentence sound unsure. Luter's feedback covers wording and grammar only.

## Goal

The learner practises saying real interview answers until a colleague would follow them first time. The target is working proficiency, not a British accent: Luter only speaks up when something makes them hard to follow.

## Principles

- **The accent stays.** A "th" that sounds like "s" is fine if the word still comes across.
- **No model speaker to match.** Pitch and stress are judged against the learner's own voice and range, never against a British recording.
- **One fix at a time**, explained in Mandarin, with no score out of 100.
- **When in doubt, say nothing.** A wrong correction costs more trust than a missed one.
- **Code measures, the model explains.** Gemini marks up the script and words the fix. It never judges the audio.

## What it checks

| Check | It speaks up when | How |
|---|---|---|
| Words | An important word is heard as a different word, twice | Whisper transcribes without seeing the script, and code compares the two |
| Pace | Too fast to follow, too slow, or long stops mid-phrase | Words over speaking time, plus the silences |
| Ending | A finished statement goes up, or a statement used as a question ("You're free on Friday?") goes down | Pitch over the last stretch of voice |
| Flat voice | The whole sentence stays on nearly one note | Pitch range, against the learner's usual range |
| Key word | The voice is highest or longest on a word that isn't the point | Pitch and length per word |
| Lists | Every item drops, so each sounds like the last | Pitch at the end of each item |
| Stress inside a word | The stress makes it sound like another word ("REcord", "reCORD") | Pitch and length per syllable |

Questions don't all rise. Yes/no questions usually go up, and a low ending on one gets a gentle suggestion at most. What, why, how and when questions usually go down, so a low ending there is never flagged.

## How practice works

1. **Pick an answer.** From a saved interview's review, or later one written for a chosen role and question.
2. **Fill the gaps.** Reviews leave placeholders such as "[a number]". The learner completes them before practising.
3. **Sentence by sentence.** The script shows the key word and the pauses. They say it, see their pitch as a line over the words, and get the one fix that matters most. They can play themselves back, and hear an example if they want one.
4. **The whole answer.** Pace, long stops and the words that didn't come across.
5. **From key words only.** The script is hidden, so they don't sound as if they're reading.
6. **A follow-up they haven't seen.** Only pace, long stops and flat voice are checked, because there is no script to compare against.

## Step 1: test page

A page that runs only on the Mac, to find out which checks can be trusted before any of them reaches the app.

- [ ] Workers AI binding in `wrangler.jsonc`, and a Worker route that sends one clip to Whisper and returns the text and word times
- [ ] Compare the two Whisper models on the same clips. Both list a start and end for each word in Cloudflare's published types, still to confirm on a real clip. `whisper-large-v3-turbo` also takes a language setting and may hear accented speech better, or may guess too kindly from context
- [ ] Script and transcript compared in code, ignoring punctuation, contractions, number formats and words that sound the same. Tests first
- [ ] Pace and pauses from the clip, pitch with [pitchy](https://github.com/ianprime0509/pitchy) (free, 0BSD licence), smoothed and in semitones around the speaker's middle pitch. Tests first, on generated tones
- [ ] Gemini marks up a sentence: key word, pauses, and whether each part ends up or down, with every natural option allowed. Code refuses a markup whose words don't match the script
- [ ] Page shows the transcript, word times, pitch line, markings and every check that fired
- [ ] Record with automatic gain off if iOS allows it. Loudness is never used as evidence, because the mic evens it out
- [ ] Write the 20 test sentences: interview statements, lists, each question type, and words that are easily misheard

### The test

- **Speakers:** the English learner, and someone with a clear Chinese accent who already works comfortably in English.
- **Judge:** a listener who works in the UK, hears each clip once, writes down what they heard and marks anything they had to work to follow.
- **Recordings:** each speaker agrees first. Clips stay in a git-ignored folder on the Mac, go only to Whisper, and are deleted once the test is done.

A check passes if it catches at least 8 in 10 of the problems the listener marked, and wrongly flags fewer than 1 in 10 of the fluent speaker's sentences. Both numbers are proposals, and 20 sentences give a rough answer, not proof. A check that fails is left out, and the others go ahead. If the words check fails, stop and rethink, because it's the main one.

## Entry gate

- Step 1 can start now.
- Step 2 waits for at least words and pace to pass the test, and for the English learner's 14-day window in [phase 4](PHASEFOUR.md) to finish, so a new feature doesn't change what the window measures.
- It doesn't block phase 6's public launch.

## Step 2: first version

### Must

- [ ] "Practise saying it" on each improved answer, in the review and in a saved interview
- [ ] Fill the placeholders, kept on the device
- [ ] Sentence practice with words, pace, ending and flat voice, whichever passed
- [ ] The key word check, if word times were good enough in the test
- [ ] One fix per try, chosen in code: words first, then pace, then pitch. Wording in Mandarin from the lite text model
- [ ] A misheard word is asked for again in a short phrase, and flagged only if it's misheard twice
- [ ] Agree or disagree on each fix, as on feedback cards
- [ ] Whole answer, then key words only
- [ ] The Live session's mic is closed before practice opens its own, because a second capture mutes the first on iOS
- [ ] Audio stays in memory and is never saved. D1 keeps the sentence, pace, which checks fired and the rating
- [ ] Clear words for no signal, no microphone and the daily free allowance running out
- [ ] Loaded lazily, so the first load doesn't grow

### Should

- [ ] The unseen follow-up question
- [ ] Practise asking questions: ones for the interviewer ("Is there a training budget?"), checking you understood ("Sorry, do you mean last year?") and small talk
- [ ] Words that were misheard come back in quick review

## Step 3: later

- Answers written for a chosen role and question. They leave placeholders where real experience is needed, so nobody memorises an invented story
- Lists, then stress inside a word, which needs the most exact timing
- Pace and long stops during normal conversations
- Listening practice for fast British speech ("cuppa tea", Leicester, Edinburgh)

## Out of scope

- Scoring an accent, or comparing the learner with a British speaker
- Scoring single sounds. They count only when a word is misheard
- Speechace ($80 a month for intonation) and Azure (rhythm and intonation for US English only)

## Cost

| Part | Source | Cost (checked 2026-12-15) |
|---|---|---|
| Transcript and word times | Whisper on Cloudflare Workers AI | About 200 minutes of audio a day free, shared by all users, then about $0.0005 a minute |
| Pitch, pace and comparing words | Our code and pitchy, in the browser | Free |
| Markings and explanations | `gemini-flash-lite-latest`, as for feedback cards | Same key and limits as today |
| Example voice | The phone's built-in British voice | Free |

Cloudflare says Whisper audio isn't kept or used for training. Before strangers use this, phase 6's privacy notice has to say that practice recordings go to Cloudflare.

## Risks

| Risk | Handling |
|---|---|
| Whisper guesses the right word from context, so real problems are missed | Ask for key words again in a short phrase with less context. Accept that some are missed |
| Names and job jargon are misheard whoever says them | Flag only after two misses, and leave names out of the check |
| Word times are too rough for the key word check. One study found Whisper about 150 ms early | The test decides. Endings, flat voice and pace don't need word times |
| Creaky or noisy voices break pitch tracking | Use only stretches where the pitch is clear, and say nothing when there are too few |
| More than one way of saying a sentence is natural | Markings allow several, and only big differences are flagged |

## Done when

Measured over 14 days of use by the English learner. The numbers are proposals, to confirm before step 2 ships.

| # | Area | Done when | How we check |
|---|---|---|---|
| 1 | Understood | The same listener misses at least half as many words in an answer after practice as before it | Two recordings of three answers, made with the learner's agreement |
| 2 | Carries over | On an unseen follow-up question, the listener gets the main point first time in at least 4 of 5 | Same listener |
| 3 | Trusted | The learner agrees with at least 80% of the fixes | Ratings in D1 |
| 4 | Accent left alone | The fluent speaker gets a fix on fewer than 1 in 10 sentences | The test page |
| 5 | Used | At least five answers practised | Attempts in D1 |

## To decide

- Starting pace: aim for about 130 to 160 words a minute, and speak up only below 110 or above 170. The test recordings settle it.
- Who the fluent speaker and the listener are.

## Sources

- [Cloudflare Workers AI: Whisper large v3 turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/)
- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [Cloudflare Workers AI data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)
- [FA-Bench: how accurate word times are](https://arxiv.org/pdf/2609.32396)
- [Azure pronunciation assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment)
- [Speechace plans](https://www.speechace.com/api-plans/)
- [GPT-4o as a pronunciation judge](https://arxiv.org/html/2503.11229v1)
- [Hahn 2004: main stress and how well listeners follow](https://zendy.io/title/10.2307/3588378)
