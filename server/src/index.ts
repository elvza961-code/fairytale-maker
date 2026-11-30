import { createApp } from "./app.js";
import { fileCrashSink } from "./crash.js";
import { createImagesFromEnv, createModelFromEnv, createTtsFromEnv } from "./providers/index.js";

function num(v?: string) {
  return v === undefined || v === "" ? undefined : Number(v);
}

const { model, provider, mock } = createModelFromEnv(process.env);
const tts = createTtsFromEnv(process.env);
const images = createImagesFromEnv(process.env);

const app = createApp({
  model,
  mock,
  tts,
  images,
  imageCacheMb: num(process.env.IMAGE_CACHE_MB),
  imageLimits: { perHour: num(process.env.IMAGE_LIMIT_PER_HOUR), perDay: num(process.env.IMAGE_LIMIT_PER_DAY) },
  webDir: process.env.WEB_DIR,
  // Crash reports: kept 90 days in CRASH_DIR, or one log line each when unset.
  onCrash: process.env.CRASH_DIR ? fileCrashSink(process.env.CRASH_DIR) : undefined,
  ttsLimits: { perHour: num(process.env.TTS_LIMIT_PER_HOUR), perDay: num(process.env.TTS_LIMIT_PER_DAY) },
  corsOrigin: process.env.CORS_ORIGIN,
  limits: {
    perHour: num(process.env.RATE_LIMIT_PER_HOUR),
    perDay: num(process.env.RATE_LIMIT_PER_DAY),
    globalPerDay: num(process.env.DAILY_STORY_CAP),
  },
  trustProxy: process.env.TRUST_PROXY ? (isNaN(Number(process.env.TRUST_PROXY)) ? process.env.TRUST_PROXY : Number(process.env.TRUST_PROXY)) : undefined,
});
const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log(`Fairytale Maker API on http://localhost:${port} (stories: ${provider}, voice: ${tts?.name ?? "device"}, pictures: ${images?.name ?? "off"})`));
