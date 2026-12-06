// Everything you might want to swap while testing lives here.
// Live models are renamed and retired often, so never hard-code a model name elsewhere.

import type { Mode } from '../shared/api'

export const config = {
  // Checked 22 Nov 2026: gemini-3.8-live is Google's recommended Live model and is
  // "Free of charge" on the Gemini API free tier. The others are fallbacks if the
  // voice or latency test fails.
  model: 'gemini-3.8-live',
  // Ephemeral tokens from our Worker only work on v1alpha. (The SDK's default,
  // v1, rejects Live sessions with 1006.)
  apiVersion: 'v1alpha',
  models: [
    'gemini-3.8-live',
    'gemini-3.1-flash-live-preview',
    'gemini-2.5-flash-native-audio-preview-12-2025',
  ],

  // Prebuilt Live voices. Try a few for Mandarin tone accuracy.
  voices: ['Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Zephyr'],
  defaultVoice: { topic: 'Kore', fluency: 'Puck' } as Record<Mode, string>,

  // Checked 6 Dec 2026: on gemini-3.8-live, speechConfig.languageCode (BCP-47) sets the voice's language and
  // accent. Without it every prebuilt voice is conditioned on en-US, which can override "British accent" in
  // the prompt; no prebuilt voice is British by itself. The 2.5 native audio models reject the field, and
  // the docs don't say for 3.1 flash live, so it's only sent to the models listed here.
  voiceLanguage: { fluency: 'en-GB' } as Partial<Record<Mode, string>>,
  voiceLanguageModels: ['gemini-3.8-live'],
  // Checked 6 Dec 2026 in @google/genai 3.6.1's types and Google's Live API capabilities guide: speechConfig has
  // no speaking rate or pace field for Live models, so the slower speech setting is a prompt instruction.

  // Hints for transcribing the learner. Remove a code if setup ever rejects it.
  transcriptionLanguages: {
    topic: ['zh-CN', 'en-GB'],
    fluency: ['en-GB'],
  } as Record<Mode, string[]>,

  audio: {
    inputSampleRate: 16000, // what the Live API expects
    outputSampleRate: 24000, // what the Live API returns
    micChunkSamples: 640, // 40ms per message at 16kHz
    playbackLeadSeconds: 0.05, // small buffer before the first chunk plays
  },

  // Server voice activity detection. Lower = snappier replies, but a hesitant
  // beginner may get cut off mid-sentence. Google suggests 500 to 800.
  vadSilenceMs: 600,

  // Checked 6 Dec 2026 in @google/genai 3.6.1's types and Google's Live API capabilities guide:
  // realtimeInputConfig.automaticActivityDetection takes startOfSpeechSensitivity (START_SENSITIVITY_LOW,
  // the Gemini API's default is high) and disabled. With it disabled the client sends realtime input
  // activityStart and activityEnd, and the default activityHandling, START_OF_ACTIVITY_INTERRUPTS, makes
  // activityStart cut the tutor off. The guide lists both as supported on gemini-3.8-live, 3.1 flash live
  // and 2.5 flash live; the 3.8 model page lists no exception. Tried on the real model 6 Dec 2026 with
  // `node scripts/check-live.mjs gemini-3.8-live turns`: both setups are accepted, and with detection off text on
  // its own is answered, activityStart interrupts an answer, and an activityEnd with no audio since the
  // activityStart closes the session with 1007 "Precondition check failed", text inside it or not.
  // Hold to talk keeps sending this long after the button comes up, because people let go as their last word ends.
  holdTailMs: 200,

  // Tutor lines kept in memory to play again: the newest this many, and no more than this much audio in all.
  // About 6 MB at 24kHz 16-bit; a beginner's line is a few seconds, so the line count usually binds first.
  replayLines: 20,
  replaySeconds: 120,

  // Mic level (RMS, 0 to 1) that counts as "you are speaking", for latency timing.
  speechRmsThreshold: 0.02,

  // End the conversation after this long with nobody talking, to save free tier minutes.
  idleTimeoutMs: 60_000,
  // While paused the idle timeout is off, so a forgotten pause doesn't keep the screen awake forever.
  pausedTimeoutMs: 10 * 60_000,

  // When a session can't be resumed, the replacement is seeded with this many recent turns.
  resumeSeedTurns: 6,
  // Give up after this many reconnects with no completed turn in between.
  maxReconnects: 3,
  // A reconnect that can't get through keeps trying for this long, then ends the conversation and keeps it in the outbox.
  reconnectWindowMs: 60_000,
  // Waits between those tries; the last one repeats. Coming back online tries again at once.
  reconnectDelaysMs: [1000, 2000, 4000, 8000],
}
