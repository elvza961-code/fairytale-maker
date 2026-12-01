# Fairytale Maker

Bedtime stories written for your child, read aloud if you like. One Expo codebase for iPhone, Android and the website, plus a small Node server that holds the AI key.

```
app/     Expo (SDK 58, React Native, TypeScript): iOS, Android, web
server/  Node 22 + Express proxy: validation, child-safety screening, rate limits, AI provider
```

## Run it locally

```bash
# 1. Server (mock mode needs no key)
cd server && npm ci
cp .env.example .env        # add GEMINI_API_KEY to use real stories
FM_MOCK=1 npm run dev       # http://localhost:8787

# 2. App
cd app && npm ci
npm run web                 # website in the browser
npm run ios / npm run android   # Expo Go or a simulator
```

On a phone, set `EXPO_PUBLIC_API_URL` to your computer's LAN address (for example `http://192.168.1.20:8787`).

## Tests

```bash
cd server && npm test       # API, safety, retries, rate limits (vitest + supertest)
cd app && npm test          # read-aloud player, form rules, name substitution
cd app && npm run typecheck
```

## How it works

- **Form**: age 1-12, theme (free text + suggestion chips), length (Short 2-3, Medium 3-6, Long 6-10 A4 pages, about 400 words a page), read aloud on/off. "More options" adds the child's name and an optional gentle lesson.
- **Child's name never leaves the device.** The app sends `namedHero: true`; the AI writes `{{CHILD}}` and the app swaps in the name when showing or reading the story.
- **Safety**: theme blocklist (English + Swedish, leetspeak-aware) before any AI call; a strict child-safety system prompt that treats the theme as data; provider safety filters at the strictest setting; a second screen on the finished story; one retry, otherwise a gentle "let's pick another theme" message. Every story shows "Written with AI" and a "Report this story" button (`POST /api/report`).
- **Read aloud**: natural cloud voices from Azure AI Speech when the server has `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` (children's names are always read by the device voice), otherwise on-device voices via `expo-speech` (free), sentence by sentence with highlighting, pause/resume, stop, 0.75x/1x/1.25x speed, sleep timer with fade-out. Bedtime mode dims the colours and reads 15% slower.
- **Library**: every story is saved on the device (AsyncStorage) and opens offline. Delete one, or delete all behind the grown-up check in Settings.
- **Parental gate** on first launch and in front of Settings, then an AI disclosure/consent screen.
- **Languages**: English and Swedish for the UI, stories and voice. Add a language by adding a block in `app/src/i18n.ts`, a voice code in `VOICE_LANG`, and the language name in `server/src/prompt.ts` + `LANGUAGES` in `server/src/story.ts`.

## AI providers

All model calls go through the `StoryModel` interface (`server/src/generator.ts`); each provider is one file in `server/src/providers/`.

| `FM_PROVIDER` | Key | Default model |
|---|---|---|
| `gemini` (default) | `GEMINI_API_KEY` | `gemini-2.5-flash` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-opus-5-5` (set `ANTHROPIC_MODEL=claude-sonnet-5-5` or `claude-haiku-5-5` to cut cost) |
| `mock` | none | offline sample story |

Note: Google's Gemini API terms don't allow apps aimed at under-18s, so use Gemini for development only and switch provider before launch.

## API

`POST /api/story` `{age, theme, length: "short"|"medium"|"long", language: "en"|"sv", namedHero?: boolean, lesson?: "kindness"|"bravery"|"sharing"|"honesty"|"patience"|"friendship"}`
returns `{title, paragraphs[], wordCount, ...input}`. Errors: 400 `invalid_input`, 422 `unsafe_theme`, 429 `rate_limited`, 502 `generation_failed`.

`POST /api/report` `{reason, title, paragraphs, language}` returns 202. `GET /api/health` returns `{ok, mock}`.

## Deploy

- **Server**: any Node host (Render, Fly.io, Cloud Run). Set the env vars from `server/.env.example`, `CORS_ORIGIN` to the website origin, `TRUST_PROXY=1` behind a load balancer.
- **Website**: `cd app && EXPO_PUBLIC_API_URL=https://api.example.com npm run build:web` and upload `app/dist` to any static host.
- **Apps**: EAS Build (`eas build -p ios|android`) and EAS Submit. Both stores need the privacy policy and, for Google Play, the AI-generated content reporting that the app already includes.

## Known gaps

- Lock-screen playback controls (UAT T5) need a native audio session; `expo-speech` reads aloud but does not show lock-screen controls.
- Real app icon and splash art are still Expo placeholders.
