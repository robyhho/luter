# Luter: rules for Claude

## Secrets

- Never read, open, cat, grep, stage, copy or print `.env`, `.env.local` or any other `.env*` file, and never inspect its values in any way, including length or prefix. `.env.example` is the only exception.
- Never run a command or script that outputs anything derived from a key or token.
- If a task seems to need the key (for example, debugging auth), ask Robbie to run the check himself and paste the output.

## Project

- Personal project. Use only personal accounts: GitHub `robyhho`, a personal Google account, personal Cloudflare. Nothing work-related.
- Decisions and design are in PROJECT.md, phases in PLAN.md and the PHASE*.md files.

## UI and UX

- Reference for look and feel: [ElevenLabs UI](https://ui.elevenlabs.io), an open source shadcn/ui registry of voice and agent components. Match its clean, calm, voice-first style.
- Stack for UI: Tailwind CSS and ElevenLabs components. shadcn is only the installer and the primitives those components import; don't add other shadcn components. Add ElevenLabs components from the registry, so the source lands in `src/components/ui` and can be edited:
  `npx shadcn@latest add https://ui.elevenlabs.io/r/<component>.json`
  If ui.elevenlabs.io rate-limits (429), the same files are in its GitHub repo: `https://raw.githubusercontent.com/elevenlabs/ui/main/apps/www/public/r/<component>.json`
- In use: `conversation` and `message` (transcript). The living mascot shows the tutor's state and voice, in place of `bar-visualizer` and `orb`. Avoid `voice-button`, `live-waveform` and `mic-selector`: they open their own mic, and a second capture mutes ours on iOS. Avoid `shimmering-text`: it pulls in `motion`.
- Use the components for display only, driven by our own Gemini Live state. Never add the ElevenLabs agents SDK or an ElevenLabs account.
- Design like Julie Zhuo teaches: name the people problem and how we'll know it's solved before designing; one clear primary action, everything else behind progressive disclosure; the app's state is legible at every moment, in words and visuals; design for the first-time and the thousandth-time user; sweat the details.
- Mobile first: it's an iPhone home screen app. Design for one hand, a thumb-reachable main button and a readable transcript.
- Keep the first load small.

## Mascot

- The mascot (a chibi kirin: cream fur, golden mane, brown antlers, big amber eyes, flame-tipped tail) is the tutor's face and the app icon. Use it instead of the ElevenLabs `orb`.
- Source art: the drawings in `design/mascot/`. `base.jpg` is the mascot at rest; the others are the same picture with only the eyes or the mouth changed, and `head.jpg` is the icon art. `node scripts/mascot-images.ts` builds everything in the app from them: `public/mascot.webp` (static), `public/mascot-head.webp` (header and avatars), the eye and mouth layers in `public/mascot/` with their positions in `src/mascot/layers.ts`, `public/favicon.png` and `public/icons/`.
- New expressions come as another full drawing aligned with `base.jpg`, never hand-drawn shapes. Add its name to `LAYERS` in the script and a rule in `src/mascot/mascot.css`.
- The living mascot (`src/mascot/`, lazy loaded) lays the layers over the base and moves with CSS. Static `<img>` uses elsewhere stay static.
- Keep its look. Don't redraw or restyle it without asking.
