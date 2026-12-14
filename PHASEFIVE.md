# Phase 5: living mascot

Back to [PLAN.md](PLAN.md)

## Goal

The mascot is the tutor's face. It feels alive and looks like it's the one talking, so a session feels like chatting with a character rather than an app.

## In scope

- An animatable version of the mascot
- States driven by the Live session: idle, listening, thinking, talking, confused (on Explain or "I'm stuck"), happy (on a correct new word)
- Talking motion synced to the tutor's audio

## Out of scope

- New characters or outfits
- Full lip sync to phonemes. "Talking" is body motion plus three mouth drawings chosen by how loud the tutor's voice is

## Tasks

### Art

- [x] Rebuild the mascot as layers. Built from drawings instead of vector art: the base and copies with only the eyes or mouth changed, in `design/mascot/`, turned into a base image and eye and mouth layers by `scripts/mascot-images.ts`
- [x] Pick the animation tool: layered images with CSS and one animation frame loop, no dependency (PROJECT.md decision 40)

### States

- [x] Idle: slow breathing squash and stretch, and a blink every few seconds. The tail is part of the base drawing, so it doesn't sway
- [x] Listening: leans in and bobs with the mic level. There's no wide-eyed drawing, so the eyes stay as they are
- [x] Thinking: a slow head tilt once the learner's line is last and the mic has been quiet for 0.7 seconds, until the tutor's audio starts. No eyes-up drawing yet
- [x] Talking: squash and stretch and the mouth (closed, small, wide) driven by the output audio level
- [x] Happy (happy eyes, wide smile, a hop) when the learner uses one of the session's new words and when the tutor arrives. Confused (an "o" mouth and a tilt) on Explain and when the learner answers in English in Mandarin practice, which is how they say they're stuck

### Wiring

- [x] Expose the tutor's output audio level (an analyser on the existing audio tap) and the mic level (`AudioTap.mic()`, the RMS of the chunk being sent)
- [x] Map session events to mascot states: setupComplete hops, playback drives talking, an interruption or turnComplete stops the audio and so the mouth, Explain looks confused
- [x] Respect "reduce motion": the figure stops moving, the face still changes

### Performance

- [x] Smooth on the iPhone during a session, without adding to voice latency. Checked on the phone on 14 December
- [x] Animation assets lazy loaded, not in the first load: the component and layers load after the home screen paints

## Done when

- In a 10 minute session the mascot clearly reacts to listening, thinking and talking, and its talking motion lines up with the voice.
- No measurable change to response latency.
